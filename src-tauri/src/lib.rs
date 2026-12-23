pub mod commands;
pub mod models;
pub mod services;
pub mod state;

use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::workspace_cmd::get_recent_workspaces,
            commands::workspace_cmd::inspect_workspace,
            commands::workspace_cmd::open_workspace,
            commands::workspace_cmd::get_workspace_snapshot,
            commands::workspace_cmd::update_workspace_config,
            commands::docs_cmd::read_doc,
            commands::docs_cmd::save_doc,
            commands::docs_cmd::create_doc,
            commands::docs_cmd::create_doc_folder,
            commands::docs_cmd::delete_doc,
            commands::tasks_cmd::create_task,
            commands::tasks_cmd::update_task,
            commands::tasks_cmd::move_task_column,
            commands::tasks_cmd::delete_task,
            commands::assets_cmd::scan_project_assets,
            commands::assets_cmd::toggle_asset_status,
            commands::assets_cmd::register_project_asset,
            commands::assets_cmd::open_project_file,
            commands::assets_cmd::reveal_project_file,
        ])
        .run(tauri::generate_context!())
        .expect("error al ejecutar Atelyr");
}
