pub mod chat_db;
pub mod db;
pub mod intake;
pub mod mhzipy_bridge;
pub mod os_file_drag;
pub mod outlook_local;
pub mod vault;

use chat_db::{ChatHourlyStats, ChatMessageRecord, ChatParticipant, ChatRoomRecord};
use db::{
    AttachmentMeta, AutoOrganizeResult, ConnectedAccount, EmailMemoRecord, FileIntakeRecord,
    FolderCounts, MailFolder, MarhNoteProjectSummary, ProjectSpace, SyncOutboxSummary,
    UnifiedMessageRecord,
};
use intake::{IntakeRequest, IntakeResult};
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, Window, WindowEvent,
};

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct PersistedStorageConfig {
    pub data_dir: Option<String>,
    pub project_vault_dir: Option<String>,
    #[serde(default)]
    pub setup_completed: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageLocationConfig {
    pub data_dir: String,
    pub project_vault_dir: String,
    pub default_data_dir: String,
    pub default_project_vault_dir: String,
    pub setup_completed: bool,
}

fn storage_config_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let mut dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    dir.push("storage_config.json");
    Ok(dir)
}

fn read_persisted_storage_config(app: &AppHandle) -> PersistedStorageConfig {
    if let Ok(path) = storage_config_file_path(app) {
        if let Ok(raw) = std::fs::read_to_string(&path) {
            if let Ok(parsed) = serde_json::from_str::<PersistedStorageConfig>(&raw) {
                return parsed;
            }
        }
    }
    PersistedStorageConfig {
        data_dir: None,
        project_vault_dir: None,
        setup_completed: false,
    }
}

fn default_data_dir_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn default_project_vault_dir_path(app: &AppHandle) -> PathBuf {
    if let Ok(doc_dir) = app.path().document_dir() {
        return doc_dir.join("MarhHub").join("ProjectVault");
    }
    if let Ok(data_dir) = app.path().app_data_dir() {
        return data_dir.join("ProjectVault");
    }
    std::env::temp_dir().join("MarhHub_ProjectVault")
}

fn resolve_active_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let cfg = read_persisted_storage_config(app);
    if let Some(custom) = cfg.data_dir.filter(|s| !s.trim().is_empty()) {
        let p = PathBuf::from(custom.trim());
        if std::fs::create_dir_all(&p).is_ok() {
            return Ok(p);
        }
    }
    default_data_dir_path(app)
}

fn resolve_active_project_vault_dir(app: &AppHandle) -> PathBuf {
    let cfg = read_persisted_storage_config(app);
    if let Some(custom) = cfg.project_vault_dir.filter(|s| !s.trim().is_empty()) {
        return PathBuf::from(custom.trim());
    }
    default_project_vault_dir_path(app)
}

fn copy_dir_recursive_best_effort(src: &std::path::Path, dst: &std::path::Path) {
    let Ok(entries) = std::fs::read_dir(src) else {
        return;
    };
    let _ = std::fs::create_dir_all(dst);
    for entry in entries.flatten() {
        let sp = entry.path();
        let dp = dst.join(entry.file_name());
        if sp.is_dir() {
            copy_dir_recursive_best_effort(&sp, &dp);
        } else if sp.is_file() {
            let _ = std::fs::copy(&sp, &dp);
        }
    }
}

fn collab_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let mut dir = resolve_active_data_dir(app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    dir.push("collab.db");
    Ok(dir)
}

fn chat_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let mut dir = resolve_active_data_dir(app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    dir.push("chat.db");
    Ok(dir)
}

fn vault_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let mut dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    dir.push("vault.enc");
    Ok(dir)
}

#[tauri::command]
fn hub_get_storage_location_config(app: AppHandle) -> Result<StorageLocationConfig, String> {
    let persisted = read_persisted_storage_config(&app);
    let default_data = default_data_dir_path(&app)?;
    let default_vault = default_project_vault_dir_path(&app);
    let active_data = resolve_active_data_dir(&app)?;
    let active_vault = resolve_active_project_vault_dir(&app);
    Ok(StorageLocationConfig {
        data_dir: active_data.to_string_lossy().to_string(),
        project_vault_dir: active_vault.to_string_lossy().to_string(),
        default_data_dir: default_data.to_string_lossy().to_string(),
        default_project_vault_dir: default_vault.to_string_lossy().to_string(),
        setup_completed: persisted.setup_completed,
    })
}

#[tauri::command]
fn hub_save_storage_location_config(
    app: AppHandle,
    data_dir: String,
    project_vault_dir: String,
    migrate_existing: bool,
    mark_setup_completed: bool,
) -> Result<StorageLocationConfig, String> {
    let old_data_dir = resolve_active_data_dir(&app)?;
    let default_data = default_data_dir_path(&app)?;
    let default_vault = default_project_vault_dir_path(&app);

    let next_data = if data_dir.trim().is_empty() {
        default_data.clone()
    } else {
        PathBuf::from(data_dir.trim())
    };
    let next_vault = if project_vault_dir.trim().is_empty() {
        default_vault.clone()
    } else {
        PathBuf::from(project_vault_dir.trim())
    };

    std::fs::create_dir_all(&next_data)
        .map_err(|e| format!("Cannot create mail & database folder: {e}"))?;
    std::fs::create_dir_all(&next_vault)
        .map_err(|e| format!("Cannot create project vault folder: {e}"))?;

    let old_norm = old_data_dir.to_string_lossy().replace('/', "\\").to_ascii_lowercase();
    let new_norm = next_data.to_string_lossy().replace('/', "\\").to_ascii_lowercase();

    if migrate_existing && old_norm != new_norm {
        // Flush WAL before copying SQLite DB files so no recent commits are missed
        let old_collab = old_data_dir.join("collab.db");
        if old_collab.is_file() {
            if let Ok(conn) = db::open_wal_connection(&old_collab) {
                let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
            }
            let _ = std::fs::copy(&old_collab, next_data.join("collab.db"));
        }
        let old_chat = old_data_dir.join("chat.db");
        if old_chat.is_file() {
            if let Ok(conn) = db::open_wal_connection(&old_chat) {
                let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
            }
            let _ = std::fs::copy(&old_chat, next_data.join("chat.db"));
        }
        let old_cache = old_data_dir.join("mail_cache");
        if old_cache.is_dir() {
            copy_dir_recursive_best_effort(&old_cache, &next_data.join("mail_cache"));
        }
    }

    let persisted = PersistedStorageConfig {
        data_dir: Some(next_data.to_string_lossy().to_string()),
        project_vault_dir: Some(next_vault.to_string_lossy().to_string()),
        setup_completed: mark_setup_completed || read_persisted_storage_config(&app).setup_completed,
    };

    let cfg_path = storage_config_file_path(&app)?;
    let json_text = serde_json::to_string_pretty(&persisted).map_err(|e| e.to_string())?;
    std::fs::write(&cfg_path, json_text)
        .map_err(|e| format!("Failed to write storage_config.json: {e}"))?;

    // Ensure databases are initialized in the active folder
    let active_collab = next_data.join("collab.db");
    let active_chat = next_data.join("chat.db");
    db::init_collab_db(&active_collab, &next_vault)?;
    chat_db::init_chat_db(&active_chat)?;

    let _ = app.emit("marhhub:storage-config-updated", ());

    Ok(StorageLocationConfig {
        data_dir: next_data.to_string_lossy().to_string(),
        project_vault_dir: next_vault.to_string_lossy().to_string(),
        default_data_dir: default_data.to_string_lossy().to_string(),
        default_project_vault_dir: default_vault.to_string_lossy().to_string(),
        setup_completed: persisted.setup_completed,
    })
}

#[tauri::command]
fn hub_init(app: AppHandle) -> Result<String, String> {
    let db = collab_db_path(&app)?;
    let chat_db = chat_db_path(&app)?;
    let intake_root = resolve_active_project_vault_dir(&app);
    db::init_collab_db(&db, &intake_root)?;
    chat_db::init_chat_db(&chat_db)?;
    Ok(db.to_string_lossy().to_string())
}

#[tauri::command]
fn hub_list_project_spaces(app: AppHandle) -> Result<Vec<ProjectSpace>, String> {
    let db = collab_db_path(&app)?;
    db::list_project_spaces(&db)
}

#[tauri::command]
fn hub_save_project_space(app: AppHandle, space: ProjectSpace) -> Result<(), String> {
    let db = collab_db_path(&app)?;
    db::save_project_space(&db, &space)
}

#[tauri::command]
async fn hub_list_messages(
    app: AppHandle,
    folder: Option<String>,
    provider: Option<String>,
    query: Option<String>,
) -> Result<Vec<UnifiedMessageRecord>, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        db::list_messages(
            &db,
            folder.as_deref(),
            provider.as_deref(),
            query.as_deref(),
        )
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_get_folder_counts(app: AppHandle) -> Result<FolderCounts, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::get_folder_counts(&db))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_list_mail_folders(app: AppHandle) -> Result<Vec<MailFolder>, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::list_mail_folders(&db))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
fn hub_create_mail_folder(
    app: AppHandle,
    name: String,
    parent_id: Option<String>,
    icon: Option<String>,
) -> Result<MailFolder, String> {
    let db = collab_db_path(&app)?;
    db::create_mail_folder(&db, &name, parent_id.as_deref(), icon.as_deref())
}

#[tauri::command]
fn hub_update_mail_folder_icon(
    app: AppHandle,
    folder_id: String,
    icon: String,
) -> Result<(), String> {
    let db = collab_db_path(&app)?;
    db::update_mail_folder_icon(&db, &folder_id, &icon)
}

#[tauri::command]
fn hub_reorder_mail_folder(
    app: AppHandle,
    folder_id: String,
    direction: String,
) -> Result<(), String> {
    let db = collab_db_path(&app)?;
    db::reorder_mail_folder(&db, &folder_id, &direction)
}

#[tauri::command]
fn hub_move_mail_folder(
    app: AppHandle,
    folder_id: String,
    new_parent_id: Option<String>,
    target_index: Option<usize>,
) -> Result<(), String> {
    let db = collab_db_path(&app)?;
    db::move_mail_folder(&db, &folder_id, new_parent_id.as_deref(), target_index)
}

#[tauri::command]
fn hub_rename_mail_folder(
    app: AppHandle,
    folder_id: String,
    new_name: String,
) -> Result<(), String> {
    let db = collab_db_path(&app)?;
    db::rename_mail_folder(&db, &folder_id, &new_name)
}

#[tauri::command]
fn hub_delete_mail_folder(
    app: AppHandle,
    folder_id: String,
    move_to: Option<String>,
) -> Result<usize, String> {
    let db = collab_db_path(&app)?;
    db::delete_mail_folder(&db, &folder_id, move_to.as_deref().unwrap_or("trash"))
}

#[tauri::command]
fn hub_auto_organize_inbox(app: AppHandle) -> Result<AutoOrganizeResult, String> {
    let db = collab_db_path(&app)?;
    db::auto_organize_inbox(&db)
}

#[tauri::command]
fn hub_reset_auto_organized(app: AppHandle) -> Result<usize, String> {
    let db = collab_db_path(&app)?;
    db::reset_auto_organized_folders(&db)
}

#[tauri::command]
async fn hub_set_messages_read(
    app: AppHandle,
    message_ids: Vec<String>,
    is_unread: bool,
) -> Result<usize, String> {
    let db = collab_db_path(&app)?;
    let db_for_outlook = db.clone();
    let ids_for_outlook = message_ids.clone();
    let updated = tauri::async_runtime::spawn_blocking(move || {
        db::set_messages_read(&db, &message_ids, is_unread)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))??;

    // Best-effort background sync of Read/Unread status to Classic Outlook (and Exchange Online/OWA)
    tauri::async_runtime::spawn_blocking(move || {
        let mut outlook_entry_ids: Vec<String> = Vec::new();
        for id in &ids_for_outlook {
            if let Ok(Some(msg)) = db::get_message_by_id(&db_for_outlook, id) {
                if msg.provider == "outlook-local" && !msg.external_id.trim().is_empty() {
                    outlook_entry_ids.push(msg.external_id);
                }
            }
        }
        if !outlook_entry_ids.is_empty() {
            let _ = outlook_local::set_messages_read(&outlook_entry_ids, is_unread);
        }
    });

    Ok(updated)
}

#[tauri::command]
async fn hub_set_messages_starred(
    app: AppHandle,
    message_ids: Vec<String>,
    is_starred: bool,
) -> Result<usize, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        db::set_messages_starred(&db, &message_ids, is_starred)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_set_message_tags(
    app: AppHandle,
    message_id: String,
    tags: Vec<String>,
) -> Result<Vec<String>, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::set_message_tags(&db, &message_id, &tags))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_remove_tag_from_all_messages(
    app: AppHandle,
    tag_name: String,
) -> Result<usize, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::remove_tag_from_all_messages(&db, &tag_name))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
fn hub_move_messages_to_folder(
    app: AppHandle,
    message_ids: Vec<String>,
    target_folder: String,
) -> Result<usize, String> {
    let db = collab_db_path(&app)?;
    let moved_count = db::move_messages_to_folder(&db, &message_ids, &target_folder)?;

    // Best-effort background sync to Classic Outlook folders (spam -> Junk, trash -> Deleted Items, inbox -> Inbox, archive -> Archive)
    let normalized_target = target_folder.trim().to_lowercase();
    if matches!(normalized_target.as_str(), "spam" | "trash" | "inbox" | "archive") {
        let accounts_map: std::collections::HashMap<String, String> =
            db::list_connected_accounts(&db)
                .unwrap_or_default()
                .into_iter()
                .map(|a| (a.id, a.email))
                .collect();
        let mut outlook_items: Vec<outlook_local::OutlookMoveItemInput> = Vec::new();
        for id in &message_ids {
            if let Ok(Some(msg)) = db::get_message_by_id(&db, id) {
                if msg.provider == "outlook-local" && !msg.external_id.trim().is_empty() {
                    let acc_email = accounts_map
                        .get(&msg.account_id)
                        .cloned()
                        .unwrap_or_default();
                    outlook_items.push(outlook_local::OutlookMoveItemInput {
                        message_id: msg.id,
                        account_email: acc_email,
                        entry_id: msg.external_id,
                    });
                }
            }
        }
        if !outlook_items.is_empty() {
            let db_for_update = db.clone();
            tauri::async_runtime::spawn_blocking(move || {
                if let Ok(results) =
                    outlook_local::move_messages_to_folder(&outlook_items, &normalized_target)
                {
                    for r in results {
                        let _ = db::update_message_external_id(
                            &db_for_update,
                            &r.message_id,
                            &r.new_entry_id,
                        );
                    }
                }
            });
        }
    }

    Ok(moved_count)
}

#[tauri::command]
fn hub_permanently_delete_messages(
    app: AppHandle,
    message_ids: Vec<String>,
) -> Result<usize, String> {
    let db = collab_db_path(&app)?;
    // Collect any draft messages so we can also remove their synced copies from remote IMAP Drafts
    let mut remote_drafts_to_delete: Vec<(String, String, String, String, String)> = Vec::new();
    for id in &message_ids {
        if let Ok(Some(msg)) = db::get_message_by_id(&db, id) {
            if msg.provider == "outlook-local" && !msg.external_id.trim().is_empty() {
                remote_drafts_to_delete.push((
                    msg.provider,
                    msg.account_id,
                    msg.sender_address,
                    id.clone(),
                    msg.external_id,
                ));
            } else if id.starts_with("draft-")
                && !msg.account_id.trim().is_empty()
                && !msg.sender_address.trim().is_empty()
            {
                remote_drafts_to_delete.push((
                    msg.provider,
                    msg.account_id,
                    msg.sender_address,
                    id.clone(),
                    msg.external_id,
                ));
            }
        }
    }

    let deleted = db::permanently_delete_messages(&db, &message_ids)?;

    if !remote_drafts_to_delete.is_empty() {
        let vpath_opt = vault_file_path(&app).ok();
        tauri::async_runtime::spawn_blocking(move || {
            for (provider, account_id, from_email, draft_id, external_id) in remote_drafts_to_delete {
                if provider == "outlook-local" {
                    let _ = outlook_local::delete_draft(&external_id);
                } else if let Some(ref vpath) = vpath_opt {
                    if let Some(raw_secret) = vault::get_secret(vpath, &account_id) {
                        let cfg = parse_naver_vault_config(&from_email, &raw_secret);
                        let _ = naver_mail_caldav::imap_delete_draft_message(&cfg, &draft_id);
                    }
                }
            }
        });
    }

    Ok(deleted)
}

