use crate::models::{
    AssetEntry, AssetStatus, AssetsMetaFile, BacklinkRef, DocFile, DocSummary, PreferencesFile,
    TaskItem, WorkspaceConfig, WorkspaceInspectResult, WorkspaceSnapshot,
};
use crate::services::markdown_io::{
    IoError, parse_doc_markdown, parse_task_markdown, serialize_doc_markdown, to_posix_rel,
    write_atomic,
};
use chrono::{DateTime, Utc};
use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

pub const ATELYR_DIR: &str = ".atelyr";
pub const CONFIG_FILE: &str = "config.json";
pub const ASSETS_META_FILE: &str = "assets-meta.json";
pub const DOCS_DIR: &str = "docs";
pub const TASKS_DIR: &str = "tasks";
pub const CAPTURES_DIR: &str = "captures";
pub const CACHE_DIR: &str = ".cache";

const IGNORED_SCAN_DIRS: &[&str] = &[
    ".git",
    ".atelyr",
    "node_modules",
    "target",
    "dist",
    ".angular",
    ".venv",
    "__pycache__",
    ".godot",
];

pub fn atelyr_root(workspace_root: &Path) -> PathBuf {
    workspace_root.join(ATELYR_DIR)
}

pub fn inspect_workspace_dir(path: &Path) -> WorkspaceInspectResult {
    let exists = path.exists() && path.is_dir();
    let has_atelyr = exists && atelyr_root(path).is_dir();
    let project_name_suggestion = path
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("Mi Juego")
        .to_string();

    WorkspaceInspectResult {
        path: path.to_string_lossy().to_string(),
        exists,
        has_atelyr,
        project_name_suggestion,
    }
}

pub fn initialize_workspace(workspace_root: &Path, project_name: &str) -> Result<WorkspaceConfig, IoError> {
    let root = atelyr_root(workspace_root);
    fs::create_dir_all(root.join(DOCS_DIR))?;
    fs::create_dir_all(root.join(TASKS_DIR))?;
    fs::create_dir_all(root.join(CAPTURES_DIR))?;
    fs::create_dir_all(root.join(CACHE_DIR))?;

    let gitignore_path = root.join(".gitignore");
    if !gitignore_path.exists() {
        write_atomic(&gitignore_path, ".cache/\n")?;
    }

    let config_path = root.join(CONFIG_FILE);
    let config = if config_path.exists() {
        read_config(workspace_root)?
    } else {
        let cfg = WorkspaceConfig::new(project_name);
        save_config(workspace_root, &cfg)?;
        cfg
    };

    let meta_path = root.join(ASSETS_META_FILE);
    if !meta_path.exists() {
        save_assets_meta(workspace_root, &AssetsMetaFile::default())?;
    }

    let docs_dir = root.join(DOCS_DIR);
    let has_any_doc = WalkDir::new(&docs_dir)
        .into_iter()
        .filter_map(|e| e.ok())
        .any(|e| e.file_type().is_file() && e.path().extension().and_then(|x| x.to_str()) == Some("md"));

    if !has_any_doc {
        let welcome_doc = DocFile {
            id: "vision_general".to_string(),
            rel_path: "vision_general.md".to_string(),
            folder: String::new(),
            title: "Visión general del juego".to_string(),
            status: "Aprobado".to_string(),
            milestone: config.milestones.first().cloned().unwrap_or_default(),
            priority: "Alta".to_string(),
            linked_assets: Vec::new(),
            wikilinks: Vec::new(),
            backlinks: Vec::new(),
            updated_at: Utc::now().to_rfc3339(),
            yaml_warning: None,
            content: format!(
                "# {}\n\nBienvenido a **Atelyr**. Todo tu GDD, tareas y referencias viven como archivos Markdown locales en `.atelyr/`.\n\n## Pilares de diseño\n- Cero fricción: captura ideas con `Ctrl+Shift+N` y busca todo con `Ctrl+K`.\n- Enlaza documentos usando `[[vision_general]]` para construir backlinks automáticamente.\n\n## Próximos pasos\n- [ ] Redactar la mecánica principal\n- [ ] Crear el primer hito en el tablero Kanban\n\n> Nota: Convierte esta cita en una tarea con un solo clic.\n",
                config.project_name
            ),
        };
        let content = serialize_doc_markdown(&welcome_doc)?;
        write_atomic(&docs_dir.join("vision_general.md"), &content)?;
    }

    Ok(config)
}

