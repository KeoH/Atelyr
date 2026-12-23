use crate::services::indexer::{WorkspaceIndex, load_workspace_index};
use crate::services::watcher::{SelfWriteTracker, WorkspaceWatcher};
use std::path::PathBuf;
use std::sync::Mutex;

pub struct WorkspaceRuntime {
    pub index: Option<WorkspaceIndex>,
    pub watcher: Option<WorkspaceWatcher>,
}

pub struct AppState {
    pub runtime: Mutex<WorkspaceRuntime>,
    pub self_writes: SelfWriteTracker,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            runtime: Mutex::new(WorkspaceRuntime {
                index: None,
                watcher: None,
            }),
            self_writes: SelfWriteTracker::default(),
        }
    }
}

impl AppState {
    pub fn active_root(&self) -> Result<PathBuf, String> {
        let guard = self.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
        guard
            .index
            .as_ref()
            .map(|idx| idx.workspace_root.clone())
            .ok_or_else(|| "No hay ningún workspace abierto.".to_string())
    }

    pub fn reload_index(&self) -> Result<(), String> {
        let root = self.active_root()?;
        let fresh = load_workspace_index(&root).map_err(|e| e.to_string())?;
        let mut guard = self.runtime.lock().map_err(|_| "Estado bloqueado".to_string())?;
        if guard
            .index
            .as_ref()
            .is_some_and(|cur| cur.workspace_root == root)
        {
            guard.index = Some(fresh);
        }
        Ok(())
    }
}