#[tauri::command]
fn hub_empty_trash(app: AppHandle) -> Result<usize, String> {
    let db = collab_db_path(&app)?;
    db::empty_trash(&db)
}

#[tauri::command]
fn hub_get_mail_storage_stats(app: AppHandle) -> Result<db::MailStorageStats, String> {
    let db = collab_db_path(&app)?;
    db::get_mail_storage_stats(&db)
}

#[tauri::command]
fn hub_cleanup_mail_storage(app: AppHandle) -> Result<db::MailStorageCleanupResult, String> {
    let db = collab_db_path(&app)?;
    db::cleanup_mail_storage(&db)
}

#[tauri::command]
fn hub_prune_old_mail_cache(
    app: AppHandle,
    older_than_days: u32,
) -> Result<db::MailStorageCleanupResult, String> {
    let db = collab_db_path(&app)?;
    db::prune_old_mail_cache(&db, older_than_days)
}

#[tauri::command]
fn hub_insert_message(app: AppHandle, message: UnifiedMessageRecord) -> Result<bool, String> {
    let db = collab_db_path(&app)?;
    db::insert_message(&db, &message)
}

#[tauri::command]
fn hub_execute_intake(app: AppHandle, request: IntakeRequest) -> Result<IntakeResult, String> {
    let db = collab_db_path(&app)?;
    let chat_msg_id = if request.message.id.starts_with("chat-msg-") {
        Some(request.message.id.clone())
    } else {
        None
    };
    let result = intake::execute_intake_workflow(&db, request)?;
    if let Some(cid) = chat_msg_id {
        if let Ok(cdb) = chat_db_path(&app) {
            let _ = chat_db::mark_message_intake_linked(&cdb, &cid);
        }
    }
    Ok(result)
}

#[tauri::command]
fn hub_list_intake_records(
    app: AppHandle,
    project_id: Option<String>,
    query: Option<String>,
) -> Result<Vec<FileIntakeRecord>, String> {
    let db = collab_db_path(&app)?;
    db::list_intake_records(&db, project_id.as_deref(), query.as_deref())
}

#[tauri::command]
fn hub_lookup_file_provenance(
    app: AppHandle,
    file_path: String,
) -> Result<Option<FileIntakeRecord>, String> {
    let db = collab_db_path(&app)?;
    intake::lookup_file_provenance(&db, &file_path)
}

#[tauri::command]
fn hub_list_marhnote_projects(ws_db_path: String) -> Result<Vec<MarhNoteProjectSummary>, String> {
    db::list_marhnote_projects(&ws_db_path)
}

#[tauri::command]
async fn hub_list_contacts(
    app: AppHandle,
    query: Option<String>,
    domain: Option<String>,
) -> Result<Vec<db::ContactRecord>, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        db::list_contacts(&db, query.as_deref(), domain.as_deref())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_upsert_contact(
    app: AppHandle,
    contact: db::ContactRecord,
) -> Result<db::ContactRecord, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::upsert_contact(&db, contact))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_delete_contacts(
    app: AppHandle,
    contact_ids: Vec<String>,
) -> Result<usize, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::delete_contacts(&db, &contact_ids))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_extract_contacts_from_emails(
    app: AppHandle,
    skip_noreply: Option<bool>,
) -> Result<db::ContactExtractResult, String> {
    let db = collab_db_path(&app)?;
    let skip = skip_noreply.unwrap_or(true);
    tauri::async_runtime::spawn_blocking(move || db::extract_contacts_from_emails(&db, skip))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_preview_extract_contacts_from_emails(
    app: AppHandle,
    skip_noreply: Option<bool>,
) -> Result<Vec<db::ContactRecord>, String> {
    let db = collab_db_path(&app)?;
    let skip = skip_noreply.unwrap_or(true);
    tauri::async_runtime::spawn_blocking(move || {
        db::preview_extract_contacts_from_emails(&db, skip)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_upsert_contacts_batch(
    app: AppHandle,
    contacts: Vec<db::ContactRecord>,
) -> Result<usize, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::upsert_contacts_batch(&db, contacts))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_list_contact_folders(
    app: AppHandle,
) -> Result<Vec<db::ContactFolderRecord>, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::list_contact_folders(&db))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_upsert_contact_folder(
    app: AppHandle,
    folder: db::ContactFolderRecord,
) -> Result<db::ContactFolderRecord, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::upsert_contact_folder(&db, folder))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_delete_contact_folder(
    app: AppHandle,
    folder_id: String,
    delete_contacts: Option<bool>,
) -> Result<usize, String> {
    let db = collab_db_path(&app)?;
    let del = delete_contacts.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || db::delete_contact_folder(&db, &folder_id, del))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
fn hub_get_sync_outbox(app: AppHandle) -> Result<SyncOutboxSummary, String> {
    let db = collab_db_path(&app)?;
    db::get_sync_outbox_summary(&db)
}

#[tauri::command]
fn hub_list_accounts(app: AppHandle) -> Result<Vec<ConnectedAccount>, String> {
    let db = collab_db_path(&app)?;
    db::list_connected_accounts(&db)
}

#[tauri::command]
fn hub_save_account(
    app: AppHandle,
    account: ConnectedAccount,
    secret_token: Option<String>,
) -> Result<(), String> {
    let db = collab_db_path(&app)?;
    db::upsert_connected_account(&db, &account)?;
    if let Some(secret) = secret_token {
        if !secret.trim().is_empty() {
            let vpath = vault_file_path(&app)?;
            vault::save_secret(&vpath, &account.id, secret.trim())?;
        }
    }
    Ok(())
}

#[tauri::command]
fn hub_get_account_secret(app: AppHandle, account_id: String) -> Result<Option<String>, String> {
    let vpath = vault_file_path(&app)?;
    Ok(vault::get_secret(&vpath, &account_id))
}

#[tauri::command]
fn hub_delete_account(app: AppHandle, account_id: String) -> Result<(), String> {
    let db = collab_db_path(&app)?;
    db::delete_connected_account(&db, &account_id)?;
    let vpath = vault_file_path(&app)?;
    let _ = vault::delete_secret(&vpath, &account_id);
    Ok(())
}

fn parse_naver_vault_config(
    email_or_id: &str,
    raw_secret: &str,
) -> naver_mail_caldav::NaverServerConfig {
    if let Ok(mut parsed) =
        serde_json::from_str::<naver_mail_caldav::NaverServerConfig>(raw_secret)
    {
        if parsed.login_id.trim().is_empty() {
            parsed.login_id = email_or_id.to_string();
        }
        return parsed;
    }
    naver_mail_caldav::NaverServerConfig {
        login_id: email_or_id.to_string(),
        app_password: raw_secret.to_string(),
        ..Default::default()
    }
}

fn sanitize_cache_filename(name: &str) -> String {
    let s: String = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            other => other,
        })
        .collect();
    let trimmed = s.trim().trim_matches('.');
    if trimmed.is_empty() {
        "attachment.bin".to_string()
    } else {
        trimmed.to_string()
    }
}

