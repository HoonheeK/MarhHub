use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalAttachmentInfo {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingComposePayload {
    pub attachments: Vec<LocalAttachmentInfo>,
    pub subject: Option<String>,
    pub body: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarhHubBridgeCommand {
    pub action: String,
    pub attachments: Option<Vec<String>>,
    pub subject: Option<String>,
    pub body: Option<String>,
    pub message_id: Option<String>,
    pub folder_path: Option<String>,
    pub suggested_name: Option<String>,
}

fn pending_compose_store() -> &'static Mutex<HashMap<String, PendingComposePayload>> {
    static STORE: OnceLock<Mutex<HashMap<String, PendingComposePayload>>> = OnceLock::new();
    STORE.get_or_init(|| Mutex::new(HashMap::new()))
}

pub fn set_pending_compose_payload(label: &str, payload: PendingComposePayload) {
    if let Ok(mut guard) = pending_compose_store().lock() {
        guard.insert(label.to_string(), payload);
    }
}

pub fn take_pending_compose_payload(label: &str) -> Option<PendingComposePayload> {
    pending_compose_store()
        .lock()
        .ok()
        .and_then(|mut guard| guard.remove(label))
}

pub fn build_local_attachment_infos(paths: &[String]) -> Vec<LocalAttachmentInfo> {
    let mut out = Vec::new();
    for raw in paths {
        let clean = raw.trim().replace('/', "\\");
        if clean.is_empty() {
            continue;
        }
        let p = Path::new(&clean);
        if !p.is_file() {
            continue;
        }
        let name = p
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("attachment")
            .to_string();
        let size_bytes = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        out.push(LocalAttachmentInfo {
            path: clean,
            name,
            size_bytes,
        });
    }
    out
}

pub fn register_marhhub_registry_info(collab_db_path: &Path) {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::*;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok((key, _)) = hkcu.create_subkey(r"Software\MarhSoft\MarhHub") {
            if let Ok(exe_path) = std::env::current_exe() {
                let _ = key.set_value("ExePath", &exe_path.to_string_lossy().to_string());
            }
            let _ = key.set_value("CollabDbPath", &collab_db_path.to_string_lossy().to_string());
        }
    }
    let _ = collab_db_path;
}

pub fn find_mhzipy_exe_from_registry() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::*;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(key) = hkcu.open_subkey(r"Software\MarhSoft\MHZipy") {
            if let Ok(reg_path) = key.get_value::<String, _>("ExePath") {
                let p = PathBuf::from(reg_path.trim());
                if p.exists() {
                    return Some(p);
                }
            }
        }
    }
    None
}

fn bridge_root_dir() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("MarhSoft").join("bridge");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn write_marhhub_pid_file() {
    let pid_path = bridge_root_dir().join("marhhub.pid");
    let _ = fs::write(pid_path, std::process::id().to_string());
}

pub fn start_bridge_command_poller<F>(app: AppHandle, handler: F)
where
    F: Fn(&AppHandle, MarhHubBridgeCommand) + Send + Sync + 'static,
{
    let cmd_dir = bridge_root_dir().join("marhhub_commands");
    let _ = fs::create_dir_all(&cmd_dir);

    std::thread::spawn(move || {
        // Give frontend a brief moment to initialize on cold start
        std::thread::sleep(std::time::Duration::from_millis(800));
        loop {
            if let Ok(entries) = fs::read_dir(&cmd_dir) {
                let mut json_files: Vec<PathBuf> = entries
                    .flatten()
                    .map(|e| e.path())
                    .filter(|p| {
                        p.extension()
                            .and_then(|e| e.to_str())
                            .map(|s| s.eq_ignore_ascii_case("json"))
                            .unwrap_or(false)
                    })
                    .collect();
                json_files.sort();

                for file_path in json_files {
                    let raw = match fs::read_to_string(&file_path) {
                        Ok(s) => s,
                        Err(_) => continue,
                    };
                    let _ = fs::remove_file(&file_path);
                    if let Ok(cmd) = serde_json::from_str::<MarhHubBridgeCommand>(&raw) {
                        handler(&app, cmd);
                    }
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(450));
        }
    });
}

pub fn focus_main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

pub fn emit_register_project(app: &AppHandle, folder_path: &str, suggested_name: Option<String>) {
    focus_main_window(app);
    let _ = app.emit(
        "marhhub:register-project-folder",
        serde_json::json!({
            "folderPath": folder_path,
            "suggestedName": suggested_name,
        }),
    );
}