pub fn read_config(workspace_root: &Path) -> Result<WorkspaceConfig, IoError> {
    let path = atelyr_root(workspace_root).join(CONFIG_FILE);
    let raw = fs::read_to_string(&path)?;
    match serde_json::from_str::<WorkspaceConfig>(&raw) {
        Ok(cfg) => Ok(cfg),
        Err(_) => {
            let name = workspace_root
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("Mi Juego");
            Ok(WorkspaceConfig::new(name))
        }
    }
}

pub fn save_config(workspace_root: &Path, config: &WorkspaceConfig) -> Result<(), IoError> {
    let path = atelyr_root(workspace_root).join(CONFIG_FILE);
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
    write_atomic(&path, &format!("{json}\n"))
}

pub fn read_assets_meta(workspace_root: &Path) -> AssetsMetaFile {
    let path = atelyr_root(workspace_root).join(ASSETS_META_FILE);
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<AssetsMetaFile>(&raw).ok())
        .unwrap_or_default()
}

pub fn save_assets_meta(workspace_root: &Path, meta: &AssetsMetaFile) -> Result<(), IoError> {
    let path = atelyr_root(workspace_root).join(ASSETS_META_FILE);
    let json = serde_json::to_string_pretty(meta)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
    write_atomic(&path, &format!("{json}\n"))
}

fn file_updated_at(path: &Path) -> String {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .map(|t| {
            let dt: DateTime<Utc> = t.into();
            dt.to_rfc3339()
        })
        .unwrap_or_else(|_| Utc::now().to_rfc3339())
}

pub fn load_docs(workspace_root: &Path) -> (Vec<DocFile>, Vec<String>) {
    let docs_dir = atelyr_root(workspace_root).join(DOCS_DIR);
    let mut docs = Vec::new();
    let mut folders = BTreeSet::new();

    if !docs_dir.exists() {
        return (docs, Vec::new());
    }

    for entry in WalkDir::new(&docs_dir).sort_by_file_name().into_iter().filter_map(|e| e.ok()) {
        let path = entry.path();
        if path == docs_dir {
            continue;
        }
        if entry.file_type().is_dir() {
            if let Ok(rel) = to_posix_rel(&docs_dir, path) {
                if !rel.is_empty() {
                    folders.insert(rel);
                }
            }
            continue;
        }
        if !entry.file_type().is_file() {
            continue;
        }
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let Ok(rel_path) = to_posix_rel(&docs_dir, path) else {
            continue;
        };
        let Ok(raw) = fs::read_to_string(path) else {
            continue;
        };
        let id = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("doc")
            .to_string();
        let folder = Path::new(&rel_path)
            .parent()
            .map(|p| {
                let s = p.to_string_lossy().replace('\\', "/");
                if s == "." { String::new() } else { s }
            })
            .unwrap_or_default();
        if !folder.is_empty() {
            folders.insert(folder.clone());
        }
        let updated_at = file_updated_at(path);
        docs.push(parse_doc_markdown(&id, &rel_path, &folder, &raw, &updated_at));
    }

    // Compute backlinks across all docs
    let mut backlink_map: HashMap<String, Vec<BacklinkRef>> = HashMap::new();
    for src in &docs {
        for target_id in &src.wikilinks {
            backlink_map
                .entry(target_id.clone())
                .or_default()
                .push(BacklinkRef {
                    doc_id: src.id.clone(),
                    doc_title: src.title.clone(),
                    rel_path: src.rel_path.clone(),
                });
        }
    }

    for doc in &mut docs {
        if let Some(mut refs) = backlink_map.remove(&doc.id) {
            refs.sort_by(|a, b| a.doc_title.cmp(&b.doc_title));
            refs.dedup_by(|a, b| a.doc_id == b.doc_id);
            doc.backlinks = refs;
        }
    }

    (docs, folders.into_iter().collect())
}

pub fn load_tasks(workspace_root: &Path) -> Vec<TaskItem> {
    let tasks_dir = atelyr_root(workspace_root).join(TASKS_DIR);
    let mut tasks = Vec::new();
    if !tasks_dir.exists() {
        return tasks;
    }
    for entry in WalkDir::new(&tasks_dir)
        .max_depth(1)
        .sort_by_file_name()
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let Ok(rel_path) = to_posix_rel(&tasks_dir, path) else {
            continue;
        };
        let Ok(raw) = fs::read_to_string(path) else {
            continue;
        };
        tasks.push(parse_task_markdown(&rel_path, &raw));
    }
    tasks.sort_by(|a, b| {
        task_numeric_id(&a.id)
            .cmp(&task_numeric_id(&b.id))
            .then_with(|| a.id.cmp(&b.id))
    });
    tasks
}

fn task_numeric_id(id: &str) -> u32 {
    id.rsplit('-').next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(u32::MAX)
}