#[tauri::command]
async fn hub_test_naver_connection(
    config: naver_mail_caldav::NaverServerConfig,
) -> Result<naver_mail_caldav::NaverConnectionTestResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        naver_mail_caldav::test_naver_connection(&config)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn hub_detect_outlook_local_accounts() -> Result<Vec<outlook_local::OutlookLocalAccount>, String> {
    tauri::async_runtime::spawn_blocking(outlook_local::detect_accounts)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn hub_test_outlook_local_connection(
    email: String,
) -> Result<outlook_local::OutlookLocalTestOutput, String> {
    tauri::async_runtime::spawn_blocking(move || outlook_local::test_connection(&email))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncBackendLogPayload {
    account_id: String,
    level: String,
    message: String,
}

fn emit_sync_backend_log(
    app: &AppHandle,
    account_id: &str,
    level: &str,
    message: impl Into<String>,
) {
    let payload = SyncBackendLogPayload {
        account_id: account_id.to_string(),
        level: level.to_string(),
        message: message.into(),
    };
    let _ = app.emit_to("main", "marhhub:sync-backend-log", payload);
}

#[tauri::command]
async fn hub_sync_outlook_local(
    app: AppHandle,
    account_id: String,
    email: String,
    limit: Option<usize>,
) -> Result<MailSyncOutcome, String> {
    let t_cmd = std::time::Instant::now();
    let db = collab_db_path(&app)?;
    let mut cache_base = resolve_active_data_dir(&app)?;
    cache_base.push("mail_cache");
    cache_base.push(sanitize_cache_filename(&account_id));

    let t_ids = std::time::Instant::now();
    let existing_uids = db::list_account_external_ids(&db, &account_id).unwrap_or_default();
    emit_sync_backend_log(
        &app,
        &account_id,
        "info",
        format!(
            "DB: Loaded {} existing message ID(s) ({}ms).",
            existing_uids.len(),
            t_ids.elapsed().as_millis()
        ),
    );

    let email_clone = email.clone();
    let cache_clone = cache_base.clone();
    let fetch_limit = limit.unwrap_or(50);
    let app_for_log = app.clone();
    let acc_for_log = account_id.clone();
    let progress_cb: outlook_local::ProgressCallback = std::sync::Arc::new(move |level, msg| {
        emit_sync_backend_log(&app_for_log, &acc_for_log, level, msg);
    });

    let batch = tauri::async_runtime::spawn_blocking(move || {
        outlook_local::fetch_unsynced_messages_with_progress(
            &email_clone,
            fetch_limit,
            &existing_uids,
            &cache_clone,
            Some(progress_cb),
        )
    })
    .await
    .map_err(|e| e.to_string())??;

    let fetched_count = batch.messages.len();
    let remaining_count = batch.remaining_unsynced;
    let mut new_count = 0usize;
    let t_db = std::time::Instant::now();
    if fetched_count > 0 {
        emit_sync_backend_log(
            &app,
            &account_id,
            "step",
            format!("DB: Saving {fetched_count} fetched message(s)..."),
        );
    }

    for m in batch.messages {
        let short_id = if m.entry_id.len() > 28 {
            &m.entry_id[m.entry_id.len() - 28..]
        } else {
            &m.entry_id
        };
        let uid_safe = sanitize_cache_filename(short_id);
        let mut att_metas = Vec::new();

        for (idx, att) in m.attachments.iter().enumerate() {
            let lower = att.file_name.to_lowercase();
            let is_zip = lower.ends_with(".zip");
            let mime = if lower.ends_with(".pdf") {
                "application/pdf"
            } else if lower.ends_with(".png") {
                "image/png"
            } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
                "image/jpeg"
            } else if is_zip {
                "application/zip"
            } else {
                "application/octet-stream"
            };
            att_metas.push(AttachmentMeta {
                id: format!("outlook-att-{}-{}-{}", account_id, uid_safe, idx),
                file_name: att.file_name.clone(),
                mime_type: mime.to_string(),
                size_bytes: att.size_bytes,
                is_archive: is_zip,
                source_local_path: Some(att.local_path.clone()),
                demo_content: None,
            });
        }

        let sender_domain = m
            .sender_address
            .split_once('@')
            .map(|(_, d)| d.to_string())
            .unwrap_or_else(|| "Outlook".to_string());

        let snippet: String = m
            .body_text
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .chars()
            .take(180)
            .collect();

        let triage_folder = if m.triage_folder.trim().is_empty() {
            "inbox".to_string()
        } else {
            m.triage_folder.trim().to_lowercase()
        };

        let msg = UnifiedMessageRecord {
            id: format!("mail-{}-{}", account_id, uid_safe),
            provider: "outlook-local".to_string(),
            account_id: account_id.clone(),
            external_id: m.entry_id,
            kind: "email".to_string(),
            sender_name: m.sender_name,
            sender_address: m.sender_address,
            sender_org: sender_domain,
            subject: m.subject,
            snippet,
            body_text: m.body_text,
            body_html: m.body_html,
            received_at: m.received_at,
            is_unread: m.is_unread,
            is_starred: false,
            tags: Vec::new(),
            deep_link_url: String::new(),
            attachments: att_metas,
            intake_count: 0,
            triage_folder,
            has_list_unsubscribe: false,
            is_auto_submitted: false,
            to_recipients: m.to_recipients,
            cc_recipients: m.cc_recipients,
            rfc_message_id: m.rfc_message_id,
            in_reply_to: m.in_reply_to,
            references_header: m.references,
            conversation_id: m.conversation_id,
        };
        if db::insert_message(&db, &msg)? {
            new_count += 1;
        }
    }
    if fetched_count > 0 {
        emit_sync_backend_log(
            &app,
            &account_id,
            "info",
            format!(
                "DB: Saved {new_count} new message(s) out of {fetched_count} ({}ms).",
                t_db.elapsed().as_millis()
            ),
        );
    }

    // Automatically repair existing Outlook Local messages whose body_html still contains unresolved cid: images
    if let Ok(broken_rows) = db::list_outlook_messages_with_unresolved_cid(&db, &account_id, 40) {
        if !broken_rows.is_empty() {
            let broken_len = broken_rows.len();
            let t_repair = std::time::Instant::now();
            emit_sync_backend_log(
                &app,
                &account_id,
                "step",
                format!("COM: Repairing unresolved inline cid: images for {broken_len} existing message(s)..."),
            );
            let repair_inputs: Vec<outlook_local::OutlookRepairInput> = broken_rows
                .into_iter()
                .map(|(message_id, entry_id)| outlook_local::OutlookRepairInput {
                    message_id,
                    entry_id,
                })
                .collect();
            let repaired = tauri::async_runtime::spawn_blocking(move || {
                outlook_local::repair_inline_images(&repair_inputs)
            })
            .await
            .ok()
            .and_then(|r| r.ok())
            .unwrap_or_default();
            let repaired_len = repaired.len();
            for rep in repaired {
                let _ = db::update_message_body_html(&db, &rep.message_id, &rep.body_html);
            }
            emit_sync_backend_log(
                &app,
                &account_id,
                "info",
                format!(
                    "COM: Inline image repair finished — {repaired_len}/{broken_len} updated ({}ms).",
                    t_repair.elapsed().as_millis()
                ),
            );
        }
    }

    emit_sync_backend_log(
        &app,
        &account_id,
        "info",
        format!(
            "Outlook Local batch completed in {}ms.",
            t_cmd.elapsed().as_millis()
        ),
    );

    Ok(MailSyncOutcome {
        fetched_count,
        new_count,
        remaining_count,
    })
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct MailSyncOutcome {
    fetched_count: usize,
    new_count: usize,
    remaining_count: usize,
}

#[tauri::command]
async fn hub_sync_naver_imap(
    app: AppHandle,
    account_id: String,
    email: String,
    provider: Option<String>,
    limit: Option<usize>,
) -> Result<MailSyncOutcome, String> {
    let vpath = vault_file_path(&app)?;
    let raw_secret = vault::get_secret(&vpath, &account_id).ok_or_else(|| {
        "No Application Password stored in encrypted vault for this mail account.".to_string()
    })?;
    let cfg = parse_naver_vault_config(&email, &raw_secret);
    let cfg_for_isolate = cfg.clone();
    let db = collab_db_path(&app)?;
    let eff_provider = provider
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "naver-personal".to_string());

    let webmail_url = match eff_provider.as_str() {
        "google" => "https://mail.google.com",
        "yandex" => "https://mail.yandex.com",
        "daum" => "https://mail.daum.net",
        "naver-personal" => "https://mail.naver.com",
        _ => "",
    };

    let mut cache_base = resolve_active_data_dir(&app)?;
    cache_base.push("mail_cache");
    cache_base.push(sanitize_cache_filename(&account_id));

    let t_cmd = std::time::Instant::now();
    let chat_db = chat_db_path(&app)?;
    let _ = chat_db::init_chat_db(&chat_db);
    let mut existing_uids = db::list_account_external_ids(&db, &account_id).unwrap_or_default();
    if let Ok(chat_uids) = chat_db::list_account_external_uids(&chat_db, &account_id) {
        existing_uids.extend(chat_uids);
    }

    let proto_label = if cfg.protocol.eq_ignore_ascii_case("pop3") {
        format!("POP3S {}:{}", cfg.pop3_host, cfg.pop3_port)
    } else {
        format!("IMAPS {}:{}", cfg.imap_host, cfg.imap_port)
    };
    emit_sync_backend_log(
        &app,
        &account_id,
        "step",
        format!(
            "Mail: Loaded {} existing UID(s); fetching via {proto_label}...",
            existing_uids.len()
        ),
    );
    let t_fetch = std::time::Instant::now();
    let batch = tauri::async_runtime::spawn_blocking(move || {
        naver_mail_caldav::fetch_unsynced_messages(&cfg, limit.unwrap_or(50), &existing_uids)
    })
    .await
    .map_err(|e| e.to_string())??;

    let fetched_count = batch.messages.len();
    let remaining_count = batch.remaining_unsynced;
    emit_sync_backend_log(
        &app,
        &account_id,
        "info",
        format!(
            "Mail: Server fetch finished in {}ms ({fetched_count} fetched, {remaining_count} remaining).",
            t_fetch.elapsed().as_millis()
        ),
    );
    let t_db = std::time::Instant::now();
    let mut new_count = 0usize;
    let mut chat_uids_to_isolate: Vec<String> = Vec::new();
    for m in batch.messages {
        let uid_safe = sanitize_cache_filename(&m.uid);
        let msg_cache_dir = cache_base.join(&uid_safe);
        let mut att_metas = Vec::new();

        if !m.attachments.is_empty() {
            std::fs::create_dir_all(&msg_cache_dir).ok();
        }

        for (idx, att) in m.attachments.iter().enumerate() {
            let clean_name = sanitize_cache_filename(&att.file_name);
            let cached_file = msg_cache_dir.join(&clean_name);
            let _ = std::fs::write(&cached_file, &att.bytes);
            let is_zip = clean_name.to_lowercase().ends_with(".zip");

            att_metas.push(AttachmentMeta {
                id: format!("mail-att-{}-{}-{}", account_id, uid_safe, idx),
                file_name: att.file_name.clone(),
                mime_type: att.mime_type.clone(),
                size_bytes: att.bytes.len() as u64,
                is_archive: is_zip,
                source_local_path: Some(cached_file.to_string_lossy().to_string()),
                demo_content: None,
            });
        }

        // Route zero-server chat emails (X-MarhHub-Chat / X-MarhHub-Room-ID / reply to chat thread)
        // directly into dedicated chat.db instead of polluting collab.db Inbox!
        let matched_chat_room = chat_db::find_room_for_incoming(
            &chat_db,
            &account_id,
            m.marhhub_room_id.as_deref(),
            m.in_reply_to.as_deref(),
            m.references.as_deref(),
        )
        .unwrap_or(None);
        let is_chat_mail = m.marhhub_chat.is_some()
            || m.marhhub_room_id.is_some()
            || matched_chat_room.is_some()
            || m.subject.contains("[MarhHub Chat]");

        if is_chat_mail {
            if m.triage_folder != "inbox" {
                continue;
            }
            let room_id = if let Some(existing_rid) = matched_chat_room {
                existing_rid
            } else if let Some(explicit_rid) = m.marhhub_room_id.as_deref().filter(|s| !s.trim().is_empty()) {
                let p = ChatParticipant {
                    name: if m.sender_name.trim().is_empty() {
                        m.sender_address.clone()
                    } else {
                        m.sender_name.clone()
                    },
                    email: m.sender_address.to_lowercase(),
                };
                let p_name = p.name.clone();
                // Avoid room ID collision if both sender and receiver accounts share the same chat.db
                let target_rid = format!("{}-{}", explicit_rid.trim(), account_id);
                chat_db::ensure_room_with_id(&chat_db, &target_rid, &p_name, vec![p], &account_id)
                    .unwrap_or(target_rid)
            } else {
                let p = ChatParticipant {
                    name: if m.sender_name.trim().is_empty() {
                        m.sender_address.clone()
                    } else {
                        m.sender_name.clone()
                    },
                    email: m.sender_address.to_lowercase(),
                };
                let p_name = p.name.clone();
                chat_db::create_or_get_chat_room(&chat_db, &p_name, vec![p], &account_id)
                    .map(|r| r.id)
                    .unwrap_or_else(|_| format!("room-{}", sanitize_cache_filename(&m.sender_address)))
            };

            let clean_body = naver_mail_caldav::strip_chat_quoted_reply(&m.body_text);
            let msg_id = format!("chat-msg-{}-{}", account_id, uid_safe);
            let direction = if m.sender_address.eq_ignore_ascii_case(&email) {
                "outgoing".to_string()
            } else {
                "incoming".to_string()
            };
            let chat_rec = ChatMessageRecord {
                id: msg_id.clone(),
                room_id: room_id.clone(),
                account_id: account_id.clone(),
                external_uid: m.uid.clone(),
                rfc_message_id: m.message_id.unwrap_or_default(),
                in_reply_to: m.in_reply_to.unwrap_or_default(),
                direction,
                sender_name: m.sender_name,
                sender_address: m.sender_address,
                body_text: clean_body,
                body_html: m.body_html,
                raw_body_text: m.body_text,
                attachments: att_metas,
                sent_at: m.received_at,
                is_pinned: false,
                intake_count: 0,
                marhnote_deep_link: format!("marhhub://chat/room/{}/msg/{}", room_id, msg_id),
            };
            if chat_db::insert_chat_message(&chat_db, &chat_rec)? {
                new_count += 1;
            }
            if !m.uid.trim().is_empty() {
                chat_uids_to_isolate.push(m.uid.clone());
            }
            continue;
        }

        let sender_domain = m
            .sender_address
            .split_once('@')
            .map(|(_, d)| d.to_string())
            .unwrap_or_else(|| "Mail".to_string());

        let triage_folder = if m.triage_folder.trim().is_empty() {
            "inbox".to_string()
        } else {
            m.triage_folder.trim().to_lowercase()
        };
        let is_sent_or_draft = matches!(triage_folder.as_str(), "sent" | "draft");
        let display_sender_name = if is_sent_or_draft && !m.to_recipients.trim().is_empty() {
            format!("To: {}", m.to_recipients.trim())
        } else {
            m.sender_name
        };

        let msg = UnifiedMessageRecord {
            id: format!("mail-{}-{}", account_id, uid_safe),
            provider: eff_provider.clone(),
            account_id: account_id.clone(),
            external_id: m.uid.clone(),
            kind: "email".to_string(),
            sender_name: display_sender_name,
            sender_address: m.sender_address,
            sender_org: sender_domain,
            subject: m.subject,
            snippet: m.snippet,
            body_text: m.body_text,
            body_html: m.body_html,
            received_at: m.received_at,
            is_unread: !is_sent_or_draft,
            is_starred: false,
            tags: Vec::new(),
            deep_link_url: webmail_url.to_string(),
            attachments: att_metas,
            intake_count: 0,
            triage_folder,
            has_list_unsubscribe: m.has_list_unsubscribe,
            is_auto_submitted: m.is_auto_submitted,
            to_recipients: m.to_recipients,
            cc_recipients: m.cc_recipients,
            rfc_message_id: m.message_id.unwrap_or_default(),
            in_reply_to: m.in_reply_to.unwrap_or_default(),
            references_header: m.references.unwrap_or_default(),
            conversation_id: String::new(),
        };
        if db::insert_message(&db, &msg)? {
            new_count += 1;
        }
    }
    if fetched_count > 0 {
        emit_sync_backend_log(
            &app,
            &account_id,
            "info",
            format!(
                "DB: Saved {new_count} new message(s) ({}ms; batch total {}ms).",
                t_db.elapsed().as_millis(),
                t_cmd.elapsed().as_millis()
            ),
        );
    }

    // Phase 2: Isolate/remove newly received chat emails out of Webmail INBOX
    // - IMAP accounts: move to `MarhHub-Chats` folder
    // - POP3 accounts: issue POP3 `DELE` for the already-saved chat UIDLs
    if !chat_uids_to_isolate.is_empty() {
        let is_imap = cfg_for_isolate.protocol.eq_ignore_ascii_case("imap");
        if is_imap && !cfg_for_isolate.imap_host.trim().is_empty() {
            tauri::async_runtime::spawn_blocking(move || {
                let _ = naver_mail_caldav::imap_move_inbox_uids_to_chat_folder(
                    &cfg_for_isolate,
                    &chat_uids_to_isolate,
                    "MarhHub-Chats",
                );
            });
        } else if !is_imap && !cfg_for_isolate.pop3_host.trim().is_empty() {
            tauri::async_runtime::spawn_blocking(move || {
                let _ = naver_mail_caldav::pop3_delete_uids(
                    &cfg_for_isolate,
                    &chat_uids_to_isolate,
                );
            });
        }
    }

    Ok(MailSyncOutcome {
        fetched_count,
        new_count,
        remaining_count,
    })
}

#[tauri::command]
async fn hub_get_message_by_id(
    app: AppHandle,
    message_id: String,
) -> Result<Option<UnifiedMessageRecord>, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::get_message_by_id(&db, &message_id))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_list_thread_messages(
    app: AppHandle,
    message_id: String,
) -> Result<Vec<UnifiedMessageRecord>, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::list_thread_messages(&db, &message_id))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_list_email_memos(
    app: AppHandle,
    message_id: Option<String>,
    query: Option<String>,
) -> Result<Vec<EmailMemoRecord>, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        db::list_email_memos(&db, message_id.as_deref(), query.as_deref())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_upsert_email_memo(
    app: AppHandle,
    memo_id: Option<String>,
    message_id: String,
    content: String,
) -> Result<EmailMemoRecord, String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        db::upsert_email_memo(&db, memo_id.as_deref(), &message_id, &content)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn hub_delete_email_memo(app: AppHandle, memo_id: String) -> Result<(), String> {
    let db = collab_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || db::delete_email_memo(&db, &memo_id))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

fn percent_encode_query(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

fn open_compose_window_internal(
    app: &AppHandle,
    mode: String,
    message_id: Option<String>,
    to_emails: Option<String>,
    attachments: Option<Vec<String>>,
    initial_subject: Option<String>,
    initial_body: Option<String>,
) -> Result<String, String> {
    let title = match mode.as_str() {
        "reply" => "Reply — MarhHub",
        "reply-all" => "Reply All — MarhHub",
        "forward" => "Forward — MarhHub",
        "draft" => "Edit Draft — MarhHub",
        _ => "New Mail — MarhHub",
    };

    let att_infos = attachments
        .as_deref()
        .map(mhzipy_bridge::build_local_attachment_infos)
        .unwrap_or_default();
    let has_payload = !att_infos.is_empty()
        || initial_subject.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false)
        || initial_body.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false);

    // Fast path (<20ms): reuse pre-warmed hidden Compose window if available and not currently visible
    if let Some(warm_win) = app.get_webview_window("compose-warm") {
        let is_vis = warm_win.is_visible().unwrap_or(true);
        if !is_vis {
            let _ = warm_win.set_title(title);
            let _ = warm_win.emit(
                "marhhub:compose-open",
                serde_json::json!({
                    "mode": mode,
                    "messageId": message_id,
                    "toEmails": to_emails,
                    "attachments": att_infos,
                    "initialSubject": initial_subject,
                    "initialBody": initial_body,
                }),
            );
            let _ = warm_win.center();
            let _ = warm_win.show();
            let _ = warm_win.unminimize();
            let _ = warm_win.set_focus();
            return Ok("compose-warm".to_string());
        }
    }

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let label = format!("compose-{stamp}");

    if has_payload {
        mhzipy_bridge::set_pending_compose_payload(
            &label,
            mhzipy_bridge::PendingComposePayload {
                attachments: att_infos,
                subject: initial_subject,
                body: initial_body,
            },
        );
    }

    let mut url = format!("index.html?window=compose&mode={mode}");
    if let Some(mid) = message_id.filter(|s| !s.trim().is_empty()) {
        url.push_str(&format!("&msgId={}", percent_encode_query(mid.trim())));
    }
    if let Some(to) = to_emails.filter(|s| !s.trim().is_empty()) {
        url.push_str(&format!("&to={}", percent_encode_query(to.trim())));
    }

    WebviewWindowBuilder::new(app, &label, WebviewUrl::App(PathBuf::from(url)))
        .title(title)
        .inner_size(1040.0, 760.0)
        .min_inner_size(760.0, 560.0)
        .decorations(false)
        .disable_drag_drop_handler()
        .center()
        .resizable(true)
        .build()
        .map_err(|e| format!("Failed to open compose window: {e}"))?;

    Ok(label)
}

#[tauri::command]
async fn hub_open_compose_window(
    app: AppHandle,
    mode: String,
    message_id: Option<String>,
    to_emails: Option<String>,
    attachments: Option<Vec<String>>,
    initial_subject: Option<String>,
    initial_body: Option<String>,
) -> Result<String, String> {
    open_compose_window_internal(
        &app,
        mode,
        message_id,
        to_emails,
        attachments,
        initial_subject,
        initial_body,
    )
}

#[tauri::command]
fn hub_take_pending_compose_payload(window: Window) -> Option<mhzipy_bridge::PendingComposePayload> {
    mhzipy_bridge::take_pending_compose_payload(window.label())
}

#[tauri::command]
async fn hub_pick_compose_attachments(
    app: AppHandle,
) -> Result<Vec<mhzipy_bridge::LocalAttachmentInfo>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app.dialog().file().blocking_pick_files();
    let Some(files) = picked else {
        return Ok(Vec::new());
    };
    let paths: Vec<String> = files
        .into_iter()
        .filter_map(|fp| fp.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
        .collect();
    Ok(mhzipy_bridge::build_local_attachment_infos(&paths))
}

#[tauri::command]
fn hub_inspect_local_files(paths: Vec<String>) -> Vec<mhzipy_bridge::LocalAttachmentInfo> {
    mhzipy_bridge::build_local_attachment_infos(&paths)
}

#[tauri::command]
async fn hub_start_file_drag(app: AppHandle, file_path: String) -> Result<bool, String> {
    let (tx, rx) = std::sync::mpsc::channel::<Result<bool, String>>();
    let path_clone = file_path.clone();
    app.run_on_main_thread(move || {
        let res = os_file_drag::start_file_drag(&path_clone);
        let _ = tx.send(res);
    })
    .map_err(|e| format!("Failed to dispatch file drag on UI thread: {e}"))?;

    tauri::async_runtime::spawn_blocking(move || {
        rx.recv()
            .map_err(|_| "File drag operation channel closed.".to_string())?
    })
    .await
    .map_err(|e| format!("File drag join error: {e}"))?
}

fn open_viewer_window_internal(
    app: &AppHandle,
    message_id: String,
    title_hint: Option<String>,
) -> Result<String, String> {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let label = format!("viewer-{stamp}");
    let clean_title = title_hint
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| format!("{s} — MarhHub"))
        .unwrap_or_else(|| "Email Viewer — MarhHub".to_string());

    let url = format!(
        "index.html?window=viewer&msgId={}",
        percent_encode_query(message_id.trim())
    );

    WebviewWindowBuilder::new(app, &label, WebviewUrl::App(PathBuf::from(url)))
        .title(&clean_title)
        .inner_size(980.0, 760.0)
        .min_inner_size(640.0, 480.0)
        .decorations(false)
        .disable_drag_drop_handler()
        .center()
        .resizable(true)
        .build()
        .map_err(|e| format!("Failed to open email viewer window: {e}"))?;

    Ok(label)
}

#[tauri::command]
async fn hub_open_viewer_window(
    app: AppHandle,
    message_id: String,
    title_hint: Option<String>,
) -> Result<String, String> {
    open_viewer_window_internal(&app, message_id, title_hint)
}

#[tauri::command]
async fn hub_open_preferences_window(
    app: AppHandle,
    section: Option<String>,
    subtab: Option<String>,
) -> Result<String, String> {
    let sec = section.unwrap_or_else(|| "email".to_string());
    let sub = subtab.unwrap_or_else(|| "general".to_string());

    if let Some(existing) = app.get_webview_window("preferences") {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        let _ = existing.emit(
            "marhhub:preferences-navigate",
            serde_json::json!({ "section": sec, "subtab": sub }),
        );
        return Ok("preferences".to_string());
    }

    let url = format!("index.html?window=preferences&section={sec}&subtab={sub}");
    WebviewWindowBuilder::new(&app, "preferences", WebviewUrl::App(PathBuf::from(url)))
        .title("Preferences — MarhHub")
        .inner_size(940.0, 680.0)
        .min_inner_size(760.0, 520.0)
        .decorations(false)
        .center()
        .resizable(true)
        .build()
        .map_err(|e| format!("Failed to open preferences window: {e}"))?;

    Ok("preferences".to_string())
}

