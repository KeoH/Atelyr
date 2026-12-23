use crate::models::{
    PreferencesFile, WorkspaceConfig, WorkspaceInspectResult, WorkspaceSnapshot,
};
use crate::services::indexer::{
    CONFIG_FILE, atelyr_root, initialize_workspace, inspect_workspace_dir, load_workspace_index,
    read_preferences, record_recent_workspace, save_config,
};
use crate::services::watcher::start_watcher;
use crate::state::AppState;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

fn preferences_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("No se pudo resolver app_data_dir: {e}"))?;
    Ok(dir.join("preferences.json"))
}

#[tauri::command]
pub fn get_recent_workspaces(app: AppHandle) -> Result<PreferencesFile, String> {
    let prefs_path = preferences_path(&app)?;
    Ok(read_preferences(&prefs_path))
}

#[tauri::command]
pub fn inspect_workspace(path: String) -> WorkspaceInspectResult {
    inspect_workspace_dir(Path::new(&path))
}

#[tauri::command]
pub fn open_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
    initialize: Option<bool>,
    project_name: Option<String>,
) -> Result<WorkspaceSnapshot, String> {
    let root = PathBuf::from(&path);
    if !root.is_dir() {
        return Err(format!("La carpeta no existe o no es válida: {path}"));
    }

    let info = inspect_workspace_dir(&root);
    if !info.has_atelyr {
        if initialize.unwrap_or(false) {
            let name = project_name
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(info.project_name_suggestion);
            initialize_workspace(&root, &name).map_err(|e| e.to_string())?;
        } else {
            return Err("La carpeta seleccionada no contiene .atelyr/ todavía.".to_string());
        }
    }

    let canon_root = root.canonicalize().unwrap_or(root);
    let index = load_workspace_index(&canon_root).map_err(|e| e.to_string())?;
    let snapshot = index.snapshot();

    let watcher = start_watcher(app.clone(), canon_root.clone(), state.self_writes.clone()).ok();

    {
        let mut guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
        guard.index = Some(index);
        guard.watcher = watcher;
    }

    if let Ok(prefs_path) = preferences_path(&app) {
        record_recent_workspace(&prefs_path, &canon_root);
    }

    Ok(snapshot)
}

#[tauri::command]
pub fn get_workspace_snapshot(state: State<'_, AppState>) -> Result<WorkspaceSnapshot, String> {
    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    guard
        .index
        .as_ref()
        .map(|idx| idx.snapshot())
        .ok_or_else(|| "No hay ningún workspace abierto.".to_string())
}

#[tauri::command]
pub fn update_workspace_config(
    state: State<'_, AppState>,
    config: WorkspaceConfig,
) -> Result<WorkspaceSnapshot, String> {
    let root = state.active_root()?;
    let config_path = atelyr_root(&root).join(CONFIG_FILE);
    state.self_writes.mark_written(&config_path);
    save_config(&root, &config).map_err(|e| e.to_string())?;
    state.reload_index()?;
    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    guard
        .index
        .as_ref()
        .map(|idx| idx.snapshot())
        .ok_or_else(|| "Workspace cerrado inesperadamente.".to_string())
}
