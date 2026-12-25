use std::path::{Path, PathBuf};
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
#[cfg(not(windows))]
const OPEN_ONCE_CLOSED: &str = r#"
old_app="$1" bundle="$2" program="$3" opener="$4"
is_running() {
  ps -A -ww -o comm= | grep -Fxq -- "$program"
}
for try in $(seq 300); do
  kill -0 "$old_app" 2>/dev/null || break
  sleep 0.1
done
for try in $(seq 10); do
  if "$opener" "$bundle"; then
    for look in $(seq 12); do
      is_running && exit 0
      sleep 0.25
    done
    echo "try $try: $program is not running after open" >&2
  else
    echo "try $try: open failed" >&2
    sleep 1
  fi
done
exit 1
"#;

fn installer_log() -> PathBuf {
    std::env::temp_dir().join(INSTALLER_LOG)
}

fn keep_installer_log() -> [String; 2] {
    ["/l*v".into(), format!("\"{}\"", installer_log().display())]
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
fn close_running_commands() {
    let Ok(app) = std::env::current_exe() else {
        return;
    };
    let _ = std::process::Command::new("pkill")
        .arg("-f")
        .arg(app.with_file_name("probevia-node"))
        .status();
}

#[cfg(windows)]
fn open_new_version(_app: &AppHandle) {}

#[cfg(not(windows))]
fn open_new_version(app: &AppHandle) {
    app.state::<Engine>().stop();
    close_running_commands();
    match open_once_closed() {
        Ok(_) => app.exit(0),
        Err(_) => app.request_restart(),
    }
}

#[cfg(not(windows))]
fn open_once_closed() -> std::io::Result<std::process::Child> {
    let program = std::env::current_exe()?;
    let bundle = program.ancestors().nth(3).unwrap_or(&program);
    let mut command = opening(
        std::process::id(),
        bundle,
        &program,
        "/usr/bin/open".as_ref(),
    );
    if let Ok(log) = std::fs::File::create(installer_log()) {
        command.stderr(log);
    }
    command.spawn()
}

#[cfg(not(windows))]
fn opening(old_app: u32, bundle: &Path, program: &Path, opener: &Path) -> std::process::Command {
    use std::os::unix::process::CommandExt;

    let mut command = std::process::Command::new("/bin/sh");
    command
        .args(["-c", OPEN_ONCE_CLOSED, "open-probevia"])
        .arg(old_app.to_string())
        .args([bundle, program, opener])
        .process_group(0);
    command
}

fn is_installed_on_mac(program: &Path) -> bool {
    let path = program.to_string_lossy();
    path.contains(".app/Contents/MacOS/")
        && !path.contains("/AppTranslocation/")
        && !path.starts_with("/Volumes/")
}

fn can_update() -> bool {
    match bundle_type() {
        Some(BundleType::Msi) => true,
        Some(BundleType::App) => {
            std::env::current_exe().is_ok_and(|program| is_installed_on_mac(&program))
        }
        _ => false,
    }
}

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
        can_update: can_update(),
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
    app: AppHandle,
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
    update
        .install(installer)
        .map_err(|error| error.to_string())?;
    open_new_version(&app);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn updates_only_a_mac_app_that_was_moved_to_a_folder() {
        let program = "Probevia.app/Contents/MacOS/probevia-desktop";
        let is_installed = |folder: &str| is_installed_on_mac(&Path::new(folder).join(program));
        assert!(is_installed("/Applications"));
        assert!(is_installed("/Users/qa/Applications"));
        assert!(!is_installed("/Volumes/Probevia"));
        assert!(!is_installed("/private/var/folders/x/AppTranslocation/1/d"));
        assert!(!is_installed_on_mac(Path::new(
            "/src/target/debug/probevia-desktop"
        )));
    }

    #[cfg(target_os = "macos")]
    fn tries_to_open(name: &str, opener: &str) -> (bool, usize) {
        use std::os::unix::fs::PermissionsExt;

        let folder = std::env::temp_dir().join(format!("{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        let program = folder.join("probevia-desktop");
        let opener_path = folder.join("open");
        std::fs::write(
            &opener_path,
            format!(
                r#"#!/bin/bash
cd "$1"
echo try >> tries
start() {{ (exec -a "$PWD/probevia-desktop" sleep 15) > /dev/null 2>&1 & }}
tries=$(grep -c try tries)
{opener}
"#
            ),
        )
        .unwrap();
        std::fs::set_permissions(&opener_path, PermissionsExt::from_mode(0o755)).unwrap();
        let mut old_app = std::process::Command::new("true").spawn().unwrap();
        old_app.wait().unwrap();
        let opened = opening(old_app.id(), &folder, &program, &opener_path)
            .status()
            .unwrap()
            .success();
        let tries = std::fs::read_to_string(folder.join("tries")).unwrap();
        std::fs::remove_dir_all(&folder).unwrap();
        (opened, tries.lines().count())
    }

    #[test]
    #[cfg(target_os = "macos")]
    fn opens_the_new_version_once_when_it_starts() {
        assert_eq!(tries_to_open("starts", "start"), (true, 1));
    }

    #[test]
    #[cfg(target_os = "macos")]
    fn opens_the_new_version_again_when_macos_refuses() {
        let opener = "if [ $tries -lt 3 ]; then exit 1; fi; start";
        assert_eq!(tries_to_open("refused", opener), (true, 3));
    }

    #[test]
    #[cfg(target_os = "macos")]
    fn opens_the_new_version_again_when_nothing_started() {
        let opener = "if [ $tries -lt 2 ]; then exit 0; fi; start";
        assert_eq!(tries_to_open("ignored", opener), (true, 2));
    }
}
