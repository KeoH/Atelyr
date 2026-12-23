use crate::models::{CreateTaskPayload, TaskItem, UpdateTaskPayload, WorkspaceSnapshot};
use crate::services::indexer::{CONFIG_FILE, TASKS_DIR, atelyr_root, read_config, save_config};
use crate::services::markdown_io::{
    resolve_within_workspace, serialize_task_markdown, slugify, write_atomic,
};
use crate::state::AppState;
use chrono::Utc;
use std::fs;
use tauri::State;

#[tauri::command]
pub fn create_task(
    state: State<'_, AppState>,
    payload: CreateTaskPayload,
) -> Result<(TaskItem, WorkspaceSnapshot), String> {
    let root = state.active_root()?;
    let mut config = read_config(&root).map_err(|e| e.to_string())?;

    let num = config.next_task_id.max(1);
    config.next_task_id = num + 1;

    let id = format!("AT-{num}");
    let slug = slugify(&payload.title, '-');
    let rel_path = format!("{id}-{slug}.md");

    let column = payload
        .column
        .filter(|c| !c.trim().is_empty())
        .or_else(|| config.kanban_columns.first().cloned())
        .unwrap_or_else(|| "Idea".to_string());
    let milestone = payload
        .milestone
        .filter(|m| !m.trim().is_empty())
        .or_else(|| config.milestones.first().cloned())
        .unwrap_or_default();

    let task = TaskItem {
        id: id.clone(),
        rel_path: rel_path.clone(),
        title: if payload.title.trim().is_empty() {
            "Nueva tarea".to_string()
        } else {
            payload.title.trim().to_string()
        },
        done: column == "Hecho",
        column,
        priority: payload.priority.unwrap_or_else(|| "Media".to_string()),
        milestone,
        doc_ref: payload.doc_ref.filter(|s| !s.trim().is_empty()),
        focus_today: payload.focus_today.unwrap_or(false),
        linked_assets: payload
            .linked_assets
            .unwrap_or_default()
            .into_iter()
            .map(|a| a.replace('\\', "/"))
            .collect(),
        created_at: Utc::now().to_rfc3339(),
        spec: payload.spec.unwrap_or_default(),
        comments: Vec::new(),
        yaml_warning: None,
    };

    let task_path = resolve_within_workspace(&root, &format!(".atelyr/{TASKS_DIR}/{rel_path}"))
        .map_err(|e| e.to_string())?;
    let serialized = serialize_task_markdown(&task).map_err(|e| e.to_string())?;

    let config_path = atelyr_root(&root).join(CONFIG_FILE);
    state.self_writes.mark_written(&config_path);
    save_config(&root, &config).map_err(|e| e.to_string())?;

    state.self_writes.mark_written(&task_path);
    write_atomic(&task_path, &serialized).map_err(|e| e.to_string())?;

    state.reload_index()?;
    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    let idx = guard
        .index
        .as_ref()
        .ok_or_else(|| "Workspace cerrado.".to_string())?;
    let created = idx
        .tasks
        .iter()
        .find(|t| t.id == id)
        .cloned()
        .unwrap_or(task);
    Ok((created, idx.snapshot()))
}

#[tauri::command]
pub fn update_task(
    state: State<'_, AppState>,
    task_payload: UpdateTaskPayload,
) -> Result<(TaskItem, WorkspaceSnapshot), String> {
    let (root, existing) = {
        let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
        let idx = guard
            .index
            .as_ref()
            .ok_or_else(|| "No hay ningún workspace abierto.".to_string())?;
        let task = idx
            .tasks
            .iter()
            .find(|t| t.id == task_payload.id)
            .cloned()
            .ok_or_else(|| format!("Tarea no encontrada: {}", task_payload.id))?;
        (idx.workspace_root.clone(), task)
    };

    let updated = TaskItem {
        id: existing.id,
        rel_path: existing.rel_path.clone(),
        title: task_payload.title.trim().to_string(),
        column: task_payload.column.clone(),
        priority: task_payload.priority,
        milestone: task_payload.milestone,
        doc_ref: task_payload.doc_ref.filter(|s| !s.trim().is_empty()),
        focus_today: task_payload.focus_today,
        done: task_payload.done || task_payload.column == "Hecho",
        linked_assets: task_payload
            .linked_assets
            .into_iter()
            .map(|a| a.replace('\\', "/"))
            .collect(),
        created_at: existing.created_at,
        spec: task_payload.spec,
        comments: task_payload.comments,
        yaml_warning: None,
    };

    let task_path = resolve_within_workspace(&root, &format!(".atelyr/{TASKS_DIR}/{}", updated.rel_path))
        .map_err(|e| e.to_string())?;
    let serialized = serialize_task_markdown(&updated).map_err(|e| e.to_string())?;

    state.self_writes.mark_written(&task_path);
    write_atomic(&task_path, &serialized).map_err(|e| e.to_string())?;
    state.reload_index()?;

    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    let idx = guard
        .index
        .as_ref()
        .ok_or_else(|| "Workspace cerrado.".to_string())?;
    let saved = idx
        .tasks
        .iter()
        .find(|t| t.id == task_payload.id)
        .cloned()
        .unwrap_or(updated);
    Ok((saved, idx.snapshot()))
}

#[tauri::command]
pub fn move_task_column(
    state: State<'_, AppState>,
    task_id: String,
    column: String,
) -> Result<WorkspaceSnapshot, String> {
    let (root, mut task) = {
        let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
        let idx = guard
            .index
            .as_ref()
            .ok_or_else(|| "No hay ningún workspace abierto.".to_string())?;
        let task = idx
            .tasks
            .iter()
            .find(|t| t.id == task_id)
            .cloned()
            .ok_or_else(|| format!("Tarea no encontrada: {task_id}"))?;
        (idx.workspace_root.clone(), task)
    };

    task.done = column == "Hecho";
    task.column = column;
    let task_path = resolve_within_workspace(&root, &format!(".atelyr/{TASKS_DIR}/{}", task.rel_path))
        .map_err(|e| e.to_string())?;
    let serialized = serialize_task_markdown(&task).map_err(|e| e.to_string())?;

    state.self_writes.mark_written(&task_path);
    write_atomic(&task_path, &serialized).map_err(|e| e.to_string())?;
    state.reload_index()?;

    let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
    guard
        .index
        .as_ref()
        .map(|idx| idx.snapshot())
        .ok_or_else(|| "Workspace cerrado.".to_string())
}

#[tauri::command]
pub fn delete_task(
    state: State<'_, AppState>,
    task_id: String,
) -> Result<WorkspaceSnapshot, String> {
    let (root, rel_path) = {
        let guard = state.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
        let idx = guard
            .index
            .as_ref()
            .ok_or_else(|| "No hay ningún workspace abierto.".to_string())?;
        let task = idx
            .tasks
            .iter()
            .find(|t| t.id == task_id)
            .ok_or_else(|| format!("Tarea no encontrada: {task_id}"))?;
        (idx.workspace_root.clone(), task.rel_path.clone())
    };
    let abs = resolve_within_workspace(&root, &format!(".atelyr/{TASKS_DIR}/{rel_path}"))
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
