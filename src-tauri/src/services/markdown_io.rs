use crate::models::{DocFile, TaskComment, TaskItem};
use chrono::Utc;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};
use thiserror::Error;

pub const COMMENTS_MARKER: &str = "<!-- atelyr:comments -->";

#[derive(Debug, Error)]
pub enum IoError {
    #[error("Error de sistema de archivos: {0}")]
    Fs(#[from] std::io::Error),
    #[error("Ruta inválida o fuera del workspace: {0}")]
    InvalidPath(String),
    #[error("Error al serializar YAML: {0}")]
    Yaml(#[from] serde_yaml::Error),
}

/// Normalizes line endings to LF (`\n`).
pub fn normalize_lf(content: &str) -> String {
    content.replace("\r\n", "\n").replace('\r', "\n")
}

/// Atomic file write using a sibling temporary file + sync_all + rename (RNF-02, RNF-03).
pub fn write_atomic(target: &Path, content: &str) -> Result<(), IoError> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    let normalized = normalize_lf(content);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file");
    let tmp_path = target.with_file_name(format!(".{file_name}.atelyr-tmp-{pid}-{nanos}"));

    let mut file = File::create(&tmp_path)?;
    file.write_all(normalized.as_bytes())?;
    file.sync_all()?;
    drop(file);

    if let Err(err) = fs::rename(&tmp_path, target) {
        let _ = fs::remove_file(&tmp_path);
        return Err(err.into());
    }
    Ok(())
}

/// Converts a human title into a safe ASCII snake_case / kebab-case identifier.
pub fn slugify(input: &str, sep: char) -> String {
    let mut out = String::with_capacity(input.len());
    let mut last_sep = true;
    for ch in input.trim().chars() {
        let mapped = match ch.to_ascii_lowercase() {
            'á' | 'à' | 'ä' | 'â' | 'ã' => Some('a'),
            'é' | 'è' | 'ë' | 'ê' => Some('e'),
            'í' | 'ì' | 'ï' | 'î' => Some('i'),
            'ó' | 'ò' | 'ö' | 'ô' | 'õ' => Some('o'),
            'ú' | 'ù' | 'ü' | 'û' => Some('u'),
            'ñ' => Some('n'),
            'ç' => Some('c'),
            c if c.is_ascii_alphanumeric() => Some(c),
            _ => None,
        };
        if let Some(c) = mapped {
            out.push(c);
            last_sep = false;
        } else if !last_sep {
            out.push(sep);
            last_sep = true;
        }
    }
    let trimmed = out.trim_end_matches(sep).to_string();
    if trimmed.is_empty() {
        "sin_titulo".replace('_', &sep.to_string())
    } else {
        trimmed
    }
}

/// Normalizes a relative path to POSIX `/` separators (RNF-05).
pub fn to_posix_rel(base: &Path, path: &Path) -> Result<String, IoError> {
    let rel = path
        .strip_prefix(base)
        .map_err(|_| IoError::InvalidPath(path.display().to_string()))?;
    let parts: Vec<String> = rel
        .components()
        .filter_map(|c| match c {
            Component::Normal(s) => Some(s.to_string_lossy().to_string()),
            _ => None,
        })
        .collect();
    Ok(parts.join("/"))
}

/// Validates and resolves a user/metadata-supplied relative POSIX path inside `workspace_root` (RNF-04).
pub fn resolve_within_workspace(workspace_root: &Path, rel_path: &str) -> Result<PathBuf, IoError> {
    let cleaned = rel_path.trim().replace('\\', "/");
    if cleaned.is_empty() {
        return Err(IoError::InvalidPath("ruta vacía".to_string()));
    }
    let candidate = Path::new(&cleaned);
    if candidate.is_absolute() || cleaned.starts_with('/') {
        return Err(IoError::InvalidPath(format!(
            "no se permiten rutas absolutas: {rel_path}"
        )));
    }
    for comp in candidate.components() {
        match comp {
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(IoError::InvalidPath(format!(
                    "ruta no permitida fuera del proyecto: {rel_path}"
                )));
            }
            _ => {}
        }
    }

    let root_canon = workspace_root
        .canonicalize()
        .map_err(|_| IoError::InvalidPath("raíz de workspace inaccesible".to_string()))?;
    let joined = root_canon.join(candidate);

    if joined.exists() {
        let resolved = joined.canonicalize()?;
        if !resolved.starts_with(&root_canon) {
            return Err(IoError::InvalidPath(format!(
                "enlace simbólico o ruta escapa del workspace: {rel_path}"
            )));
        }
        return Ok(resolved);
    }

