#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod hardware;
mod storage;
use serde_json::Value;
use std::io::Write;
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
async fn workspace(app: tauri::AppHandle, data: Option<Value>) -> Result<Value, String> {
    let folder = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        storage::store(
            &storage::history_path(&folder).map_err(|e| e.to_string())?,
            data,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn detect(window: tauri::Window) -> Result<Value, String> {
    let mut info = tauri::async_runtime::spawn_blocking(hardware::detect)
        .await
        .map_err(|e| e.to_string())?;
    if let Ok(Some(monitor)) = window.current_monitor() {
        let size = monitor.size();
        info["specs"]["Display resolution"] =
            Value::String(format!("{} × {}", size.width, size.height));
    }
    Ok(info)
}

#[tauri::command]
async fn sample(reset: bool) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || hardware::sample(reset))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn export_report(
    app: tauri::AppHandle,
    body: String,
    format: String,
) -> Result<bool, String> {
    if !matches!(format.as_str(), "html" | "csv" | "json") || body.len() > 4 * 1024 * 1024 {
        return Err("Invalid report format or size.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .set_file_name(format!("Voyage.{format}"))
            .add_filter("Report", &[&format])
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        if path.extension().and_then(|s| s.to_str()) != Some(format.as_str()) {
            return Err(format!("Choose a file ending in .{format}"));
        }
        let mut temp = tempfile::NamedTempFile::new_in(path.parent().ok_or("Invalid destination")?)
            .map_err(|e| e.to_string())?;
        temp.write_all(body.as_bytes()).map_err(|e| e.to_string())?;
        temp.as_file().sync_all().map_err(|e| e.to_string())?;
        temp.persist(&path).map_err(|e| e.to_string())?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn hardware_check() -> Result<Vec<std::collections::BTreeMap<String, String>>, String> {
    hardware::begin_check()?;
    tauri::async_runtime::spawn_blocking(hardware::check)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn cancel_check() {
    hardware::cancel_check();
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            #[cfg(target_os = "linux")]
            if std::env::var_os("WSL_DISTRO_NAME").is_some()
                && std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none()
            {
                use webkit2gtk::{HardwareAccelerationPolicy, SettingsExt, WebViewExt};
                if let Some(window) = app.get_webview_window("main") {
                    window.with_webview(|view| {
                        if let Some(settings) = WebViewExt::settings(&view.inner()) {
                            settings.set_hardware_acceleration_policy(
                                HardwareAccelerationPolicy::Never,
                            );
                        }
                    })?;
                }
            }
            let _ = app;
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            workspace,
            detect,
            sample,
            hardware_check,
            cancel_check,
            export_report
        ])
        .run(tauri::generate_context!())
        .expect("Voyage could not start");
}