pub fn classify_asset_category(ext: &str) -> String {
    match ext.to_ascii_lowercase().as_str() {
        "png" | "jpg" | "jpeg" | "webp" | "svg" | "ase" | "aseprite" | "bmp" | "gif" | "tga" => {
            "Arte / Sprite".to_string()
        }
        "wav" | "ogg" | "mp3" | "flac" | "mid" | "midi" => "Audio".to_string(),
        "tscn" | "tres" | "unity" | "prefab" | "tmx" | "tsx" | "ldtk" => "Escena / Mapa".to_string(),
        "gd" | "cs" | "rs" | "ts" | "js" | "py" | "lua" | "glsl" | "shader" => "Script / Shader".to_string(),
        "blend" | "glb" | "gltf" | "fbx" | "obj" => "Modelo 3D".to_string(),
        "json" | "yaml" | "yml" | "toml" | "csv" => "Datos".to_string(),
        _ => "Otro".to_string(),
    }
}

pub fn scan_assets(
    workspace_root: &Path,
    config: &WorkspaceConfig,
    docs: &[DocFile],
    tasks: &[TaskItem],
) -> Vec<AssetEntry> {
    let meta = read_assets_meta(workspace_root);
    let mut doc_links: HashMap<String, Vec<String>> = HashMap::new();
    let mut task_links: HashMap<String, Vec<String>> = HashMap::new();
    let mut tracked_paths: BTreeSet<String> = BTreeSet::new();

    for key in meta.assets.keys() {
        tracked_paths.insert(key.replace('\\', "/"));
    }
    for doc in docs {
        for asset in &doc.linked_assets {
            let norm = asset.replace('\\', "/");
            doc_links.entry(norm.clone()).or_default().push(doc.id.clone());
            tracked_paths.insert(norm);
        }
    }
    for task in tasks {
        for asset in &task.linked_assets {
            let norm = asset.replace('\\', "/");
            task_links.entry(norm.clone()).or_default().push(task.id.clone());
            tracked_paths.insert(norm);
        }
    }

    // Scan configured directories when they exist.
    for dir_name in &config.asset_dirs {
        let dir = workspace_root.join(dir_name);
        if !dir.is_dir() {
            continue;
        }
        let walker = WalkDir::new(&dir).into_iter().filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !IGNORED_SCAN_DIRS.contains(&name.as_ref())
        });
        for entry in walker.filter_map(|e| e.ok()) {
            if !entry.file_type().is_file() {
                continue;
            }
            if let Ok(rel) = to_posix_rel(workspace_root, entry.path()) {
                tracked_paths.insert(rel);
            }
        }
    }

    let mut entries = Vec::new();
    for rel_path in tracked_paths {
        let full_path = workspace_root.join(&rel_path);
        let exists = full_path.is_file();
        let size_bytes = if exists {
            fs::metadata(&full_path).map(|m| m.len()).unwrap_or(0)
        } else {
            0
        };
        let name = full_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(&rel_path)
            .to_string();
        let extension = full_path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_string();
        let status = meta
            .assets
            .get(&rel_path)
            .map(|r| r.status)
            .unwrap_or(AssetStatus::Placeholder);
        entries.push(AssetEntry {
            category: classify_asset_category(&extension),
            name,
            extension,
            status,
            size_bytes,
            linked_docs: doc_links.remove(&rel_path).unwrap_or_default(),
            linked_tasks: task_links.remove(&rel_path).unwrap_or_default(),
            exists,
            rel_path,
        });
    }

    entries.sort_by(|a, b| a.rel_path.cmp(&b.rel_path));
    entries
}

pub fn doc_to_summary(doc: &DocFile) -> DocSummary {
    DocSummary {
        id: doc.id.clone(),
        rel_path: doc.rel_path.clone(),
        folder: doc.folder.clone(),
        title: doc.title.clone(),
        status: doc.status.clone(),
        milestone: doc.milestone.clone(),
        priority: doc.priority.clone(),
        linked_assets: doc.linked_assets.clone(),
        wikilinks: doc.wikilinks.clone(),
        backlinks: doc.backlinks.clone(),
        updated_at: doc.updated_at.clone(),
        yaml_warning: doc.yaml_warning.clone(),
    }
}

pub struct WorkspaceIndex {
    pub workspace_root: PathBuf,
    pub config: WorkspaceConfig,
    pub docs: Vec<DocFile>,
    pub folders: Vec<String>,
    pub tasks: Vec<TaskItem>,
    pub assets: Vec<AssetEntry>,
}

