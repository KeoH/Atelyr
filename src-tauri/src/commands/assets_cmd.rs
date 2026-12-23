use crate::models::{AssetEntry, AssetMetaRecord, AssetStatus, WorkspaceSnapshot};
use crate::services::indexer::{ASSETS_META_FILE, atelyr_root, read_assets_meta, save_assets_meta};
use crate::services::markdown_io::{resolve_within_workspace, to_posix_rel};
use crate::state::AppState;
use std::path::Path;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
pub fn scan_project_assets(state: State<'_, AppState>) -> Result<Vec<AssetEntry>, String> {
    state.reload_index()?;
    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    guard
        .index
        .as_ref()
        .map(|idx| idx.assets.clone())
        .ok_or_else(|| "No hay ningún workspace abierto.".to_string())
}

#[tauri::command]
pub fn toggle_asset_status(
    state: State<'_, AppState>,
    rel_path: String,
    status: AssetStatus,
) -> Result<WorkspaceSnapshot, String> {
    let root = state.active_root()?;
    let _validated = resolve_within_workspace(&root, &rel_path).map_err(|e| e.to_string())?;
    let norm = rel_path.replace('\\', "/");

    let mut meta = read_assets_meta(&root);
    meta.assets.insert(norm, AssetMetaRecord { status });

    let meta_path = atelyr_root(&root).join(ASSETS_META_FILE);
    state.self_writes.mark_written(&meta_path);
    save_assets_meta(&root, &meta).map_err(|e| e.to_string())?;
    state.reload_index()?;

    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    guard
        .index
        .as_ref()
        .map(|idx| idx.snapshot())
        .ok_or_else(|| "Workspace cerrado.".to_string())
}

#[tauri::command]
pub fn register_project_asset(
    state: State<'_, AppState>,
    abs_path: String,
) -> Result<(String, WorkspaceSnapshot), String> {
    let root = state.active_root()?;
    let root_canon = root.canonicalize().unwrap_or_else(|_| root.clone());
    let file_canon = Path::new(&abs_path)
        .canonicalize()
        .map_err(|_| "El archivo seleccionado no existe o no es accesible.".to_string())?;
    if !file_canon.starts_with(&root_canon) {
        return Err("Solo puedes vincular archivos que estén dentro de la carpeta del proyecto.".to_string());
    }
    let rel = to_posix_rel(&root_canon, &file_canon).map_err(|e| e.to_string())?;

    let mut meta = read_assets_meta(&root);
    meta.assets.entry(rel.clone()).or_default();

    let meta_path = atelyr_root(&root).join(ASSETS_META_FILE);
    state.self_writes.mark_written(&meta_path);
    save_assets_meta(&root, &meta).map_err(|e| e.to_string())?;
    state.reload_index()?;

    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    let snap = guard
        .index
        .as_ref()
        .map(|idx| idx.snapshot())
        .ok_or_else(|| "Workspace cerrado.".to_string())?;
    Ok((rel, snap))
}

#[tauri::command]
pub fn open_project_file(
    app: AppHandle,
    state: State<'_, AppState>,
    rel_path: String,
) -> Result<(), String> {
    let root = state.active_root()?;
    let abs = resolve_within_workspace(&root, &rel_path).map_err(|e| e.to_string())?;
    if !abs.exists() {
        return Err(format!("El archivo no existe en disco: {rel_path}"));
    }
    app.opener()
        .open_path(abs.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("No se pudo abrir el archivo: {e}"))
}

#[tauri::command]
pub fn reveal_project_file(
    app: AppHandle,
    state: State<'_, AppState>,
    rel_path: String,
) -> Result<(), String> {
    let root = state.active_root()?;
    let abs = resolve_within_workspace(&root, &rel_path).map_err(|e| e.to_string())?;
    if !abs.exists() {
        return Err(format!("El archivo no existe en disco: {rel_path}"));
    }
    app.opener()
        .reveal_item_in_dir(abs)
        .map_err(|e| format!("No se pudo revelar en el explorador: {e}"))
}
