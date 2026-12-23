use crate::models::{CreateDocPayload, DocFile, SaveDocPayload, WorkspaceSnapshot};
use crate::services::indexer::{DOCS_DIR, atelyr_root};
use crate::services::markdown_io::{
    doc_template_content, extract_wikilinks, resolve_within_workspace, serialize_doc_markdown,
    slugify, to_posix_rel, write_atomic,
};
use crate::state::AppState;
use chrono::Utc;
use std::fs;
use tauri::State;

#[tauri::command]
pub fn read_doc(state: State<'_, AppState>, doc_id: String) -> Result<DocFile, String> {
    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    let idx = guard
        .index
        .as_ref()
        .ok_or_else(|| "No hay ningún workspace abierto.".to_string())?;
    idx.docs
        .iter()
        .find(|d| d.id == doc_id)
        .cloned()
        .ok_or_else(|| format!("Documento no encontrado: {doc_id}"))
}

#[tauri::command]
pub fn save_doc(
    state: State<'_, AppState>,
    doc_payload: SaveDocPayload,
) -> Result<(DocFile, WorkspaceSnapshot), String> {
    let (root, existing) = {
        let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
        let idx = guard
            .index
            .as_ref()
            .ok_or_else(|| "No hay ningún workspace abierto.".to_string())?;
        let doc = idx
            .docs
            .iter()
            .find(|d| d.id == doc_payload.id)
            .cloned()
            .ok_or_else(|| format!("Documento no encontrado: {}", doc_payload.id))?;
        (idx.workspace_root.clone(), doc)
    };

    let updated = DocFile {
        id: existing.id,
        rel_path: existing.rel_path.clone(),
        folder: existing.folder,
        title: doc_payload.title.trim().to_string(),
        status: doc_payload.status,
        milestone: doc_payload.milestone,
        priority: doc_payload.priority,
        linked_assets: doc_payload
            .linked_assets
            .into_iter()
            .map(|a| a.replace('\\', "/"))
            .collect(),
        wikilinks: extract_wikilinks(&doc_payload.content),
        backlinks: Vec::new(),
        updated_at: Utc::now().to_rfc3339(),
        yaml_warning: None,
        content: doc_payload.content,
    };

    let serialized = serialize_doc_markdown(&updated).map_err(|e| e.to_string())?;
    let docs_rel = format!(".atelyr/{DOCS_DIR}/{}", updated.rel_path);
    let abs_path = resolve_within_workspace(&root, &docs_rel).map_err(|e| e.to_string())?;

    state.self_writes.mark_written(&abs_path);
    write_atomic(&abs_path, &serialized).map_err(|e| e.to_string())?;
    state.reload_index()?;

    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    let idx = guard
        .index
        .as_ref()
        .ok_or_else(|| "Workspace cerrado.".to_string())?;
    let saved_doc = idx
        .docs
        .iter()
        .find(|d| d.id == doc_payload.id)
        .cloned()
        .unwrap_or(updated);
    Ok((saved_doc, idx.snapshot()))
}