impl WorkspaceIndex {
    pub fn snapshot(&self) -> WorkspaceSnapshot {
        WorkspaceSnapshot {
            workspace_root: self.workspace_root.to_string_lossy().to_string(),
            config: self.config.clone(),
            docs: self.docs.iter().map(doc_to_summary).collect(),
            folders: self.folders.clone(),
            tasks: self.tasks.clone(),
            assets: self.assets.clone(),
        }
    }
}

pub fn load_workspace_index(workspace_root: &Path) -> Result<WorkspaceIndex, IoError> {
    let config = read_config(workspace_root)?;
    let (docs, folders) = load_docs(workspace_root);
    let tasks = load_tasks(workspace_root);
    let assets = scan_assets(workspace_root, &config, &docs, &tasks);
    Ok(WorkspaceIndex {
        workspace_root: workspace_root.to_path_buf(),
        config,
        docs,
        folders,
        tasks,
        assets,
    })
}

pub fn read_preferences(prefs_path: &Path) -> PreferencesFile {
    fs::read_to_string(prefs_path)
        .ok()
        .and_then(|raw| serde_json::from_str::<PreferencesFile>(&raw).ok())
        .unwrap_or_default()
}

pub fn record_recent_workspace(prefs_path: &Path, workspace_root: &Path) {
    let mut prefs = read_preferences(prefs_path);
    let path_str = workspace_root.to_string_lossy().to_string();
    prefs.last_workspace = Some(path_str.clone());
    prefs.recent_workspaces.retain(|p| p != &path_str);
    prefs.recent_workspaces.insert(0, path_str);
    prefs.recent_workspaces.truncate(8);
    if let Ok(json) = serde_json::to_string_pretty(&prefs) {
        let _ = write_atomic(prefs_path, &format!("{json}\n"));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::AssetMetaRecord;

    #[test]
    fn initialize_workspace_creates_expected_structure_and_welcome_doc() {
        let tmp = tempfile::tempdir().unwrap();
        let cfg = initialize_workspace(tmp.path(), "Forja de Cenizas").unwrap();
        assert_eq!(cfg.project_name, "Forja de Cenizas");
        assert!(tmp.path().join(".atelyr/config.json").is_file());
        assert!(tmp.path().join(".atelyr/assets-meta.json").is_file());
        assert!(tmp.path().join(".atelyr/.gitignore").is_file());
        assert!(tmp.path().join(".atelyr/docs/vision_general.md").is_file());
        assert!(tmp.path().join(".atelyr/tasks").is_dir());
        assert!(tmp.path().join(".atelyr/captures").is_dir());
        assert!(tmp.path().join(".atelyr/.cache").is_dir());

        let idx = load_workspace_index(tmp.path()).unwrap();
        assert_eq!(idx.docs.len(), 1);
        assert_eq!(idx.docs[0].id, "vision_general");
    }

    #[test]
    fn indexer_calculates_backlinks_and_asset_status() {
        let tmp = tempfile::tempdir().unwrap();
        initialize_workspace(tmp.path(), "Test").unwrap();
        let docs_dir = tmp.path().join(".atelyr/docs");
        fs::create_dir_all(docs_dir.join("niveles")).unwrap();
        write_atomic(
            &docs_dir.join("sistema_combate.md"),
            "---\ntitle: Combate\nlinked_assets:\n  - assets/sprites/hero.aseprite\n---\n\nVer [[nivel_01_forja]].\n",
        )
        .unwrap();
        write_atomic(
            &docs_dir.join("niveles/nivel_01_forja.md"),
            "---\ntitle: Nivel 01\n---\n\nUsa [[sistema_combate]].\n",
        )
        .unwrap();

        fs::create_dir_all(tmp.path().join("assets/sprites")).unwrap();
        fs::write(tmp.path().join("assets/sprites/hero.aseprite"), b"ase").unwrap();

        let mut meta = AssetsMetaFile::default();
        meta.assets.insert(
            "assets/sprites/hero.aseprite".to_string(),
            AssetMetaRecord {
                status: AssetStatus::Final,
            },
        );
        save_assets_meta(tmp.path(), &meta).unwrap();

        let idx = load_workspace_index(tmp.path()).unwrap();
        let nivel = idx.docs.iter().find(|d| d.id == "nivel_01_forja").unwrap();
        assert_eq!(nivel.backlinks.len(), 1);
        assert_eq!(nivel.backlinks[0].doc_id, "sistema_combate");

        let hero = idx
            .assets
            .iter()
            .find(|a| a.rel_path == "assets/sprites/hero.aseprite")
            .unwrap();
        assert_eq!(hero.status, AssetStatus::Final);
        assert_eq!(hero.category, "Arte / Sprite");
        assert_eq!(hero.linked_docs, vec!["sistema_combate"]);
    }
}