#[tauri::command]
fn hub_emit_preferences_updated(app: AppHandle) -> Result<(), String> {
    app.emit_to("main", "marhhub:preferences-updated", ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn hub_open_triage_lab_window(
    app: AppHandle,
    folder_id: Option<String>,
    folder_label: Option<String>,
) -> Result<String, String> {
    let fid = folder_id.unwrap_or_else(|| "inbox".to_string());
    let flabel = folder_label.unwrap_or_else(|| "Inbox".to_string());

    if let Some(existing) = app.get_webview_window("triage-lab") {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        let _ = existing.emit(
            "marhhub:triage-lab-navigate",
            serde_json::json!({ "folderId": fid, "folderLabel": flabel }),
        );
        return Ok("triage-lab".to_string());
    }

    let pct_encode = |s: &str| -> String {
        let mut out = String::with_capacity(s.len());
        for b in s.as_bytes() {
            if b.is_ascii_alphanumeric() || matches!(*b, b'-' | b'_' | b'.' | b'~') {
                out.push(*b as char);
            } else {
                out.push_str(&format!("%{:02X}", b));
            }
        }
        out
    };
    let enc_fid = pct_encode(&fid);
    let enc_label = pct_encode(&flabel);
    let url = format!("index.html?window=triage-lab&folder={enc_fid}&label={enc_label}");
    WebviewWindowBuilder::new(&app, "triage-lab", WebviewUrl::App(PathBuf::from(url)))
        .title("Smart Triage Calibration Lab — MarhHub")
        .inner_size(1100.0, 760.0)
        .min_inner_size(760.0, 520.0)
        .decorations(false)
        .center()
        .resizable(true)
        .build()
        .map_err(|e| format!("Failed to open Smart Triage Calibration Lab window: {e}"))?;

    Ok("triage-lab".to_string())
}

#[tauri::command]
fn hub_emit_triage_lab_updated(app: AppHandle, mail_changed: Option<bool>) -> Result<(), String> {
    let _ = app.emit_to("main", "marhhub:triage-lab-updated", ());
    if mail_changed.unwrap_or(false) {
        let _ = app.emit_to("main", "marhhub:mail-sent", ());
    }
    Ok(())
}

#[tauri::command]
async fn hub_open_mail_rules_window(
    app: AppHandle,
    folder_id: Option<String>,
    seed_msg_id: Option<String>,
) -> Result<String, String> {
    let fid = folder_id.unwrap_or_else(|| "inbox".to_string());
    let seed = seed_msg_id.unwrap_or_default();

    if let Some(existing) = app.get_webview_window("mail-rules") {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        let _ = existing.emit(
            "marhhub:mail-rules-navigate",
            serde_json::json!({
                "folderId": fid,
                "seedMessageId": if seed.is_empty() { serde_json::Value::Null } else { serde_json::Value::String(seed) }
            }),
        );
        return Ok("mail-rules".to_string());
    }

    let pct_encode = |s: &str| -> String {
        let mut out = String::with_capacity(s.len());
        for b in s.as_bytes() {
            if b.is_ascii_alphanumeric() || matches!(*b, b'-' | b'_' | b'.' | b'~') {
                out.push(*b as char);
            } else {
                out.push_str(&format!("%{:02X}", b));
            }
        }
        out
    };
    let enc_fid = pct_encode(&fid);
    let url = if seed.is_empty() {
        format!("index.html?window=mail-rules&folder={enc_fid}")
    } else {
        let enc_seed = pct_encode(&seed);
        format!("index.html?window=mail-rules&folder={enc_fid}&seedMsgId={enc_seed}")
    };
    WebviewWindowBuilder::new(&app, "mail-rules", WebviewUrl::App(PathBuf::from(url)))
        .title("Mail Rules — MarhHub")
        .inner_size(980.0, 680.0)
        .min_inner_size(740.0, 500.0)
        .decorations(false)
        .center()
        .resizable(true)
        .build()
        .map_err(|e| format!("Failed to open Mail Rules window: {e}"))?;

    Ok("mail-rules".to_string())
}

#[tauri::command]
fn hub_emit_mail_rules_updated(app: AppHandle, mail_changed: Option<bool>) -> Result<(), String> {
    if mail_changed.unwrap_or(false) {
        let _ = app.emit_to("main", "marhhub:mail-sent", ());
    }
    Ok(())
}

#[tauri::command]
async fn hub_open_thread_flow_window(
    app: AppHandle,
    message_id: String,
    title_hint: Option<String>,
) -> Result<String, String> {
    let mid = message_id.trim().to_string();
    if mid.is_empty() {
        return Err("Message ID is required.".to_string());
    }

    if let Some(existing) = app.get_webview_window("thread-flow") {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        let _ = existing.emit(
            "marhhub:thread-flow-navigate",
            serde_json::json!({ "messageId": mid }),
        );
        return Ok("thread-flow".to_string());
    }

    let enc_mid = percent_encode_query(&mid);
    let url = format!("index.html?window=thread-flow&msgId={enc_mid}");
    let title = title_hint
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(|s| format!("Thread Flow: {s} — MarhHub"))
        .unwrap_or_else(|| "Thread Flow — MarhHub".to_string());

    WebviewWindowBuilder::new(&app, "thread-flow", WebviewUrl::App(PathBuf::from(url)))
        .title(&title)
        .inner_size(1140.0, 760.0)
        .min_inner_size(820.0, 520.0)
        .decorations(false)
        .center()
        .resizable(true)
        .build()
        .map_err(|e| format!("Failed to open Thread Flow window: {e}"))?;

    Ok("thread-flow".to_string())
}

#[tauri::command]
fn hub_emit_thread_flow_select_message(
    app: AppHandle,
    message_id: String,
    folder_id: String,
) -> Result<(), String> {
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.unminimize();
        let _ = main_win.show();
        let _ = main_win.set_focus();
    }
    let _ = app.emit_to(
        "main",
        "marhhub:thread-flow-select",
        serde_json::json!({
            "messageId": message_id,
            "folderId": folder_id,
        }),
    );
    Ok(())
}

#[tauri::command]
async fn hub_open_sync_log_window(app: AppHandle) -> Result<String, String> {
    if let Some(existing) = app.get_webview_window("sync-log") {
        let _ = existing.unminimize();
        let _ = existing.show();
        return Ok("sync-log".to_string());
    }

    WebviewWindowBuilder::new(
        &app,
        "sync-log",
        WebviewUrl::App(PathBuf::from("index.html?window=sync-log")),
    )
    .title("Mail Sync Activity — MarhHub")
    .inner_size(800.0, 580.0)
    .min_inner_size(560.0, 380.0)
    .decorations(false)
    .center()
    .resizable(true)
    .build()
    .map_err(|e| format!("Failed to open Sync Activity window: {e}"))?;

    Ok("sync-log".to_string())
}

#[tauri::command]
fn hub_emit_sync_log_updated(app: AppHandle, payload: serde_json::Value) -> Result<(), String> {
    let _ = app.emit_to("sync-log", "marhhub:sync-log-updated", payload);
    Ok(())
}

#[tauri::command]
fn hub_emit_sync_log_stop(app: AppHandle) -> Result<(), String> {
    let _ = app.emit_to("main", "marhhub:sync-log-stop", ());
    Ok(())
}

#[tauri::command]
fn hub_save_draft(
    app: AppHandle,
    draft_id: Option<String>,
    account_id: String,
    from_email: String,
    to: Vec<String>,
    cc: Vec<String>,
    subject: String,
    body_text: String,
    body_html: Option<String>,
) -> Result<String, String> {
    let db = collab_db_path(&app)?;
    let now_iso = chrono::Utc::now().to_rfc3339();
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let final_id = draft_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("draft-{stamp}"));

    let provider = db::list_connected_accounts(&db)
        .ok()
        .and_then(|accs| accs.into_iter().find(|a| a.id == account_id))
        .map(|a| a.provider)
        .unwrap_or_else(|| "custom-mail".to_string());

    let to_summary = if to.is_empty() {
        "(No Recipient)".to_string()
    } else {
        to.join(", ")
    };
    let snippet: String = body_text
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(160)
        .collect();

    let existing_external_id = db::get_message_by_id(&db, &final_id)
        .ok()
        .flatten()
        .map(|m| m.external_id)
        .filter(|eid| !eid.trim().is_empty() && !eid.starts_with("draft-"));

    let draft_record = UnifiedMessageRecord {
        id: final_id.clone(),
        provider: provider.clone(),
        account_id: account_id.clone(),
        external_id: existing_external_id
            .clone()
            .unwrap_or_else(|| final_id.clone()),
        kind: "email".to_string(),
        sender_name: format!("To: {}", to_summary),
        sender_address: from_email.clone(),
        sender_org: if cc.is_empty() {
            "Draft".to_string()
        } else {
            format!("Cc: {}", cc.join(", "))
        },
        subject: if subject.trim().is_empty() {
            "(No Subject)".to_string()
        } else {
            subject.clone()
        },
        snippet,
        body_text: body_text.clone(),
        body_html: body_html.clone().unwrap_or_default(),
        received_at: now_iso,
        is_unread: false,
        is_starred: false,
        tags: Vec::new(),
        deep_link_url: String::new(),
        attachments: Vec::new(),
        intake_count: 0,
        triage_folder: "draft".to_string(),
        has_list_unsubscribe: false,
        is_auto_submitted: false,
        to_recipients: to_summary,
        cc_recipients: cc.join(", "),
        rfc_message_id: String::new(),
        in_reply_to: String::new(),
        references_header: String::new(),
        conversation_id: String::new(),
    };
    db::insert_message(&db, &draft_record)?;
    let _ = app.emit_to("main", "marhhub:mail-sent", ());

    // Best-effort background sync to remote Drafts folder (Outlook Classic COM -> Exchange Online/OWA, or IMAP Drafts)
    if provider == "outlook-local" {
        let app_handle = app.clone();
        let db_for_sync = db.clone();
        let sync_draft_id = final_id.clone();
        let sync_from = from_email.clone();
        let sync_existing_entry = existing_external_id;
        let sync_to = to.clone();
        let sync_cc = cc.clone();
        let sync_subject = subject.clone();
        let sync_text = body_text.clone();
        let sync_html = body_html.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let res = outlook_local::save_draft(
                &sync_from,
                sync_existing_entry.as_deref(),
                &sync_to,
                &sync_cc,
                &sync_subject,
                &sync_text,
                sync_html.as_deref(),
            );
            let payload = match res {
                Ok(saved) => {
                    let _ = db::update_message_external_id(
                        &db_for_sync,
                        &sync_draft_id,
                        &saved.entry_id,
                    );
                    serde_json::json!({
                        "draftId": sync_draft_id,
                        "ok": true,
                        "folder": saved.folder,
                    })
                }
                Err(err) => serde_json::json!({
                    "draftId": sync_draft_id,
                    "ok": false,
                    "error": err,
                }),
            };
            let _ = app_handle.emit("marhhub:draft-remote-sync", payload);
        });
    } else if !account_id.trim().is_empty() && from_email.contains('@') {
        if let Ok(vpath) = vault_file_path(&app) {
            if let Some(raw_secret) = vault::get_secret(&vpath, &account_id) {
                let cfg = parse_naver_vault_config(&from_email, &raw_secret);
                if !cfg.imap_host.trim().is_empty() {
                    let app_handle = app.clone();
                    let sync_draft_id = final_id.clone();
                    let sync_from = from_email.clone();
                    let sync_to = to.clone();
                    let sync_cc = cc.clone();
                    let sync_subject = subject.clone();
                    let sync_text = body_text.clone();
                    let sync_html = body_html.clone();
                    tauri::async_runtime::spawn_blocking(move || {
                        let res = naver_mail_caldav::imap_save_draft_message(
                            &cfg,
                            &sync_draft_id,
                            &sync_from,
                            &sync_to,
                            &sync_cc,
                            &sync_subject,
                            &sync_text,
                            sync_html.as_deref(),
                        );
                        let payload = match res {
                            Ok(folder) => serde_json::json!({
                                "draftId": sync_draft_id,
                                "ok": true,
                                "folder": folder,
                            }),
                            Err(err) => serde_json::json!({
                                "draftId": sync_draft_id,
                                "ok": false,
                                "error": err,
                            }),
                        };
                        let _ = app_handle.emit("marhhub:draft-remote-sync", payload);
                    });
                }
            }
        }
    }

    Ok(final_id)
}

#[tauri::command]
async fn hub_send_smtp_mail(
    app: AppHandle,
    account_id: String,
    from_email: String,
    to: Vec<String>,
    cc: Vec<String>,
    subject: String,
    body_text: String,
    body_html: Option<String>,
    draft_id: Option<String>,
    attachment_paths: Option<Vec<String>>,
) -> Result<(), String> {
    let att_paths = attachment_paths.unwrap_or_default();
    let account_provider = collab_db_path(&app)
        .ok()
        .and_then(|db| db::list_connected_accounts(&db).ok())
        .and_then(|accs| accs.into_iter().find(|a| a.id == account_id))
        .map(|a| a.provider)
        .unwrap_or_else(|| "custom-mail".to_string());

    let mut cfg_for_draft_cleanup: Option<naver_mail_caldav::NaverServerConfig> = None;

    if account_provider == "outlook-local" {
        let from_clone = from_email.clone();
        let to_clone = to.clone();
        let cc_clone = cc.clone();
        let subject_clone = subject.clone();
        let body_clone = body_text.clone();
        let html_clone = body_html.clone();
        let att_clone = att_paths.clone();
        tauri::async_runtime::spawn_blocking(move || {
            outlook_local::send_mail(
                &from_clone,
                &to_clone,
                &cc_clone,
                &subject_clone,
                &body_clone,
                html_clone.as_deref(),
                &att_clone,
            )
        })
        .await
        .map_err(|e| e.to_string())??;
    } else {
        let vpath = vault_file_path(&app)?;
        let raw_secret = vault::get_secret(&vpath, &account_id).ok_or_else(|| {
            "No stored credential found in encrypted vault for this sender account.".to_string()
        })?;
        let cfg = parse_naver_vault_config(&from_email, &raw_secret);
        cfg_for_draft_cleanup = Some(cfg.clone());
        let from_clone = from_email.clone();
        let to_clone = to.clone();
        let cc_clone = cc.clone();
        let subject_clone = subject.clone();
        let body_clone = body_text.clone();
        let html_clone = body_html.clone();
        let att_clone = att_paths.clone();
        tauri::async_runtime::spawn_blocking(move || {
            naver_mail_caldav::send_smtp_ssl_mail(
                &cfg,
                &from_clone,
                &to_clone,
                &cc_clone,
                &subject_clone,
                &body_clone,
                html_clone.as_deref(),
                &att_clone,
            )
        })
        .await
        .map_err(|e| e.to_string())??;
    }

    // Automatically store a copy in the local "sent" folder
    if let Ok(db) = collab_db_path(&app) {
        let now_iso = chrono::Utc::now().to_rfc3339();
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let provider = account_provider;
        let to_summary = to.join(", ");
        let snippet: String = body_text
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .chars()
            .take(160)
            .collect();
        let sent_record = UnifiedMessageRecord {
            id: format!("sent-{}-{}", sanitize_cache_filename(&account_id), stamp),
            provider,
            account_id,
            external_id: format!("sent-{}", stamp),
            kind: "email".to_string(),
            sender_name: format!("To: {}", to_summary),
            sender_address: from_email,
            sender_org: if cc.is_empty() {
                "Sent".to_string()
            } else {
                format!("Cc: {}", cc.join(", "))
            },
            subject,
            snippet,
            body_text,
            body_html: body_html.unwrap_or_default(),
            received_at: now_iso,
            is_unread: false,
            is_starred: false,
            tags: Vec::new(),
            deep_link_url: String::new(),
            attachments: Vec::new(),
            intake_count: 0,
            triage_folder: "sent".to_string(),
            has_list_unsubscribe: false,
            is_auto_submitted: false,
            to_recipients: to_summary,
            cc_recipients: cc.join(", "),
            rfc_message_id: String::new(),
            in_reply_to: String::new(),
            references_header: String::new(),
            conversation_id: String::new(),
        };
        let _ = db::insert_message(&db, &sent_record);

        // Remove the draft from Draft folder (local + Outlook/IMAP remote Drafts) once sent successfully
        if let Some(did) = draft_id.filter(|s| !s.trim().is_empty()) {
            let outlook_entry_to_delete = if sent_record.provider == "outlook-local" {
                db::get_message_by_id(&db, &did)
                    .ok()
                    .flatten()
                    .map(|m| m.external_id)
            } else {
                None
            };
            let _ = db::permanently_delete_messages(&db, &[did.clone()]);
            if let Some(entry_id) = outlook_entry_to_delete {
                tauri::async_runtime::spawn_blocking(move || {
                    let _ = outlook_local::delete_draft(&entry_id);
                });
            } else if let Some(cfg_cleanup) = cfg_for_draft_cleanup {
                tauri::async_runtime::spawn_blocking(move || {
                    let _ = naver_mail_caldav::imap_delete_draft_message(&cfg_cleanup, &did);
                });
            }
        }
    }

    // Notify main window to refresh Draft/Sent counts & list
    let _ = app.emit_to("main", "marhhub:mail-sent", ());

    Ok(())
}