    // Walk up to the nearest existing ancestor to guard symlinks for non-existent paths.
    let mut probe = joined.as_path();
    let mut suffix = Vec::new();
    while !probe.exists() {
        if let Some(name) = probe.file_name() {
            suffix.push(name.to_os_string());
        }
        match probe.parent() {
            Some(p) => probe = p,
            None => {
                return Err(IoError::InvalidPath(format!(
                    "ancestro inválido: {rel_path}"
                )));
            }
        }
    }
    let mut resolved = probe.canonicalize()?;
    for name in suffix.into_iter().rev() {
        resolved.push(name);
    }
    if !resolved.starts_with(&root_canon) {
        return Err(IoError::InvalidPath(format!(
            "la ruta destino escapa del workspace: {rel_path}"
        )));
    }
    Ok(resolved)
}

fn wikilink_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\[\[([^\]|]+)(?:\|[^\]]*)?\]\]").expect("valid wikilink regex"))
}

fn comment_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"^-\s+\*\*([^*]+)\*\*\s*\|\s*\*\*([^*]+)\*\*:\s*(.*)$")
            .expect("valid comment regex")
    })
}

/// Extracts unique `[[doc_id]]` targets in order of appearance.
pub fn extract_wikilinks(markdown: &str) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut links = Vec::new();
    for cap in wikilink_regex().captures_iter(markdown) {
        let target = cap[1].trim();
        if !target.is_empty() && seen.insert(target.to_string()) {
            links.push(target.to_string());
        }
    }
    links
}

/// Splits optional YAML frontmatter (`--- ... ---`) from the Markdown body.
pub fn split_frontmatter(raw: &str) -> (Option<String>, String) {
    let normalized = normalize_lf(raw);
    let trimmed_start = normalized.strip_prefix('\u{feff}').unwrap_or(&normalized);
    if !trimmed_start.starts_with("---\n") {
        return (None, trimmed_start.to_string());
    }
    let after_open = &trimmed_start[4..];
    if let Some(rest) = after_open.strip_prefix("---\n") {
        return (Some(String::new()), rest.to_string());
    }
    if let Some(pos) = after_open.find("\n---\n") {
        let yaml = after_open[..pos].to_string();
        let body = after_open[pos + 5..].to_string();
        return (Some(yaml), body);
    }
    if after_open.ends_with("\n---") {
        let pos = after_open.len() - 4;
        return (Some(after_open[..pos].to_string()), String::new());
    }
    (None, trimmed_start.to_string())
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct DocFrontmatter {
    #[serde(default)]
    title: Option<String>,
    #[serde(default = "default_doc_status")]
    status: String,
    #[serde(default)]
    milestone: String,
    #[serde(default = "default_priority")]
    priority: String,
    #[serde(default)]
    linked_assets: Vec<String>,
}

fn default_doc_status() -> String {
    "Borrador".to_string()
}

fn default_priority() -> String {
    "Media".to_string()
}

pub fn parse_doc_markdown(
    id: &str,
    rel_path: &str,
    folder: &str,
    raw: &str,
    updated_at: &str,
) -> DocFile {
    let (fm_opt, body) = split_frontmatter(raw);
    let mut title = id.replace(['_', '-'], " ");
    if let Some(first_heading) = body
        .lines()
        .find_map(|l| l.trim_start().strip_prefix("# ").map(|t| t.trim().to_string()))
    {
        if !first_heading.is_empty() {
            title = first_heading;
        }
    }
    let mut status = default_doc_status();
    let mut milestone = String::new();
    let mut priority = default_priority();
    let mut linked_assets = Vec::new();
    let mut yaml_warning = None;
    let mut content = body.trim_start_matches('\n').to_string();

    if let Some(yaml_str) = fm_opt {
        if !yaml_str.trim().is_empty() {
            match serde_yaml::from_str::<DocFrontmatter>(&yaml_str) {
                Ok(fm) => {
                    if let Some(t) = fm.title.filter(|s| !s.trim().is_empty()) {
                        title = t;
                    }
                    if !fm.status.trim().is_empty() {
                        status = fm.status;
                    }
                    milestone = fm.milestone;
                    if !fm.priority.trim().is_empty() {
                        priority = fm.priority;
                    }
                    linked_assets = fm
                        .linked_assets
                        .into_iter()
                        .map(|a| a.replace('\\', "/"))
                        .collect();
                }
                Err(err) => {
                    yaml_warning = Some(format!(
                        "Frontmatter YAML inválido (modo recuperación): {err}"
                    ));
                    // Preserve raw file content so the user never loses text.
                    content = normalize_lf(raw);
                }
            }
        }
    }

    let wikilinks = extract_wikilinks(&content);

    DocFile {
        id: id.to_string(),
        rel_path: rel_path.to_string(),
        folder: folder.to_string(),
        title,
        status,
        milestone,
        priority,
        linked_assets,
        wikilinks,
        backlinks: Vec::new(),
        updated_at: updated_at.to_string(),
        yaml_warning,
        content,
    }
}

pub fn serialize_doc_markdown(doc: &DocFile) -> Result<String, IoError> {
    let fm = DocFrontmatter {
        title: Some(doc.title.clone()),
        status: doc.status.clone(),
        milestone: doc.milestone.clone(),
        priority: doc.priority.clone(),
        linked_assets: doc
            .linked_assets
            .iter()
            .map(|a| a.replace('\\', "/"))
            .collect(),
    };
    let yaml = serde_yaml::to_string(&fm)?;
    let yaml_trimmed = yaml.strip_prefix("---\n").unwrap_or(&yaml).trim_end();
    let body = normalize_lf(&doc.content);
    let body_trimmed = body.trim_start_matches('\n');
    let mut out = format!("---\n{yaml_trimmed}\n---\n\n{body_trimmed}");
    if !out.ends_with('\n') {
        out.push('\n');
    }
    Ok(out)
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct TaskFrontmatter {
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default = "default_task_column")]
    column: String,
    #[serde(default = "default_priority")]
    priority: String,
    #[serde(default)]
    milestone: String,
    #[serde(default)]
    doc_ref: Option<String>,
    #[serde(default)]
    focus_today: bool,
    #[serde(default)]
    done: bool,
    #[serde(default)]
    linked_assets: Vec<String>,
    #[serde(default)]
    created_at: Option<String>,
}

