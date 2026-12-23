use serde::{Deserialize, Serialize};
use std::collections::HashMap;

pub fn default_kanban_columns() -> Vec<String> {
    vec![
        "Idea".to_string(),
        "Diseño / Arte".to_string(),
        "Código".to_string(),
        "Pulido / Test".to_string(),
        "Hecho".to_string(),
    ]
}

pub fn default_milestones() -> Vec<String> {
    vec![
        "Prototipo Jugable".to_string(),
        "Vertical Slice".to_string(),
        "Nivel 1 Completo".to_string(),
    ]
}

pub fn default_asset_dirs() -> Vec<String> {
    vec![
        "assets".to_string(),
        "src".to_string(),
        "scenes".to_string(),
        "audio".to_string(),
        "sprites".to_string(),
    ]
}

fn default_next_task_id() -> u32 {
    1
}

fn default_author() -> String {
    "Dev".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WorkspaceConfig {
    pub project_name: String,
    #[serde(default = "default_kanban_columns")]
    pub kanban_columns: Vec<String>,
    #[serde(default = "default_milestones")]
    pub milestones: Vec<String>,
    #[serde(default = "default_next_task_id")]
    pub next_task_id: u32,
    #[serde(default = "default_asset_dirs")]
    pub asset_dirs: Vec<String>,
    #[serde(default = "default_author")]
    pub default_author: String,
}

impl WorkspaceConfig {
    pub fn new(project_name: impl Into<String>) -> Self {
        Self {
            project_name: project_name.into(),
            kanban_columns: default_kanban_columns(),
            milestones: default_milestones(),
            next_task_id: 1,
            asset_dirs: default_asset_dirs(),
            default_author: default_author(),
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
pub enum AssetStatus {
    #[default]
    Placeholder,
    Final,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AssetMetaRecord {
    #[serde(default)]
    pub status: AssetStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AssetsMetaFile {
    #[serde(default)]
    pub assets: HashMap<String, AssetMetaRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BacklinkRef {
    pub doc_id: String,
    pub doc_title: String,
    pub rel_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DocSummary {
    pub id: String,
    pub rel_path: String,
    pub folder: String,
    pub title: String,
    pub status: String,
    pub milestone: String,
    pub priority: String,
    pub linked_assets: Vec<String>,
    pub wikilinks: Vec<String>,
    pub backlinks: Vec<BacklinkRef>,
    pub updated_at: String,
    pub yaml_warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DocFile {
    pub id: String,
    pub rel_path: String,
    pub folder: String,
    pub title: String,
    pub status: String,
    pub milestone: String,
    pub priority: String,
    pub linked_assets: Vec<String>,
    pub wikilinks: Vec<String>,
    pub backlinks: Vec<BacklinkRef>,
    pub updated_at: String,
    pub yaml_warning: Option<String>,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TaskComment {
    pub timestamp: String,
    pub author: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TaskItem {
    pub id: String,
    pub rel_path: String,
    pub title: String,
    pub column: String,
    pub priority: String,
    pub milestone: String,
    pub doc_ref: Option<String>,
    pub focus_today: bool,
    pub done: bool,
    pub linked_assets: Vec<String>,
    pub created_at: String,
    pub spec: String,
    pub comments: Vec<TaskComment>,
    pub yaml_warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AssetEntry {
    pub rel_path: String,
    pub name: String,
    pub extension: String,
    pub category: String,
    pub status: AssetStatus,
    pub size_bytes: u64,
    pub linked_docs: Vec<String>,
    pub linked_tasks: Vec<String>,
    pub exists: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WorkspaceInspectResult {
    pub path: String,
    pub exists: bool,
    pub has_atelyr: bool,
    pub project_name_suggestion: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WorkspaceSnapshot {
    pub workspace_root: String,
    pub config: WorkspaceConfig,
    pub docs: Vec<DocSummary>,
    pub folders: Vec<String>,
    pub tasks: Vec<TaskItem>,
    pub assets: Vec<AssetEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FsChangedPayload {
    pub kind: String,
    pub id: Option<String>,
    pub rel_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PreferencesFile {
    #[serde(default)]
    pub last_workspace: Option<String>,
    #[serde(default)]
    pub recent_workspaces: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveDocPayload {
    pub id: String,
    pub title: String,
    pub status: String,
    pub milestone: String,
    pub priority: String,
    pub linked_assets: Vec<String>,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateDocPayload {
    pub folder: String,
    pub title: String,
    pub template: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateTaskPayload {
    pub title: String,
    pub column: Option<String>,
    pub priority: Option<String>,
    pub milestone: Option<String>,
    pub doc_ref: Option<String>,
    pub focus_today: Option<bool>,
    pub spec: Option<String>,
    pub linked_assets: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateTaskPayload {
    pub id: String,
    pub title: String,
    pub column: String,
    pub priority: String,
    pub milestone: String,
    pub doc_ref: Option<String>,
    pub focus_today: bool,
    pub done: bool,
    pub linked_assets: Vec<String>,
    pub spec: String,
    pub comments: Vec<TaskComment>,
}