fn eml_base64_encode(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((data.len() + 2) / 3) * 4);
    let mut i = 0;
    while i < data.len() {
        let b0 = data[i] as u32;
        let b1 = if i + 1 < data.len() { data[i + 1] as u32 } else { 0 };
        let b2 = if i + 2 < data.len() { data[i + 2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if i + 1 < data.len() {
            out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if i + 2 < data.len() {
            out.push(TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        i += 3;
    }
    out
}

fn eml_wrap_76(b64: &str) -> String {
    let mut wrapped = String::with_capacity(b64.len() + b64.len() / 38);
    let bytes = b64.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let end = (i + 76).min(bytes.len());
        wrapped.push_str(&b64[i..end]);
        wrapped.push_str("\r\n");
        i = end;
    }
    wrapped
}

fn eml_encode_header(text: &str) -> String {
    if text.is_ascii() && !text.contains('\r') && !text.contains('\n') {
        text.to_string()
    } else {
        format!("=?UTF-8?B?{}?=", eml_base64_encode(text.as_bytes()))
    }
}

#[tauri::command]
fn hub_list_chat_rooms(app: AppHandle) -> Result<Vec<ChatRoomRecord>, String> {
    let cdb = chat_db_path(&app)?;
    chat_db::init_chat_db(&cdb)?;
    chat_db::list_chat_rooms(&cdb)
}

#[tauri::command]
fn hub_create_chat_room(
    app: AppHandle,
    title: String,
    participants: Vec<ChatParticipant>,
    account_id: String,
) -> Result<ChatRoomRecord, String> {
    let cdb = chat_db_path(&app)?;
    chat_db::init_chat_db(&cdb)?;
    chat_db::create_or_get_chat_room(&cdb, &title, participants, &account_id)
}

#[tauri::command]
fn hub_delete_chat_room(app: AppHandle, room_id: String) -> Result<(), String> {
    let cdb = chat_db_path(&app)?;
    chat_db::delete_chat_room(&cdb, &room_id)
}

#[tauri::command]
fn hub_mark_chat_room_read(app: AppHandle, room_id: String) -> Result<(), String> {
    let cdb = chat_db_path(&app)?;
    chat_db::mark_room_read(&cdb, &room_id)
}

#[tauri::command]
fn hub_list_chat_messages(
    app: AppHandle,
    room_id: String,
    limit: Option<usize>,
) -> Result<Vec<ChatMessageRecord>, String> {
    let cdb = chat_db_path(&app)?;
    chat_db::init_chat_db(&cdb)?;
    chat_db::list_chat_messages(&cdb, &room_id, limit.unwrap_or(100))
}

fn guess_mime_from_ext(file_name: &str) -> String {
    let ext = file_name
        .rsplit_once('.')
        .map(|(_, e)| e.to_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "pdf" => "application/pdf",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "txt" | "md" | "log" => "text/plain",
        "csv" => "text/csv",
        "html" | "htm" => "text/html",
        "json" => "application/json",
        "zip" => "application/zip",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "vcf" => "text/vcard",
        _ => "application/octet-stream",
    }
    .to_string()
}

#[tauri::command]
async fn hub_send_chat_message(
    app: AppHandle,
    room_id: String,
    account_id: String,
    from_email: String,
    sender_name: String,
    to_emails: Vec<String>,
    room_title: String,
    body_text: String,
    body_html: Option<String>,
    attachment_paths: Option<Vec<String>>,
) -> Result<ChatMessageRecord, String> {
    let paths = attachment_paths.unwrap_or_default();
    let mut clean_body = body_text.trim().to_string();
    let clean_html = body_html
        .map(|h| h.trim().to_string())
        .filter(|h| !h.is_empty());

    if clean_body.is_empty() && clean_html.is_none() && paths.is_empty() {
        return Err("Message body or attachment is required.".to_string());
    }

    let mut outgoing_atts: Vec<naver_mail_caldav::OutgoingChatAttachment> = Vec::new();
    let mut att_metas: Vec<AttachmentMeta> = Vec::new();
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);

    for (idx, p_str) in paths.iter().enumerate() {
        let p = PathBuf::from(p_str);
        if !p.exists() || !p.is_file() {
            return Err(format!("Attachment file not found: {p_str}"));
        }
        let bytes = std::fs::read(&p).map_err(|e| format!("Failed reading {p_str}: {e}"))?;
        let file_name = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("attachment.bin")
            .to_string();
        let mime_type = guess_mime_from_ext(&file_name);
        let is_zip = file_name.to_lowercase().ends_with(".zip");
        att_metas.push(AttachmentMeta {
            id: format!("chat-att-{stamp}-{idx}"),
            file_name: file_name.clone(),
            mime_type: mime_type.clone(),
            size_bytes: bytes.len() as u64,
            is_archive: is_zip,
            source_local_path: Some(p_str.clone()),
            demo_content: None,
        });
        outgoing_atts.push(naver_mail_caldav::OutgoingChatAttachment {
            file_name,
            mime_type,
            bytes,
        });
    }

    if clean_body.is_empty() && !att_metas.is_empty() {
        clean_body = format!(
            "[Attached {} file(s): {}]",
            att_metas.len(),
            att_metas
                .iter()
                .map(|a| a.file_name.as_str())
                .collect::<Vec<_>>()
                .join(", ")
        );
    }

    let vpath = vault_file_path(&app)?;
    let raw_secret = vault::get_secret(&vpath, &account_id).ok_or_else(|| {
        "No encrypted credentials saved for this account. Open Account Settings first.".to_string()
    })?;
    let cfg = parse_naver_vault_config(&from_email, &raw_secret);
    let cfg_for_sent_isolate = cfg.clone();
    let cdb = chat_db_path(&app)?;
    chat_db::init_chat_db(&cdb)?;

    let latest_rfc = chat_db::get_latest_rfc_message_id(&cdb, &room_id).unwrap_or(None);
    let subject = if latest_rfc.is_some() {
        format!("Re: {}", room_title.trim())
    } else {
        format!("Chat - {}", room_title.trim())
    };

    let from_name_clone = sender_name.clone();
    let from_clone = from_email.clone();
    let to_clone = to_emails.clone();
    let body_clone = clean_body.clone();
    let html_clone = clean_html.clone();
    let room_clone = room_id.clone();
    let irt_clone = latest_rfc.clone();

    let rfc_msg_id = tauri::async_runtime::spawn_blocking(move || {
        naver_mail_caldav::send_smtp_chat_mail(
            &cfg,
            &from_name_clone,
            &from_clone,
            &to_clone,
            &subject,
            &body_clone,
            html_clone.as_deref(),
            &outgoing_atts,
            &room_clone,
            irt_clone.as_deref(),
            irt_clone.as_deref(),
        )
    })
    .await
    .map_err(|e| e.to_string())??;

    let now_iso = chrono::Utc::now().to_rfc3339();
    let msg_id = format!("chat-msg-out-{stamp}");
    let safe_html = clean_html
        .as_deref()
        .map(naver_mail_caldav::sanitize_chat_html)
        .unwrap_or_default();

    let rfc_msg_id_for_sent = rfc_msg_id.clone();
    let rec = ChatMessageRecord {
        id: msg_id.clone(),
        room_id: room_id.clone(),
        account_id,
        external_uid: String::new(),
        rfc_message_id: rfc_msg_id,
        in_reply_to: latest_rfc.unwrap_or_default(),
        direction: "outgoing".to_string(),
        sender_name: if sender_name.trim().is_empty() {
            from_email.clone()
        } else {
            sender_name
        },
        sender_address: from_email,
        body_text: clean_body.clone(),
        body_html: safe_html,
        raw_body_text: clean_body,
        attachments: att_metas,
        sent_at: now_iso,
        is_pinned: false,
        intake_count: 0,
        marhnote_deep_link: format!("marhhub://chat/room/{}/msg/{}", room_id, msg_id),
    };
    chat_db::insert_chat_message(&cdb, &rec)?;

    // Phase 2: Move the server's Sent copy of this chat message into `MarhHub-Chats` in background
    if !cfg_for_sent_isolate.imap_host.trim().is_empty() && !rfc_msg_id_for_sent.is_empty() {
        tauri::async_runtime::spawn_blocking(move || {
            std::thread::sleep(std::time::Duration::from_secs(2));
            let _ = naver_mail_caldav::imap_isolate_sent_chat_message(
                &cfg_for_sent_isolate,
                &rfc_msg_id_for_sent,
                "MarhHub-Chats",
            );
        });
    }

    Ok(rec)
}

static CHAT_IDLE_MANAGER: OnceLock<Mutex<Option<(String, Arc<AtomicBool>)>>> = OnceLock::new();

#[tauri::command]
fn hub_start_chat_idle(
    app: AppHandle,
    account_id: String,
    email: String,
    provider: Option<String>,
) -> Result<String, String> {
    let mgr = CHAT_IDLE_MANAGER.get_or_init(|| Mutex::new(None));
    let cancel_flag = {
        let mut guard = mgr.lock().map_err(|e| e.to_string())?;
        if let Some((ref active_acc, ref prev_flag)) = *guard {
            if active_acc == &account_id && !prev_flag.load(Ordering::Relaxed) {
                return Ok("already_running".to_string());
            }
            prev_flag.store(true, Ordering::Relaxed);
        }
        let flag = Arc::new(AtomicBool::new(false));
        *guard = Some((account_id.clone(), flag.clone()));
        flag
    };

    let vpath = vault_file_path(&app)?;
    let raw_secret = vault::get_secret(&vpath, &account_id).ok_or_else(|| {
        "No encrypted credentials saved for this account.".to_string()
    })?;
    let cfg = parse_naver_vault_config(&email, &raw_secret);
    if cfg.imap_host.trim().is_empty() {
        return Err("IMAP host is not configured for IDLE.".to_string());
    }

    let app_clone = app.clone();
    let acc_clone = account_id.clone();
    let email_clone = email.clone();
    let prov_clone = provider.clone();

    std::thread::spawn(move || {
        let mut backoff_secs = 5u64;
        while !cancel_flag.load(Ordering::Relaxed) {
            let _ = app_clone.emit(
                "marhhub://chat-idle-status",
                serde_json::json!({ "accountId": acc_clone, "status": "connected" }),
            );
            // 25-minute RFC 2177 re-IDLE window
            match naver_mail_caldav::imap_idle_wait_once(&cfg, 25 * 60, &cancel_flag) {
                Ok(true) => {
                    backoff_secs = 5;
                    if cancel_flag.load(Ordering::Relaxed) {
                        break;
                    }
                    // New mail arrived! Sync this account immediately & notify Chat UI
                    let app_sync = app_clone.clone();
                    let a_id = acc_clone.clone();
                    let em = email_clone.clone();
                    let pr = prov_clone.clone();
                    let sync_res = tauri::async_runtime::block_on(async move {
                        hub_sync_naver_imap(app_sync, a_id, em, pr, Some(25)).await
                    });
                    if sync_res.is_ok() {
                        let _ = app_clone.emit(
                            "marhhub://chat-updated",
                            serde_json::json!({ "accountId": acc_clone }),
                        );
                    }
                }
                Ok(false) => {
                    // Clean 25-min cycle elapsed or cancelled -> loop will re-IDLE or exit
                    backoff_secs = 5;
                }
                Err(_) => {
                    if cancel_flag.load(Ordering::Relaxed) {
                        break;
                    }
                    let _ = app_clone.emit(
                        "marhhub://chat-idle-status",
                        serde_json::json!({ "accountId": acc_clone, "status": "reconnecting" }),
                    );
                    for _ in 0..backoff_secs {
                        if cancel_flag.load(Ordering::Relaxed) {
                            break;
                        }
                        std::thread::sleep(std::time::Duration::from_secs(1));
                    }
                    backoff_secs = (backoff_secs * 2).min(30);
                }
            }
        }
        let _ = app_clone.emit(
            "marhhub://chat-idle-status",
            serde_json::json!({ "accountId": acc_clone, "status": "stopped" }),
        );
    });

    Ok("started".to_string())
}

#[tauri::command]
fn hub_stop_chat_idle() -> Result<(), String> {
    if let Some(mgr) = CHAT_IDLE_MANAGER.get() {
        if let Ok(mut guard) = mgr.lock() {
            if let Some((_, ref flag)) = *guard {
                flag.store(true, Ordering::Relaxed);
            }
            *guard = None;
        }
    }
    Ok(())
}

#[tauri::command]
fn hub_toggle_chat_message_pin(
    app: AppHandle,
    message_id: String,
    pinned: bool,
) -> Result<(), String> {
    let cdb = chat_db_path(&app)?;
    chat_db::toggle_message_pinned(&cdb, &message_id, pinned)
}

#[tauri::command]
fn hub_batch_set_chat_messages_pin(
    app: AppHandle,
    message_ids: Vec<String>,
    pinned: bool,
) -> Result<usize, String> {
    let cdb = chat_db_path(&app)?;
    chat_db::batch_set_messages_pinned(&cdb, &message_ids, pinned)
}

#[tauri::command]
fn hub_preview_chat_retention(
    app: AppHandle,
    account_id: Option<String>,
    older_than_days: u32,
) -> Result<chat_db::ChatRetentionPreview, String> {
    let cdb = chat_db_path(&app)?;
    chat_db::init_chat_db(&cdb)?;
    chat_db::preview_retention_cleanup(&cdb, account_id.as_deref(), older_than_days)
}

#[tauri::command]
async fn hub_execute_chat_retention(
    app: AppHandle,
    account_id: Option<String>,
    email: Option<String>,
    older_than_days: u32,
    also_clean_server: bool,
) -> Result<chat_db::ChatRetentionCleanupResult, String> {
    let cdb = chat_db_path(&app)?;
    chat_db::init_chat_db(&cdb)?;
    let mut res = chat_db::execute_retention_cleanup(&cdb, account_id.as_deref(), older_than_days)?;

    if also_clean_server && !res.deleted_rfc_message_ids.is_empty() {
        if let (Some(acc_id), Some(em)) = (
            account_id.as_deref().filter(|s| !s.trim().is_empty()),
            email.as_deref().filter(|s| !s.trim().is_empty()),
        ) {
            if let Ok(vpath) = vault_file_path(&app) {
                if let Some(raw_secret) = vault::get_secret(&vpath, acc_id) {
                    let cfg = parse_naver_vault_config(em, &raw_secret);
                    if cfg.protocol.eq_ignore_ascii_case("imap")
                        && !cfg.imap_host.trim().is_empty()
                    {
                        let rfc_ids = res.deleted_rfc_message_ids.clone();
                        let srv_deleted = tauri::async_runtime::spawn_blocking(move || {
                            naver_mail_caldav::imap_delete_chat_folder_messages_by_ids(
                                &cfg,
                                "MarhHub-Chats",
                                &rfc_ids,
                            )
                            .unwrap_or(0)
                        })
                        .await
                        .unwrap_or(0);
                        res.deleted_server_count = srv_deleted;
                    }
                }
            }
        }
    }

    Ok(res)
}

#[tauri::command]
fn hub_get_chat_hourly_stats(app: AppHandle) -> Result<ChatHourlyStats, String> {
    let cdb = chat_db_path(&app)?;
    chat_db::init_chat_db(&cdb)?;
    chat_db::get_hourly_stats(&cdb)
}

#[tauri::command]
fn hub_export_message_eml(
    target_path: String,
    message: UnifiedMessageRecord,
) -> Result<String, String> {
    let mixed_boundary = format!("----=_MarhHub_Mixed_{}", sanitize_cache_filename(&message.id));
    let alt_boundary = format!("----=_MarhHub_Alt_{}", sanitize_cache_filename(&message.id));

    let has_html = !message.body_html.trim().is_empty();

    // Collect readable local attachments if present
    let mut loaded_attachments: Vec<(String, String, Vec<u8>)> = Vec::new();
    for att in &message.attachments {
        if let Some(local_path) = att.source_local_path.as_deref() {
            if let Ok(bytes) = std::fs::read(local_path) {
                let mime = if att.mime_type.trim().is_empty() {
                    "application/octet-stream".to_string()
                } else {
                    att.mime_type.clone()
                };
                loaded_attachments.push((att.file_name.clone(), mime, bytes));
            }
        }
    }

    let mut eml = String::new();
    let from_name = eml_encode_header(&message.sender_name);
    eml.push_str(&format!(
        "From: {} <{}>\r\n",
        from_name, message.sender_address
    ));
    eml.push_str(&format!(
        "Subject: {}\r\n",
        eml_encode_header(&message.subject)
    ));
    eml.push_str(&format!("Date: {}\r\n", message.received_at));
    eml.push_str(&format!(
        "Message-ID: <{}@marhhub.local>\r\n",
        sanitize_cache_filename(&message.external_id)
    ));
    eml.push_str("MIME-Version: 1.0\r\n");

    let build_alt_body = |out: &mut String| {
        if has_html {
            out.push_str(&format!(
                "Content-Type: multipart/alternative; boundary=\"{}\"\r\n\r\n",
                alt_boundary
            ));
            out.push_str(&format!("--{}\r\n", alt_boundary));
            out.push_str("Content-Type: text/plain; charset=UTF-8\r\n");
            out.push_str("Content-Transfer-Encoding: base64\r\n\r\n");
            out.push_str(&eml_wrap_76(&eml_base64_encode(message.body_text.as_bytes())));
            out.push_str(&format!("--{}\r\n", alt_boundary));
            out.push_str("Content-Type: text/html; charset=UTF-8\r\n");
            out.push_str("Content-Transfer-Encoding: base64\r\n\r\n");
            out.push_str(&eml_wrap_76(&eml_base64_encode(message.body_html.as_bytes())));
            out.push_str(&format!("--{}--\r\n", alt_boundary));
        } else {
            out.push_str("Content-Type: text/plain; charset=UTF-8\r\n");
            out.push_str("Content-Transfer-Encoding: base64\r\n\r\n");
            out.push_str(&eml_wrap_76(&eml_base64_encode(message.body_text.as_bytes())));
        }
    };

    if loaded_attachments.is_empty() {
        build_alt_body(&mut eml);
    } else {
        eml.push_str(&format!(
            "Content-Type: multipart/mixed; boundary=\"{}\"\r\n\r\n",
            mixed_boundary
        ));
        eml.push_str(&format!("--{}\r\n", mixed_boundary));
        build_alt_body(&mut eml);

        for (file_name, mime, bytes) in loaded_attachments {
            let encoded_name = eml_encode_header(&file_name);
            eml.push_str(&format!("--{}\r\n", mixed_boundary));
            eml.push_str(&format!("Content-Type: {}; name=\"{}\"\r\n", mime, encoded_name));
            eml.push_str(&format!(
                "Content-Disposition: attachment; filename=\"{}\"\r\n",
                encoded_name
            ));
            eml.push_str("Content-Transfer-Encoding: base64\r\n\r\n");
            eml.push_str(&eml_wrap_76(&eml_base64_encode(&bytes)));
        }
        eml.push_str(&format!("--{}--\r\n", mixed_boundary));
    }

    std::fs::write(&target_path, eml.as_bytes()).map_err(|e| format!("Failed to write EML: {e}"))?;
    Ok(target_path)
}

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct TextFileExportItem {
    file_name: String,
    content: String,
}

#[tauri::command]
fn hub_write_text_file(target_path: String, content: String) -> Result<String, String> {
    let p = PathBuf::from(&target_path);
    if let Some(parent) = p.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed creating directory: {e}"))?;
    }
    std::fs::write(&p, content.as_bytes()).map_err(|e| format!("Failed writing file: {e}"))?;
    Ok(target_path)
}

#[tauri::command]
fn hub_write_multiple_text_files(
    target_dir: String,
    files: Vec<TextFileExportItem>,
) -> Result<usize, String> {
    let dir = PathBuf::from(&target_dir);
    std::fs::create_dir_all(&dir).map_err(|e| format!("Failed creating target folder: {e}"))?;
    let mut used_names = std::collections::HashSet::<String>::new();
    let mut saved = 0usize;

    for item in files {
        let raw_name = item.file_name.trim();
        let clean: String = raw_name
            .chars()
            .map(|c| {
                if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || c.is_control()
                {
                    '_'
                } else {
                    c
                }
            })
            .collect();
        let (stem, ext) = match clean.rsplit_once('.') {
            Some((s, e)) if !s.trim().is_empty() && !e.trim().is_empty() => {
                (s.trim().to_string(), format!(".{}", e.trim()))
            }
            _ => (
                if clean.trim().is_empty() {
                    "contact".to_string()
                } else {
                    clean.trim().to_string()
                },
                ".vcf".to_string(),
            ),
        };
        let mut candidate = format!("{stem}{ext}");
        let mut counter = 2usize;
        while used_names.contains(&candidate.to_lowercase()) || dir.join(&candidate).exists() {
            candidate = format!("{stem}_{counter}{ext}");
            counter += 1;
        }
        used_names.insert(candidate.to_lowercase());
        std::fs::write(dir.join(&candidate), item.content.as_bytes())
            .map_err(|e| format!("Failed writing {candidate}: {e}"))?;
        saved += 1;
    }

    Ok(saved)
}

#[tauri::command]
fn hub_read_text_files(paths: Vec<String>) -> Result<Vec<String>, String> {
    let mut out = Vec::with_capacity(paths.len());
    for p in paths {
        let bytes = std::fs::read(&p).map_err(|e| format!("Failed reading {p}: {e}"))?;
        let text = match String::from_utf8(bytes) {
            Ok(s) => s,
            Err(err) => String::from_utf8_lossy(err.as_bytes()).into_owned(),
        };
        out.push(text);
    }
    Ok(out)
}

fn xlsx_col_letter(mut col_index: usize) -> String {
    let mut chars = Vec::new();
    col_index += 1;
    while col_index > 0 {
        let rem = (col_index - 1) % 26;
        chars.push((b'A' + rem as u8) as char);
        col_index = (col_index - 1) / 26;
    }
    chars.into_iter().rev().collect()
}

fn xlsx_escape_xml(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            // Strip illegal XML 1.0 control chars except tab, LF, CR
            c if (c as u32) < 0x20 && !matches!(c, '\t' | '\n' | '\r') => {}
            c => out.push(c),
        }
    }
    out
}