fn default_task_column() -> String {
    "Idea".to_string()
}

pub fn parse_task_markdown(rel_path: &str, raw: &str) -> TaskItem {
    let fallback_id = Path::new(rel_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .map(|stem| {
            let parts: Vec<&str> = stem.split('-').collect();
            if parts.len() >= 2 && parts[0].eq_ignore_ascii_case("AT") {
                format!("{}-{}", parts[0].to_uppercase(), parts[1])
            } else {
                stem.to_string()
            }
        })
        .unwrap_or_else(|| "AT-0".to_string());

    let (fm_opt, body_full) = split_frontmatter(raw);
    let (spec_raw, comments) = split_task_comments(&body_full);

    let mut id = fallback_id;
    let mut title = id.clone();
    let mut column = default_task_column();
    let mut priority = default_priority();
    let mut milestone = String::new();
    let mut doc_ref = None;
    let mut focus_today = false;
    let mut done = false;
    let mut linked_assets = Vec::new();
    let mut created_at = Utc::now().to_rfc3339();
    let mut yaml_warning = None;
    let mut spec = spec_raw.trim().to_string();

    if let Some(yaml_str) = fm_opt {
        if !yaml_str.trim().is_empty() {
            match serde_yaml::from_str::<TaskFrontmatter>(&yaml_str) {
                Ok(fm) => {
                    if let Some(fid) = fm.id.filter(|s| !s.trim().is_empty()) {
                        id = fid;
                    }
                    if let Some(ft) = fm.title.filter(|s| !s.trim().is_empty()) {
                        title = ft;
                    }
                    if !fm.column.trim().is_empty() {
                        column = fm.column;
                    }
                    if !fm.priority.trim().is_empty() {
                        priority = fm.priority;
                    }
                    milestone = fm.milestone;
                    doc_ref = fm.doc_ref.filter(|s| !s.trim().is_empty());
                    focus_today = fm.focus_today;
                    done = fm.done || column == "Hecho";
                    linked_assets = fm
                        .linked_assets
                        .into_iter()
                        .map(|a| a.replace('\\', "/"))
                        .collect();
                    if let Some(ts) = fm.created_at.filter(|s| !s.trim().is_empty()) {
                        created_at = ts;
                    }
                }
                Err(err) => {
                    yaml_warning = Some(format!(
                        "Frontmatter YAML inválido en tarea (modo recuperación): {err}"
                    ));
                    spec = normalize_lf(raw);
                }
            }
        }
    }

    TaskItem {
        id,
        rel_path: rel_path.to_string(),
        title,
        column,
        priority,
        milestone,
        doc_ref,
        focus_today,
        done,
        linked_assets,
        created_at,
        spec,
        comments,
        yaml_warning,
    }
}

fn split_task_comments(body: &str) -> (String, Vec<TaskComment>) {
    let normalized = normalize_lf(body);
    let Some(idx) = normalized.find(COMMENTS_MARKER) else {
        return (normalized, Vec::new());
    };
    let spec_part = normalized[..idx].to_string();
    let comments_part = &normalized[idx + COMMENTS_MARKER.len()..];
    let mut comments = Vec::new();
    for line in comments_part.lines() {
        let trimmed = line.trim();
        if let Some(cap) = comment_regex().captures(trimmed) {
            comments.push(TaskComment {
                timestamp: cap[1].trim().to_string(),
                author: cap[2].trim().to_string(),
                body: cap[3].trim().to_string(),
            });
        }
    }
    (spec_part, comments)
}

pub fn serialize_task_markdown(task: &TaskItem) -> Result<String, IoError> {
    let fm = TaskFrontmatter {
        id: Some(task.id.clone()),
        title: Some(task.title.clone()),
        column: task.column.clone(),
        priority: task.priority.clone(),
        milestone: task.milestone.clone(),
        doc_ref: task.doc_ref.clone().filter(|s| !s.trim().is_empty()),
        focus_today: task.focus_today,
        done: task.done || task.column == "Hecho",
        linked_assets: task
            .linked_assets
            .iter()
            .map(|a| a.replace('\\', "/"))
            .collect(),
        created_at: Some(task.created_at.clone()),
    };
    let yaml = serde_yaml::to_string(&fm)?;
    let yaml_trimmed = yaml.strip_prefix("---\n").unwrap_or(&yaml).trim_end();
    let spec = normalize_lf(&task.spec);
    let spec_trimmed = spec.trim();

    let mut out = format!("---\n{yaml_trimmed}\n---\n");
    if !spec_trimmed.is_empty() {
        out.push('\n');
        out.push_str(spec_trimmed);
        out.push('\n');
    }

    if !task.comments.is_empty() {
        out.push('\n');
        out.push_str(COMMENTS_MARKER);
        out.push('\n');
        for comment in &task.comments {
            let clean_body = normalize_lf(&comment.body).replace('\n', " ");
            out.push_str(&format!(
                "- **{}** | **{}**: {}\n",
                comment.timestamp.trim(),
                comment.author.trim(),
                clean_body.trim()
            ));
        }
    }
    Ok(out)
}

pub fn doc_template_content(template: &str, title: &str) -> String {
    match template {
        "level" => format!(
            "# {title}\n\n## Resumen del nivel\nDescribe la fantasía, el bioma y el objetivo principal.\n\n## Ritmo y encuentros\n- Introducción segura a la mecánica\n- Desafío intermedio\n- Clímax / jefe o recompensa\n\n## Checklist de producción\n- [ ] Blockout jugable\n- [ ] Iluminación base\n- [ ] Enemigos y checkpoints\n- [ ] Audio ambiente\n\n> Nota: Añadir arena de prueba antes de arte final.\n"
        ),
        "character" => format!(
            "# {title}\n\n## Rol y personalidad\nDefine la función narrativa y jugable del personaje.\n\n## Habilidades / comportamiento\n- Ataque o acción base:\n- Habilidad especial:\n- Debilidad / telegrafía:\n\n## Checklist de arte\n- [ ] Boceto / silueta\n- [ ] Sprite idle\n- [ ] Animaciones de movimiento y ataque\n"
        ),
        "mechanic" => format!(
            "# {title}\n\n## Objetivo de diseño\n¿Por qué esta mecánica hace el juego más divertido?\n\n## Reglas y parámetros\n- Entrada (input):\n- Ventana / duración:\n- Coste / enfriamiento:\n- Feedback (audio, partículas, hitstop):\n\n## Criterios de prueba\n- [ ] Se siente responsiva en el prototipo\n- [ ] Tiene respuesta visual clara\n\n> Nota: Validar timing con 3 pruebas de juego reales.\n"
        ),
        "note" => format!(
            "# {title}\n\nApunta ideas rápidas, referencias o decisiones de diseño.\n\n- \n"
        ),
        _ => format!("# {title}\n\n"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugify_handles_accents_and_symbols() {
        assert_eq!(slugify("Nivel 01: La Forja!", '_'), "nivel_01_la_forja");
        assert_eq!(slugify("Ventana de parry / 140ms", '-'), "ventana-de-parry-140ms");
        assert_eq!(slugify("!!!", '-'), "sin-titulo");
    }

    #[test]
    fn extract_wikilinks_deduplicates_and_strips_aliases() {
        let md = "Ver [[sistema_combate]] y [[nivel_01|Forja]], luego [[sistema_combate]] de nuevo.";
        assert_eq!(
            extract_wikilinks(md),
            vec!["sistema_combate".to_string(), "nivel_01".to_string()]
        );
    }

    #[test]
    fn parse_and_serialize_doc_roundtrip() {
        let raw = "---\ntitle: Sistema de combate\nstatus: En revisión\nmilestone: Vertical Slice\npriority: Alta\nlinked_assets:\n  - src/combat.gd\n---\n\n# Sistema de combate\n\nEnlaza a [[nivel_01_forja]].\n";
        let doc = parse_doc_markdown("sistema_combate", "sistema_combate.md", "", raw, "2026-12-20T10:00:00Z");
        assert!(doc.yaml_warning.is_none());
        assert_eq!(doc.title, "Sistema de combate");
        assert_eq!(doc.priority, "Alta");
        assert_eq!(doc.linked_assets, vec!["src/combat.gd"]);
        assert_eq!(doc.wikilinks, vec!["nivel_01_forja"]);

        let saved = serialize_doc_markdown(&doc).unwrap();
        let reparsed = parse_doc_markdown("sistema_combate", "sistema_combate.md", "", &saved, "2026-12-20T10:00:00Z");
        assert_eq!(reparsed.title, doc.title);
        assert_eq!(reparsed.status, doc.status);
        assert_eq!(reparsed.milestone, doc.milestone);
        assert_eq!(reparsed.wikilinks, doc.wikilinks);
    }

    #[test]
    fn corrupt_yaml_recovers_content_with_warning() {
        let raw = "---\ntitle: [unclosed\n---\n\nTexto importante que no debe perderse.\n";
        let doc = parse_doc_markdown("roto", "roto.md", "", raw, "2026-12-20T10:00:00Z");
        assert!(doc.yaml_warning.is_some());
        assert!(doc.content.contains("Texto importante que no debe perderse."));
    }

    #[test]
    fn task_roundtrip_with_comments_and_spec() {
        let raw = "---\nid: AT-12\ntitle: Implementar ventana de parry\ncolumn: Código\npriority: Alta\nmilestone: Vertical Slice\ndoc_ref: sistema_combate\nfocus_today: true\ndone: false\nlinked_assets:\n  - assets/scenes/combat_system.gd\ncreated_at: 2026-12-20T10:15:00Z\n---\n\nConfigurar temporizador de 140ms.\n\n<!-- atelyr:comments -->\n- **2026-12-22 10:30** | **Alex M.**: Subido a 140ms.\n- **2026-12-22 12:00** | **Alex M.**: Falta shader ámbar.\n";
        let task = parse_task_markdown("AT-12-ventana-parry.md", raw);
        assert_eq!(task.id, "AT-12");
        assert_eq!(task.column, "Código");
        assert!(task.focus_today);
        assert_eq!(task.comments.len(), 2);
        assert_eq!(task.comments[0].author, "Alex M.");
        assert_eq!(task.comments[1].body, "Falta shader ámbar.");

        let serialized = serialize_task_markdown(&task).unwrap();
        assert!(!serialized.contains("\r\n"));
        let reparsed = parse_task_markdown("AT-12-ventana-parry.md", &serialized);
        assert_eq!(reparsed.id, task.id);
        assert_eq!(reparsed.spec, task.spec);
        assert_eq!(reparsed.comments, task.comments);
    }

    #[test]
    fn resolve_within_workspace_blocks_traversal() {
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("assets").join("hero.png");
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(&file, b"png").unwrap();

        let ok = resolve_within_workspace(tmp.path(), "assets/hero.png").unwrap();
        assert!(ok.ends_with("hero.png"));

        assert!(resolve_within_workspace(tmp.path(), "../outside.txt").is_err());
        assert!(resolve_within_workspace(tmp.path(), "/etc/passwd").is_err());
        assert!(resolve_within_workspace(tmp.path(), "assets/../../etc/passwd").is_err());
    }
}
