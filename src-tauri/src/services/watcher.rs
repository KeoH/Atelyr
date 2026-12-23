use crate::models::FsChangedPayload;
use crate::services::indexer::{ASSETS_META_FILE, CACHE_DIR, CONFIG_FILE, DOCS_DIR, TASKS_DIR, atelyr_root};
use crate::services::markdown_io::to_posix_rel;
use crate::state::AppState;
use notify::RecursiveMode;
use notify_debouncer_mini::{DebouncedEvent, Debouncer, new_debouncer};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const SELF_WRITE_SUPPRESS_MS: u64 = 600;

/// Tracks paths recently written by Atelyr so the file watcher suppresses self-generated events.
#[derive(Clone, Default)]
pub struct SelfWriteTracker {
    entries: Arc<Mutex<HashMap<PathBuf, Instant>>>,
}

impl SelfWriteTracker {
    pub fn mark_written(&self, path: &Path) {
        let key = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
        if let Ok(mut map) = self.entries.lock() {
            let now = Instant::now();
            map.retain(|_, ts| now.duration_since(*ts) < Duration::from_millis(SELF_WRITE_SUPPRESS_MS * 2));
            map.insert(key, now);
        }
    }

    pub fn should_ignore(&self, path: &Path) -> bool {
        let key = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
        if let Ok(mut map) = self.entries.lock() {
            if let Some(ts) = map.get(&key).copied() {
                if ts.elapsed() < Duration::from_millis(SELF_WRITE_SUPPRESS_MS) {
                    return true;
                }
                map.remove(&key);
            }
        }
        false
    }
}

pub struct WorkspaceWatcher {
    _debouncer: Debouncer<notify::RecommendedWatcher>,
}

fn classify_change(atelyr_dir: &Path, path: &Path) -> Option<FsChangedPayload> {
    let rel = to_posix_rel(atelyr_dir, path).ok()?;
    if rel.is_empty()
        || rel.starts_with(&format!("{CACHE_DIR}/"))
        || rel == CACHE_DIR
        || rel.contains(".atelyr-tmp-")
    {
        return None;
    }

    if rel == CONFIG_FILE {
        return Some(FsChangedPayload {
            kind: "config".to_string(),
            id: None,
            rel_path: rel,
        });
    }
    if rel == ASSETS_META_FILE {
        return Some(FsChangedPayload {
            kind: "assets".to_string(),
            id: None,
            rel_path: rel,
        });
    }
    if let Some(doc_rel) = rel.strip_prefix(&format!("{DOCS_DIR}/")) {
        let id = Path::new(doc_rel)
            .file_stem()
            .and_then(|s| s.to_str())
            .map(|s| s.to_string());
        return Some(FsChangedPayload {
            kind: "doc".to_string(),
            id,
            rel_path: doc_rel.to_string(),
        });
    }
    if let Some(task_rel) = rel.strip_prefix(&format!("{TASKS_DIR}/")) {
        let id = Path::new(task_rel).file_stem().and_then(|s| s.to_str()).map(|stem| {
            let parts: Vec<&str> = stem.split('-').collect();
            if parts.len() >= 2 && parts[0].eq_ignore_ascii_case("AT") {
                format!("{}-{}", parts[0].to_uppercase(), parts[1])
            } else {
                stem.to_string()
            }
        });
        return Some(FsChangedPayload {
            kind: "task".to_string(),
            id,
            rel_path: task_rel.to_string(),
        });
    }
    None
}

pub fn start_watcher(
    app: AppHandle,
    workspace_root: PathBuf,
    tracker: SelfWriteTracker,
) -> Result<WorkspaceWatcher, String> {
    let watch_dir = atelyr_root(&workspace_root);
    let watch_dir_cb = watch_dir.clone();

    let mut debouncer = new_debouncer(
        Duration::from_millis(300),
        move |res: Result<Vec<DebouncedEvent>, notify::Error>| {
            let Ok(events) = res else {
                return;
            };
            let mut payloads = Vec::new();
            for event in events {
                if tracker.should_ignore(&event.path) {
                    continue;
                }
                if let Some(payload) = classify_change(&watch_dir_cb, &event.path) {
                    if !payloads.iter().any(|p: &FsChangedPayload| {
                        p.kind == payload.kind && p.rel_path == payload.rel_path
                    }) {
                        payloads.push(payload);
                    }
                }
            }
            if payloads.is_empty() {
                return;
            }
            let state = app.state::<AppState>();
            let _ = state.reload_index();
            for payload in payloads {
                let _ = app.emit("atelyr://fs-changed", payload);
            }
        },
    )
    .map_err(|e| format!("No se pudo iniciar el file watcher: {e}"))?;

    debouncer
        .watcher()
        .watch(&watch_dir, RecursiveMode::Recursive)
        .map_err(|e| format!("No se pudo vigilar .atelyr/: {e}"))?;

    Ok(WorkspaceWatcher {
        _debouncer: debouncer,
    })
}
