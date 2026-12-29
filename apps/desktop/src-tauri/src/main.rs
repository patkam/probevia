#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod engine;
mod files;
mod tokens;
mod updates;

use engine::Engine;
use tauri::{Manager, RunEvent};
use updates::Updates;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Engine::default())
        .manage(Updates::default())
        .invoke_handler(tauri::generate_handler![
            engine::engine_connection,
            files::show_project,
            files::open_report,
            tokens::read_mockvia_token,
            tokens::save_mockvia_token,
            tokens::delete_mockvia_token,
            updates::app_version,
            updates::find_update,
            updates::install_update
        ])
        .build(tauri::generate_context!())
        .expect("the app could not start")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                app.state::<Engine>().stop();
            }
        });
}
