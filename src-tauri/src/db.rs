use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSpace {
    pub id: String,
    pub name: String,
    pub code: String,
    pub mhzipy_root_folder: String,
    pub folder_naming_rule: String, // "date_sender" | "sender_date" | "flat"
    pub auto_extract_zip: bool,
    pub marhnote_ws_db_path: String,
    pub marhnote_project_id: String,
    pub marhnote_project_name: String,
    pub marhnote_intake_page_id: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectedAccount {
    pub id: String,
    pub provider: String, // "ms-graph" | "google" | "naver-works" | "naver-personal"
    pub email: String,
    pub display_name: String,
    pub status: String,
    pub last_synced_at: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentMeta {
    pub id: String,
    pub file_name: String,
    pub mime_type: String,
    pub size_bytes: u64,
    pub is_archive: bool,
    pub source_local_path: Option<String>,
    pub demo_content: Option<String>,
}

fn default_triage_folder() -> String {
    "inbox".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnifiedMessageRecord {
    pub id: String,
    pub provider: String,
    pub account_id: String,
    pub external_id: String,
    pub kind: String, // "email" | "teams-chat" | "works-msg"
    pub sender_name: String,
    pub sender_address: String,
    pub sender_org: String,
    pub subject: String,
    pub snippet: String,
    pub body_text: String,
    #[serde(default)]
    pub body_html: String,
    pub received_at: String,
    pub is_unread: bool,
    #[serde(default)]
    pub is_starred: bool,
    #[serde(default)]
    pub tags: Vec<String>,
    pub deep_link_url: String,
    pub attachments: Vec<AttachmentMeta>,
    pub intake_count: i64,
    #[serde(default = "default_triage_folder")]
    pub triage_folder: String, // "inbox" | "draft" | "sent" | "archive" | "saved" | "spam" | "trash"
    #[serde(default)]
    pub has_list_unsubscribe: bool,
    #[serde(default)]
    pub is_auto_submitted: bool,
    #[serde(default)]
    pub to_recipients: String,
    #[serde(default)]
    pub cc_recipients: String,
    #[serde(default)]
    pub rfc_message_id: String,
    #[serde(default)]
    pub in_reply_to: String,
    #[serde(default)]
    pub references_header: String,
    #[serde(default)]
    pub conversation_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmailMemoRecord {
    pub id: String,
    pub message_id: String,
    pub content: String,
    pub created_at: String,
    pub updated_at: String,
    pub message_subject: String,
    pub message_sender_name: String,
    pub message_sender_address: String,
    pub message_received_at: String,
    pub message_triage_folder: String,
    pub message_provider: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FolderCounts {
    pub inbox: i64,
    pub draft: i64,
    pub sent: i64,
    pub archive: i64,
    pub saved: i64,
    pub spam: i64,
    pub trash: i64,
    pub unread_inbox: i64,
    pub unread_draft: i64,
    pub unread_sent: i64,
    pub unread_archive: i64,
    pub unread_saved: i64,
    pub unread_spam: i64,
    pub unread_trash: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoOrganizeResult {
    pub moved_count: usize,
    pub folders_created: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MailFolder {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub icon: Option<String>,
    pub is_system: bool,
    pub sort_order: i64,
    pub count: i64,
    #[serde(default)]
    pub unread_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileIntakeRecord {
    pub id: String,
    pub project_space_id: String,
    pub project_name: String,
    pub message_id: String,
    pub provider: String,
    pub kind: String,
    pub sender_name: String,
    pub sender_address: String,
    pub sender_org: String,
    pub subject: String,
    pub message_received_at: String,
    pub message_deep_link: String,
    pub original_file_name: String,
    pub saved_file_path: String,
    pub saved_folder_path: String,
    pub extracted_folder_path: Option<String>,
    pub sha256_hash: String,
    pub size_bytes: u64,
    pub zip_entries: Vec<String>,
    pub safety_warning: Option<String>,
    pub marhnote_ws_db_path: String,
    pub marhnote_project_id: String,
    pub marhnote_page_id: String,
    pub review_memo: String,
    pub ingested_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarhNoteProjectSummary {
    pub id: String,
    pub name: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncOutboxSummary {
    pub pending_count: i64,
    pub total_count: i64,
    pub recent_items: Vec<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactRecord {
    pub id: String,
    pub name: String,
    pub email: String,
    #[serde(default)]
    pub domain: String,
    #[serde(default)]
    pub company: String,
    #[serde(default)]
    pub department: String,
    #[serde(default)]
    pub job_title: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub mobile: String,
    #[serde(default)]
    pub address: String,
    #[serde(default)]
    pub website: String,
    #[serde(default)]
    pub group_name: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub is_favorite: bool,
    #[serde(default)]
    pub source_message_id: Option<String>,
    #[serde(default)]
    pub email_count: i64,
    #[serde(default)]
    pub last_contacted_at: Option<String>,
    #[serde(default)]
    pub photo_data_url: String,
    #[serde(default)]
    pub card_image_data_url: String,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactExtractResult {
    pub inserted_count: usize,
    pub updated_count: usize,
    pub skipped_count: usize,
    pub total_contacts: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactFolderRecord {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    #[serde(default)]
    pub sort_order: i64,
    #[serde(default)]
    pub updated_at: String,
}

pub fn open_wal_connection(db_path: &Path) -> Result<Connection, String> {
    if let Some(parent) = db_path.parent() {
        if !parent.exists() {
            std::fs::create_dir_all(parent).map_err(|e| format!("Failed creating DB dir: {e}"))?;
        }
    }
    let conn = Connection::open(db_path).map_err(|e| format!("Failed opening SQLite DB: {e}"))?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA busy_timeout = 5000;
         PRAGMA synchronous = NORMAL;
         PRAGMA foreign_keys = ON;",
    )
    .map_err(|e| format!("Failed setting PRAGMAs: {e}"))?;
    Ok(conn)
}

pub fn init_collab_db(db_path: &Path, default_intake_base: &Path) -> Result<(), String> {
    let conn = open_wal_connection(db_path)?;
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS project_spaces (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            code TEXT NOT NULL,
            mhzipy_root_folder TEXT NOT NULL,
            folder_naming_rule TEXT NOT NULL DEFAULT 'date_sender',
            auto_extract_zip INTEGER NOT NULL DEFAULT 1,
            marhnote_ws_db_path TEXT NOT NULL DEFAULT '',
            marhnote_project_id TEXT NOT NULL DEFAULT 'default',
            marhnote_project_name TEXT NOT NULL DEFAULT 'Default Project',
            marhnote_intake_page_id TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE TABLE IF NOT EXISTS connected_accounts (
            id TEXT PRIMARY KEY,
            provider TEXT NOT NULL,
            email TEXT NOT NULL,
            display_name TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'active',
            last_synced_at TEXT,
            updated_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE TABLE IF NOT EXISTS unified_messages (
            id TEXT PRIMARY KEY,
            provider TEXT NOT NULL,
            account_id TEXT NOT NULL,
            external_id TEXT NOT NULL,
            kind TEXT NOT NULL,
            sender_name TEXT NOT NULL,
            sender_address TEXT NOT NULL,
            sender_org TEXT NOT NULL,
            subject TEXT NOT NULL,
            snippet TEXT NOT NULL,
            body_text TEXT NOT NULL,
            body_html TEXT NOT NULL DEFAULT '',
            received_at TEXT NOT NULL,
            is_unread INTEGER NOT NULL DEFAULT 1,
            deep_link_url TEXT NOT NULL DEFAULT '',
            attachments_json TEXT NOT NULL DEFAULT '[]',
            triage_folder TEXT NOT NULL DEFAULT 'inbox',
            updated_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE TABLE IF NOT EXISTS synced_external_ids (
            account_id TEXT NOT NULL,
            external_id TEXT NOT NULL,
            synced_at TEXT NOT NULL,
            PRIMARY KEY (account_id, external_id)
        );

        CREATE TABLE IF NOT EXISTS file_intake_records (
            id TEXT PRIMARY KEY,
            project_space_id TEXT NOT NULL,
            project_name TEXT NOT NULL,
            message_id TEXT NOT NULL,
            provider TEXT NOT NULL,
            kind TEXT NOT NULL,
            sender_name TEXT NOT NULL,
            sender_address TEXT NOT NULL,
            sender_org TEXT NOT NULL,
            subject TEXT NOT NULL,
            message_received_at TEXT NOT NULL,
            message_deep_link TEXT NOT NULL,
            original_file_name TEXT NOT NULL,
            saved_file_path TEXT NOT NULL,
            saved_folder_path TEXT NOT NULL,
            extracted_folder_path TEXT,
            sha256_hash TEXT NOT NULL,
            size_bytes INTEGER NOT NULL DEFAULT 0,
            zip_entries_json TEXT NOT NULL DEFAULT '[]',
            safety_warning TEXT,
            marhnote_ws_db_path TEXT NOT NULL DEFAULT '',
            marhnote_project_id TEXT NOT NULL DEFAULT '',
            marhnote_page_id TEXT NOT NULL DEFAULT '',
            review_memo TEXT NOT NULL DEFAULT '',
            ingested_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE TABLE IF NOT EXISTS sync_outbox (
            seq INTEGER PRIMARY KEY AUTOINCREMENT,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            operation TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            synced_at TEXT
        );

        CREATE TABLE IF NOT EXISTS mail_folders (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            parent_id TEXT,
            icon TEXT,
            sort_order INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE TABLE IF NOT EXISTS contacts (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            domain TEXT NOT NULL DEFAULT '',
            company TEXT NOT NULL DEFAULT '',
            department TEXT NOT NULL DEFAULT '',
            job_title TEXT NOT NULL DEFAULT '',
            phone TEXT NOT NULL DEFAULT '',
            mobile TEXT NOT NULL DEFAULT '',
            address TEXT NOT NULL DEFAULT '',
            website TEXT NOT NULL DEFAULT '',
            group_name TEXT NOT NULL DEFAULT '',
            tags_json TEXT NOT NULL DEFAULT '[]',
            notes TEXT NOT NULL DEFAULT '',
            is_favorite INTEGER NOT NULL DEFAULT 0,
            source_message_id TEXT,
            email_count INTEGER NOT NULL DEFAULT 0,
            last_contacted_at TEXT,
            photo_data_url TEXT NOT NULL DEFAULT '',
            card_image_data_url TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email);
        CREATE INDEX IF NOT EXISTS idx_contacts_domain ON contacts(domain);

        CREATE TABLE IF NOT EXISTS contact_folders (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            parent_id TEXT,
            sort_order INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE TABLE IF NOT EXISTS email_memos (
            id TEXT PRIMARY KEY,
            message_id TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_email_memos_message_id
            ON email_memos(message_id) WHERE deleted_at IS NULL;
        CREATE INDEX IF NOT EXISTS idx_email_memos_updated_at
            ON email_memos(updated_at DESC) WHERE deleted_at IS NULL;

        CREATE INDEX IF NOT EXISTS idx_intake_hash ON file_intake_records(sha256_hash);
        CREATE INDEX IF NOT EXISTS idx_intake_path ON file_intake_records(saved_file_path);
        CREATE INDEX IF NOT EXISTS idx_intake_msg ON file_intake_records(message_id);
        ",
    )
    .map_err(|e| format!("Failed creating tables: {e}"))?;

    // Idempotent schema migration for existing collab.db files
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN body_html TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN is_starred INTEGER NOT NULL DEFAULT 0",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]'",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN has_list_unsubscribe INTEGER NOT NULL DEFAULT 0",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN is_auto_submitted INTEGER NOT NULL DEFAULT 0",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN to_recipients TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN cc_recipients TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN rfc_message_id TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN in_reply_to TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN references_header TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN conversation_id TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN normalized_subject TEXT NOT NULL DEFAULT ''",
        [],
    );
    // Backfill normalized_subject once for existing rows so thread lookup is O(log N) via index
    {
        let mut to_fill: Vec<(String, String)> = Vec::new();
        if let Ok(mut stmt) = conn.prepare(
            "SELECT id, subject FROM unified_messages WHERE deleted_at IS NULL AND normalized_subject = '' AND subject != ''",
        ) {
            if let Ok(rows) = stmt.query_map([], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
            }) {
                for item in rows.flatten() {
                    to_fill.push(item);
                }
            }
        }
        if !to_fill.is_empty() {
            if let Ok(tx) = conn.unchecked_transaction() {
                if let Ok(mut ustmt) =
                    tx.prepare("UPDATE unified_messages SET normalized_subject = ?2 WHERE id = ?1")
                {
                    for (id, subj) in to_fill {
                        let norm = normalize_thread_subject(&subj);
                        let _ = ustmt.execute(params![id, norm]);
                    }
                }
                let _ = tx.commit();
            }
        }
    }
    let _ = conn.execute(
        "ALTER TABLE contacts ADD COLUMN photo_data_url TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE contacts ADD COLUMN card_image_data_url TEXT NOT NULL DEFAULT ''",
        [],
    );
    // Ensure triage_folder has no NULLs so SQLite can use indexes directly without COALESCE()
    let _ = conn.execute(
        "UPDATE unified_messages SET triage_folder = 'inbox' WHERE triage_folder IS NULL OR triage_folder = ''",
        [],
    );
    // Covering & partial indexes for instant (<5ms) folder switching & unread counts on 10,000+ emails
    let _ = conn.execute_batch(
        "CREATE INDEX IF NOT EXISTS idx_messages_active_folder_received
           ON unified_messages(triage_folder, received_at DESC)
           WHERE deleted_at IS NULL;
         CREATE INDEX IF NOT EXISTS idx_messages_folder_unread
           ON unified_messages(triage_folder, is_unread)
           WHERE deleted_at IS NULL;
         CREATE INDEX IF NOT EXISTS idx_messages_norm_subject
           ON unified_messages(normalized_subject, received_at ASC)
           WHERE deleted_at IS NULL;
         CREATE INDEX IF NOT EXISTS idx_messages_conversation_id
           ON unified_messages(conversation_id, received_at ASC)
           WHERE deleted_at IS NULL AND conversation_id != '';
         CREATE INDEX IF NOT EXISTS idx_messages_rfc_id
           ON unified_messages(rfc_message_id)
           WHERE deleted_at IS NULL AND rfc_message_id != '';
         CREATE INDEX IF NOT EXISTS idx_messages_in_reply_to
           ON unified_messages(in_reply_to)
           WHERE deleted_at IS NULL AND in_reply_to != '';",
    );
    let _ = conn.execute(
        "ALTER TABLE unified_messages ADD COLUMN triage_folder TEXT NOT NULL DEFAULT 'inbox'",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE mail_folders ADD COLUMN parent_id TEXT",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE mail_folders ADD COLUMN icon TEXT",
        [],
    );

    // High-performance composite indexes for 10,000+ messages per folder
    let _ = conn.execute_batch(
        "
        CREATE INDEX IF NOT EXISTS idx_messages_folder_received
            ON unified_messages(triage_folder, deleted_at, received_at DESC);
        CREATE INDEX IF NOT EXISTS idx_messages_provider_folder
            ON unified_messages(provider, triage_folder, deleted_at, received_at DESC);
        CREATE INDEX IF NOT EXISTS idx_messages_received
            ON unified_messages(deleted_at, received_at DESC);
        ",
    );

    // Backfill permanent dedup ledger so POP3/IMAP/Outlook never re-fetch previously downloaded/deleted emails
    let _ = conn.execute(
        "INSERT OR IGNORE INTO synced_external_ids (account_id, external_id, synced_at)
         SELECT account_id, external_id, COALESCE(deleted_at, updated_at)
         FROM unified_messages
         WHERE TRIM(COALESCE(account_id, '')) != '' AND TRIM(COALESCE(external_id, '')) != ''",
        [],
    );

    // Convert any previously synced Outlook Local UTC ('Z') timestamps to system local timezone
    if let Ok(mut stmt) = conn.prepare(
        "SELECT id, received_at FROM unified_messages
         WHERE provider = 'outlook-local' AND received_at LIKE '%Z'",
    ) {
        let utc_rows: Vec<(String, String)> = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .ok()
            .into_iter()
            .flatten()
            .flatten()
            .collect();
        for (id, raw_ts) in utc_rows {
            if let Ok(dt_utc) = chrono::DateTime::parse_from_rfc3339(&raw_ts) {
                let local_str = dt_utc
                    .with_timezone(&chrono::Local)
                    .format("%Y-%m-%dT%H:%M:%S%:z")
                    .to_string();
                let _ = conn.execute(
                    "UPDATE unified_messages SET received_at = ?1 WHERE id = ?2",
                    params![local_str, id],
                );
            }
        }
    }

    // Clean up any legacy pre-ammonia messages that still contain raw HTML comments (`<!-- ... -->`)
    let legacy_rows: Vec<(String, String)> = {
        let mut stmt = conn
            .prepare("SELECT id, body_text FROM unified_messages WHERE body_text LIKE '%<!--%'")
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, String)> = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        rows
    };
    for (id, old_text) in legacy_rows {
        let cleaned = naver_mail_caldav::clean_legacy_plain_text(&old_text);
        let new_snippet: String = cleaned
            .lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .collect::<Vec<_>>()
            .join(" ")
            .chars()
            .take(160)
            .collect();
        let _ = conn.execute(
            "UPDATE unified_messages SET body_text = ?1, snippet = ?2 WHERE id = ?3",
            params![cleaned, new_snippet, id],
        );
    }

    // Auto-repair any existing emails with undecoded malformed RFC 2047 subjects or sender names
    let broken_header_rows: Vec<(String, String, String)> = {
        let mut stmt = conn
            .prepare(
                "SELECT id, subject, sender_name
                 FROM unified_messages
                 WHERE subject LIKE '%=?%' OR sender_name LIKE '%=?%'",
            )
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, String, String)> = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        rows
    };
    for (id, old_subject, old_sender) in broken_header_rows {
        let new_subject = naver_mail_caldav::decode_rfc2047_lenient(&old_subject);
        let new_sender = naver_mail_caldav::decode_rfc2047_lenient(&old_sender);
        if new_subject != old_subject || new_sender != old_sender {
            let _ = conn.execute(
                "UPDATE unified_messages SET subject = ?1, sender_name = ?2 WHERE id = ?3",
                params![new_subject.trim(), new_sender.trim(), id],
            );
        }
    }

    // Also auto-repair any contacts whose display name still has undecoded RFC 2047 sequences
    let broken_contact_rows: Vec<(String, String)> = {
        let mut stmt = conn
            .prepare("SELECT id, name FROM contacts WHERE name LIKE '%=?%'")
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, String)> = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        rows
    };
    for (id, old_name) in broken_contact_rows {
        let new_name = naver_mail_caldav::decode_rfc2047_lenient(&old_name);
        if new_name != old_name {
            let _ = conn.execute(
                "UPDATE contacts SET name = ?1 WHERE id = ?2",
                params![new_name.trim(), id],
            );
        }
    }

    // Seed initial realistic Project Spaces & Unified Messages if empty
    let space_count: i64 = conn
        .query_row("SELECT COUNT(1) FROM project_spaces WHERE deleted_at IS NULL", [], |r| r.get(0))
        .unwrap_or(0);

    if space_count == 0 {
        seed_initial_data(&conn, default_intake_base)?;
    }

    Ok(())
}

fn seed_initial_data(conn: &Connection, default_intake_base: &Path) -> Result<(), String> {
    let now = chrono::Utc::now().to_rfc3339();
    let base_a = default_intake_base.join("PRJ-A_NextGen_Controller");
    let base_b = default_intake_base.join("PRJ-B_Global_Vendor_RFQ");
    std::fs::create_dir_all(&base_a).ok();
    std::fs::create_dir_all(&base_b).ok();

    let default_mn_db = default_intake_base.join("marhnote_bridge").join("workspace.db");
    if let Some(p) = default_mn_db.parent() {
        std::fs::create_dir_all(p).ok();
    }
    ensure_marhnote_workspace_seed(&default_mn_db)?;

    conn.execute(
        "INSERT INTO project_spaces (
            id, name, code, mhzipy_root_folder, folder_naming_rule, auto_extract_zip,
            marhnote_ws_db_path, marhnote_project_id, marhnote_project_name, marhnote_intake_page_id, updated_at
        ) VALUES (?1, ?2, ?3, ?4, 'date_sender', 1, ?5, ?6, ?7, ?8, ?9)",
        params![
            "019395a0-1001-7000-8000-000000000001",
            "NextGen Servo Controller",
            "PRJ-A",
            base_a.to_string_lossy().to_string(),
            default_mn_db.to_string_lossy().to_string(),
            "proj-servo-2026",
            "NextGen Servo Controller",
            "page-intake-prj-a",
            now
        ],
    )
    .map_err(|e| e.to_string())?;

    conn.execute(
        "INSERT INTO project_spaces (
            id, name, code, mhzipy_root_folder, folder_naming_rule, auto_extract_zip,
            marhnote_ws_db_path, marhnote_project_id, marhnote_project_name, marhnote_intake_page_id, updated_at
        ) VALUES (?1, ?2, ?3, ?4, 'date_sender', 1, ?5, ?6, ?7, ?8, ?9)",
        params![
            "019395a0-1002-7000-8000-000000000002",
            "Global Vendor RFQ & Quotation",
            "PRJ-B",
            base_b.to_string_lossy().to_string(),
            default_mn_db.to_string_lossy().to_string(),
            "proj-rfq-2026",
            "Global Vendor RFQ & Quotation",
            "page-intake-prj-b",
            now
        ],
    )
    .map_err(|e| e.to_string())?;

    // Seed sample messages across Naver Mail, MS Teams, MS Outlook, and Gmail
    let demo_messages = vec![
        (
            "019395b0-2001-7000-8000-000000000101",
            "naver-personal",
            "acc-naver-demo",
            "naver-uid-8841",
            "email",
            "Minjun Kim (Manager)",
            "mj.kim@hanbit-tech.co.kr",
            "Hanbit Precision",
            "[Urgent] Revised Quotation & BOM Sheet (Final_v3) for Servo Housing",
            "Attached revised unit pricing reflecting aluminum anodizing spec change and MOQ 500...",
            "Hello Team,\n\nPlease find attached the revised quotation (Final_v3) and updated tolerance check note for the NextGen Servo Housing.\n- Unit price updated for 500+ pcs MOQ\n- Lead time: 3 weeks after PO confirmation\n\nPlease review and confirm in this week's sync.",
            "2026-12-05T10:42:00+09:00",
            "https://mail.naver.com/v2/read/0/8841",
            json!([
                {
                    "id": "att-101-1",
                    "fileName": "Quotation_Final_v3.csv",
                    "mimeType": "text/csv",
                    "sizeBytes": 1840,
                    "isArchive": false,
                    "demoContent": "PartNo,Description,Material,MOQ,UnitPrice_KRW,LeadTime_Days\nHB-SV-101,Main Servo Housing,AL6061-T6 Anodized,500,48500,21\nHB-SV-102,Rear Thermal Bracket,SUS304,500,12900,14\nHB-SV-103,EMI Shield Cover,SPCC-Ni,1000,4200,10\n"
                },
                {
                    "id": "att-101-2",
                    "fileName": "Anodizing_Spec_Notes.md",
                    "mimeType": "text/markdown",
                    "sizeBytes": 960,
                    "isArchive": false,
                    "demoContent": "# Hanbit Precision — Anodizing Spec Revision (v3)\n\n- Coating Thickness: 25um +/- 3um (Hard Black)\n- RoHS & REACH Compliance Certificate included\n- Masking applied on M4 grounding tap holes\n"
                }
            ]),
        ),
        (
            "019395b0-2002-7000-8000-000000000102",
            "ms-graph",
            "acc-ms-teams-demo",
            "teams-msg-99201",
            "teams-chat",
            "Sujin Park (Lead Engineer)",
            "sujin.park@company.com",
            "R&D Firmware Team",
            "[Teams · #firmware-dev] Thermal & Vibration Test Result Log",
            "@here Uploaded the 72-hour continuous load test summary and pinmap checklist...",
            "@here Completed the 72-hour thermal chamber run on Board Rev 2.4.\nPeak MOSFET temperature stayed at 68.4C under 120% load.\nDropping the full test report markdown and pinout matrix here before it gets buried in chat!",
            "2026-12-05T11:15:00+09:00",
            "https://teams.microsoft.com/l/message/19:firmware/99201",
            json!([
                {
                    "id": "att-102-1",
                    "fileName": "Thermal_Chamber_72h_Report.md",
                    "mimeType": "text/markdown",
                    "sizeBytes": 1420,
                    "isArchive": false,
                    "demoContent": "# 72h Thermal Chamber Test Report (Board Rev 2.4)\n\n- Ambient Temp: 55.0 C\n- Peak Junction Temp: 68.4 C (Limit < 85.0 C -> PASS)\n- CAN-FD Frame Error Rate: 0.000%\n- Reviewer Action: Lock BOM for Pilot Run #2\n"
                },
                {
                    "id": "att-102-2",
                    "fileName": "Rev24_Pinout_Checklist.json",
                    "mimeType": "application/json",
                    "sizeBytes": 680,
                    "isArchive": false,
                    "demoContent": "{\n  \"boardRevision\": \"2.4\",\n  \"mcu\": \"STM32H7\",\n  \"verifiedInterfaces\": [\"CAN-FD\", \"EtherCAT\", \"RS485_ENC\"],\n  \"status\": \"PASSED\"\n}\n"
                }
            ]),
        ),
        (
            "019395b0-2003-7000-8000-000000000103",
            "google",
            "acc-gmail-demo",
            "gmail-th-1938a4c",
            "email",
            "Lucas Weber",
            "l.weber@eurodrive-motion.de",
            "EuroDrive Motion GmbH",
            "CE Compliance Checklist & Protocol Mapping for EU Shipment",
            "Sharing the updated EN-61800 EMC pre-scan parameters and EtherCAT PDO spec...",
            "Hi,\n\nAhead of our joint integration test, we attached the EN-61800-3 EMC pre-scan checklist and EtherCAT PDO mapping table.\nLet us know if any register offsets changed on your side.\n\nBest regards,\nLucas",
            "2026-12-04T18:20:00+09:00",
            "https://mail.google.com/mail/u/0/#inbox/1938a4c",
            json!([
                {
                    "id": "att-103-1",
                    "fileName": "EN61800_EMC_PreScan_Checklist.md",
                    "mimeType": "text/markdown",
                    "sizeBytes": 1150,
                    "isArchive": false,
                    "demoContent": "# EU CE / EN-61800-3 EMC Pre-Scan Checklist\n\n1. Conducted Emission (150kHz - 30MHz): Shielded cable grounded at both ends\n2. Surge Immunity: +/- 2kV line-to-earth passed\n3. STO (Safe Torque Off) Dual-Channel Reaction Time: < 4.2ms\n"
                }
            ]),
        ),
        (
            "019395b0-2004-7000-8000-000000000104",
            "ms-graph",
            "acc-outlook-demo",
            "outlook-AAMkAD82",
            "email",
            "Jihoon Choi (PMO)",
            "jh.choi@company.com",
            "Strategic PMO",
            "[Outlook] Q1 Mass Production Kickoff Milestone & Risk Register",
            "Please save the attached milestone baseline table to your project folder and link...",
            "Team,\n\nAttached is the baseline milestone schedule and supplier risk register for Q1 Mass Production.\nPlease keep this tracked in your project workspace rather than leaving it in personal Downloads.",
            "2026-12-04T14:05:00+09:00",
            "https://outlook.office.com/mail/inbox/id/AAMkAD82",
            json!([
                {
                    "id": "att-104-1",
                    "fileName": "Q1_MP_Milestone_Risk_Register.csv",
                    "mimeType": "text/csv",
                    "sizeBytes": 1520,
                    "isArchive": false,
                    "demoContent": "Milestone,TargetDate,Owner,RiskLevel,Mitigation\nEVT Freeze,2026-12-20,R&D Firmware,Low,72h thermal test passed\nDVT Housing Tooling,2027-01-15,Hanbit Precision,Medium,ConfirmFinal_v3 quote by Dec 10\nCE Certification,2027-02-10,EuroDrive Lab,Low,Pre-scan checklist verified\n"
                }
            ]),
        ),
    ];

    for (id, provider, acc, ext_id, kind, s_name, s_addr, s_org, subj, snip, body, recv, link, att) in demo_messages {
        conn.execute(
            "INSERT INTO unified_messages (
                id, provider, account_id, external_id, kind, sender_name, sender_address, sender_org,
                subject, snippet, body_text, received_at, is_unread, deep_link_url, attachments_json, updated_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 1, ?13, ?14, ?15)",
            params![
                id,
                provider,
                acc,
                ext_id,
                kind,
                s_name,
                s_addr,
                s_org,
                subj,
                snip,
                body,
                recv,
                link,
                att.to_string(),
                now
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    Ok(())
}

/// Ensures a clean MarhNote-compatible SQLite database exists for immediate out-of-the-box testing,
/// matching `C:\START\09_ProgDrill\Tauri\MarhNote\src-tauri\src\db.rs` 100%.
pub fn ensure_marhnote_workspace_seed(ws_db_path: &Path) -> Result<(), String> {
    let conn = open_wal_connection(ws_db_path)?;
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS pages (
            project_id TEXT NOT NULL,
            id TEXT NOT NULL,
            name TEXT NOT NULL,
            component TEXT NOT NULL,
            path TEXT,
            page_order INTEGER,
            data TEXT NOT NULL,
            view TEXT,
            prompts TEXT,
            results TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (project_id, id),
            FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS data_items (
            project_id TEXT NOT NULL,
            id TEXT NOT NULL,
            name TEXT,
            item_type TEXT,
            data TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (project_id, id),
            FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS project_settings (
            project_id TEXT NOT NULL,
            key TEXT NOT NULL,
            json_value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (project_id, key),
            FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS schedule_data (
            project_id TEXT NOT NULL,
            key TEXT NOT NULL,
            json_value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (project_id, key),
            FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS page_links (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source_project_id TEXT NOT NULL,
            source_page_id TEXT NOT NULL,
            target_workspace_id TEXT,
            target_project_id TEXT,
            target_page_id TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        ",
    )
    .map_err(|e| e.to_string())?;

    conn.execute(
        "INSERT OR IGNORE INTO projects (id, name) VALUES ('proj-servo-2026', 'NextGen Servo Controller')",
        [],
    )
    .ok();
    conn.execute(
        "INSERT OR IGNORE INTO projects (id, name) VALUES ('proj-rfq-2026', 'Global Vendor RFQ & Quotation')",
        [],
    )
    .ok();

    Ok(())
}

pub fn list_project_spaces(db_path: &Path) -> Result<Vec<ProjectSpace>, String> {
    let conn = open_wal_connection(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, name, code, mhzipy_root_folder, folder_naming_rule, auto_extract_zip,
                    marhnote_ws_db_path, marhnote_project_id, marhnote_project_name,
                    marhnote_intake_page_id, updated_at, deleted_at
             FROM project_spaces
             WHERE deleted_at IS NULL
             ORDER BY code ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            Ok(ProjectSpace {
                id: r.get(0)?,
                name: r.get(1)?,
                code: r.get(2)?,
                mhzipy_root_folder: r.get(3)?,
                folder_naming_rule: r.get(4)?,
                auto_extract_zip: r.get::<_, i64>(5)? != 0,
                marhnote_ws_db_path: r.get(6)?,
                marhnote_project_id: r.get(7)?,
                marhnote_project_name: r.get(8)?,
                marhnote_intake_page_id: r.get(9)?,
                updated_at: r.get(10)?,
                deleted_at: r.get(11)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.flatten().collect())
}

pub fn save_project_space(db_path: &Path, space: &ProjectSpace) -> Result<(), String> {
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    std::fs::create_dir_all(&space.mhzipy_root_folder).ok();

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "INSERT INTO project_spaces (
            id, name, code, mhzipy_root_folder, folder_naming_rule, auto_extract_zip,
            marhnote_ws_db_path, marhnote_project_id, marhnote_project_name, marhnote_intake_page_id, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
        ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            code = excluded.code,
            mhzipy_root_folder = excluded.mhzipy_root_folder,
            folder_naming_rule = excluded.folder_naming_rule,
            auto_extract_zip = excluded.auto_extract_zip,
            marhnote_ws_db_path = excluded.marhnote_ws_db_path,
            marhnote_project_id = excluded.marhnote_project_id,
            marhnote_project_name = excluded.marhnote_project_name,
            marhnote_intake_page_id = excluded.marhnote_intake_page_id,
            updated_at = excluded.updated_at",
        params![
            space.id,
            space.name,
            space.code,
            space.mhzipy_root_folder,
            space.folder_naming_rule,
            if space.auto_extract_zip { 1 } else { 0 },
            space.marhnote_ws_db_path,
            space.marhnote_project_id,
            space.marhnote_project_name,
            space.marhnote_intake_page_id,
            now
        ],
    )
    .map_err(|e| e.to_string())?;

    enqueue_outbox(
        &tx,
        "project_space",
        &space.id,
        "upsert",
        &serde_json::to_string(space).unwrap_or_default(),
        &now,
    )?;

    tx.commit().map_err(|e| e.to_string())
}

fn open_persistent_read_connection(
    db_path: &Path,
) -> Result<std::sync::MutexGuard<'static, Option<(std::path::PathBuf, Connection)>>, String> {
    static READ_CONN: std::sync::OnceLock<std::sync::Mutex<Option<(std::path::PathBuf, Connection)>>> =
        std::sync::OnceLock::new();
    let mutex = READ_CONN.get_or_init(|| std::sync::Mutex::new(None));
    let mut guard = mutex.lock().map_err(|_| "Read DB lock poisoned".to_string())?;
    let needs_open = match guard.as_ref() {
        Some((p, _)) => p != db_path,
        None => true,
    };
    if needs_open {
        let conn = open_wal_connection(db_path)?;
        let _ = conn.execute_batch("PRAGMA query_only = ON; PRAGMA cache_size = -16000;");
        *guard = Some((db_path.to_path_buf(), conn));
    }
    Ok(guard)
}

pub fn get_message_by_id(
    db_path: &Path,
    message_id: &str,
) -> Result<Option<UnifiedMessageRecord>, String> {
    let guard = open_persistent_read_connection(db_path)?;
    let conn = &guard
        .as_ref()
        .ok_or_else(|| "Read DB connection unavailable".to_string())?
        .1;
    let mut stmt = conn
        .prepare_cached(
            "SELECT m.id, m.provider, m.account_id, m.external_id, m.kind,
                    m.sender_name, m.sender_address, m.sender_org, m.subject,
                    m.snippet, m.body_text, COALESCE(m.body_html, ''), m.received_at, m.is_unread,
                    m.deep_link_url, m.attachments_json,
                    (SELECT COUNT(1) FROM file_intake_records f WHERE f.message_id = m.id AND f.deleted_at IS NULL) AS intake_cnt,
                    COALESCE(m.triage_folder, 'inbox'),
                    COALESCE(m.is_starred, 0),
                    COALESCE(m.tags_json, '[]'),
                    COALESCE(m.has_list_unsubscribe, 0),
                    COALESCE(m.is_auto_submitted, 0),
                    COALESCE(m.to_recipients, ''),
                    COALESCE(m.cc_recipients, ''),
                    COALESCE(m.rfc_message_id, ''),
                    COALESCE(m.in_reply_to, ''),
                    COALESCE(m.references_header, ''),
                    COALESCE(m.conversation_id, '')
             FROM unified_messages m
             WHERE m.id = ?1 AND m.deleted_at IS NULL
             LIMIT 1",
        )
        .map_err(|e| e.to_string())?;

    let mut rows = stmt
        .query_map(params![message_id], |r| {
            let att_str: String = r.get(15)?;
            let attachments: Vec<AttachmentMeta> = serde_json::from_str(&att_str).unwrap_or_default();
            let tags_str: String = r.get(19)?;
            let tags: Vec<String> = serde_json::from_str(&tags_str).unwrap_or_default();
            Ok(UnifiedMessageRecord {
                id: r.get(0)?,
                provider: r.get(1)?,
                account_id: r.get(2)?,
                external_id: r.get(3)?,
                kind: r.get(4)?,
                sender_name: r.get(5)?,
                sender_address: r.get(6)?,
                sender_org: r.get(7)?,
                subject: r.get(8)?,
                snippet: r.get(9)?,
                body_text: r.get(10)?,
                body_html: r.get(11)?,
                received_at: r.get(12)?,
                is_unread: r.get::<_, i64>(13)? != 0,
                is_starred: r.get::<_, i64>(18)? != 0,
                tags,
                deep_link_url: r.get(14)?,
                attachments,
                intake_count: r.get(16)?,
                triage_folder: r.get(17)?,
                has_list_unsubscribe: r.get::<_, i64>(20)? != 0,
                is_auto_submitted: r.get::<_, i64>(21)? != 0,
                to_recipients: r.get(22)?,
                cc_recipients: r.get(23)?,
                rfc_message_id: r.get(24)?,
                in_reply_to: r.get(25)?,
                references_header: r.get(26)?,
                conversation_id: r.get(27)?,
            })
        })
        .map_err(|e| e.to_string())?;

    if let Some(Ok(item)) = rows.next() {
        Ok(Some(item))
    } else {
        Ok(None)
    }
}

/// High-performance lightweight message list query for 10,000+ emails per folder.
/// Filters directly in SQLite using composite indexes and omits heavy `body_text`/`body_html`
/// (which are loaded on demand via `get_message_by_id` when a message is selected).
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AdvancedSearchRule {
    field: String,
    #[serde(default)]
    operator: String,
    #[serde(default)]
    value: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AdvancedSearchQuery {
    #[serde(default)]
    text: String,
    #[serde(default)]
    scope: String,
    #[serde(default)]
    folder_ids: Vec<String>,
    #[serde(default)]
    combinator: String,
    #[serde(default)]
    rules: Vec<AdvancedSearchRule>,
    #[serde(default)]
    has_attachments: String,
    #[serde(default)]
    read_status: String,
    #[serde(default)]
    starred: String,
    #[serde(default)]
    date_from: String,
    #[serde(default)]
    date_to: String,
}

pub fn list_messages(
    db_path: &Path,
    folder_filter: Option<&str>,
    provider_filter: Option<&str>,
    query: Option<&str>,
) -> Result<Vec<UnifiedMessageRecord>, String> {
    let guard = open_persistent_read_connection(db_path)?;
    let conn = &guard
        .as_ref()
        .ok_or_else(|| "Read DB connection unavailable".to_string())?
        .1;

    // Single fast aggregate query for intake counts (avoids N correlated subqueries)
    let mut intake_map: std::collections::HashMap<String, i64> = std::collections::HashMap::new();
    {
        let mut istmt = conn
            .prepare_cached(
                "SELECT message_id, COUNT(1)
                 FROM file_intake_records
                 WHERE deleted_at IS NULL
                 GROUP BY message_id",
            )
            .map_err(|e| e.to_string())?;
        let irows = istmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))
            .map_err(|e| e.to_string())?;
        for (mid, cnt) in irows.flatten() {
            intake_map.insert(mid, cnt);
        }
    }

    let raw_query = query.map(|s| s.trim()).filter(|s| !s.is_empty());
    let adv_query: Option<AdvancedSearchQuery> = raw_query
        .and_then(|q| q.strip_prefix("__ADV__:"))
        .and_then(|json_str| serde_json::from_str::<AdvancedSearchQuery>(json_str).ok());

    let scope_all = adv_query
        .as_ref()
        .map(|a| a.scope.eq_ignore_ascii_case("all"))
        .unwrap_or(false);
    let selected_folders: Vec<String> = adv_query
        .as_ref()
        .filter(|a| a.scope.eq_ignore_ascii_case("selected"))
        .map(|a| {
            a.folder_ids
                .iter()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();

    let f_filter = if scope_all || !selected_folders.is_empty() {
        None
    } else {
        folder_filter.filter(|f| !f.is_empty() && *f != "all")
    };
    let p_filter = provider_filter.filter(|p| !p.is_empty() && *p != "all");

    let mut sql = String::from(
        "SELECT m.id, m.provider, m.account_id, m.external_id, m.kind,
                m.sender_name, m.sender_address, m.sender_org, m.subject,
                m.snippet, m.received_at, m.is_unread,
                m.deep_link_url, m.attachments_json,
                m.triage_folder,
                m.is_starred,
                m.tags_json,
                COALESCE(m.has_list_unsubscribe, 0),
                COALESCE(m.is_auto_submitted, 0),
                COALESCE(m.to_recipients, ''),
                COALESCE(m.cc_recipients, '')
         FROM unified_messages m
         WHERE m.deleted_at IS NULL",
    );

    let mut bind_vals: Vec<String> = Vec::new();
    if !selected_folders.is_empty() {
        let mut placeholders = Vec::with_capacity(selected_folders.len());
        for fid in &selected_folders {
            bind_vals.push(fid.clone());
            placeholders.push(format!("?{}", bind_vals.len()));
        }
        sql.push_str(&format!(
            " AND m.triage_folder IN ({})",
            placeholders.join(", ")
        ));
    } else if let Some(ff) = f_filter {
        bind_vals.push(ff.to_string());
        sql.push_str(&format!(" AND m.triage_folder = ?{}", bind_vals.len()));
    }
    if let Some(pf) = p_filter {
        bind_vals.push(pf.to_string());
        sql.push_str(&format!(" AND m.provider = ?{}", bind_vals.len()));
    }

    if let Some(adv) = adv_query {
        let free_text = adv.text.trim();
        if !free_text.is_empty() {
            bind_vals.push(format!("%{}%", free_text));
            let idx = bind_vals.len();
            sql.push_str(&format!(
                " AND (m.subject LIKE ?{idx} OR m.sender_name LIKE ?{idx} OR m.sender_address LIKE ?{idx} OR m.sender_org LIKE ?{idx} OR m.snippet LIKE ?{idx} OR m.body_text LIKE ?{idx} OR m.attachments_json LIKE ?{idx} OR m.tags_json LIKE ?{idx})"
            ));
        }

        let mut rule_clauses: Vec<String> = Vec::new();
        for rule in &adv.rules {
            let val = rule.value.trim();
            if val.is_empty() {
                continue;
            }
            bind_vals.push(format!("%{}%", val));
            let idx = bind_vals.len();
            let base_expr = match rule.field.as_str() {
                "from" => format!(
                    "(m.sender_name LIKE ?{idx} OR m.sender_address LIKE ?{idx} OR m.sender_org LIKE ?{idx})"
                ),
                "subject" => format!("(m.subject LIKE ?{idx})"),
                "body" => format!("(m.body_text LIKE ?{idx} OR m.snippet LIKE ?{idx})"),
                "attachment" => format!("(m.attachments_json LIKE ?{idx})"),
                "tag" => format!("(m.tags_json LIKE ?{idx})"),
                "account" => format!(
                    "(m.account_id LIKE ?{idx} OR EXISTS (SELECT 1 FROM connected_accounts ca WHERE ca.id = m.account_id AND (ca.display_name LIKE ?{idx} OR ca.email LIKE ?{idx})))"
                ),
                _ => format!(
                    "(m.subject LIKE ?{idx} OR m.sender_name LIKE ?{idx} OR m.sender_address LIKE ?{idx} OR m.sender_org LIKE ?{idx} OR m.snippet LIKE ?{idx} OR m.body_text LIKE ?{idx} OR m.attachments_json LIKE ?{idx} OR m.tags_json LIKE ?{idx})"
                ),
            };
            if rule.operator == "not_contains" {
                rule_clauses.push(format!("(NOT {base_expr})"));
            } else {
                rule_clauses.push(base_expr);
            }
        }

        if !rule_clauses.is_empty() {
            let joiner = if adv.combinator.eq_ignore_ascii_case("OR") {
                " OR "
            } else {
                " AND "
            };
            sql.push_str(&format!(" AND ({})", rule_clauses.join(joiner)));
        }

        match adv.has_attachments.as_str() {
            "yes" => sql.push_str(" AND LENGTH(TRIM(COALESCE(m.attachments_json, '[]'))) > 2"),
            "no" => sql.push_str(" AND LENGTH(TRIM(COALESCE(m.attachments_json, '[]'))) <= 2"),
            _ => {}
        }

        match adv.read_status.as_str() {
            "unread" => sql.push_str(" AND m.is_unread != 0"),
            "read" => sql.push_str(" AND m.is_unread = 0"),
            _ => {}
        }

        match adv.starred.as_str() {
            "yes" => sql.push_str(" AND m.is_starred != 0"),
            "no" => sql.push_str(" AND m.is_starred = 0"),
            _ => {}
        }

        let df = adv.date_from.trim();
        if !df.is_empty() {
            bind_vals.push(df.to_string());
            let idx = bind_vals.len();
            sql.push_str(&format!(" AND substr(m.received_at, 1, 10) >= ?{idx}"));
        }

        let dt = adv.date_to.trim();
        if !dt.is_empty() {
            bind_vals.push(dt.to_string());
            let idx = bind_vals.len();
            sql.push_str(&format!(" AND substr(m.received_at, 1, 10) <= ?{idx}"));
        }
    } else if let Some(q) = raw_query {
        bind_vals.push(format!("%{}%", q));
        let idx = bind_vals.len();
        sql.push_str(&format!(
            " AND (m.subject LIKE ?{idx} OR m.sender_name LIKE ?{idx} OR m.sender_address LIKE ?{idx} OR m.sender_org LIKE ?{idx} OR m.snippet LIKE ?{idx} OR m.body_text LIKE ?{idx} OR m.attachments_json LIKE ?{idx} OR m.tags_json LIKE ?{idx})"
        ));
    }
    sql.push_str(" ORDER BY m.received_at DESC");

    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let param_refs: Vec<&dyn rusqlite::ToSql> = bind_vals
        .iter()
        .map(|v| v as &dyn rusqlite::ToSql)
        .collect();

    let rows = stmt
        .query_map(param_refs.as_slice(), |r| {
            let id: String = r.get(0)?;
            let att_str: String = r.get(13)?;
            let attachments: Vec<AttachmentMeta> =
                if att_str.len() <= 2 {
                    Vec::new()
                } else {
                    serde_json::from_str(&att_str).unwrap_or_default()
                };
            let intake_count = intake_map.get(&id).copied().unwrap_or(0);
            let tags_str: String = r.get(16)?;
            let tags: Vec<String> = if tags_str.len() <= 2 {
                Vec::new()
            } else {
                serde_json::from_str(&tags_str).unwrap_or_default()
            };
            Ok(UnifiedMessageRecord {
                id,
                provider: r.get(1)?,
                account_id: r.get(2)?,
                external_id: r.get(3)?,
                kind: r.get(4)?,
                sender_name: r.get(5)?,
                sender_address: r.get(6)?,
                sender_org: r.get(7)?,
                subject: r.get(8)?,
                snippet: r.get(9)?,
                body_text: String::new(),
                body_html: String::new(),
                received_at: r.get(10)?,
                is_unread: r.get::<_, i64>(11)? != 0,
                is_starred: r.get::<_, i64>(15)? != 0,
                tags,
                deep_link_url: r.get(12)?,
                attachments,
                intake_count,
                triage_folder: r.get(14)?,
                has_list_unsubscribe: r.get::<_, i64>(17)? != 0,
                is_auto_submitted: r.get::<_, i64>(18)? != 0,
                to_recipients: r.get(19)?,
                cc_recipients: r.get(20)?,
                rfc_message_id: String::new(),
                in_reply_to: String::new(),
                references_header: String::new(),
                conversation_id: String::new(),
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for item in rows.flatten() {
        out.push(item);
    }
    Ok(out)
}

pub fn list_account_external_ids(
    db_path: &Path,
    account_id: &str,
) -> Result<std::collections::HashSet<String>, String> {
    let conn = open_wal_connection(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT external_id FROM unified_messages WHERE account_id = ?1
             UNION
             SELECT external_id FROM synced_external_ids WHERE account_id = ?1",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![account_id], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    let mut set = std::collections::HashSet::new();
    for uid in rows.flatten() {
        set.insert(uid);
    }
    Ok(set)
}

pub fn get_folder_counts(db_path: &Path) -> Result<FolderCounts, String> {
    let guard = open_persistent_read_connection(db_path)?;
    let conn = &guard
        .as_ref()
        .ok_or_else(|| "Read DB connection unavailable".to_string())?
        .1;
    // Index-only covering scan via idx_messages_folder_unread (never touches body_html pages!)
    let mut stmt = conn
        .prepare_cached(
            "SELECT triage_folder,
                    COUNT(1),
                    SUM(CASE WHEN is_unread != 0 THEN 1 ELSE 0 END)
             FROM unified_messages
             WHERE deleted_at IS NULL
             GROUP BY triage_folder",
        )
        .map_err(|e| e.to_string())?;

    let mut counts = FolderCounts::default();
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2).unwrap_or(0),
            ))
        })
        .map_err(|e| e.to_string())?;
    for (folder, cnt, unread) in rows.flatten() {
        match folder.as_str() {
            "draft" => {
                counts.draft = cnt;
                counts.unread_draft = unread;
            }
            "sent" => {
                counts.sent = cnt;
                counts.unread_sent = unread;
            }
            "archive" => {
                counts.archive = cnt;
                counts.unread_archive = unread;
            }
            "saved" => {
                counts.saved = cnt;
                counts.unread_saved = unread;
            }
            "spam" => {
                counts.spam = cnt;
                counts.unread_spam = unread;
            }
            "trash" => {
                counts.trash = cnt;
                counts.unread_trash = unread;
            }
            "inbox" => {
                counts.inbox = cnt;
                counts.unread_inbox = unread;
            }
            _ => {}
        }
    }
    Ok(counts)
}

pub fn list_mail_folders(db_path: &Path) -> Result<Vec<MailFolder>, String> {
    let guard = open_persistent_read_connection(db_path)?;
    let conn = &guard
        .as_ref()
        .ok_or_else(|| "Read DB connection unavailable".to_string())?
        .1;

    // Index-only covering scan via idx_messages_folder_unread
    let mut count_map: std::collections::HashMap<String, (i64, i64)> =
        std::collections::HashMap::new();
    {
        let mut stmt = conn
            .prepare_cached(
                "SELECT triage_folder,
                        COUNT(1),
                        SUM(CASE WHEN is_unread != 0 THEN 1 ELSE 0 END)
                 FROM unified_messages
                 WHERE deleted_at IS NULL
                 GROUP BY triage_folder",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, i64>(2).unwrap_or(0),
                ))
            })
            .map_err(|e| e.to_string())?;
        for (folder_id, cnt, unread) in rows.flatten() {
            let entry = count_map.entry(folder_id).or_insert((0, 0));
            entry.0 += cnt;
            entry.1 += unread;
        }
    }

    let get_pair = |k: &str| count_map.get(k).copied().unwrap_or((0, 0));

    let mut folders = vec![
        MailFolder {
            id: "inbox".to_string(),
            name: "Inbox".to_string(),
            parent_id: None,
            icon: Some("inbox".to_string()),
            is_system: true,
            sort_order: 0,
            count: get_pair("inbox").0,
            unread_count: get_pair("inbox").1,
        },
        MailFolder {
            id: "draft".to_string(),
            name: "Draft".to_string(),
            parent_id: None,
            icon: Some("file-edit".to_string()),
            is_system: true,
            sort_order: 1,
            count: get_pair("draft").0,
            unread_count: get_pair("draft").1,
        },
        MailFolder {
            id: "sent".to_string(),
            name: "Sent".to_string(),
            parent_id: None,
            icon: Some("send".to_string()),
            is_system: true,
            sort_order: 2,
            count: get_pair("sent").0,
            unread_count: get_pair("sent").1,
        },
        MailFolder {
            id: "archive".to_string(),
            name: "Archive".to_string(),
            parent_id: None,
            icon: Some("archive".to_string()),
            is_system: true,
            sort_order: 3,
            count: get_pair("archive").0,
            unread_count: get_pair("archive").1,
        },
        MailFolder {
            id: "saved".to_string(),
            name: "Saved".to_string(),
            parent_id: None,
            icon: Some("bookmark".to_string()),
            is_system: true,
            sort_order: 4,
            count: get_pair("saved").0,
            unread_count: get_pair("saved").1,
        },
        MailFolder {
            id: "spam".to_string(),
            name: "Spam".to_string(),
            parent_id: None,
            icon: Some("shield".to_string()),
            is_system: true,
            sort_order: 5,
            count: get_pair("spam").0,
            unread_count: get_pair("spam").1,
        },
        MailFolder {
            id: "trash".to_string(),
            name: "Trash".to_string(),
            parent_id: None,
            icon: Some("trash".to_string()),
            is_system: true,
            sort_order: 6,
            count: get_pair("trash").0,
            unread_count: get_pair("trash").1,
        },
    ];

    let mut stmt = conn
        .prepare(
            "SELECT id, name, parent_id, icon, sort_order
             FROM mail_folders
             WHERE deleted_at IS NULL
             ORDER BY sort_order ASC, name ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            let id: String = r.get(0)?;
            let name: String = r.get(1)?;
            let parent_id: Option<String> = r.get(2)?;
            let icon: Option<String> = r.get(3)?;
            let sort_order: i64 = r.get(4)?;
            Ok((id, name, parent_id, icon, sort_order))
        })
        .map_err(|e| e.to_string())?;

    for (id, name, parent_id, icon, sort_order) in rows.flatten() {
        let (cnt, unread) = get_pair(&id);
        folders.push(MailFolder {
            id,
            name,
            parent_id,
            icon,
            is_system: false,
            sort_order,
            count: cnt,
            unread_count: unread,
        });
    }

    Ok(folders)
}

pub fn create_mail_folder(
    db_path: &Path,
    name: &str,
    parent_id: Option<&str>,
    icon: Option<&str>,
) -> Result<MailFolder, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Folder name cannot be empty.".to_string());
    }
    let clean_parent = parent_id
        .map(|s| s.trim())
        .filter(|s| {
            !s.is_empty()
                && !matches!(
                    *s,
                    "inbox" | "draft" | "sent" | "archive" | "saved" | "spam" | "trash"
                )
        })
        .map(|s| s.to_string());
    let clean_icon = icon
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .or_else(|| Some("folder".to_string()));

    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let max_order: i64 = tx
        .query_row(
            "SELECT COALESCE(MAX(sort_order), 9) FROM mail_folders WHERE deleted_at IS NULL",
            [],
            |r| r.get(0),
        )
        .unwrap_or(9);

    let id = format!(
        "fld_{:x}",
        chrono::Utc::now().timestamp_millis() as u64
    );
    let next_order = max_order + 1;

    tx.execute(
        "INSERT INTO mail_folders (id, name, parent_id, icon, sort_order, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, trimmed, clean_parent, clean_icon, next_order, now],
    )
    .map_err(|e| e.to_string())?;

    enqueue_outbox(
        &tx,
        "mail_folder",
        &id,
        "upsert",
        &json!({ "id": id, "name": trimmed, "parentId": clean_parent, "icon": clean_icon, "sortOrder": next_order }).to_string(),
        &now,
    )?;

    tx.commit().map_err(|e| e.to_string())?;
    Ok(MailFolder {
        id,
        name: trimmed.to_string(),
        parent_id: clean_parent,
        icon: clean_icon,
        is_system: false,
        sort_order: next_order,
        count: 0,
        unread_count: 0,
    })
}

pub fn set_messages_read(
    db_path: &Path,
    message_ids: &[String],
    is_unread: bool,
) -> Result<usize, String> {
    if message_ids.is_empty() {
        return Ok(0);
    }
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let flag: i64 = if is_unread { 1 } else { 0 };
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut updated = 0usize;
    for id in message_ids {
        updated += tx
            .execute(
                "UPDATE unified_messages SET is_unread = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
                params![flag, now, id],
            )
            .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(updated)
}

pub fn set_messages_starred(
    db_path: &Path,
    message_ids: &[String],
    is_starred: bool,
) -> Result<usize, String> {
    if message_ids.is_empty() {
        return Ok(0);
    }
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let flag: i64 = if is_starred { 1 } else { 0 };
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut updated = 0usize;
    for id in message_ids {
        updated += tx
            .execute(
                "UPDATE unified_messages SET is_starred = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
                params![flag, now, id],
            )
            .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(updated)
}

pub fn set_message_tags(
    db_path: &Path,
    message_id: &str,
    tags: &[String],
) -> Result<Vec<String>, String> {
    let mut cleaned: Vec<String> = Vec::new();
    for t in tags {
        let trimmed = t.trim();
        if !trimmed.is_empty() && !cleaned.iter().any(|x| x.eq_ignore_ascii_case(trimmed)) {
            cleaned.push(trimmed.to_string());
        }
    }
    let json_str = serde_json::to_string(&cleaned).unwrap_or_else(|_| "[]".to_string());
    let conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE unified_messages SET tags_json = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
        params![json_str, now, message_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(cleaned)
}

pub fn remove_tag_from_all_messages(db_path: &Path, tag_name: &str) -> Result<usize, String> {
    let target = tag_name.trim();
    if target.is_empty() {
        return Ok(0);
    }
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();

    let candidates: Vec<(String, String)> = {
        let mut stmt = conn
            .prepare(
                "SELECT id, COALESCE(tags_json, '[]')
                 FROM unified_messages
                 WHERE deleted_at IS NULL AND COALESCE(tags_json, '[]') != '[]'",
            )
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, String)> = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        rows
    };

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut updated = 0usize;
    for (id, tags_str) in candidates {
        let tags: Vec<String> = serde_json::from_str(&tags_str).unwrap_or_default();
        let filtered: Vec<String> = tags
            .iter()
            .filter(|t| !t.eq_ignore_ascii_case(target))
            .cloned()
            .collect();
        if filtered.len() != tags.len() {
            let next_json = serde_json::to_string(&filtered).unwrap_or_else(|_| "[]".to_string());
            tx.execute(
                "UPDATE unified_messages SET tags_json = ?1, updated_at = ?2 WHERE id = ?3",
                params![next_json, now, id],
            )
            .map_err(|e| e.to_string())?;
            updated += 1;
        }
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(updated)
}

pub fn update_mail_folder_icon(db_path: &Path, folder_id: &str, icon: &str) -> Result<(), String> {
    if matches!(
        folder_id,
        "inbox" | "draft" | "sent" | "archive" | "saved" | "spam" | "trash"
    ) {
        return Err("System folder icon cannot be changed.".to_string());
    }
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "UPDATE mail_folders SET icon = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
        params![icon, now, folder_id],
    )
    .map_err(|e| e.to_string())?;
    enqueue_outbox(
        &tx,
        "mail_folder",
        folder_id,
        "upsert",
        &json!({ "id": folder_id, "icon": icon }).to_string(),
        &now,
    )?;
    tx.commit().map_err(|e| e.to_string())
}

pub fn reorder_mail_folder(
    db_path: &Path,
    folder_id: &str,
    direction: &str,
) -> Result<(), String> {
    if matches!(
        folder_id,
        "inbox" | "draft" | "sent" | "archive" | "saved" | "spam" | "trash"
    ) {
        return Ok(());
    }
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let parent_id: Option<String> = tx
        .query_row(
            "SELECT parent_id FROM mail_folders WHERE id = ?1 AND deleted_at IS NULL",
            params![folder_id],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;

    let siblings: Vec<(String, i64)> = {
        let mut stmt = if parent_id.is_some() {
            tx.prepare(
                "SELECT id, sort_order FROM mail_folders
                 WHERE parent_id = ?1 AND deleted_at IS NULL
                 ORDER BY sort_order ASC, name ASC",
            )
            .map_err(|e| e.to_string())?
        } else {
            tx.prepare(
                "SELECT id, sort_order FROM mail_folders
                 WHERE (parent_id IS NULL OR parent_id = '') AND deleted_at IS NULL
                 ORDER BY sort_order ASC, name ASC",
            )
            .map_err(|e| e.to_string())?
        };
        let rows: Vec<(String, i64)> = if let Some(ref pid) = parent_id {
            stmt.query_map(params![pid], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))
                .map_err(|e| e.to_string())?
                .flatten()
                .collect()
        } else {
            stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))
                .map_err(|e| e.to_string())?
                .flatten()
                .collect()
        };
        rows
    };

    let Some(pos) = siblings.iter().position(|(id, _)| id == folder_id) else {
        return Ok(());
    };
    let swap_idx = match direction {
        "up" if pos > 0 => pos - 1,
        "down" if pos + 1 < siblings.len() => pos + 1,
        _ => return Ok(()),
    };

    let mut reordered: Vec<String> = siblings.into_iter().map(|(id, _)| id).collect();
    reordered.swap(pos, swap_idx);

    for (idx, id) in reordered.iter().enumerate() {
        let new_order = (idx as i64) + 10;
        tx.execute(
            "UPDATE mail_folders SET sort_order = ?1, updated_at = ?2 WHERE id = ?3",
            params![new_order, now, id],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.commit().map_err(|e| e.to_string())
}

/// Moves a custom mail folder to a new parent (or top-level `None`) and optional target sibling index,
/// with full cycle detection and normalized `sort_order`.
pub fn move_mail_folder(
    db_path: &Path,
    folder_id: &str,
    new_parent_id: Option<&str>,
    target_index: Option<usize>,
) -> Result<(), String> {
    if matches!(
        folder_id,
        "inbox" | "draft" | "sent" | "archive" | "saved" | "spam" | "trash"
    ) {
        return Ok(());
    }
    let clean_parent = new_parent_id
        .map(|s| s.trim())
        .filter(|s| !s.is_empty());

    if clean_parent == Some(folder_id) {
        return Ok(());
    }

    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    // Cycle check: ensure `clean_parent` is not a descendant of `folder_id`
    if let Some(mut walk_id) = clean_parent.map(|s| s.to_string()) {
        for _ in 0..64 {
            if walk_id == folder_id {
                return Err("Cannot move a folder into its own subfolder.".to_string());
            }
            let parent_opt: Option<Option<String>> = tx
                .query_row(
                    "SELECT parent_id FROM mail_folders WHERE id = ?1 AND deleted_at IS NULL",
                    params![walk_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            match parent_opt.flatten() {
                Some(next_p) => walk_id = next_p,
                None => break,
            }
        }
    }

    tx.execute(
        "UPDATE mail_folders SET parent_id = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
        params![clean_parent, now, folder_id],
    )
    .map_err(|e| e.to_string())?;

    let mut siblings: Vec<String> = {
        let mut stmt = if clean_parent.is_some() {
            tx.prepare(
                "SELECT id FROM mail_folders
                 WHERE parent_id = ?1 AND id != ?2 AND deleted_at IS NULL
                 ORDER BY sort_order ASC, name ASC",
            )
            .map_err(|e| e.to_string())?
        } else {
            tx.prepare(
                "SELECT id FROM mail_folders
                 WHERE (parent_id IS NULL OR parent_id = '') AND id != ?1 AND deleted_at IS NULL
                 ORDER BY sort_order ASC, name ASC",
            )
            .map_err(|e| e.to_string())?
        };
        if let Some(pid) = clean_parent {
            stmt.query_map(params![pid, folder_id], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?
                .flatten()
                .collect()
        } else {
            stmt.query_map(params![folder_id], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?
                .flatten()
                .collect()
        }
    };

    let insert_at = target_index
        .map(|i| i.min(siblings.len()))
        .unwrap_or(siblings.len());
    siblings.insert(insert_at, folder_id.to_string());

    for (idx, id) in siblings.iter().enumerate() {
        let new_order = ((idx as i64) + 1) * 10;
        tx.execute(
            "UPDATE mail_folders SET sort_order = ?1, updated_at = ?2 WHERE id = ?3",
            params![new_order, now, id],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.commit().map_err(|e| e.to_string())
}

pub fn rename_mail_folder(db_path: &Path, folder_id: &str, new_name: &str) -> Result<(), String> {
    if matches!(
        folder_id,
        "inbox" | "draft" | "sent" | "archive" | "saved" | "spam" | "trash"
    ) {
        return Err("System folders cannot be renamed.".to_string());
    }
    let trimmed = new_name.trim();
    if trimmed.is_empty() {
        return Err("Folder name cannot be empty.".to_string());
    }
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let affected = tx
        .execute(
            "UPDATE mail_folders SET name = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
            params![trimmed, now, folder_id],
        )
        .map_err(|e| e.to_string())?;
    if affected == 0 {
        return Err("Folder not found.".to_string());
    }

    enqueue_outbox(
        &tx,
        "mail_folder",
        folder_id,
        "upsert",
        &json!({ "id": folder_id, "name": trimmed }).to_string(),
        &now,
    )?;

    tx.commit().map_err(|e| e.to_string())
}

pub fn delete_mail_folder(
    db_path: &Path,
    folder_id: &str,
    move_to: &str,
) -> Result<usize, String> {
    if matches!(
        folder_id,
        "inbox" | "draft" | "sent" | "archive" | "saved" | "spam" | "trash"
    ) {
        return Err("System folders cannot be deleted.".to_string());
    }
    let destination = match move_to {
        "inbox" | "archive" | "trash" => move_to,
        _ => "trash",
    };
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    // Collect folder_id + all descendant subfolder IDs recursively
    let all_pairs: Vec<(String, Option<String>)> = {
        let mut stmt = tx
            .prepare("SELECT id, parent_id FROM mail_folders WHERE deleted_at IS NULL")
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, Option<String>)> = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        rows
    };

    let mut to_delete = vec![folder_id.to_string()];
    let mut idx = 0;
    while idx < to_delete.len() {
        let cur = to_delete[idx].clone();
        for (cid, pid) in &all_pairs {
            if pid.as_deref() == Some(cur.as_str()) && !to_delete.contains(cid) {
                to_delete.push(cid.clone());
            }
        }
        idx += 1;
    }

    let mut moved_count = 0usize;
    for target_id in &to_delete {
        let affected = tx
            .execute(
                "UPDATE unified_messages
                 SET triage_folder = ?1, updated_at = ?2
                 WHERE triage_folder = ?3 AND deleted_at IS NULL",
                params![destination, now, target_id],
            )
            .map_err(|e| e.to_string())?;
        moved_count += affected;

        tx.execute(
            "UPDATE mail_folders SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2",
            params![now, target_id],
        )
        .map_err(|e| e.to_string())?;

        enqueue_outbox(
            &tx,
            "mail_folder",
            target_id,
            "delete",
            &json!({ "id": target_id, "deletedAt": now, "moveTo": destination }).to_string(),
            &now,
        )?;
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(moved_count)
}

fn classify_mail_category(subject: &str, sender_addr: &str, sender_name: &str) -> Option<(&'static str, &'static str, &'static str)> {
    let subj = subject.to_lowercase();
    let addr = sender_addr.to_lowercase();
    let combined = format!("{} {} {}", subj, addr, sender_name.to_lowercase());

    // 1. Security & Auth
    if [
        "2단계", "인증", "비밀번호", "보안", "로그인", "계정보호",
        "security", "password", "verify", "verification", "otp", "2fa", "sign-in", "signin", "login", "auth", "alert",
    ]
    .iter()
    .any(|kw| combined.contains(kw))
    {
        return Some(("fld_auto_security", "Security & Auth", "shield"));
    }

    // 2. Work, Quotes, Invoices & Finance
    if [
        "견적", "발주", "계약", "세금계산서", "청구", "정산", "영수증", "결제", "명세서", "보고", "회의", "프로젝트",
        "quotation", "quote", "rfq", "bom", "invoice", "receipt", "billing", "payment", "contract", "proposal", "meeting", "report", "project",
    ]
    .iter()
    .any(|kw| combined.contains(kw))
    {
        return Some(("fld_auto_work", "Work & Finance", "briefcase"));
    }

    // 3. Orders & Shipping
    if [
        "배송", "주문", "택배", "구매", "환불", "출고",
        "order", "shipping", "delivery", "tracking", "shipment", "refund",
    ]
    .iter()
    .any(|kw| combined.contains(kw))
    {
        return Some(("fld_auto_orders", "Orders & Shipping", "archive"));
    }

    // 4. Newsletters, Notices & Promotions
    if [
        "뉴스레터", "구독", "공지", "안내", "이벤트", "프로모션", "할인", "광고", "혜택",
        "newsletter", "digest", "weekly", "unsubscribe", "promotion", "notice", "sale", "noreply", "no-reply", "donotreply",
    ]
    .iter()
    .any(|kw| combined.contains(kw))
    {
        return Some(("fld_auto_news", "News & Notices", "globe"));
    }

    None
}

fn extract_clean_domain(sender_addr: &str) -> String {
    let raw = sender_addr.trim().to_lowercase();
    let domain = raw
        .rsplit_once('@')
        .map(|(_, d)| d.trim_end_matches('>').trim())
        .unwrap_or("");
    if domain.is_empty() {
        "Others".to_string()
    } else {
        domain.to_string()
    }
}

/// Automatically classifies all messages currently in `inbox` (`All`) into a multi-level
/// temporary folder tree under `Auto Classified` (`fld_auto_root`) in a single fast transaction.
pub fn auto_organize_inbox(db_path: &Path) -> Result<AutoOrganizeResult, String> {
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    // Read only lightweight fields of messages currently in `inbox` (All)
    let inbox_msgs: Vec<(String, String, String, String)> = {
        let mut stmt = tx
            .prepare(
                "SELECT id, subject, sender_address, sender_name
                 FROM unified_messages
                 WHERE deleted_at IS NULL AND COALESCE(triage_folder, 'inbox') = 'inbox'",
            )
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, String, String, String)> = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                ))
            })
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        rows
    };

    if inbox_msgs.is_empty() {
        return Ok(AutoOrganizeResult {
            moved_count: 0,
            folders_created: 0,
        });
    }

    // Pass 1: classify into topic categories or collect remaining for domain grouping
    let mut assignments: Vec<(String, String)> = Vec::with_capacity(inbox_msgs.len());
    let mut needed_folders: std::collections::BTreeMap<String, (String, Option<String>, String, i64)> =
        std::collections::BTreeMap::new();
    let mut uncategorized: Vec<(String, String)> = Vec::new();
    let mut domain_counts: std::collections::HashMap<String, usize> =
        std::collections::HashMap::new();

    for (id, subject, addr, name) in inbox_msgs {
        if let Some((cat_id, cat_name, cat_icon)) = classify_mail_category(&subject, &addr, &name) {
            needed_folders
                .entry(cat_id.to_string())
                .or_insert_with(|| {
                    (
                        cat_name.to_string(),
                        Some("fld_auto_root".to_string()),
                        cat_icon.to_string(),
                        101,
                    )
                });
            assignments.push((id, cat_id.to_string()));
        } else {
            let dom = extract_clean_domain(&addr);
            *domain_counts.entry(dom.clone()).or_insert(0) += 1;
            uncategorized.push((id, dom));
        }
    }

    // Pass 2: group remaining emails under `Auto Classified / By Sender / <domain>`
    if !uncategorized.is_empty() {
        needed_folders.insert(
            "fld_auto_senders".to_string(),
            (
                "By Sender".to_string(),
                Some("fld_auto_root".to_string()),
                "users".to_string(),
                110,
            ),
        );
        for (id, dom) in uncategorized {
            let cnt = domain_counts.get(&dom).copied().unwrap_or(0);
            if cnt >= 2 && dom != "Others" {
                let safe_dom: String = dom
                    .chars()
                    .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
                    .collect();
                let dom_fid = format!("fld_auto_dom_{}", safe_dom);
                needed_folders.entry(dom_fid.clone()).or_insert_with(|| {
                    (
                        dom.clone(),
                        Some("fld_auto_senders".to_string()),
                        "tag".to_string(),
                        120,
                    )
                });
                assignments.push((id, dom_fid));
            } else {
                needed_folders
                    .entry("fld_auto_dom_others".to_string())
                    .or_insert_with(|| {
                        (
                            "Others".to_string(),
                            Some("fld_auto_senders".to_string()),
                            "folder".to_string(),
                            130,
                        )
                    });
                assignments.push((id, "fld_auto_dom_others".to_string()));
            }
        }
    }

    // Ensure root `Auto Classified` folder exists (or restore if previously soft-deleted)
    let mut folders_created = 0usize;
    let upsert_folder = |tx: &rusqlite::Transaction,
                         fid: &str,
                         name: &str,
                         parent: Option<&str>,
                         icon: &str,
                         sort_order: i64|
     -> Result<bool, String> {
        let existed: bool = tx
            .query_row(
                "SELECT 1 FROM mail_folders WHERE id = ?1 AND deleted_at IS NULL",
                params![fid],
                |_| Ok(true),
            )
            .unwrap_or(false);
        tx.execute(
            "INSERT INTO mail_folders (id, name, parent_id, icon, sort_order, updated_at, deleted_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                parent_id = excluded.parent_id,
                icon = excluded.icon,
                sort_order = excluded.sort_order,
                updated_at = excluded.updated_at,
                deleted_at = NULL",
            params![fid, name, parent, icon, sort_order, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(!existed)
    };

    if upsert_folder(&tx, "fld_auto_root", "Auto Classified", None, "star", 100)? {
        folders_created += 1;
    }

    for (fid, (name, parent, icon, order)) in &needed_folders {
        if upsert_folder(&tx, fid, name, parent.as_deref(), icon, *order)? {
            folders_created += 1;
        }
    }

    // Move all classified messages in one prepared statement
    let mut moved_count = 0usize;
    {
        let mut update_stmt = tx
            .prepare("UPDATE unified_messages SET triage_folder = ?1, updated_at = ?2 WHERE id = ?3")
            .map_err(|e| e.to_string())?;
        for (msg_id, target_fid) in &assignments {
            moved_count += update_stmt
                .execute(params![target_fid, now, msg_id])
                .map_err(|e| e.to_string())?;
        }
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(AutoOrganizeResult {
        moved_count,
        folders_created,
    })
}

/// Restores all messages from temporary `Auto Classified` folders back to `All` (`inbox`)
/// and removes the temporary `fld_auto_*` folders cleanly.
pub fn reset_auto_organized_folders(db_path: &Path) -> Result<usize, String> {
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let moved_back = tx
        .execute(
            "UPDATE unified_messages
             SET triage_folder = 'inbox', updated_at = ?1
             WHERE deleted_at IS NULL AND triage_folder LIKE 'fld_auto_%'",
            params![now],
        )
        .map_err(|e| e.to_string())?;

    tx.execute(
        "UPDATE mail_folders
         SET deleted_at = ?1, updated_at = ?1
         WHERE id LIKE 'fld_auto_%' AND deleted_at IS NULL",
        params![now],
    )
    .map_err(|e| e.to_string())?;

    tx.commit().map_err(|e| e.to_string())?;
    Ok(moved_back)
}

pub fn move_messages_to_folder(
    db_path: &Path,
    message_ids: &[String],
    target_folder: &str,
) -> Result<usize, String> {
    let mut conn = open_wal_connection(db_path)?;
    let is_system = matches!(
        target_folder,
        "inbox" | "draft" | "sent" | "archive" | "saved" | "spam" | "trash"
    );
    if !is_system {
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(1) FROM mail_folders WHERE id = ?1 AND deleted_at IS NULL",
                params![target_folder],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists == 0 {
            return Err(format!("Target folder does not exist: {target_folder}"));
        }
    }

    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut updated = 0usize;

    for id in message_ids {
        let affected = tx
            .execute(
                "UPDATE unified_messages
                 SET triage_folder = ?1, updated_at = ?2
                 WHERE id = ?3 AND deleted_at IS NULL",
                params![target_folder, now, id],
            )
            .map_err(|e| e.to_string())?;
        if affected > 0 {
            updated += affected;
            enqueue_outbox(
                &tx,
                "unified_message_folder",
                id,
                "upsert",
                &json!({ "id": id, "triageFolder": target_folder }).to_string(),
                &now,
            )?;
        }
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(updated)
}

fn mail_cache_root_from_db(db_path: &Path) -> Option<PathBuf> {
    db_path.parent().map(|p| p.join("mail_cache"))
}

fn normalize_path_key(path: &Path) -> String {
    let raw = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    raw.to_string_lossy()
        .trim_start_matches(r"\\?\")
        .replace('/', "\\")
        .to_ascii_lowercase()
}

fn remove_cached_files_under_root(cache_root: &Path, paths: &[String]) -> (usize, u64) {
    if !cache_root.exists() {
        return (0, 0);
    }
    let root_key = normalize_path_key(cache_root);
    let mut removed_files = 0usize;
    let mut freed_bytes = 0u64;
    let mut parent_dirs: Vec<PathBuf> = Vec::new();

    for raw in paths {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let p = PathBuf::from(trimmed);
        if !p.is_file() {
            continue;
        }
        let p_key = normalize_path_key(&p);
        if !p_key.starts_with(&root_key) || p_key == root_key {
            continue;
        }
        let size = std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
        if std::fs::remove_file(&p).is_ok() {
            removed_files += 1;
            freed_bytes += size;
            if let Some(parent) = p.parent() {
                parent_dirs.push(parent.to_path_buf());
            }
        }
    }

    // Remove empty <uid> and <account> directories under mail_cache (never remove mail_cache itself)
    for dir in parent_dirs {
        let mut cur = dir;
        for _ in 0..3 {
            let cur_key = normalize_path_key(&cur);
            if cur_key == root_key || !cur_key.starts_with(&root_key) {
                break;
            }
            if std::fs::remove_dir(&cur).is_ok() {
                if let Some(next) = cur.parent() {
                    cur = next.to_path_buf();
                } else {
                    break;
                }
            } else {
                break;
            }
        }
    }

    (removed_files, freed_bytes)
}

fn collect_db_total_bytes(db_path: &Path) -> u64 {
    let mut total = std::fs::metadata(db_path).map(|m| m.len()).unwrap_or(0);
    let wal = PathBuf::from(format!("{}-wal", db_path.to_string_lossy()));
    let shm = PathBuf::from(format!("{}-shm", db_path.to_string_lossy()));
    total += std::fs::metadata(&wal).map(|m| m.len()).unwrap_or(0);
    total += std::fs::metadata(&shm).map(|m| m.len()).unwrap_or(0);
    total
}

fn collect_cache_files_recursive(dir: &Path, out: &mut Vec<(PathBuf, u64)>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_cache_files_recursive(&path, out);
        } else if path.is_file() {
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            out.push((path, size));
        }
    }
}

fn prune_empty_subdirs(dir: &Path, root_key: &str) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            prune_empty_subdirs(&path, root_key);
            let k = normalize_path_key(&path);
            if k != root_key && k.starts_with(root_key) {
                let _ = std::fs::remove_dir(&path);
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MailStorageStats {
    pub db_size_bytes: u64,
    pub cache_total_bytes: u64,
    pub cache_file_count: usize,
    pub orphaned_cache_bytes: u64,
    pub orphaned_cache_file_count: usize,
    pub active_message_count: usize,
    pub trash_message_count: usize,
    pub soft_deleted_message_count: usize,
    pub cache_dir_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MailStorageCleanupResult {
    pub removed_cache_files: usize,
    pub freed_cache_bytes: u64,
    pub purged_deleted_rows: usize,
    pub db_bytes_before: u64,
    pub db_bytes_after: u64,
}

fn is_signature_meta_attachment(att: &AttachmentMeta) -> bool {
    let mime = att.mime_type.trim().to_ascii_lowercase();
    let name = att.file_name.trim().to_ascii_lowercase();
    mime == "application/pkcs7-signature"
        || mime == "application/x-pkcs7-signature"
        || mime == "application/pgp-signature"
        || name == "smime.p7s"
        || name.ends_with(".p7s")
}

fn collect_active_referenced_cache_keys(conn: &Connection) -> HashSet<String> {
    let mut active_keys = HashSet::new();
    let Ok(mut stmt) = conn.prepare(
        "SELECT attachments_json FROM unified_messages
         WHERE deleted_at IS NULL AND LENGTH(TRIM(COALESCE(attachments_json, '[]'))) > 2",
    ) else {
        return active_keys;
    };
    if let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(0)) {
        for att_str in rows.flatten() {
            if let Ok(atts) = serde_json::from_str::<Vec<AttachmentMeta>>(&att_str) {
                for att in atts {
                    if is_signature_meta_attachment(&att) {
                        continue;
                    }
                    if let Some(path_str) = att.source_local_path {
                        let trimmed = path_str.trim();
                        if !trimmed.is_empty() {
                            active_keys.insert(normalize_path_key(Path::new(trimmed)));
                        }
                    }
                }
            }
        }
    }
    active_keys
}

pub fn get_mail_storage_stats(db_path: &Path) -> Result<MailStorageStats, String> {
    let conn = open_wal_connection(db_path)?;
    let db_size_bytes = collect_db_total_bytes(db_path);
    let cache_root = mail_cache_root_from_db(db_path).unwrap_or_else(|| PathBuf::from("mail_cache"));

    let active_message_count: usize = conn
        .query_row(
            "SELECT COUNT(1) FROM unified_messages WHERE deleted_at IS NULL",
            [],
            |r| r.get::<_, i64>(0),
        )
        .unwrap_or(0) as usize;
    let trash_message_count: usize = conn
        .query_row(
            "SELECT COUNT(1) FROM unified_messages WHERE deleted_at IS NULL AND COALESCE(triage_folder, 'inbox') = 'trash'",
            [],
            |r| r.get::<_, i64>(0),
        )
        .unwrap_or(0) as usize;
    let soft_deleted_message_count: usize = conn
        .query_row(
            "SELECT COUNT(1) FROM unified_messages WHERE deleted_at IS NOT NULL",
            [],
            |r| r.get::<_, i64>(0),
        )
        .unwrap_or(0) as usize;

    let active_keys = collect_active_referenced_cache_keys(&conn);
    let mut cache_files = Vec::new();
    if cache_root.exists() {
        collect_cache_files_recursive(&cache_root, &mut cache_files);
    }

    let mut cache_total_bytes = 0u64;
    let mut orphaned_cache_bytes = 0u64;
    let mut orphaned_cache_file_count = 0usize;

    for (path, size) in &cache_files {
        cache_total_bytes += *size;
        let key = normalize_path_key(path);
        if !active_keys.contains(&key) {
            orphaned_cache_bytes += *size;
            orphaned_cache_file_count += 1;
        }
    }

    Ok(MailStorageStats {
        db_size_bytes,
        cache_total_bytes,
        cache_file_count: cache_files.len(),
        orphaned_cache_bytes,
        orphaned_cache_file_count,
        active_message_count,
        trash_message_count,
        soft_deleted_message_count,
        cache_dir_path: cache_root.to_string_lossy().to_string(),
    })
}

pub fn cleanup_mail_storage(db_path: &Path) -> Result<MailStorageCleanupResult, String> {
    let mut conn = open_wal_connection(db_path)?;
    let db_bytes_before = collect_db_total_bytes(db_path);
    let cache_root = mail_cache_root_from_db(db_path);

    // Strip legacy S/MIME & PGP signature metadata entries (e.g. smime.p7s) from attachments_json
    let sig_rows: Vec<(String, String)> = {
        let mut stmt = conn
            .prepare(
                "SELECT id, attachments_json FROM unified_messages
                 WHERE deleted_at IS NULL
                   AND (LOWER(attachments_json) LIKE '%smime.p7s%'
                        OR LOWER(attachments_json) LIKE '%pkcs7-signature%'
                        OR LOWER(attachments_json) LIKE '%pgp-signature%')",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        rows
    };

    if !sig_rows.is_empty() {
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        for (msg_id, att_str) in sig_rows {
            if let Ok(atts) = serde_json::from_str::<Vec<AttachmentMeta>>(&att_str) {
                let filtered: Vec<AttachmentMeta> = atts
                    .into_iter()
                    .filter(|a| !is_signature_meta_attachment(a))
                    .collect();
                if let Ok(new_json) = serde_json::to_string(&filtered) {
                    let _ = tx.execute(
                        "UPDATE unified_messages SET attachments_json = ?1 WHERE id = ?2",
                        params![new_json, msg_id],
                    );
                }
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
    }

    let active_keys = collect_active_referenced_cache_keys(&conn);

    let mut removed_cache_files = 0usize;
    let mut freed_cache_bytes = 0u64;

    if let Some(root) = &cache_root {
        if root.exists() {
            let mut cache_files = Vec::new();
            collect_cache_files_recursive(root, &mut cache_files);
            let root_key = normalize_path_key(root);
            for (path, size) in cache_files {
                let key = normalize_path_key(&path);
                if !active_keys.contains(&key) && std::fs::remove_file(&path).is_ok() {
                    removed_cache_files += 1;
                    freed_cache_bytes += size;
                }
            }
            prune_empty_subdirs(root, &root_key);
        }
    }

    // Preserve UIDLs of soft-deleted messages in synced_external_ids BEFORE purging rows
    // so read-only POP3/IMAP sync never re-downloads emails the user already deleted!
    let _ = conn.execute(
        "INSERT OR IGNORE INTO synced_external_ids (account_id, external_id, synced_at)
         SELECT account_id, external_id, COALESCE(deleted_at, updated_at)
         FROM unified_messages
         WHERE deleted_at IS NOT NULL
           AND TRIM(COALESCE(account_id, '')) != ''
           AND TRIM(COALESCE(external_id, '')) != ''",
        [],
    );

    let purged_deleted_rows = conn
        .execute(
            "DELETE FROM unified_messages WHERE deleted_at IS NOT NULL",
            [],
        )
        .map_err(|e| e.to_string())?;

    // Reclaim freed SQLite pages back to the OS
    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); VACUUM; PRAGMA wal_checkpoint(TRUNCATE);");
    drop(conn);

    let db_bytes_after = collect_db_total_bytes(db_path);

    Ok(MailStorageCleanupResult {
        removed_cache_files,
        freed_cache_bytes,
        purged_deleted_rows,
        db_bytes_before,
        db_bytes_after,
    })
}

pub fn prune_old_mail_cache(
    db_path: &Path,
    older_than_days: u32,
) -> Result<MailStorageCleanupResult, String> {
    let mut conn = open_wal_connection(db_path)?;
    let db_bytes_before = collect_db_total_bytes(db_path);
    let Some(cache_root) = mail_cache_root_from_db(db_path) else {
        return Ok(MailStorageCleanupResult {
            removed_cache_files: 0,
            freed_cache_bytes: 0,
            purged_deleted_rows: 0,
            db_bytes_before,
            db_bytes_after: db_bytes_before,
        });
    };

    let cutoff_iso = (chrono::Utc::now() - chrono::Duration::days(older_than_days as i64))
        .to_rfc3339();
    let cutoff_sys = std::time::SystemTime::now()
        .checked_sub(std::time::Duration::from_secs(
            older_than_days as u64 * 86_400,
        ))
        .unwrap_or(std::time::UNIX_EPOCH);

    let root_key = normalize_path_key(&cache_root);
    let mut removed_paths_keys: HashSet<String> = HashSet::new();
    let mut removed_cache_files = 0usize;
    let mut freed_cache_bytes = 0u64;

    // 1. Collect paths from messages older than cutoff_iso and clear their sourceLocalPath in DB
    let old_rows: Vec<(String, String)> = {
        let mut stmt = conn
            .prepare(
                "SELECT id, attachments_json FROM unified_messages
                 WHERE deleted_at IS NULL
                   AND received_at < ?1
                   AND LENGTH(TRIM(COALESCE(attachments_json, '[]'))) > 2",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![cutoff_iso], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
            })
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        rows
    };

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for (msg_id, att_str) in old_rows {
        let Ok(mut atts) = serde_json::from_str::<Vec<AttachmentMeta>>(&att_str) else {
            continue;
        };
        let mut modified = false;
        for att in &mut atts {
            if let Some(path_str) = att.source_local_path.clone() {
                let trimmed = path_str.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let p = PathBuf::from(trimmed);
                let p_key = normalize_path_key(&p);
                if p_key.starts_with(&root_key) && p_key != root_key {
                    if p.is_file() {
                        let size = std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
                        if std::fs::remove_file(&p).is_ok() {
                            removed_cache_files += 1;
                            freed_cache_bytes += size;
                            removed_paths_keys.insert(p_key);
                        }
                    }
                    att.source_local_path = None;
                    modified = true;
                }
            }
        }
        if modified {
            if let Ok(new_json) = serde_json::to_string(&atts) {
                let _ = tx.execute(
                    "UPDATE unified_messages SET attachments_json = ?1 WHERE id = ?2",
                    params![new_json, msg_id],
                );
            }
        }
    }
    tx.commit().map_err(|e| e.to_string())?;

    // 2. Also remove any unreferenced old cache files by mtime
    if cache_root.exists() {
        let active_keys = collect_active_referenced_cache_keys(&conn);
        let mut cache_files = Vec::new();
        collect_cache_files_recursive(&cache_root, &mut cache_files);
        for (path, size) in cache_files {
            let key = normalize_path_key(&path);
            if removed_paths_keys.contains(&key) || active_keys.contains(&key) {
                continue;
            }
            let is_old = std::fs::metadata(&path)
                .and_then(|m| m.modified())
                .map(|mtime| mtime < cutoff_sys)
                .unwrap_or(false);
            if is_old && std::fs::remove_file(&path).is_ok() {
                removed_cache_files += 1;
                freed_cache_bytes += size;
            }
        }
        prune_empty_subdirs(&cache_root, &root_key);
    }

    let db_bytes_after = collect_db_total_bytes(db_path);
    Ok(MailStorageCleanupResult {
        removed_cache_files,
        freed_cache_bytes,
        purged_deleted_rows: 0,
        db_bytes_before,
        db_bytes_after,
    })
}

pub fn permanently_delete_messages(
    db_path: &Path,
    message_ids: &[String],
) -> Result<usize, String> {
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut deleted = 0usize;
    let mut cache_paths_to_remove: Vec<String> = Vec::new();

    for id in message_ids {
        if let Ok(att_str) = tx.query_row(
            "SELECT COALESCE(attachments_json, '[]') FROM unified_messages WHERE id = ?1 AND deleted_at IS NULL",
            params![id],
            |r| r.get::<_, String>(0),
        ) {
            if let Ok(atts) = serde_json::from_str::<Vec<AttachmentMeta>>(&att_str) {
                for att in atts {
                    if let Some(p) = att.source_local_path {
                        cache_paths_to_remove.push(p);
                    }
                }
            }
        }

        let affected = tx
            .execute(
                "UPDATE unified_messages
                 SET deleted_at = ?1,
                     updated_at = ?1,
                     body_text = '',
                     body_html = '',
                     snippet = '',
                     attachments_json = '[]'
                 WHERE id = ?2 AND deleted_at IS NULL",
                params![now, id],
            )
            .map_err(|e| e.to_string())?;
        if affected > 0 {
            deleted += affected;
            enqueue_outbox(
                &tx,
                "unified_message",
                id,
                "delete",
                &json!({ "id": id, "deletedAt": now }).to_string(),
                &now,
            )?;
        }
    }

    tx.commit().map_err(|e| e.to_string())?;

    if let Some(cache_root) = mail_cache_root_from_db(db_path) {
        let _ = remove_cached_files_under_root(&cache_root, &cache_paths_to_remove);
    }

    Ok(deleted)
}

pub fn empty_trash(db_path: &Path) -> Result<usize, String> {
    let mut conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let trash_rows: Vec<(String, String)> = {
        let mut stmt = tx
            .prepare(
                "SELECT id, COALESCE(attachments_json, '[]') FROM unified_messages
                 WHERE COALESCE(triage_folder, 'inbox') = 'trash' AND deleted_at IS NULL",
            )
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, String)> = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        rows
    };

    let mut cache_paths_to_remove: Vec<String> = Vec::new();
    for (id, att_str) in &trash_rows {
        if let Ok(atts) = serde_json::from_str::<Vec<AttachmentMeta>>(att_str) {
            for att in atts {
                if let Some(p) = att.source_local_path {
                    cache_paths_to_remove.push(p);
                }
            }
        }
        tx.execute(
            "UPDATE unified_messages
             SET deleted_at = ?1,
                 updated_at = ?1,
                 body_text = '',
                 body_html = '',
                 snippet = '',
                 attachments_json = '[]'
             WHERE id = ?2",
            params![now, id],
        )
        .map_err(|e| e.to_string())?;
        enqueue_outbox(
            &tx,
            "unified_message",
            id,
            "delete",
            &json!({ "id": id, "deletedAt": now }).to_string(),
            &now,
        )?;
    }

    tx.commit().map_err(|e| e.to_string())?;

    if let Some(cache_root) = mail_cache_root_from_db(db_path) {
        let _ = remove_cached_files_under_root(&cache_root, &cache_paths_to_remove);
    }

    Ok(trash_rows.len())
}

pub fn insert_message(db_path: &Path, msg: &UnifiedMessageRecord) -> Result<bool, String> {
    let conn = open_wal_connection(db_path)?;
    let existed: bool = conn
        .query_row(
            "SELECT 1 FROM unified_messages WHERE id = ?1",
            params![msg.id],
            |_| Ok(true),
        )
        .unwrap_or(false);
    let now = chrono::Utc::now().to_rfc3339();
    let att_json = serde_json::to_string(&msg.attachments).unwrap_or_else(|_| "[]".to_string());
    let folder = if msg.triage_folder.trim().is_empty() {
        "inbox"
    } else {
        msg.triage_folder.trim()
    };
    let norm_subj = normalize_thread_subject(&msg.subject);
    conn.execute(
        "INSERT INTO unified_messages (
            id, provider, account_id, external_id, kind, sender_name, sender_address, sender_org,
            subject, snippet, body_text, body_html, received_at, is_unread, deep_link_url,
            attachments_json, triage_folder, updated_at, has_list_unsubscribe, is_auto_submitted,
            to_recipients, cc_recipients, rfc_message_id, in_reply_to, references_header, conversation_id,
            normalized_subject
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27)
        ON CONFLICT(id) DO UPDATE SET
            sender_name = excluded.sender_name,
            sender_address = excluded.sender_address,
            sender_org = excluded.sender_org,
            subject = excluded.subject,
            normalized_subject = excluded.normalized_subject,
            snippet = excluded.snippet,
            body_text = excluded.body_text,
            body_html = excluded.body_html,
            received_at = excluded.received_at,
            attachments_json = excluded.attachments_json,
            has_list_unsubscribe = CASE WHEN excluded.has_list_unsubscribe != 0 THEN 1 ELSE unified_messages.has_list_unsubscribe END,
            is_auto_submitted = CASE WHEN excluded.is_auto_submitted != 0 THEN 1 ELSE unified_messages.is_auto_submitted END,
            to_recipients = CASE WHEN excluded.to_recipients != '' THEN excluded.to_recipients ELSE unified_messages.to_recipients END,
            cc_recipients = CASE WHEN excluded.cc_recipients != '' THEN excluded.cc_recipients ELSE unified_messages.cc_recipients END,
            rfc_message_id = CASE WHEN excluded.rfc_message_id != '' THEN excluded.rfc_message_id ELSE unified_messages.rfc_message_id END,
            in_reply_to = CASE WHEN excluded.in_reply_to != '' THEN excluded.in_reply_to ELSE unified_messages.in_reply_to END,
            references_header = CASE WHEN excluded.references_header != '' THEN excluded.references_header ELSE unified_messages.references_header END,
            conversation_id = CASE WHEN excluded.conversation_id != '' THEN excluded.conversation_id ELSE unified_messages.conversation_id END,
            updated_at = excluded.updated_at",
        params![
            msg.id,
            msg.provider,
            msg.account_id,
            msg.external_id,
            msg.kind,
            msg.sender_name,
            msg.sender_address,
            msg.sender_org,
            msg.subject,
            msg.snippet,
            msg.body_text,
            msg.body_html,
            msg.received_at,
            if msg.is_unread { 1 } else { 0 },
            msg.deep_link_url,
            att_json,
            folder,
            now,
            if msg.has_list_unsubscribe { 1 } else { 0 },
            if msg.is_auto_submitted { 1 } else { 0 },
            msg.to_recipients,
            msg.cc_recipients,
            msg.rfc_message_id,
            msg.in_reply_to,
            msg.references_header,
            msg.conversation_id,
            norm_subj
        ],
    )
    .map_err(|e| e.to_string())?;
    if !msg.account_id.trim().is_empty() && !msg.external_id.trim().is_empty() {
        let _ = conn.execute(
            "INSERT OR IGNORE INTO synced_external_ids (account_id, external_id, synced_at)
             VALUES (?1, ?2, ?3)",
            params![msg.account_id, msg.external_id, now],
        );
    }
    Ok(!existed)
}

pub fn update_message_external_id(
    db_path: &Path,
    message_id: &str,
    external_id: &str,
) -> Result<(), String> {
    let conn = open_wal_connection(db_path)?;
    conn.execute(
        "UPDATE unified_messages SET external_id = ?1 WHERE id = ?2",
        params![external_id, message_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn list_intake_records(db_path: &Path, project_id: Option<&str>, query: Option<&str>) -> Result<Vec<FileIntakeRecord>, String> {
    let conn = open_wal_connection(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, project_space_id, project_name, message_id, provider, kind,
                    sender_name, sender_address, sender_org, subject, message_received_at,
                    message_deep_link, original_file_name, saved_file_path, saved_folder_path,
                    extracted_folder_path, sha256_hash, size_bytes, zip_entries_json,
                    safety_warning, marhnote_ws_db_path, marhnote_project_id, marhnote_page_id,
                    review_memo, ingested_at
             FROM file_intake_records
             WHERE deleted_at IS NULL
             ORDER BY ingested_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let q_lower = query.map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty());
    let p_filter = project_id.filter(|p| !p.is_empty() && *p != "all");

    let rows = stmt
        .query_map([], |r| {
            let zip_str: String = r.get(18)?;
            let zip_entries: Vec<String> = serde_json::from_str(&zip_str).unwrap_or_default();
            Ok(FileIntakeRecord {
                id: r.get(0)?,
                project_space_id: r.get(1)?,
                project_name: r.get(2)?,
                message_id: r.get(3)?,
                provider: r.get(4)?,
                kind: r.get(5)?,
                sender_name: r.get(6)?,
                sender_address: r.get(7)?,
                sender_org: r.get(8)?,
                subject: r.get(9)?,
                message_received_at: r.get(10)?,
                message_deep_link: r.get(11)?,
                original_file_name: r.get(12)?,
                saved_file_path: r.get(13)?,
                saved_folder_path: r.get(14)?,
                extracted_folder_path: r.get(15)?,
                sha256_hash: r.get(16)?,
                size_bytes: r.get::<_, i64>(17)? as u64,
                zip_entries,
                safety_warning: r.get(19)?,
                marhnote_ws_db_path: r.get(20)?,
                marhnote_project_id: r.get(21)?,
                marhnote_page_id: r.get(22)?,
                review_memo: r.get(23)?,
                ingested_at: r.get(24)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for rec in rows.flatten() {
        if let Some(pf) = p_filter {
            if rec.project_space_id != pf {
                continue;
            }
        }
        if let Some(ref q) = q_lower {
            let hay = format!(
                "{} {} {} {} {} {} {}",
                rec.original_file_name,
                rec.saved_file_path,
                rec.sender_name,
                rec.sender_org,
                rec.subject,
                rec.review_memo,
                rec.sha256_hash
            )
            .to_lowercase();
            if !hay.contains(q) {
                continue;
            }
        }
        out.push(rec);
    }
    Ok(out)
}

pub fn save_intake_record(db_path: &Path, rec: &FileIntakeRecord) -> Result<(), String> {
    let mut conn = open_wal_connection(db_path)?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let zip_json = serde_json::to_string(&rec.zip_entries).unwrap_or_else(|_| "[]".to_string());
    tx.execute(
        "INSERT INTO file_intake_records (
            id, project_space_id, project_name, message_id, provider, kind,
            sender_name, sender_address, sender_org, subject, message_received_at,
            message_deep_link, original_file_name, saved_file_path, saved_folder_path,
            extracted_folder_path, sha256_hash, size_bytes, zip_entries_json,
            safety_warning, marhnote_ws_db_path, marhnote_project_id, marhnote_page_id,
            review_memo, ingested_at
        ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6,
            ?7, ?8, ?9, ?10, ?11,
            ?12, ?13, ?14, ?15,
            ?16, ?17, ?18, ?19,
            ?20, ?21, ?22, ?23,
            ?24, ?25
        )",
        params![
            rec.id,
            rec.project_space_id,
            rec.project_name,
            rec.message_id,
            rec.provider,
            rec.kind,
            rec.sender_name,
            rec.sender_address,
            rec.sender_org,
            rec.subject,
            rec.message_received_at,
            rec.message_deep_link,
            rec.original_file_name,
            rec.saved_file_path,
            rec.saved_folder_path,
            rec.extracted_folder_path,
            rec.sha256_hash,
            rec.size_bytes as i64,
            zip_json,
            rec.safety_warning,
            rec.marhnote_ws_db_path,
            rec.marhnote_project_id,
            rec.marhnote_page_id,
            rec.review_memo,
            rec.ingested_at,
        ],
    )
    .map_err(|e| e.to_string())?;

    tx.execute(
        "UPDATE unified_messages SET is_unread = 0 WHERE id = ?1",
        params![rec.message_id],
    )
    .ok();

    enqueue_outbox(
        &tx,
        "file_intake_record",
        &rec.id,
        "upsert",
        &serde_json::to_string(rec).unwrap_or_default(),
        &rec.ingested_at,
    )?;

    tx.commit().map_err(|e| e.to_string())
}

pub fn enqueue_outbox(
    tx: &rusqlite::Transaction<'_>,
    entity_type: &str,
    entity_id: &str,
    operation: &str,
    payload_json: &str,
    created_at: &str,
) -> Result<(), String> {
    tx.execute(
        "INSERT INTO sync_outbox (entity_type, entity_id, operation, payload_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![entity_type, entity_id, operation, payload_json, created_at],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn get_sync_outbox_summary(db_path: &Path) -> Result<SyncOutboxSummary, String> {
    let conn = open_wal_connection(db_path)?;
    let pending_count: i64 = conn
        .query_row("SELECT COUNT(1) FROM sync_outbox WHERE synced_at IS NULL", [], |r| r.get(0))
        .unwrap_or(0);
    let total_count: i64 = conn
        .query_row("SELECT COUNT(1) FROM sync_outbox", [], |r| r.get(0))
        .unwrap_or(0);

    let mut stmt = conn
        .prepare(
            "SELECT seq, entity_type, entity_id, operation, created_at, synced_at
             FROM sync_outbox
             ORDER BY seq DESC
             LIMIT 15",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            Ok(json!({
                "seq": r.get::<_, i64>(0)?,
                "entityType": r.get::<_, String>(1)?,
                "entityId": r.get::<_, String>(2)?,
                "operation": r.get::<_, String>(3)?,
                "createdAt": r.get::<_, String>(4)?,
                "syncedAt": r.get::<_, Option<String>>(5)?,
            }))
        })
        .map_err(|e| e.to_string())?;

    Ok(SyncOutboxSummary {
        pending_count,
        total_count,
        recent_items: rows.flatten().collect(),
    })
}

pub fn list_connected_accounts(db_path: &Path) -> Result<Vec<ConnectedAccount>, String> {
    let conn = open_wal_connection(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, provider, email, display_name, status, last_synced_at, updated_at
             FROM connected_accounts
             WHERE deleted_at IS NULL
             ORDER BY updated_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            Ok(ConnectedAccount {
                id: r.get(0)?,
                provider: r.get(1)?,
                email: r.get(2)?,
                display_name: r.get(3)?,
                status: r.get(4)?,
                last_synced_at: r.get(5)?,
                updated_at: r.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.flatten().collect())
}

pub fn upsert_connected_account(db_path: &Path, acc: &ConnectedAccount) -> Result<(), String> {
    let conn = open_wal_connection(db_path)?;
    conn.execute(
        "INSERT INTO connected_accounts (id, provider, email, display_name, status, last_synced_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET
            provider = excluded.provider,
            email = excluded.email,
            display_name = excluded.display_name,
            status = excluded.status,
            last_synced_at = excluded.last_synced_at,
            updated_at = excluded.updated_at",
        params![
            acc.id,
            acc.provider,
            acc.email,
            acc.display_name,
            acc.status,
            acc.last_synced_at,
            acc.updated_at
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn delete_connected_account(db_path: &Path, account_id: &str) -> Result<(), String> {
    let conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE connected_accounts SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2",
        params![now, account_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

// ============================================================================
// MarhNote Shared SQLite WAL Bridge (`workspace.db`)
// ============================================================================

pub fn list_marhnote_projects(ws_db_path: &str) -> Result<Vec<MarhNoteProjectSummary>, String> {
    let p = Path::new(ws_db_path);
    if !p.exists() {
        return Ok(Vec::new());
    }
    let conn = open_wal_connection(p)?;
    let has_table: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM sqlite_master WHERE type='table' AND name='projects'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if has_table == 0 {
        return Ok(Vec::new());
    }

    let mut stmt = conn
        .prepare("SELECT id, name, COALESCE(updated_at, '') FROM projects ORDER BY updated_at DESC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(MarhNoteProjectSummary {
                id: r.get(0)?,
                name: r.get(1)?,
                updated_at: r.get(2)?,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

/// Atomically appends an attachment intake entry into a native `MarkdownComp` page inside
/// `MarhNote`'s `workspace.db` (WAL mode), creating the page and updating `pageOrder` if needed.
pub fn append_intake_to_marhnote(
    ws_db_path: &str,
    project_id: &str,
    project_name: &str,
    page_id: &str,
    markdown_block: &str,
) -> Result<String, String> {
    if ws_db_path.trim().is_empty() {
        return Err("MarhNote workspace.db path is empty.".to_string());
    }
    let db_path = Path::new(ws_db_path);
    ensure_marhnote_workspace_seed(db_path)?;

    let mut conn = open_wal_connection(db_path)?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let target_proj_id = if project_id.trim().is_empty() {
        "default"
    } else {
        project_id.trim()
    };
    let target_page_id = if page_id.trim().is_empty() {
        format!("page-intake-{}", target_proj_id)
    } else {
        page_id.trim().to_string()
    };

    tx.execute(
        "INSERT OR IGNORE INTO projects (id, name, created_at, updated_at)
         VALUES (?1, ?2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
        params![target_proj_id, project_name],
    )
    .map_err(|e| e.to_string())?;

    let existing_data: Option<String> = tx
        .query_row(
            "SELECT data FROM pages WHERE project_id = ?1 AND id = ?2",
            params![target_proj_id, target_page_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let page_title = format!("[MarhHub] {} — Attachment Intake Log", project_name);
    let page_path = format!("/virtual/markdown/{target_page_id}");

    let updated_content = if let Some(raw_json) = existing_data {
        let parsed: Value = serde_json::from_str(&raw_json).unwrap_or_else(|_| json!({}));
        let prev = parsed
            .get("content")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim_end();
        format!("{prev}\n\n{markdown_block}\n")
    } else {
        format!(
            "# {page_title}\n\n> Automatically tracked by **MarhHub** (Attachment & Communication Provenance Bridge).\n\n{markdown_block}\n"
        )
    };

    let new_data_json = json!({
        "name": page_title,
        "desc": "Inbound email & chat attachment provenance log synced by MarhHub",
        "content": updated_content
    })
    .to_string();

    tx.execute(
        "INSERT INTO pages (project_id, id, name, component, path, page_order, data, updated_at)
         VALUES (?1, ?2, ?3, 'MarkdownComp', ?4, 0, ?5, CURRENT_TIMESTAMP)
         ON CONFLICT(project_id, id) DO UPDATE SET
            name = excluded.name,
            data = excluded.data,
            updated_at = CURRENT_TIMESTAMP",
        params![target_proj_id, target_page_id, page_title, page_path, new_data_json],
    )
    .map_err(|e| e.to_string())?;

    // Ensure pageOrder in project_settings includes target_page_id so MarhNote sidebar shows it immediately
    let existing_order: Option<String> = tx
        .query_row(
            "SELECT json_value FROM project_settings WHERE project_id = ?1 AND key = 'pageOrder'",
            params![target_proj_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let mut order_vec: Vec<String> = existing_order
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    if !order_vec.iter().any(|x| x == &target_page_id) {
        order_vec.push(target_page_id.clone());
        tx.execute(
            "INSERT INTO project_settings (project_id, key, json_value, updated_at)
             VALUES (?1, 'pageOrder', ?2, CURRENT_TIMESTAMP)
             ON CONFLICT(project_id, key) DO UPDATE SET
                json_value = excluded.json_value,
                updated_at = CURRENT_TIMESTAMP",
            params![target_proj_id, serde_json::to_string(&order_vec).unwrap_or_else(|_| "[]".to_string())],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.execute(
        "UPDATE projects SET updated_at = CURRENT_TIMESTAMP WHERE id = ?1",
        params![target_proj_id],
    )
    .ok();

    tx.commit().map_err(|e| e.to_string())?;
    Ok(target_page_id)
}

fn extract_email_domain(email: &str) -> String {
    email
        .trim()
        .rsplit_once('@')
        .map(|(_, d)| d.trim().to_lowercase())
        .unwrap_or_default()
}

fn is_personal_mail_domain(domain: &str) -> bool {
    matches!(
        domain,
        "gmail.com"
            | "googlemail.com"
            | "naver.com"
            | "daum.net"
            | "hanmail.net"
            | "kakao.com"
            | "outlook.com"
            | "hotmail.com"
            | "live.com"
            | "msn.com"
            | "yahoo.com"
            | "yahoo.co.jp"
            | "yahoo.co.kr"
            | "icloud.com"
            | "me.com"
            | "yandex.com"
            | "yandex.ru"
            | "proton.me"
            | "protonmail.com"
            | "nate.com"
    )
}

fn is_noreply_address(email_lower: &str) -> bool {
    let local = email_lower.split('@').next().unwrap_or("");
    local.contains("noreply")
        || local.contains("no-reply")
        || local.contains("no_reply")
        || local.contains("donotreply")
        || local.contains("do-not-reply")
        || local.contains("mailer-daemon")
        || local.contains("postmaster")
        || local.starts_with("bounce")
        || local.starts_with("notifications")
}

fn derive_default_group(domain: &str, company: &str) -> String {
    if !company.trim().is_empty() {
        return company.trim().to_string();
    }
    if domain.is_empty() {
        return "General".to_string();
    }
    if is_personal_mail_domain(domain) {
        return "Personal".to_string();
    }
    domain.to_string()
}

pub fn list_contacts(
    db_path: &Path,
    query: Option<&str>,
    domain_filter: Option<&str>,
) -> Result<Vec<ContactRecord>, String> {
    let guard = open_persistent_read_connection(db_path)?;
    let conn = &guard
        .as_ref()
        .ok_or_else(|| "Read DB connection unavailable".to_string())?
        .1;

    let mut sql = String::from(
        "SELECT id, name, email, domain, company, department, job_title,
                phone, mobile, address, website, group_name, tags_json, notes,
                is_favorite, source_message_id, email_count, last_contacted_at,
                updated_at, photo_data_url, card_image_data_url
         FROM contacts
         WHERE deleted_at IS NULL",
    );
    let mut bind_vals: Vec<String> = Vec::new();

    if let Some(df) = domain_filter.map(|s| s.trim()).filter(|s| !s.is_empty() && *s != "all") {
        if df == "__favorites__" {
            sql.push_str(" AND is_favorite != 0");
        } else if df == "__personal__" {
            sql.push_str(" AND (group_name = 'Personal' OR domain IN ('gmail.com','googlemail.com','naver.com','daum.net','hanmail.net','kakao.com','outlook.com','hotmail.com','yahoo.com','yahoo.co.jp','icloud.com','yandex.com'))");
        } else {
            bind_vals.push(df.to_lowercase());
            sql.push_str(&format!(" AND LOWER(domain) = ?{}", bind_vals.len()));
        }
    }

    if let Some(q) = query.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        bind_vals.push(format!("%{}%", q));
        let idx = bind_vals.len();
        sql.push_str(&format!(
            " AND (name LIKE ?{idx} OR email LIKE ?{idx} OR domain LIKE ?{idx} OR company LIKE ?{idx} OR department LIKE ?{idx} OR job_title LIKE ?{idx} OR phone LIKE ?{idx} OR mobile LIKE ?{idx} OR group_name LIKE ?{idx} OR tags_json LIKE ?{idx} OR notes LIKE ?{idx})"
        ));
    }

    sql.push_str(" ORDER BY is_favorite DESC, LOWER(name) ASC, LOWER(email) ASC");

    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let param_refs: Vec<&dyn rusqlite::ToSql> = bind_vals
        .iter()
        .map(|v| v as &dyn rusqlite::ToSql)
        .collect();
    let rows = stmt
        .query_map(param_refs.as_slice(), |r| {
            let tags_str: String = r.get(12)?;
            let tags: Vec<String> = if tags_str.len() <= 2 {
                Vec::new()
            } else {
                serde_json::from_str(&tags_str).unwrap_or_default()
            };
            Ok(ContactRecord {
                id: r.get(0)?,
                name: r.get(1)?,
                email: r.get(2)?,
                domain: r.get(3)?,
                company: r.get(4)?,
                department: r.get(5)?,
                job_title: r.get(6)?,
                phone: r.get(7)?,
                mobile: r.get(8)?,
                address: r.get(9)?,
                website: r.get(10)?,
                group_name: r.get(11)?,
                tags,
                notes: r.get(13)?,
                is_favorite: r.get::<_, i64>(14)? != 0,
                source_message_id: r.get(15)?,
                email_count: r.get(16)?,
                last_contacted_at: r.get(17)?,
                updated_at: r.get(18)?,
                photo_data_url: r.get::<_, String>(19).unwrap_or_default(),
                card_image_data_url: r.get::<_, String>(20).unwrap_or_default(),
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for item in rows.flatten() {
        out.push(item);
    }
    Ok(out)
}

pub fn upsert_contact(db_path: &Path, mut contact: ContactRecord) -> Result<ContactRecord, String> {
    let conn = open_wal_connection(db_path)?;
    let now_iso = chrono::Utc::now().to_rfc3339();
    let clean_email = contact.email.trim().to_lowercase();
    if clean_email.is_empty() || !clean_email.contains('@') {
        return Err("A valid email address is required.".to_string());
    }
    let domain = if contact.domain.trim().is_empty() {
        extract_email_domain(&clean_email)
    } else {
        contact.domain.trim().to_lowercase()
    };
    let clean_name = if contact.name.trim().is_empty() {
        clean_email.split('@').next().unwrap_or(&clean_email).to_string()
    } else {
        contact.name.trim().to_string()
    };
    let group_name = if contact.group_name.trim().is_empty() {
        derive_default_group(&domain, &contact.company)
    } else {
        contact.group_name.trim().to_string()
    };

    // Check if an existing contact already has this email (even if soft-deleted)
    let existing_id: Option<String> = conn
        .query_row(
            "SELECT id FROM contacts WHERE LOWER(email) = ?1 LIMIT 1",
            params![clean_email],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let final_id = if !contact.id.trim().is_empty() {
        contact.id.trim().to_string()
    } else if let Some(eid) = existing_id.clone() {
        eid
    } else {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        format!("cnt-{stamp}")
    };

    // If updating by id and another row holds the same email, reuse the email's row id cleanly
    let effective_id = existing_id.unwrap_or(final_id);

    contact.id = effective_id.clone();
    contact.name = clean_name;
    contact.email = clean_email;
    contact.domain = domain;
    contact.group_name = group_name;
    contact.updated_at = now_iso;

    let tags_json = serde_json::to_string(&contact.tags).unwrap_or_else(|_| "[]".to_string());

    conn.execute(
        "INSERT INTO contacts (
            id, name, email, domain, company, department, job_title,
            phone, mobile, address, website, group_name, tags_json, notes,
            is_favorite, source_message_id, email_count, last_contacted_at,
            photo_data_url, card_image_data_url, updated_at, deleted_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, NULL)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            email = excluded.email,
            domain = excluded.domain,
            company = excluded.company,
            department = excluded.department,
            job_title = excluded.job_title,
            phone = excluded.phone,
            mobile = excluded.mobile,
            address = excluded.address,
            website = excluded.website,
            group_name = excluded.group_name,
            tags_json = excluded.tags_json,
            notes = excluded.notes,
            is_favorite = excluded.is_favorite,
            source_message_id = COALESCE(excluded.source_message_id, contacts.source_message_id),
            email_count = MAX(contacts.email_count, excluded.email_count),
            last_contacted_at = COALESCE(excluded.last_contacted_at, contacts.last_contacted_at),
            photo_data_url = excluded.photo_data_url,
            card_image_data_url = excluded.card_image_data_url,
            updated_at = excluded.updated_at,
            deleted_at = NULL",
        params![
            contact.id,
            contact.name,
            contact.email,
            contact.domain,
            contact.company.trim(),
            contact.department.trim(),
            contact.job_title.trim(),
            contact.phone.trim(),
            contact.mobile.trim(),
            contact.address.trim(),
            contact.website.trim(),
            contact.group_name,
            tags_json,
            contact.notes,
            if contact.is_favorite { 1 } else { 0 },
            contact.source_message_id,
            contact.email_count,
            contact.last_contacted_at,
            contact.photo_data_url,
            contact.card_image_data_url,
            contact.updated_at,
        ],
    )
    .map_err(|e| format!("Failed saving contact: {e}"))?;

    Ok(contact)
}

pub fn delete_contacts(db_path: &Path, contact_ids: &[String]) -> Result<usize, String> {
    if contact_ids.is_empty() {
        return Ok(0);
    }
    let mut conn = open_wal_connection(db_path)?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut deleted = 0usize;
    for cid in contact_ids {
        let changed = tx
            .execute("DELETE FROM contacts WHERE id = ?1", params![cid])
            .map_err(|e| e.to_string())?;
        deleted += changed;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(deleted)
}

pub fn extract_contacts_from_emails(
    db_path: &Path,
    skip_noreply: bool,
) -> Result<ContactExtractResult, String> {
    let mut conn = open_wal_connection(db_path)?;
    let now_iso = chrono::Utc::now().to_rfc3339();

    struct SenderAgg {
        email: String,
        name: String,
        org: String,
        count: i64,
        last_at: String,
        latest_msg_id: String,
    }

    let mut aggregated: Vec<SenderAgg> = Vec::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT LOWER(TRIM(sender_address)) as addr,
                        MAX(sender_name) as sname,
                        MAX(sender_org) as sorg,
                        COUNT(1) as cnt,
                        MAX(received_at) as last_at,
                        MAX(id) as msg_id
                 FROM unified_messages
                 WHERE deleted_at IS NULL
                   AND sender_address LIKE '%@%'
                   AND triage_folder != 'spam'
                   AND triage_folder != 'trash'
                 GROUP BY LOWER(TRIM(sender_address))",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(SenderAgg {
                    email: r.get(0)?,
                    name: r.get::<_, String>(1).unwrap_or_default(),
                    org: r.get::<_, String>(2).unwrap_or_default(),
                    count: r.get(3)?,
                    last_at: r.get::<_, String>(4).unwrap_or_default(),
                    latest_msg_id: r.get::<_, String>(5).unwrap_or_default(),
                })
            })
            .map_err(|e| e.to_string())?;
        for item in rows.flatten() {
            aggregated.push(item);
        }
    }

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut inserted_count = 0usize;
    let mut updated_count = 0usize;
    let mut skipped_count = 0usize;

    let base_stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);

    for (idx, agg) in aggregated.into_iter().enumerate() {
        let email = agg.email.trim().to_lowercase();
        if email.is_empty() || !email.contains('@') || email.contains(' ') {
            skipped_count += 1;
            continue;
        }
        if skip_noreply && is_noreply_address(&email) {
            skipped_count += 1;
            continue;
        }

        let domain = extract_email_domain(&email);
        let clean_name = {
            let trimmed = agg
                .name
                .trim()
                .trim_matches('"')
                .trim_matches('\'')
                .to_string();
            if trimmed.is_empty()
                || trimmed.starts_with("To:")
                || trimmed.eq_ignore_ascii_case(&email)
            {
                email.split('@').next().unwrap_or(&email).to_string()
            } else {
                trimmed
            }
        };
        let company = {
            let o = agg.org.trim();
            if o.is_empty()
                || o.eq_ignore_ascii_case("draft")
                || o.starts_with("Cc:")
                || is_personal_mail_domain(&domain)
            {
                String::new()
            } else {
                o.to_string()
            }
        };
        let group_name = derive_default_group(&domain, &company);

        let existing_id: Option<String> = tx
            .query_row(
                "SELECT id FROM contacts WHERE LOWER(email) = ?1 LIMIT 1",
                params![email],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some(eid) = existing_id {
            tx.execute(
                "UPDATE contacts
                 SET email_count = MAX(email_count, ?2),
                     last_contacted_at = CASE
                         WHEN last_contacted_at IS NULL OR ?3 > last_contacted_at THEN ?3
                         ELSE last_contacted_at
                     END,
                     updated_at = ?4
                 WHERE id = ?1",
                params![eid, agg.count, agg.last_at, now_iso],
            )
            .map_err(|e| e.to_string())?;
            updated_count += 1;
        } else {
            let new_id = format!("cnt-{base_stamp}-{idx}");
            tx.execute(
                "INSERT INTO contacts (
                    id, name, email, domain, company, department, job_title,
                    phone, mobile, address, website, group_name, tags_json, notes,
                    is_favorite, source_message_id, email_count, last_contacted_at, updated_at, deleted_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, '', '', '', '', '', '', ?6, '[]', '', 0, ?7, ?8, ?9, ?10, NULL)",
                params![
                    new_id,
                    clean_name,
                    email,
                    domain,
                    company,
                    group_name,
                    agg.latest_msg_id,
                    agg.count,
                    agg.last_at,
                    now_iso,
                ],
            )
            .map_err(|e| e.to_string())?;
            inserted_count += 1;
        }
    }

    let total_contacts: i64 = tx
        .query_row(
            "SELECT COUNT(1) FROM contacts WHERE deleted_at IS NULL",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    tx.commit().map_err(|e| e.to_string())?;

    Ok(ContactExtractResult {
        inserted_count,
        updated_count,
        skipped_count,
        total_contacts: total_contacts as usize,
    })
}

pub fn preview_extract_contacts_from_emails(
    db_path: &Path,
    skip_noreply: bool,
) -> Result<Vec<ContactRecord>, String> {
    let guard = open_persistent_read_connection(db_path)?;
    let conn = &guard
        .as_ref()
        .ok_or_else(|| "Read DB connection unavailable".to_string())?
        .1;

    // Collect existing active contact emails (lowercase) to exclude duplicates
    let mut existing_emails = std::collections::HashSet::<String>::new();
    {
        let mut estmt = conn
            .prepare("SELECT LOWER(TRIM(email)) FROM contacts WHERE deleted_at IS NULL")
            .map_err(|e| e.to_string())?;
        let erows = estmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        for e in erows.flatten() {
            existing_emails.insert(e);
        }
    }

    let now_iso = chrono::Utc::now().to_rfc3339();
    let mut stmt = conn
        .prepare(
            "SELECT LOWER(TRIM(sender_address)) as addr,
                    MAX(sender_name) as sname,
                    MAX(sender_org) as sorg,
                    COUNT(1) as cnt,
                    MAX(received_at) as last_at,
                    MAX(id) as msg_id
             FROM unified_messages
             WHERE deleted_at IS NULL
               AND sender_address LIKE '%@%'
               AND triage_folder != 'spam'
               AND triage_folder != 'trash'
             GROUP BY LOWER(TRIM(sender_address))
             ORDER BY cnt DESC, last_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1).unwrap_or_default(),
                r.get::<_, String>(2).unwrap_or_default(),
                r.get::<_, i64>(3)?,
                r.get::<_, String>(4).unwrap_or_default(),
                r.get::<_, String>(5).unwrap_or_default(),
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut candidates = Vec::new();
    for item in rows.flatten() {
        let (raw_email, raw_name, raw_org, cnt, last_at, msg_id) = item;
        let email = raw_email.trim().to_lowercase();
        if email.is_empty() || !email.contains('@') || email.contains(' ') {
            continue;
        }
        if existing_emails.contains(&email) {
            continue;
        }
        if skip_noreply && is_noreply_address(&email) {
            continue;
        }
        let domain = extract_email_domain(&email);
        let clean_name = {
            let trimmed = raw_name
                .trim()
                .trim_matches('"')
                .trim_matches('\'')
                .to_string();
            if trimmed.is_empty()
                || trimmed.starts_with("To:")
                || trimmed.eq_ignore_ascii_case(&email)
            {
                email.split('@').next().unwrap_or(&email).to_string()
            } else {
                trimmed
            }
        };
        let company = {
            let o = raw_org.trim();
            if o.is_empty()
                || o.eq_ignore_ascii_case("draft")
                || o.starts_with("Cc:")
                || is_personal_mail_domain(&domain)
            {
                String::new()
            } else {
                o.to_string()
            }
        };
        let group_name = derive_default_group(&domain, &company);
        candidates.push(ContactRecord {
            id: String::new(),
            name: clean_name,
            email,
            domain,
            company,
            department: String::new(),
            job_title: String::new(),
            phone: String::new(),
            mobile: String::new(),
            address: String::new(),
            website: String::new(),
            group_name,
            tags: Vec::new(),
            notes: String::new(),
            is_favorite: false,
            source_message_id: Some(msg_id),
            email_count: cnt,
            last_contacted_at: Some(last_at),
            photo_data_url: String::new(),
            card_image_data_url: String::new(),
            updated_at: now_iso.clone(),
        });
    }

    Ok(candidates)
}

pub fn upsert_contacts_batch(
    db_path: &Path,
    contacts: Vec<ContactRecord>,
) -> Result<usize, String> {
    let mut saved = 0usize;
    for c in contacts {
        upsert_contact(db_path, c)?;
        saved += 1;
    }
    Ok(saved)
}

pub fn list_contact_folders(db_path: &Path) -> Result<Vec<ContactFolderRecord>, String> {
    let guard = open_persistent_read_connection(db_path)?;
    let conn = &guard
        .as_ref()
        .ok_or_else(|| "Read DB connection unavailable".to_string())?
        .1;

    let mut stmt = conn
        .prepare(
            "SELECT id, name, parent_id, sort_order, updated_at
             FROM contact_folders
             WHERE deleted_at IS NULL
             ORDER BY sort_order ASC, LOWER(name) ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            Ok(ContactFolderRecord {
                id: r.get(0)?,
                name: r.get(1)?,
                parent_id: r.get(2)?,
                sort_order: r.get(3)?,
                updated_at: r.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for item in rows.flatten() {
        out.push(item);
    }
    Ok(out)
}

pub fn upsert_contact_folder(
    db_path: &Path,
    mut folder: ContactFolderRecord,
) -> Result<ContactFolderRecord, String> {
    let conn = open_wal_connection(db_path)?;
    let clean_name = folder.name.trim().to_string();
    if clean_name.is_empty() {
        return Err("Folder name cannot be empty.".to_string());
    }
    let now_iso = chrono::Utc::now().to_rfc3339();
    let final_id = if !folder.id.trim().is_empty() {
        folder.id.trim().to_string()
    } else {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        format!("cf-{stamp}")
    };
    let clean_parent = folder
        .parent_id
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty() && *s != final_id)
        .map(|s| s.to_string());

    folder.id = final_id;
    folder.name = clean_name;
    folder.parent_id = clean_parent;
    folder.updated_at = now_iso;

    conn.execute(
        "INSERT INTO contact_folders (id, name, parent_id, sort_order, updated_at, deleted_at)
         VALUES (?1, ?2, ?3, ?4, ?5, NULL)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            parent_id = excluded.parent_id,
            sort_order = excluded.sort_order,
            updated_at = excluded.updated_at,
            deleted_at = NULL",
        params![
            folder.id,
            folder.name,
            folder.parent_id,
            folder.sort_order,
            folder.updated_at,
        ],
    )
    .map_err(|e| format!("Failed saving contact folder: {e}"))?;

    Ok(folder)
}

pub fn delete_contact_folder(
    db_path: &Path,
    folder_id: &str,
    delete_contacts: bool,
) -> Result<usize, String> {
    let mut conn = open_wal_connection(db_path)?;
    let now_iso = chrono::Utc::now().to_rfc3339();

    // Load all active folders to collect folder_id + all descendants recursively
    let mut all_folders: Vec<(String, Option<String>)> = Vec::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, parent_id FROM contact_folders WHERE deleted_at IS NULL")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)))
            .map_err(|e| e.to_string())?;
        for item in rows.flatten() {
            all_folders.push(item);
        }
    }

    let mut targets = std::collections::HashSet::<String>::new();
    targets.insert(folder_id.to_string());
    let mut changed = true;
    while changed {
        changed = false;
        for (id, parent) in &all_folders {
            if let Some(pid) = parent {
                if targets.contains(pid) && !targets.contains(id) {
                    targets.insert(id.clone());
                    changed = true;
                }
            }
        }
    }

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut affected_contacts = 0usize;

    for tid in &targets {
        if delete_contacts {
            let removed = tx
                .execute("DELETE FROM contacts WHERE group_name = ?1", params![tid])
                .map_err(|e| e.to_string())?;
            affected_contacts += removed;
        } else {
            // Restore contacts back to their domain or Personal group
            let mut rows_to_reset: Vec<(String, String)> = Vec::new();
            {
                let mut cstmt = tx
                    .prepare("SELECT id, domain FROM contacts WHERE group_name = ?1 AND deleted_at IS NULL")
                    .map_err(|e| e.to_string())?;
                let crows = cstmt
                    .query_map(params![tid], |r| {
                        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                    })
                    .map_err(|e| e.to_string())?;
                for item in crows.flatten() {
                    rows_to_reset.push(item);
                }
            }
            for (cid, domain) in rows_to_reset {
                let fallback_group = if is_personal_mail_domain(&domain) {
                    "Personal".to_string()
                } else if !domain.trim().is_empty() {
                    domain
                } else {
                    "General".to_string()
                };
                tx.execute(
                    "UPDATE contacts SET group_name = ?2, updated_at = ?3 WHERE id = ?1",
                    params![cid, fallback_group, now_iso],
                )
                .map_err(|e| e.to_string())?;
                affected_contacts += 1;
            }
        }

        tx.execute("DELETE FROM contact_folders WHERE id = ?1", params![tid])
            .map_err(|e| e.to_string())?;
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(affected_contacts)
}

pub fn list_outlook_messages_with_unresolved_cid(
    db_path: &Path,
    account_id: &str,
    limit: usize,
) -> Result<Vec<(String, String)>, String> {
    let conn = open_wal_connection(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, external_id
             FROM unified_messages
             WHERE provider = 'outlook-local'
               AND account_id = ?1
               AND deleted_at IS NULL
               AND external_id != ''
               AND instr(lower(COALESCE(body_html, '')), 'cid:') > 0
             ORDER BY received_at DESC
             LIMIT ?2",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![account_id, limit as i64], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for item in rows.flatten() {
        out.push(item);
    }
    Ok(out)
}

pub fn update_message_body_html(
    db_path: &Path,
    message_id: &str,
    body_html: &str,
) -> Result<(), String> {
    let conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE unified_messages SET body_html = ?2, updated_at = ?3 WHERE id = ?1",
        params![message_id, body_html, now],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn normalize_thread_subject(raw: &str) -> String {
    let mut s = raw.trim().to_string();
    loop {
        let trimmed = s.trim_start();
        let lower = trimmed.to_lowercase();
        let mut stripped = None;

        // Strip common external-mail banner tags like [External], [외부], [EXT]
        if lower.starts_with("[external]") {
            stripped = Some(&trimmed[10..]);
        } else if lower.starts_with("[ext]") {
            stripped = Some(&trimmed[5..]);
        } else if trimmed.starts_with("[외부]") {
            stripped = Some(&trimmed["[외부]".len()..]);
        } else if trimmed.starts_with("[외부메일]") {
            stripped = Some(&trimmed["[외부메일]".len()..]);
        } else if let Some(rest) = strip_reply_or_fwd_prefix(trimmed) {
            stripped = Some(rest);
        }

        if let Some(next) = stripped {
            s = next.trim_start().to_string();
        } else {
            break;
        }
    }
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn strip_reply_or_fwd_prefix(s: &str) -> Option<&str> {
    let lower = s.to_lowercase();
    for kw in [
        "re", "fw", "fwd", "aw", "sv", "antw",
        "회신", "답장", "전달", "回复", "转发", "返信", "転送",
    ] {
        if lower.starts_with(kw) {
            let char_count = kw.chars().count();
            let kw_end = s
                .char_indices()
                .nth(char_count)
                .map(|(idx, _)| idx)
                .unwrap_or(s.len());
            let rest = &s[kw_end..];
            let rest_trimmed = rest.trim_start();
            // Direct colon: "Re:", "Re :", "회신：", etc.
            if let Some(after) = rest_trimmed.strip_prefix(':').or_else(|| rest_trimmed.strip_prefix('：')) {
                return Some(after);
            }
            // Numbered prefix: "Re[2]:", "Fw(3) :"
            if rest_trimmed.starts_with('[') || rest_trimmed.starts_with('(') {
                if let Some(colon_idx) = rest_trimmed.find(':').or_else(|| rest_trimmed.find('：')) {
                    if colon_idx <= 8 {
                        let after = colon_idx
                            + rest_trimmed[colon_idx..]
                                .chars()
                                .next()
                                .map(|c| c.len_utf8())
                                .unwrap_or(1);
                        return Some(&rest_trimmed[after..]);
                    }
                }
            }
        }
    }
    None
}

fn extract_rfc_tokens(raw: &str) -> Vec<String> {
    let mut out = Vec::new();
    for part in raw.split(|c: char| c.is_whitespace() || c == ',' || c == ';') {
        let clean = part.trim().trim_matches(|c| c == '<' || c == '>').to_lowercase();
        if !clean.is_empty() && clean.contains('@') {
            out.push(clean);
        }
    }
    out
}

fn map_lightweight_thread_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<UnifiedMessageRecord> {
    let att_str: String = r.get(13)?;
    let attachments: Vec<AttachmentMeta> = if att_str.len() <= 2 {
        Vec::new()
    } else {
        serde_json::from_str(&att_str).unwrap_or_default()
    };
    let tags_str: String = r.get(16)?;
    let tags: Vec<String> = if tags_str.len() <= 2 {
        Vec::new()
    } else {
        serde_json::from_str(&tags_str).unwrap_or_default()
    };
    Ok(UnifiedMessageRecord {
        id: r.get(0)?,
        provider: r.get(1)?,
        account_id: r.get(2)?,
        external_id: r.get(3)?,
        kind: r.get(4)?,
        sender_name: r.get(5)?,
        sender_address: r.get(6)?,
        sender_org: r.get(7)?,
        subject: r.get(8)?,
        snippet: r.get(9)?,
        body_text: String::new(),
        body_html: String::new(),
        received_at: r.get(10)?,
        is_unread: r.get::<_, i64>(11)? != 0,
        is_starred: r.get::<_, i64>(15)? != 0,
        tags,
        deep_link_url: r.get(12)?,
        attachments,
        intake_count: 0,
        triage_folder: r.get(14)?,
        has_list_unsubscribe: r.get::<_, i64>(17)? != 0,
        is_auto_submitted: r.get::<_, i64>(18)? != 0,
        to_recipients: r.get(19)?,
        cc_recipients: r.get(20)?,
        rfc_message_id: r.get(21)?,
        in_reply_to: r.get(22)?,
        references_header: r.get(23)?,
        conversation_id: r.get(24)?,
    })
}

pub fn list_thread_messages(
    db_path: &Path,
    message_id: &str,
) -> Result<Vec<UnifiedMessageRecord>, String> {
    let guard = open_persistent_read_connection(db_path)?;
    let conn = &guard
        .as_ref()
        .ok_or_else(|| "Read DB connection unavailable".to_string())?
        .1;

    const LIGHT_COLS: &str = "id, provider, account_id, external_id, kind,
        sender_name, sender_address, sender_org, subject, snippet,
        received_at, is_unread, deep_link_url, attachments_json,
        COALESCE(triage_folder, 'inbox'), COALESCE(is_starred, 0),
        COALESCE(tags_json, '[]'), COALESCE(has_list_unsubscribe, 0),
        COALESCE(is_auto_submitted, 0), COALESCE(to_recipients, ''),
        COALESCE(cc_recipients, ''), COALESCE(rfc_message_id, ''),
        COALESCE(in_reply_to, ''), COALESCE(references_header, ''),
        COALESCE(conversation_id, '')";

    // Fetch lightweight seed row (no body_html / body_text read!)
    let seed_sql = format!(
        "SELECT {LIGHT_COLS} FROM unified_messages WHERE id = ?1 AND deleted_at IS NULL LIMIT 1"
    );
    let seed = conn
        .prepare_cached(&seed_sql)
        .map_err(|e| e.to_string())?
        .query_row(params![message_id], map_lightweight_thread_row)
        .ok();

    let Some(seed) = seed else {
        return Ok(Vec::new());
    };

    let seed_norm_subj = normalize_thread_subject(&seed.subject);
    let usable_subj = !seed_norm_subj.is_empty()
        && seed_norm_subj != "(no subject)"
        && seed_norm_subj != "no subject"
        && seed_norm_subj != "(제목 없음)"
        && seed_norm_subj != "제목 없음";
    let seed_conv = seed.conversation_id.trim().to_string();
    let include_trash_spam = matches!(seed.triage_folder.as_str(), "trash" | "spam");

    let mut by_id: std::collections::HashMap<String, UnifiedMessageRecord> =
        std::collections::HashMap::new();
    let mut known_rfc_ids: std::collections::HashSet<String> = std::collections::HashSet::new();

    fn absorb_rec(
        rec: UnifiedMessageRecord,
        include_trash_spam: bool,
        by_id: &mut std::collections::HashMap<String, UnifiedMessageRecord>,
        known_rfc_ids: &mut std::collections::HashSet<String>,
    ) {
        if !include_trash_spam && matches!(rec.triage_folder.as_str(), "trash" | "spam") {
            return;
        }
        for tok in extract_rfc_tokens(&rec.rfc_message_id)
            .into_iter()
            .chain(extract_rfc_tokens(&rec.in_reply_to))
            .chain(extract_rfc_tokens(&rec.references_header))
        {
            known_rfc_ids.insert(tok);
        }
        by_id.entry(rec.id.clone()).or_insert(rec);
    }

    absorb_rec(seed, include_trash_spam, &mut by_id, &mut known_rfc_ids);

    // 1) Indexed lookup by conversation_id (O(log N))
    if !seed_conv.is_empty() {
        let sql = format!(
            "SELECT {LIGHT_COLS} FROM unified_messages
             WHERE deleted_at IS NULL AND conversation_id = ?1
             ORDER BY received_at ASC
             LIMIT 100"
        );
        if let Ok(mut stmt) = conn.prepare_cached(&sql) {
            if let Ok(rows) = stmt.query_map(params![seed_conv], map_lightweight_thread_row) {
                for rec in rows.flatten() {
                    absorb_rec(rec, include_trash_spam, &mut by_id, &mut known_rfc_ids);
                }
            }
        }
    }

    // 2) Indexed lookup by normalized_subject (O(log N))
    if usable_subj {
        let sql = format!(
            "SELECT {LIGHT_COLS} FROM unified_messages
             WHERE deleted_at IS NULL AND normalized_subject = ?1
             ORDER BY received_at ASC
             LIMIT 100"
        );
        if let Ok(mut stmt) = conn.prepare_cached(&sql) {
            if let Ok(rows) = stmt.query_map(params![seed_norm_subj], map_lightweight_thread_row) {
                for rec in rows.flatten() {
                    absorb_rec(rec, include_trash_spam, &mut by_id, &mut known_rfc_ids);
                }
            }
        }
    }

    // 3) Indexed 2-hop lookup by rfc_message_id / in_reply_to (O(log N) per token, no full scan!)
    if !known_rfc_ids.is_empty() && by_id.len() < 100 {
        let mut queried_tokens: std::collections::HashSet<String> = std::collections::HashSet::new();
        let sql_rfc = format!(
            "SELECT {LIGHT_COLS} FROM unified_messages
             WHERE deleted_at IS NULL AND (rfc_message_id = ?1 OR rfc_message_id = ?2)
             LIMIT 20"
        );
        let sql_irt = format!(
            "SELECT {LIGHT_COLS} FROM unified_messages
             WHERE deleted_at IS NULL AND (in_reply_to = ?1 OR in_reply_to = ?2)
             LIMIT 20"
        );
        for _ in 0..2 {
            let pending: Vec<String> = known_rfc_ids
                .iter()
                .filter(|t| !queried_tokens.contains(*t))
                .take(16)
                .cloned()
                .collect();
            if pending.is_empty() || by_id.len() >= 100 {
                break;
            }
            for tok in pending {
                queried_tokens.insert(tok.clone());
                let bracketed = format!("<{tok}>");
                if let Ok(mut stmt) = conn.prepare_cached(&sql_rfc) {
                    if let Ok(rows) =
                        stmt.query_map(params![tok, bracketed], map_lightweight_thread_row)
                    {
                        for rec in rows.flatten() {
                            absorb_rec(rec, include_trash_spam, &mut by_id, &mut known_rfc_ids);
                        }
                    }
                }
                if let Ok(mut stmt) = conn.prepare_cached(&sql_irt) {
                    if let Ok(rows) =
                        stmt.query_map(params![tok, bracketed], map_lightweight_thread_row)
                    {
                        for rec in rows.flatten() {
                            absorb_rec(rec, include_trash_spam, &mut by_id, &mut known_rfc_ids);
                        }
                    }
                }
            }
        }
    }

    let mut result: Vec<UnifiedMessageRecord> = by_id.into_values().collect();
    result.sort_by(|a, b| a.received_at.cmp(&b.received_at));
    result.truncate(100);
    Ok(result)
}

pub fn list_email_memos(
    db_path: &Path,
    message_id: Option<&str>,
    query: Option<&str>,
) -> Result<Vec<EmailMemoRecord>, String> {
    let conn = open_wal_connection(db_path)?;
    let msg_filter = message_id.map(|s| s.trim()).filter(|s| !s.is_empty());
    let q_filter = query
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());

    let sql = if msg_filter.is_some() {
        "SELECT em.id, em.message_id, em.content, em.created_at, em.updated_at,
                COALESCE(m.subject, '(Deleted Email)'),
                COALESCE(m.sender_name, ''),
                COALESCE(m.sender_address, ''),
                COALESCE(m.received_at, ''),
                COALESCE(m.triage_folder, 'inbox'),
                COALESCE(m.provider, 'custom-mail')
         FROM email_memos em
         LEFT JOIN unified_messages m ON m.id = em.message_id AND m.deleted_at IS NULL
         WHERE em.deleted_at IS NULL AND em.message_id = ?1
         ORDER BY em.created_at DESC"
    } else {
        "SELECT em.id, em.message_id, em.content, em.created_at, em.updated_at,
                COALESCE(m.subject, '(Deleted Email)'),
                COALESCE(m.sender_name, ''),
                COALESCE(m.sender_address, ''),
                COALESCE(m.received_at, ''),
                COALESCE(m.triage_folder, 'inbox'),
                COALESCE(m.provider, 'custom-mail')
         FROM email_memos em
         LEFT JOIN unified_messages m ON m.id = em.message_id AND m.deleted_at IS NULL
         WHERE em.deleted_at IS NULL
         ORDER BY em.updated_at DESC
         LIMIT 500"
    };

    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
    let map_row = |r: &rusqlite::Row<'_>| -> rusqlite::Result<EmailMemoRecord> {
        Ok(EmailMemoRecord {
            id: r.get(0)?,
            message_id: r.get(1)?,
            content: r.get(2)?,
            created_at: r.get(3)?,
            updated_at: r.get(4)?,
            message_subject: r.get(5)?,
            message_sender_name: r.get(6)?,
            message_sender_address: r.get(7)?,
            message_received_at: r.get(8)?,
            message_triage_folder: r.get(9)?,
            message_provider: r.get(10)?,
        })
    };

    let mut out = Vec::new();
    if let Some(mid) = msg_filter {
        let rows = stmt
            .query_map(params![mid], map_row)
            .map_err(|e| e.to_string())?;
        for rec in rows.flatten() {
            out.push(rec);
        }
    } else {
        let rows = stmt.query_map([], map_row).map_err(|e| e.to_string())?;
        for rec in rows.flatten() {
            if let Some(ref q) = q_filter {
                let hay = format!(
                    "{} {} {} {}",
                    rec.content,
                    rec.message_subject,
                    rec.message_sender_name,
                    rec.message_sender_address
                )
                .to_lowercase();
                if !hay.contains(q) {
                    continue;
                }
            }
            out.push(rec);
        }
    }
    Ok(out)
}

pub fn upsert_email_memo(
    db_path: &Path,
    memo_id: Option<&str>,
    message_id: &str,
    content: &str,
) -> Result<EmailMemoRecord, String> {
    let trimmed_content = content.trim();
    if trimmed_content.is_empty() {
        return Err("Memo content cannot be empty.".to_string());
    }
    let mid = message_id.trim();
    if mid.is_empty() {
        return Err("Message ID is required.".to_string());
    }

    let conn = open_wal_connection(db_path)?;
    let now_local = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S%:z").to_string();
    let final_id = memo_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            format!(
                "memo-{}",
                chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0)
            )
        });

    let existing_created: Option<String> = conn
        .query_row(
            "SELECT created_at FROM email_memos WHERE id = ?1",
            params![final_id],
            |r| r.get(0),
        )
        .ok();
    let created_at = existing_created.unwrap_or_else(|| now_local.clone());

    conn.execute(
        "INSERT INTO email_memos (id, message_id, content, created_at, updated_at, deleted_at)
         VALUES (?1, ?2, ?3, ?4, ?5, NULL)
         ON CONFLICT(id) DO UPDATE SET
             content = excluded.content,
             updated_at = excluded.updated_at,
             deleted_at = NULL",
        params![final_id, mid, trimmed_content, created_at, now_local],
    )
    .map_err(|e| e.to_string())?;

    let mut stmt = conn
        .prepare(
            "SELECT em.id, em.message_id, em.content, em.created_at, em.updated_at,
                    COALESCE(m.subject, '(Deleted Email)'),
                    COALESCE(m.sender_name, ''),
                    COALESCE(m.sender_address, ''),
                    COALESCE(m.received_at, ''),
                    COALESCE(m.triage_folder, 'inbox'),
                    COALESCE(m.provider, 'custom-mail')
             FROM email_memos em
             LEFT JOIN unified_messages m ON m.id = em.message_id AND m.deleted_at IS NULL
             WHERE em.id = ?1
             LIMIT 1",
        )
        .map_err(|e| e.to_string())?;

    stmt.query_row(params![final_id], |r| {
        Ok(EmailMemoRecord {
            id: r.get(0)?,
            message_id: r.get(1)?,
            content: r.get(2)?,
            created_at: r.get(3)?,
            updated_at: r.get(4)?,
            message_subject: r.get(5)?,
            message_sender_name: r.get(6)?,
            message_sender_address: r.get(7)?,
            message_received_at: r.get(8)?,
            message_triage_folder: r.get(9)?,
            message_provider: r.get(10)?,
        })
    })
    .map_err(|e| e.to_string())
}

pub fn delete_email_memo(db_path: &Path, memo_id: &str) -> Result<(), String> {
    let conn = open_wal_connection(db_path)?;
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE email_memos SET deleted_at = ?2, updated_at = ?2 WHERE id = ?1",
        params![memo_id.trim(), now],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
