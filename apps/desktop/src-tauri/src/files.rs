use std::path::Path;

use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

const CONFIG_FILE: &str = "probevia.config.yaml";
const REPORT_FILE: &str = "report.html";

#[tauri::command]
pub fn show_project(app: AppHandle, path: &Path) -> Result<(), String> {
    let config = path.join(CONFIG_FILE);
    let shown = if config.is_file() {
        config.as_path()
    } else {
        path
    };
    app.opener()
        .reveal_item_in_dir(shown)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn open_report(app: AppHandle, path: &Path) -> Result<(), String> {
    if !is_report(path) || !path.is_file() {
        return Err(format!("no report at {}", path.display()));
    }
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|error| error.to_string())
}

fn is_report(path: &Path) -> bool {
    path.is_absolute() && path.file_name().is_some_and(|name| name == REPORT_FILE)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_nothing_but_a_report() {
        let folder = std::env::temp_dir();
        assert!(is_report(&folder.join("report.html")));
        assert!(!is_report(&folder.join("setup.exe")));
        assert!(!is_report(Path::new("report.html")));
    }
}