#[tauri::command]
fn hub_export_contacts_xlsx(
    target_path: String,
    headers: Vec<String>,
    rows: Vec<Vec<String>>,
) -> Result<String, String> {
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    let p = PathBuf::from(&target_path);
    if let Some(parent) = p.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed creating directory: {e}"))?;
    }

    let file = std::fs::File::create(&p).map_err(|e| format!("Failed creating XLSX: {e}"))?;
    let mut zip = zip::ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    // 1) [Content_Types].xml
    zip.start_file("[Content_Types].xml", opts)
        .map_err(|e| e.to_string())?;
    zip.write_all(
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>"#,
    )
    .map_err(|e| e.to_string())?;

    // 2) _rels/.rels
    zip.start_file("_rels/.rels", opts)
        .map_err(|e| e.to_string())?;
    zip.write_all(
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"#,
    )
    .map_err(|e| e.to_string())?;

    // 3) xl/workbook.xml
    zip.start_file("xl/workbook.xml", opts)
        .map_err(|e| e.to_string())?;
    zip.write_all(
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Contacts" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>"#,
    )
    .map_err(|e| e.to_string())?;

    // 4) xl/_rels/workbook.xml.rels
    zip.start_file("xl/_rels/workbook.xml.rels", opts)
        .map_err(|e| e.to_string())?;
    zip.write_all(
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"#,
    )
    .map_err(|e| e.to_string())?;

    // 5) xl/styles.xml (style 0 = normal, style 1 = bold shaded header)
    zip.start_file("xl/styles.xml", opts)
        .map_err(|e| e.to_string())?;
    zip.write_all(
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Malgun Gothic"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Malgun Gothic"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
  </cellXfs>
</styleSheet>"#,
    )
    .map_err(|e| e.to_string())?;

    // Compute auto-fit column widths
    let col_count = headers.len();
    let mut col_widths = vec![14usize; col_count];
    for (ci, h) in headers.iter().enumerate() {
        let w = h.chars().map(|c| if c.is_ascii() { 1 } else { 2 }).sum::<usize>() + 4;
        if w > col_widths[ci] {
            col_widths[ci] = w.min(48);
        }
    }
    for row in &rows {
        for (ci, cell) in row.iter().enumerate().take(col_count) {
            let first_line = cell.lines().next().unwrap_or("");
            let w = first_line
                .chars()
                .map(|c| if c.is_ascii() { 1 } else { 2 })
                .sum::<usize>()
                + 3;
            if w > col_widths[ci] {
                col_widths[ci] = w.min(48);
            }
        }
    }

    // 6) xl/worksheets/sheet1.xml
    let mut sheet = String::with_capacity(4096 + rows.len() * 160);
    sheet.push_str(r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#);
    sheet.push_str(
        r#"<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">"#,
    );
    sheet.push_str(
        r#"<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>"#,
    );
    if col_count > 0 {
        sheet.push_str("<cols>");
        for (ci, w) in col_widths.iter().enumerate() {
            let idx = ci + 1;
            sheet.push_str(&format!(
                r#"<col min="{idx}" max="{idx}" width="{w}" customWidth="1"/>"#
            ));
        }
        sheet.push_str("</cols>");
    }
    sheet.push_str("<sheetData>");

    // Header row (row 1)
    sheet.push_str(r#"<row r="1" ht="22" customHeight="1">"#);
    for (ci, h) in headers.iter().enumerate() {
        let cell_ref = format!("{}1", xlsx_col_letter(ci));
        sheet.push_str(&format!(
            r#"<c r="{cell_ref}" s="1" t="inlineStr"><is><t xml:space="preserve">{}</t></is></c>"#,
            xlsx_escape_xml(h)
        ));
    }
    sheet.push_str("</row>");

    // Data rows (row 2+)
    for (ri, row) in rows.iter().enumerate() {
        let row_num = ri + 2;
        sheet.push_str(&format!(r#"<row r="{row_num}">"#));
        for ci in 0..col_count {
            let val = row.get(ci).map(|s| s.as_str()).unwrap_or("");
            let cell_ref = format!("{}{}", xlsx_col_letter(ci), row_num);
            sheet.push_str(&format!(
                r#"<c r="{cell_ref}" s="0" t="inlineStr"><is><t xml:space="preserve">{}</t></is></c>"#,
                xlsx_escape_xml(val)
            ));
        }
        sheet.push_str("</row>");
    }

    sheet.push_str("</sheetData></worksheet>");

    zip.start_file("xl/worksheets/sheet1.xml", opts)
        .map_err(|e| e.to_string())?;
    zip.write_all(sheet.as_bytes()).map_err(|e| e.to_string())?;
    zip.finish().map_err(|e| format!("Failed finalizing XLSX: {e}"))?;

    Ok(target_path)
}

fn pdf_escape_html(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn find_headless_pdf_browser() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = vec![
        PathBuf::from(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
        PathBuf::from(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
        PathBuf::from(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
        PathBuf::from(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
    ];
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        candidates.push(PathBuf::from(&local_app).join(r"Google\Chrome\Application\chrome.exe"));
        candidates.push(PathBuf::from(&local_app).join(r"Microsoft\Edge\Application\msedge.exe"));
    }
    candidates.into_iter().find(|p| p.exists())
}

#[tauri::command]
async fn hub_export_message_pdf(
    target_path: String,
    message: UnifiedMessageRecord,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let browser = find_headless_pdf_browser().ok_or_else(|| {
            "Microsoft Edge or Google Chrome was not found for direct PDF rendering.".to_string()
        })?;

        let has_html = !message.body_html.trim().is_empty();
        let body_block = if has_html {
            format!("<div class=\"mail-body-html\">{}</div>", message.body_html)
        } else {
            format!(
                "<pre class=\"mail-body-text\">{}</pre>",
                pdf_escape_html(&message.body_text)
            )
        };

        let att_names = if message.attachments.is_empty() {
            "None".to_string()
        } else {
            message
                .attachments
                .iter()
                .map(|a| pdf_escape_html(&a.file_name))
                .collect::<Vec<_>>()
                .join(", ")
        };

        let date_display = message
            .received_at
            .chars()
            .take(19)
            .collect::<String>()
            .replace('T', " ");

        let html_doc = format!(
            r#"<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>{subject}</title>
<style>
  @page {{ margin: 14mm; }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #0f172a;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif;
    font-size: 13px;
    line-height: 1.55;
  }}
  .mail-header {{
    border-bottom: 2px solid #cbd5e1;
    padding-bottom: 10px;
    margin-bottom: 16px;
  }}
  .mail-subject {{
    margin: 0 0 8px 0;
    font-size: 18px;
    font-weight: 700;
    color: #0f172a;
  }}
  .mail-meta {{
    display: grid;
    grid-template-columns: 88px 1fr;
    gap: 3px 8px;
    font-size: 12px;
    color: #334155;
  }}
  .mail-meta .label {{
    font-weight: 600;
    color: #64748b;
  }}
  .mail-body-html img {{
    max-width: 100%;
    height: auto;
  }}
  .mail-body-html table {{
    max-width: 100% !important;
  }}
  .mail-body-text {{
    white-space: pre-wrap;
    word-break: break-word;
    font-family: inherit;
    font-size: 13px;
    margin: 0;
  }}
</style>
</head>
<body>
  <div class="mail-header">
    <h1 class="mail-subject">{subject}</h1>
    <div class="mail-meta">
      <div class="label">From</div>
      <div>{sender_name} &lt;{sender_addr}&gt;</div>
      <div class="label">Date</div>
      <div>{date}</div>
      <div class="label">Attachments</div>
      <div>{attachments}</div>
    </div>
  </div>
  {body}
</body>
</html>"#,
            subject = pdf_escape_html(if message.subject.trim().is_empty() {
                "(No Subject)"
            } else {
                &message.subject
            }),
            sender_name = pdf_escape_html(&message.sender_name),
            sender_addr = pdf_escape_html(&message.sender_address),
            date = pdf_escape_html(&date_display),
            attachments = att_names,
            body = body_block,
        );

        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let temp_html = std::env::temp_dir().join(format!("marhhub_pdf_{stamp}.html"));
        std::fs::write(&temp_html, html_doc.as_bytes())
            .map_err(|e| format!("Failed to write temp HTML for PDF: {e}"))?;

        let html_url = format!(
            "file:///{}",
            temp_html.to_string_lossy().replace('\\', "/")
        );

        let mut cmd = Command::new(&browser);
        cmd.arg("--headless")
            .arg("--disable-gpu")
            .arg("--no-pdf-header-footer")
            .arg(format!("--print-to-pdf={target_path}"))
            .arg(&html_url);

        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let output = cmd
            .output()
            .map_err(|e| format!("Failed to launch PDF renderer: {e}"))?;

        let _ = std::fs::remove_file(&temp_html);

        if !PathBuf::from(&target_path).exists() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!(
                "PDF renderer exited without creating file ({}): {}",
                output.status,
                stderr.trim()
            ));
        }

        Ok(target_path)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn find_mhzipy_executable() -> Option<PathBuf> {
    if let Some(reg_exe) = mhzipy_bridge::find_mhzipy_exe_from_registry() {
        return Some(reg_exe);
    }
    let mut candidates: Vec<PathBuf> = vec![
        PathBuf::from(r"C:\START\09_ProgDrill\Tauri\MHZipy\src-tauri\target\release\mhzipy.exe"),
        PathBuf::from(r"C:\START\09_ProgDrill\Tauri\MHZipy\src-tauri\target\debug\mhzipy.exe"),
        PathBuf::from(r"C:\Program Files\MHZipy\mhzipy.exe"),
    ];
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        candidates.push(PathBuf::from(&local_app).join(r"Programs\MHZipy\mhzipy.exe"));
        candidates.push(PathBuf::from(&local_app).join(r"MHZipy\mhzipy.exe"));
    }
    candidates.into_iter().find(|p| p.exists())
}

fn is_mhzipy_previewable_ext(ext: &str) -> bool {
    matches!(
        ext,
        "zip"
            | "jpg"
            | "jpeg"
            | "png"
            | "webp"
            | "gif"
            | "svg"
            | "avif"
            | "bmp"
            | "ico"
            | "mp4"
            | "mkv"
            | "webm"
            | "mov"
            | "avi"
            | "mp3"
            | "wav"
            | "flac"
            | "ogg"
            | "m4a"
            | "md"
            | "markdown"
            | "mdx"
            | "txt"
            | "log"
            | "json"
            | "csv"
            | "xml"
            | "yaml"
            | "yml"
            | "pdf"
            | "ps1"
    )
}

#[tauri::command]
fn hub_reveal_in_mhzipy_or_explorer(target_path: String) -> Result<String, String> {
    let win_target = target_path.replace('/', "\\");
    let p = PathBuf::from(&win_target);
    let folder_to_open = if p.is_file() || (!p.is_dir() && p.parent().map(|d| d.exists()).unwrap_or(false)) {
        p.parent()
            .map(|d| d.to_string_lossy().to_string())
            .unwrap_or_else(|| win_target.clone())
    } else {
        win_target.clone()
    };

    // Prefer MHZipy (passes --reveal for files so MHZipy opens folder & highlights file)
    if let Some(mhzipy_exe) = find_mhzipy_executable() {
        let spawn_res = if p.is_file() {
            Command::new(&mhzipy_exe)
                .arg("--reveal")
                .arg(&win_target)
                .spawn()
        } else {
            Command::new(&mhzipy_exe).arg(&folder_to_open).spawn()
        };
        if spawn_res.is_ok() {
            return Ok(format!("Revealed in MHZipy: {win_target}"));
        }
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if p.is_file() && p.exists() {
            // Use raw_arg so Rust does NOT quote "/select," together with the path when spaces exist
            Command::new("explorer.exe")
                .raw_arg(format!("/select,\"{}\"", win_target))
                .spawn()
                .map_err(|e| e.to_string())?;
            return Ok("Revealed file in Windows Explorer".to_string());
        } else {
            Command::new("explorer.exe")
                .arg(&folder_to_open)
                .spawn()
                .map_err(|e| e.to_string())?;
            return Ok("Opened folder in Windows Explorer".to_string());
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Unsupported OS".to_string())
    }
}

#[tauri::command]
fn hub_open_attachment(
    file_path: Option<String>,
    file_name: String,
    demo_content: Option<String>,
) -> Result<String, String> {
    let resolved_path: PathBuf = match file_path {
        Some(ref p) if !p.trim().is_empty() && PathBuf::from(p).exists() => {
            PathBuf::from(p.replace('/', "\\"))
        }
        _ => {
            if let Some(content) = demo_content {
                let preview_dir = std::env::temp_dir().join("marhhub_preview");
                std::fs::create_dir_all(&preview_dir).map_err(|e| e.to_string())?;
                let temp_file = preview_dir.join(sanitize_cache_filename(&file_name));
                std::fs::write(&temp_file, content.as_bytes()).map_err(|e| e.to_string())?;
                temp_file
            } else {
                return Err(format!(
                    "Attachment file \"{}\" is not cached locally yet. Sync the email again to download its cache.",
                    file_name
                ));
            }
        }
    };

    let win_path = resolved_path.to_string_lossy().replace('/', "\\");
    let ext = resolved_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    // Use MHZipy's built-in Image Viewer / PDF Viewer / Video Player / ZIP Viewer / Markdown Editor / Command Studio
    if is_mhzipy_previewable_ext(&ext) {
        if let Some(mhzipy_exe) = find_mhzipy_executable() {
            if Command::new(&mhzipy_exe).arg(&win_path).spawn().is_ok() {
                return Ok(format!("Previewing \"{file_name}\" in MHZipy"));
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        Command::new("cmd.exe")
            .creation_flags(CREATE_NO_WINDOW)
            .raw_arg(format!("/C start \"\" \"{}\"", win_path))
            .spawn()
            .map_err(|e| format!("Failed to open attachment: {e}"))?;
        return Ok(format!("Opened \"{file_name}\" with default application"));
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Unsupported OS".to_string())
    }
}

#[tauri::command]
fn hub_open_in_mhzipy(file_path: String, mode: Option<String>) -> Result<String, String> {
    let win_path = file_path.trim().replace('/', "\\");
    if win_path.is_empty() || !PathBuf::from(&win_path).exists() {
        return Err(format!("File does not exist: {win_path}"));
    }
    let mhzipy_exe = find_mhzipy_executable()
        .ok_or_else(|| "MHZipy executable not found. Please launch MHZipy once.".to_string())?;
    let mut cmd = Command::new(&mhzipy_exe);
    match mode.as_deref() {
        Some("pdf") => {
            cmd.arg("--pdf-viewer").arg(&win_path);
        }
        Some("markdown") | Some("md") => {
            cmd.arg("--md-editor").arg(&win_path);
        }
        Some("image") => {
            cmd.arg("--image-viewer").arg(&win_path);
        }
        Some("video") => {
            cmd.arg("--video-player").arg(&win_path);
        }
        Some("zip") => {
            cmd.arg("--zip").arg(&win_path);
        }
        Some("reveal") => {
            cmd.arg("--reveal").arg(&win_path);
        }
        _ => {
            cmd.arg(&win_path);
        }
    }
    cmd.spawn()
        .map_err(|e| format!("Failed to launch MHZipy: {e}"))?;
    Ok(format!("Opened in MHZipy: {win_path}"))
}

#[tauri::command]
async fn hub_export_message_markdown(
    app: AppHandle,
    suggested_file_name: String,
    markdown_content: String,
    open_in_mhzipy: bool,
) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let clean_name = sanitize_cache_filename(&suggested_file_name);
    let default_name = if clean_name.to_ascii_lowercase().ends_with(".md") {
        clean_name
    } else {
        format!("{clean_name}.md")
    };
    let picked = app
        .dialog()
        .file()
        .set_file_name(&default_name)
        .add_filter("Markdown", &["md"])
        .blocking_save_file();
    let Some(fp) = picked else {
        return Ok(None);
    };
    let path_buf = fp
        .into_path()
        .map_err(|e| format!("Invalid save path: {e}"))?;
    std::fs::write(&path_buf, markdown_content.as_bytes())
        .map_err(|e| format!("Failed to write Markdown file: {e}"))?;
    let saved_str = path_buf.to_string_lossy().replace('/', "\\");
    if open_in_mhzipy {
        if let Some(mhzipy_exe) = find_mhzipy_executable() {
            let _ = Command::new(&mhzipy_exe)
                .arg("--md-editor")
                .arg(&saved_str)
                .spawn();
        }
    }
    Ok(Some(saved_str))
}

#[tauri::command]
fn hub_download_attachment(
    source_path: Option<String>,
    target_path: String,
    demo_content: Option<String>,
) -> Result<String, String> {
    let win_target = target_path.replace('/', "\\");
    match source_path {
        Some(ref p) if !p.trim().is_empty() && PathBuf::from(p).exists() => {
            std::fs::copy(p, &win_target)
                .map_err(|e| format!("Failed to copy attachment: {e}"))?;
        }
        _ => {
            if let Some(content) = demo_content {
                std::fs::write(&win_target, content.as_bytes())
                    .map_err(|e| format!("Failed to save attachment: {e}"))?;
            } else {
                return Err(
                    "Attachment file is not available locally. Please re-sync the email."
                        .to_string(),
                );
            }
        }
    }
    Ok(win_target)
}

#[tauri::command]
fn hub_open_marhnote_link(deep_link: String, ws_folder_fallback: Option<String>) -> Result<String, String> {
    // First attempt sibling MarhNote executable if built, or invoke custom marhnote:// protocol
    let candidates = [
        r"C:\START\09_ProgDrill\Tauri\MarhNote\src-tauri\target\release\MarhNote.exe",
        r"C:\START\09_ProgDrill\Tauri\MarhNote\src-tauri\target\debug\MarhNote.exe",
    ];

    #[cfg(target_os = "windows")]
    {
        // Try launching registered marhnote:// URI first via cmd start, or fallback to sibling exe
        for exe in candidates {
            if PathBuf::from(exe).exists() {
                let mut cmd = Command::new(exe);
                if let Some(ref ws) = ws_folder_fallback {
                    if !ws.trim().is_empty() {
                        cmd.arg(ws);
                    }
                }
                if cmd.spawn().is_ok() {
                    return Ok(format!("Launched MarhNote ({deep_link})"));
                }
            }
        }
        let _ = Command::new("cmd")
            .args(["/C", "start", "", &deep_link])
            .spawn();
        return Ok(format!("Dispatched protocol link: {deep_link}"));
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = ws_folder_fallback;
        Err("Unsupported OS".to_string())
    }
}

#[tauri::command]
fn hub_minimize_window(window: Window) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
fn hub_start_dragging(window: Window) -> Result<(), String> {
    let was_fs = window.is_fullscreen().unwrap_or(false);
    let was_max = window.is_maximized().unwrap_or(false);

    if was_fs || was_max {
        // Capture current screen cursor before restoring so we can place the restored titlebar under the pointer
        let cursor = window.cursor_position().ok();

        if was_fs {
            let _ = window.set_fullscreen(false);
        }
        if window.is_maximized().unwrap_or(false) {
            let _ = window.unmaximize();
        }

        if let (Some(pos), Ok(size)) = (cursor, window.outer_size()) {
            let new_x = (pos.x - (size.width as f64) * 0.5).round() as i32;
            let new_y = (pos.y - 16.0).round() as i32;
            let _ = window.set_position(tauri::PhysicalPosition::new(new_x, new_y));
        }
    }

    window.start_dragging().map_err(|e| e.to_string())
}

#[tauri::command]
fn hub_toggle_maximize(window: Window) -> Result<bool, String> {
    if window.is_fullscreen().unwrap_or(false) {
        window.set_fullscreen(false).map_err(|e| e.to_string())?;
        if window.is_maximized().unwrap_or(false) {
            let _ = window.unmaximize();
        }
        return Ok(false);
    }
    let is_max = window.is_maximized().map_err(|e| e.to_string())?;
    if is_max {
        window.unmaximize().map_err(|e| e.to_string())?;
        Ok(false)
    } else {
        window.maximize().map_err(|e| e.to_string())?;
        Ok(true)
    }
}

#[tauri::command]
fn hub_is_window_maximized(window: Window) -> Result<bool, String> {
    let is_max = window.is_maximized().unwrap_or(false);
    let is_fs = window.is_fullscreen().unwrap_or(false);
    Ok(is_max || is_fs)
}

#[tauri::command]
fn hub_toggle_fullscreen(window: Window) -> Result<bool, String> {
    let is_fs = window.is_fullscreen().map_err(|e| e.to_string())?;
    if is_fs {
        window.set_fullscreen(false).map_err(|e| e.to_string())?;
        if window.is_maximized().unwrap_or(false) {
            let _ = window.unmaximize();
        }
        Ok(false)
    } else {
        window.set_fullscreen(true).map_err(|e| e.to_string())?;
        Ok(true)
    }
}

#[tauri::command]
fn hub_close_window(window: Window) -> Result<(), String> {
    window.close().map_err(|e| e.to_string())
}

const TRANSPARENT_1X1_GIF: &[u8] = &[
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0x00, 0x00, 0x00,
    0xFF, 0xFF, 0xFF, 0x21, 0xF9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2C, 0x00, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x01, 0x44, 0x00, 0x3B,
];

#[derive(Clone)]
struct CachedProxyImage {
    bytes: Vec<u8>,
    content_type: String,
}

struct ImageProxyCache {
    map: std::collections::HashMap<String, CachedProxyImage>,
    order: std::collections::VecDeque<String>,
    total_bytes: usize,
}

impl ImageProxyCache {
    const MAX_ENTRIES: usize = 300;
    const MAX_TOTAL_BYTES: usize = 32 * 1024 * 1024; // 32 MB

    fn new() -> Self {
        Self {
            map: std::collections::HashMap::new(),
            order: std::collections::VecDeque::new(),
            total_bytes: 0,
        }
    }

    fn get(&self, key: &str) -> Option<CachedProxyImage> {
        self.map.get(key).cloned()
    }

    fn insert(&mut self, key: String, val: CachedProxyImage) {
        if val.bytes.len() > 6 * 1024 * 1024 {
            return; // skip caching unusually huge images (>6MB)
        }
        if let Some(prev) = self.map.remove(&key) {
            self.total_bytes = self.total_bytes.saturating_sub(prev.bytes.len());
        }
        while self.map.len() >= Self::MAX_ENTRIES
            || self.total_bytes + val.bytes.len() > Self::MAX_TOTAL_BYTES
        {
            if let Some(oldest) = self.order.pop_front() {
                if let Some(removed) = self.map.remove(&oldest) {
                    self.total_bytes = self.total_bytes.saturating_sub(removed.bytes.len());
                }
            } else {
                break;
            }
        }
        self.total_bytes += val.bytes.len();
        self.order.push_back(key.clone());
        self.map.insert(key, val);
    }
}

fn image_proxy_cache() -> &'static std::sync::Mutex<ImageProxyCache> {
    static CACHE: std::sync::OnceLock<std::sync::Mutex<ImageProxyCache>> =
        std::sync::OnceLock::new();
    CACHE.get_or_init(|| std::sync::Mutex::new(ImageProxyCache::new()))
}

fn image_proxy_client() -> &'static reqwest::Client {
    static CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(12))
            .redirect(reqwest::redirect::Policy::limited(5))
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

fn redirect_resolver_client() -> &'static reqwest::Client {
    static CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(6))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UrlRedirectResolution {
    pub original_url: String,
    pub final_url: String,
    pub hops: Vec<String>,
    pub redirect_count: usize,
    pub status_code: Option<u16>,
    pub error: Option<String>,
}

fn is_private_or_local_host(host: &str) -> bool {
    let lower = host.trim().to_ascii_lowercase();
    if lower == "localhost"
        || lower.ends_with(".localhost")
        || lower.ends_with(".local")
        || lower == "::1"
        || lower == "[::1]"
    {
        return true;
    }
    let bare = lower.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = bare.parse::<std::net::IpAddr>() {
        return match ip {
            std::net::IpAddr::V4(v4) => {
                v4.is_loopback()
                    || v4.is_private()
                    || v4.is_link_local()
                    || v4.is_unspecified()
                    || v4.is_broadcast()
                    || v4.is_multicast()
            }
            std::net::IpAddr::V6(v6) => {
                v6.is_loopback() || v6.is_unspecified() || v6.is_multicast()
            }
        };
    }
    false
}

#[tauri::command]
async fn hub_resolve_url_redirects(url: String) -> Result<UrlRedirectResolution, String> {
    let trimmed = url.trim().to_string();
    let parsed_start = reqwest::Url::parse(&trimmed)
        .map_err(|e| format!("Invalid URL: {e}"))?;

    if parsed_start.scheme() != "http" && parsed_start.scheme() != "https" {
        return Err("Only HTTP and HTTPS links can be traced for redirects.".to_string());
    }

    let mut current_url = parsed_start;
    let mut hops: Vec<String> = vec![current_url.to_string()];
    let mut last_status: Option<u16> = None;
    let mut error_msg: Option<String> = None;
    const MAX_HOPS: usize = 10;

    let client = redirect_resolver_client();

    for _ in 0..MAX_HOPS {
        if let Some(host) = current_url.host_str() {
            if is_private_or_local_host(host) {
                error_msg = Some(format!(
                    "Stopped redirect tracing to local or private network address ({host}) for security."
                ));
                break;
            }
        }

        let head_res = client.head(current_url.as_str()).send().await;
        let resp = match head_res {
            Ok(r) => {
                let status = r.status();
                let has_location = r.headers().contains_key(reqwest::header::LOCATION);
                // Some shorteners block HEAD with 403/405/501; fall back to minimal Range GET without reading body
                if !has_location && (status.as_u16() == 405 || status.as_u16() == 403 || status.as_u16() == 501) {
                    match client
                        .get(current_url.as_str())
                        .header(reqwest::header::RANGE, "bytes=0-0")
                        .send()
                        .await
                    {
                        Ok(gr) => gr,
                        Err(_) => r,
                    }
                } else {
                    r
                }
            }
            Err(e) => {
                error_msg = Some(format!("Network request failed: {e}"));
                break;
            }
        };

        let status = resp.status();
        last_status = Some(status.as_u16());

        if status.is_redirection() {
            let Some(loc_val) = resp
                .headers()
                .get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok())
            else {
                break;
            };

            let next_url = match current_url.join(loc_val.trim()) {
                Ok(u) => u,
                Err(e) => {
                    error_msg = Some(format!("Failed to parse redirect target URL: {e}"));
                    break;
                }
            };

            if next_url.scheme() != "http" && next_url.scheme() != "https" {
                error_msg = Some(format!(
                    "Redirect to non-web protocol ({}) detected; tracing stopped.",
                    next_url.scheme()
                ));
                hops.push(next_url.to_string());
                current_url = next_url;
                break;
            }

            let next_str = next_url.to_string();
            if hops.iter().any(|h| h == &next_str) {
                error_msg = Some("Redirect loop detected; tracing stopped.".to_string());
                break;
            }

            hops.push(next_str);
            current_url = next_url;
        } else {
            break;
        }
    }

    let redirect_count = hops.len().saturating_sub(1);
    Ok(UrlRedirectResolution {
        original_url: trimmed,
        final_url: current_url.to_string(),
        hops,
        redirect_count,
        status_code: last_status,
        error: error_msg,
    })
}

fn percent_decode_query_val(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn extract_proxy_target_url(query: &str) -> Option<String> {
    for pair in query.split('&') {
        if let Some(raw_val) = pair.strip_prefix("url=") {
            let decoded = percent_decode_query_val(raw_val).trim().to_string();
            let lower = decoded.to_ascii_lowercase();
            if !(lower.starts_with("https://") || lower.starts_with("http://")) {
                return None;
            }
            // Basic SSRF protection: block loopback / local hostnames
            let after_scheme = lower
                .strip_prefix("https://")
                .or_else(|| lower.strip_prefix("http://"))
                .unwrap_or("");
            let host = after_scheme
                .split(&['/', '?', '#', ':'][..])
                .next()
                .unwrap_or("");
            if host.is_empty()
                || host == "localhost"
                || host == "127.0.0.1"
                || host == "0.0.0.0"
                || host.starts_with("[::1")
                || host.ends_with(".localhost")
            {
                return None;
            }
            return Some(decoded);
        }
    }
    None
}

fn sniff_image_mime(bytes: &[u8], header_ct: Option<&str>) -> String {
    if let Some(ct) = header_ct {
        let clean = ct.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
        if clean.starts_with("image/") {
            return clean;
        }
    }
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return "image/png".to_string();
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return "image/jpeg".to_string();
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return "image/gif".to_string();
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return "image/webp".to_string();
    }
    if bytes.starts_with(b"<svg") || bytes.starts_with(b"<?xml") {
        return "image/svg+xml".to_string();
    }
    header_ct
        .and_then(|s| s.split(';').next())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "image/png".to_string())
}