#[tauri::command]
pub fn create_doc(
    state: State<'_, AppState>,
    payload: CreateDocPayload,
) -> Result<(DocFile, WorkspaceSnapshot), String> {
    let (root, default_milestone) = {
        let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
        let idx = guard
            .index
            .as_ref()
            .ok_or_else(|| "No hay ningún workspace abierto.".to_string())?;
        (
            idx.workspace_root.clone(),
            idx.config.milestones.first().cloned().unwrap_or_default(),
        )
    };

    let base_slug = slugify(&payload.title, '_');
    let clean_folder = payload
        .folder
        .trim()
        .replace('\\', "/")
        .trim_matches('/')
        .split('/')
        .filter(|s| !s.is_empty())
        .map(|s| slugify(s, '_'))
        .collect::<Vec<_>>()
        .join("/");

    let docs_dir = atelyr_root(&root).join(DOCS_DIR);
    let target_dir = if clean_folder.is_empty() {
        docs_dir.clone()
    } else {
        resolve_within_workspace(&root, &format!(".atelyr/{DOCS_DIR}/{clean_folder}"))
            .map_err(|e| e.to_string())?
    };
    fs::create_dir_all(&target_dir).map_err(|e| e.to_string())?;

    // Guarantee unique filename/id inside docs/.
    let mut id = base_slug.clone();
    let mut counter = 2u32;
    let mut abs_path = target_dir.join(format!("{id}.md"));
    while abs_path.exists() {
        id = format!("{base_slug}_{counter}");
        abs_path = target_dir.join(format!("{id}.md"));
        counter += 1;
    }

    let rel_path = to_posix_rel(&docs_dir, &abs_path).map_err(|e| e.to_string())?;
    let title = if payload.title.trim().is_empty() {
        "Nuevo documento".to_string()
    } else {
        payload.title.trim().to_string()
    };

    let doc = DocFile {
        id: id.clone(),
        rel_path,
        folder: clean_folder,
        title: title.clone(),
        status: "Borrador".to_string(),
        milestone: default_milestone,
        priority: "Media".to_string(),
        linked_assets: Vec::new(),
        wikilinks: Vec::new(),
        backlinks: Vec::new(),
        updated_at: Utc::now().to_rfc3339(),
        yaml_warning: None,
        content: doc_template_content(&payload.template, &title),
    };

    let serialized = serialize_doc_markdown(&doc).map_err(|e| e.to_string())?;
    state.self_writes.mark_written(&abs_path);
    write_atomic(&abs_path, &serialized).map_err(|e| e.to_string())?;
    state.reload_index()?;

    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    let idx = guard
        .index
        .as_ref()
        .ok_or_else(|| "Workspace cerrado.".to_string())?;
    let created = idx
        .docs
        .iter()
        .find(|d| d.id == id)
        .cloned()
        .unwrap_or(doc);
    Ok((created, idx.snapshot()))
}

#[tauri::command]
pub fn create_doc_folder(
    state: State<'_, AppState>,
    folder_path: String,
) -> Result<WorkspaceSnapshot, String> {
    let root = state.active_root()?;
    let clean = folder_path
        .trim()
        .replace('\\', "/")
        .trim_matches('/')
        .split('/')
        .filter(|s| !s.is_empty())
        .map(|s| slugify(s, '_'))
        .collect::<Vec<_>>()
        .join("/");
    if clean.is_empty() {
        return Err("Nombre de carpeta inválido.".to_string());
    }
    let abs = resolve_within_workspace(&root, &format!(".atelyr/{DOCS_DIR}/{clean}"))
        .map_err(|e| e.to_string())?;
    fs::create_dir_all(&abs).map_err(|e| e.to_string())?;
    state.reload_index()?;
    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    guard
        .index
        .as_ref()
        .map(|idx| idx.snapshot())
        .ok_or_else(|| "Workspace cerrado.".to_string())
}

#[tauri::command]
pub fn delete_doc(
    state: State<'_, AppState>,
    doc_id: String,
) -> Result<WorkspaceSnapshot, String> {
    let (root, rel_path) = {
        let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
        let idx = guard
            .index
            .as_ref()
            .ok_or_else(|| "No hay ningún workspace abierto.".to_string())?;
        let doc = idx
            .docs
            .iter()
            .find(|d| d.id == doc_id)
            .ok_or_else(|| format!("Documento no encontrado: {doc_id}"))?;
        (idx.workspace_root.clone(), doc.rel_path.clone())
    };
    let abs = resolve_within_workspace(&root, &format!(".atelyr/{DOCS_DIR}/{rel_path}"))
        .map_err(|e| e.to_string())?;
    state.self_writes.mark_written(&abs);
    if abs.exists() {
        fs::remove_file(&abs).map_err(|e| e.to_string())?;
    }
    state.reload_index()?;
    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    guard
        .index
        .as_ref()
        .map(|idx| idx.snapshot())
        .ok_or_else(|| "Workspace cerrado.".to_string())
}
