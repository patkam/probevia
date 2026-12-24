use std::time::Duration;

use serde::Serialize;
use tauri::async_runtime::Mutex;
use tauri::ipc::Channel;
use tauri::utils::config::BundleType;
use tauri::utils::platform::bundle_type;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::engine::Engine;

const CHECK_TIMEOUT: Duration = Duration::from_secs(30);
const INSTALLER_LOG: &str = "probevia-update.log";

fn keep_installer_log() -> [String; 2] {
    let log = std::env::temp_dir().join(INSTALLER_LOG);
    ["/l*v".into(), format!("\"{}\"", log.display())]
}

#[cfg(windows)]
fn close_running_commands() {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let _ = std::process::Command::new("taskkill")
        .args(["/F", "/T", "/IM", "probevia-node.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

#[cfg(not(windows))]
fn close_running_commands() {}

#[derive(Default)]
pub struct Updates(Mutex<Option<Update>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppVersion {
    version: String,
    can_update: bool,
}

#[derive(Serialize)]
pub struct NewVersion {
    version: String,
    notes: Option<String>,
}

#[derive(Clone, Serialize)]
pub struct Downloaded {
    received: u64,
    total: Option<u64>,
}

#[tauri::command]
pub fn app_version(app: AppHandle) -> AppVersion {
    AppVersion {
        version: app.package_info().version.to_string(),
        can_update: matches!(bundle_type(), Some(BundleType::Msi)),
    }
}

#[tauri::command]
pub async fn find_update(
    app: AppHandle,
    updates: State<'_, Updates>,
) -> Result<Option<NewVersion>, String> {
    let before_exit = app.clone();
    let found = app
        .updater_builder()
        .timeout(CHECK_TIMEOUT)
        .installer_args(keep_installer_log())
        .on_before_exit(move || {
            before_exit.state::<Engine>().stop();
            close_running_commands();
            before_exit.cleanup_before_exit();
        })
        .build()
        .map_err(|error| error.to_string())?
        .check()
        .await
        .map_err(|error| error.to_string())?;
    let new_version = found.as_ref().map(|update| NewVersion {
        version: update.version.clone(),
        notes: update.body.clone(),
    });
    *updates.0.lock().await = found;
    Ok(new_version)
}

#[tauri::command]
pub async fn install_update(
    updates: State<'_, Updates>,
    progress: Channel<Downloaded>,
) -> Result<(), String> {
    let found = updates.0.lock().await;
    let update = found.as_ref().ok_or("no update was found")?;
    let mut received = 0;
    let installer = update
        .download(
            |size, total| {
                received += size as u64;
                let _ = progress.send(Downloaded { received, total });
            },
            || {},
        )
        .await
        .map_err(|error| error.to_string())?;
    update.install(installer).map_err(|error| error.to_string())
}