fn build_proxy_response(
    status: u16,
    content_type: &str,
    body: Vec<u8>,
) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(status)
        .header("Content-Type", content_type)
        .header("Cache-Control", "public, max-age=86400")
        .header("Access-Control-Allow-Origin", "*")
        .body(body)
        .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()))
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .register_asynchronous_uri_scheme_protocol("marhimg", |_ctx, request, responder| {
            let query = request.uri().query().unwrap_or("").to_string();
            let Some(target_url) = extract_proxy_target_url(&query) else {
                responder.respond(build_proxy_response(400, "text/plain", b"Invalid URL".to_vec()));
                return;
            };

            if let Ok(cache) = image_proxy_cache().lock() {
                if let Some(hit) = cache.get(&target_url) {
                    responder.respond(build_proxy_response(200, &hit.content_type, hit.bytes));
                    return;
                }
            }

            tauri::async_runtime::spawn(async move {
                let res = image_proxy_client()
                    .get(&target_url)
                    .header(
                        "Accept",
                        "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
                    )
                    .header("Accept-Language", "ko-KR,ko;q=0.9,ja;q=0.8,en-US;q=0.7,en;q=0.6")
                    .header("Sec-Fetch-Dest", "image")
                    .header("Sec-Fetch-Mode", "no-cors")
                    .header("Sec-Fetch-Site", "cross-site")
                    .send()
                    .await;

                match res {
                    Ok(resp) if resp.status().is_success() => {
                        let header_ct = resp
                            .headers()
                            .get(reqwest::header::CONTENT_TYPE)
                            .and_then(|v| v.to_str().ok())
                            .map(|s| s.to_string());

                        match resp.bytes().await {
                            Ok(bytes) if bytes.len() <= 10 * 1024 * 1024 => {
                                let vec = bytes.to_vec();
                                let content_type = sniff_image_mime(&vec, header_ct.as_deref());
                                if let Ok(mut cache) = image_proxy_cache().lock() {
                                    cache.insert(
                                        target_url,
                                        CachedProxyImage {
                                            bytes: vec.clone(),
                                            content_type: content_type.clone(),
                                        },
                                    );
                                }
                                responder.respond(build_proxy_response(200, &content_type, vec));
                            }
                            _ => {
                                responder.respond(build_proxy_response(
                                    200,
                                    "image/gif",
                                    TRANSPARENT_1X1_GIF.to_vec(),
                                ));
                            }
                        }
                    }
                    Ok(resp) => {
                        let code = resp.status().as_u16();
                        if code == 403 {
                            // Preserve 403 so WAF-protected HTTPS images (e.g. smbc-card.com) can fall back once
                            responder.respond(build_proxy_response(403, "text/plain", Vec::new()));
                        } else {
                            // Dead/expired remote images (404/410/5xx): return silent 1x1 transparent GIF to avoid console noise & broken boxes
                            responder.respond(build_proxy_response(
                                200,
                                "image/gif",
                                TRANSPARENT_1X1_GIF.to_vec(),
                            ));
                        }
                    }
                    Err(_) => {
                        // DNS failure / unreachable / timeout: return silent 1x1 transparent GIF (prevents 502 spam & tracker fallback)
                        responder.respond(build_proxy_response(
                            200,
                            "image/gif",
                            TRANSPARENT_1X1_GIF.to_vec(),
                        ));
                    }
                }
            });
        })
        .setup(|app| {
            let db = collab_db_path(app.handle())?;
            let cdb = chat_db_path(app.handle())?;
            let intake_root = resolve_active_project_vault_dir(app.handle());
            db::init_collab_db(&db, &intake_root)?;
            chat_db::init_chat_db(&cdb)?;

            mhzipy_bridge::register_marhhub_registry_info(&db);
            mhzipy_bridge::write_marhhub_pid_file();
            mhzipy_bridge::start_bridge_command_poller(app.handle().clone(), |app_h, cmd| {
                match cmd.action.as_str() {
                    "compose" => {
                        let _ = open_compose_window_internal(
                            app_h,
                            "new".to_string(),
                            None,
                            None,
                            cmd.attachments,
                            cmd.subject,
                            cmd.body,
                        );
                    }
                    "open_message" => {
                        if let Some(mid) = cmd.message_id {
                            let _ = open_viewer_window_internal(app_h, mid, cmd.subject);
                        }
                    }
                    "register_project" => {
                        if let Some(fp) = cmd.folder_path {
                            mhzipy_bridge::emit_register_project(app_h, &fp, cmd.suggested_name);
                        }
                    }
                    _ => {}
                }
            });

            let show_i = MenuItem::with_id(app, "show", "Open MarhHub (Ctrl+Shift+H)", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit MarhHub", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &sep, &quit_i])?;

            let mut tray = TrayIconBuilder::new()
                .tooltip("MarhHub — Collaboration & Attachment Bridge (Ctrl+Shift+H)")
                .menu(&menu)
                .show_menu_on_left_click(false);

            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }

            let _ = tray
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.unminimize();
                            let _ = w.set_focus();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Some(w) = tray.app_handle().get_webview_window("main") {
                            let visible = w.is_visible().unwrap_or(false);
                            if visible {
                                let _ = w.hide();
                            } else {
                                let _ = w.show();
                                let _ = w.unminimize();
                                let _ = w.set_focus();
                            }
                        }
                    }
                })
                .build(app);

            // Global Windows hotkey: Ctrl+Shift+H summons MarhHub from tray (or hides it if already focused)
            #[cfg(target_os = "windows")]
            {
                let hotkey_handle = app.handle().clone();
                std::thread::spawn(move || {
                    use windows::Win32::UI::Input::KeyboardAndMouse::{
                        RegisterHotKey, UnregisterHotKey, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT,
                    };
                    use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, MSG, WM_HOTKEY};

                    const HOTKEY_ID_TOGGLE_MAIN: i32 = 0x4D48;
                    const VK_H: u32 = 0x48;

                    unsafe {
                        if RegisterHotKey(
                            None,
                            HOTKEY_ID_TOGGLE_MAIN,
                            MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT,
                            VK_H,
                        )
                        .is_ok()
                        {
                            let mut msg = MSG::default();
                            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                                if msg.message == WM_HOTKEY
                                    && msg.wParam.0 as i32 == HOTKEY_ID_TOGGLE_MAIN
                                {
                                    if let Some(w) = hotkey_handle.get_webview_window("main") {
                                        let visible = w.is_visible().unwrap_or(false);
                                        let minimized = w.is_minimized().unwrap_or(false);
                                        let focused = w.is_focused().unwrap_or(false);
                                        if !visible || minimized || !focused {
                                            let _ = w.show();
                                            let _ = w.unminimize();
                                            let _ = w.set_focus();
                                        } else {
                                            let _ = w.hide();
                                        }
                                    }
                                }
                            }
                            let _ = UnregisterHotKey(None, HOTKEY_ID_TOGGLE_MAIN);
                        }
                    }
                });
            }

            // Background-warm a hidden Compose window 1.2s after startup so Reply/New Mail opens in <20ms
            let warm_handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(1200));
                if warm_handle.get_webview_window("compose-warm").is_none() {
                    let _ = WebviewWindowBuilder::new(
                        &warm_handle,
                        "compose-warm",
                        WebviewUrl::App(PathBuf::from("index.html?window=compose&warm=1")),
                    )
                    .title("New Mail — MarhHub")
                    .inner_size(1040.0, 760.0)
                    .min_inner_size(760.0, 560.0)
                    .decorations(false)
                    .disable_drag_drop_handler()
                    .visible(false)
                    .resizable(true)
                    .build();
                }
            });

            Ok(())
        })
        // Close button hides main window to System Tray with MHZipy-style shrink animation
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "compose-warm" {
                    // Keep warm compose window alive & hidden for instant (<20ms) next open
                    api.prevent_close();
                    let _ = window.hide();
                    let _ = window.emit("marhhub:compose-reset", ());
                    return;
                }
                if window.label() != "main" {
                    return;
                }
                api.prevent_close();
                let win = window.clone();
                std::thread::spawn(move || {
                    let was_maximized = win.is_maximized().unwrap_or(false);
                    if was_maximized {
                        let _ = win.hide();
                        return;
                    }

                    let Ok(pos) = win.outer_position() else {
                        let _ = win.hide();
                        return;
                    };
                    let Ok(size) = win.outer_size() else {
                        let _ = win.hide();
                        return;
                    };

                    let (target_x, target_y) = if let Ok(Some(monitor)) = win.current_monitor() {
                        let mp = monitor.position();
                        let ms = monitor.size();
                        (
                            mp.x + ms.width as i32 - 100,
                            mp.y + ms.height as i32 - 50,
                        )
                    } else {
                        (pos.x + size.width as i32, pos.y + size.height as i32)
                    };

                    let steps = 6u32;
                    let delay = std::time::Duration::from_millis(8);
                    for i in 1..=steps {
                        let t = i as f64 / steps as f64;
                        let eased = t * t;
                        let scale = 1.0 - eased * 0.95;
                        let new_w = (size.width as f64 * scale).max(1.0) as u32;
                        let new_h = (size.height as f64 * scale).max(1.0) as u32;
                        let new_x = pos.x as f64 + (target_x as f64 - pos.x as f64) * eased;
                        let new_y = pos.y as f64 + (target_y as f64 - pos.y as f64) * eased;

                        let _ = win.set_size(tauri::Size::Physical(
                            tauri::PhysicalSize::new(new_w, new_h),
                        ));
                        let _ = win.set_position(tauri::Position::Physical(
                            tauri::PhysicalPosition::new(new_x as i32, new_y as i32),
                        ));
                        std::thread::sleep(delay);
                    }

                    let _ = win.hide();
                    let _ = win.set_size(tauri::Size::Physical(size));
                    let _ = win.set_position(tauri::Position::Physical(pos));
                });
            }
        })
        .invoke_handler(tauri::generate_handler![
            hub_init,
            hub_get_storage_location_config,
            hub_save_storage_location_config,
            hub_minimize_window,
            hub_start_dragging,
            hub_toggle_maximize,
            hub_is_window_maximized,
            hub_toggle_fullscreen,
            hub_close_window,
            hub_list_project_spaces,
            hub_save_project_space,
            hub_list_messages,
            hub_get_folder_counts,
            hub_list_mail_folders,
            hub_create_mail_folder,
            hub_rename_mail_folder,
            hub_update_mail_folder_icon,
            hub_reorder_mail_folder,
            hub_move_mail_folder,
            hub_delete_mail_folder,
            hub_auto_organize_inbox,
            hub_reset_auto_organized,
            hub_get_message_by_id,
            hub_open_compose_window,
            hub_take_pending_compose_payload,
            hub_pick_compose_attachments,
            hub_inspect_local_files,
            hub_start_file_drag,
            hub_open_viewer_window,
            hub_open_preferences_window,
            hub_emit_preferences_updated,
            hub_open_triage_lab_window,
            hub_emit_triage_lab_updated,
            hub_open_mail_rules_window,
            hub_emit_mail_rules_updated,
            hub_open_thread_flow_window,
            hub_emit_thread_flow_select_message,
            hub_open_sync_log_window,
            hub_emit_sync_log_updated,
            hub_emit_sync_log_stop,
            hub_save_draft,
            hub_send_smtp_mail,
            hub_export_message_eml,
            hub_export_message_pdf,
            hub_write_text_file,
            hub_write_multiple_text_files,
            hub_read_text_files,
            hub_export_contacts_xlsx,
            hub_list_chat_rooms,
            hub_create_chat_room,
            hub_delete_chat_room,
            hub_mark_chat_room_read,
            hub_list_chat_messages,
            hub_send_chat_message,
            hub_toggle_chat_message_pin,
            hub_batch_set_chat_messages_pin,
            hub_preview_chat_retention,
            hub_execute_chat_retention,
            hub_get_chat_hourly_stats,
            hub_start_chat_idle,
            hub_stop_chat_idle,
            hub_set_messages_read,
            hub_set_messages_starred,
            hub_set_message_tags,
            hub_remove_tag_from_all_messages,
            hub_move_messages_to_folder,
            hub_permanently_delete_messages,
            hub_empty_trash,
            hub_get_mail_storage_stats,
            hub_cleanup_mail_storage,
            hub_prune_old_mail_cache,
            hub_insert_message,
            hub_list_thread_messages,
            hub_list_email_memos,
            hub_upsert_email_memo,
            hub_delete_email_memo,
            hub_execute_intake,
            hub_list_intake_records,
            hub_lookup_file_provenance,
            hub_list_marhnote_projects,
            hub_list_contacts,
            hub_upsert_contact,
            hub_upsert_contacts_batch,
            hub_delete_contacts,
            hub_extract_contacts_from_emails,
            hub_preview_extract_contacts_from_emails,
            hub_list_contact_folders,
            hub_upsert_contact_folder,
            hub_delete_contact_folder,
            hub_get_sync_outbox,
            hub_list_accounts,
            hub_save_account,
            hub_delete_account,
            hub_get_account_secret,
            hub_test_naver_connection,
            hub_sync_naver_imap,
            hub_detect_outlook_local_accounts,
            hub_test_outlook_local_connection,
            hub_sync_outlook_local,
            hub_reveal_in_mhzipy_or_explorer,
            hub_open_in_mhzipy,
            hub_export_message_markdown,
            hub_open_attachment,
            hub_download_attachment,
            hub_open_marhnote_link,
            hub_resolve_url_redirects,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MarhHub Tauri application");
}
