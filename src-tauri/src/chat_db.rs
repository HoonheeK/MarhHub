use crate::db::AttachmentMeta;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatParticipant {
    pub name: String,
    pub email: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatRoomRecord {
    pub id: String,
    pub title: String,
    pub participants: Vec<ChatParticipant>,
    pub account_id: String,
    pub is_group: bool,
    pub is_pinned: bool,
    pub last_message_preview: String,
    pub last_message_at: String,
    pub unread_count: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessageRecord {
    pub id: String,
    pub room_id: String,
    pub account_id: String,
    pub external_uid: String,
    pub rfc_message_id: String,
    pub in_reply_to: String,
    pub direction: String, // "outgoing" | "incoming"
    pub sender_name: String,
    pub sender_address: String,
    pub body_text: String,
    #[serde(default)]
    pub body_html: String,
    pub raw_body_text: String,
    pub attachments: Vec<AttachmentMeta>,
    pub sent_at: String,
    pub is_pinned: bool,
    pub intake_count: i64,
    pub marhnote_deep_link: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatHourlyStats {
    pub sent_last_hour: usize,
    pub received_last_hour: usize,
    pub total_last_hour: usize,
}

fn open_chat_conn(db_path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(db_path).map_err(|e| format!("Failed to open chat.db: {e}"))?;
    conn.busy_timeout(Duration::from_secs(5))
        .map_err(|e| e.to_string())?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA temp_store = MEMORY;",
    )
    .map_err(|e| e.to_string())?;
    Ok(conn)
}

pub fn init_chat_db(db_path: &Path) -> Result<(), String> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let conn = open_chat_conn(db_path)?;
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS chat_rooms (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            participants_json TEXT NOT NULL DEFAULT '[]',
            account_id TEXT NOT NULL DEFAULT '',
            is_group INTEGER NOT NULL DEFAULT 0,
            is_pinned INTEGER NOT NULL DEFAULT 0,
            last_message_preview TEXT NOT NULL DEFAULT '',
            last_message_at TEXT NOT NULL DEFAULT '',
            unread_count INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS chat_messages (
            id TEXT PRIMARY KEY,
            room_id TEXT NOT NULL,
            account_id TEXT NOT NULL DEFAULT '',
            external_uid TEXT NOT NULL DEFAULT '',
            rfc_message_id TEXT NOT NULL DEFAULT '',
            in_reply_to TEXT NOT NULL DEFAULT '',
            direction TEXT NOT NULL,
            sender_name TEXT NOT NULL,
            sender_address TEXT NOT NULL,
            body_text TEXT NOT NULL,
            body_html TEXT NOT NULL DEFAULT '',
            raw_body_text TEXT NOT NULL DEFAULT '',
            attachments_json TEXT NOT NULL DEFAULT '[]',
            sent_at TEXT NOT NULL,
            is_pinned INTEGER NOT NULL DEFAULT 0,
            intake_count INTEGER NOT NULL DEFAULT 0,
            marhnote_deep_link TEXT NOT NULL DEFAULT ''
        );

        CREATE INDEX IF NOT EXISTS idx_chat_rooms_last_msg
            ON chat_rooms(is_pinned DESC, last_message_at DESC, updated_at DESC);
        CREATE INDEX IF NOT EXISTS idx_chat_messages_room_sent
            ON chat_messages(room_id, sent_at ASC);
        CREATE INDEX IF NOT EXISTS idx_chat_messages_sent_at
            ON chat_messages(sent_at DESC);
        CREATE INDEX IF NOT EXISTS idx_chat_messages_rfc_id
            ON chat_messages(rfc_message_id);
        CREATE INDEX IF NOT EXISTS idx_chat_messages_ext_uid
            ON chat_messages(account_id, external_uid);
        ",
    )
    .map_err(|e| format!("Failed initializing chat.db schema: {e}"))?;
    let _ = conn.execute(
        "ALTER TABLE chat_messages ADD COLUMN body_html TEXT NOT NULL DEFAULT ''",
        [],
    );
    Ok(())
}

pub fn list_chat_rooms(db_path: &Path) -> Result<Vec<ChatRoomRecord>, String> {
    let conn = open_chat_conn(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, title, participants_json, account_id, is_group, is_pinned,
                    last_message_preview, last_message_at, unread_count, created_at, updated_at
             FROM chat_rooms
             ORDER BY is_pinned DESC,
                      CASE WHEN last_message_at = '' THEN updated_at ELSE last_message_at END DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            let p_json: String = r.get(2)?;
            let participants: Vec<ChatParticipant> =
                serde_json::from_str(&p_json).unwrap_or_default();
            Ok(ChatRoomRecord {
                id: r.get(0)?,
                title: r.get(1)?,
                participants,
                account_id: r.get(3)?,
                is_group: r.get::<_, i64>(4)? != 0,
                is_pinned: r.get::<_, i64>(5)? != 0,
                last_message_preview: r.get(6)?,
                last_message_at: r.get(7)?,
                unread_count: r.get(8)?,
                created_at: r.get(9)?,
                updated_at: r.get(10)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.flatten().collect())
}

pub fn create_or_get_chat_room(
    db_path: &Path,
    title: &str,
    participants: Vec<ChatParticipant>,
    account_id: &str,
) -> Result<ChatRoomRecord, String> {
    let clean_participants: Vec<ChatParticipant> = participants
        .into_iter()
        .filter(|p| p.email.trim().contains('@'))
        .map(|p| ChatParticipant {
            name: if p.name.trim().is_empty() {
                p.email.trim().split('@').next().unwrap_or("User").to_string()
            } else {
                p.name.trim().to_string()
            },
            email: p.email.trim().to_lowercase(),
        })
        .collect();

    if clean_participants.is_empty() {
        return Err("At least one valid participant email is required.".to_string());
    }

    let is_group = clean_participants.len() > 1;
    let existing = list_chat_rooms(db_path)?;

    // For 1:1 chats, reuse an existing room with the exact same account_id AND participant email
    if !is_group {
        let target_email = &clean_participants[0].email;
        let clean_acc = account_id.trim();
        if let Some(found) = existing.into_iter().find(|r| {
            !r.is_group
                && r.participants.len() == 1
                && r.participants[0].email.eq_ignore_ascii_case(target_email)
                && (clean_acc.is_empty() || r.account_id.is_empty() || r.account_id == clean_acc)
        }) {
            return Ok(found);
        }
    }

    let now_iso = chrono::Utc::now().to_rfc3339();
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let room_id = format!("room-{stamp}");
    let clean_title = if title.trim().is_empty() {
        clean_participants
            .iter()
            .map(|p| p.name.as_str())
            .collect::<Vec<_>>()
            .join(", ")
    } else {
        title.trim().to_string()
    };

    let p_json = serde_json::to_string(&clean_participants).map_err(|e| e.to_string())?;
    let conn = open_chat_conn(db_path)?;
    conn.execute(
        "INSERT INTO chat_rooms (
            id, title, participants_json, account_id, is_group, is_pinned,
            last_message_preview, last_message_at, unread_count, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, 0, '', '', 0, ?6, ?6)",
        params![
            room_id,
            clean_title,
            p_json,
            account_id.trim(),
            if is_group { 1 } else { 0 },
            now_iso
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(ChatRoomRecord {
        id: room_id,
        title: clean_title,
        participants: clean_participants,
        account_id: account_id.trim().to_string(),
        is_group,
        is_pinned: false,
        last_message_preview: String::new(),
        last_message_at: String::new(),
        unread_count: 0,
        created_at: now_iso.clone(),
        updated_at: now_iso,
    })
}

pub fn ensure_room_with_id(
    db_path: &Path,
    room_id: &str,
    title: &str,
    participants: Vec<ChatParticipant>,
    account_id: &str,
) -> Result<String, String> {
    let conn = open_chat_conn(db_path)?;
    let exists: Option<String> = conn
        .query_row(
            "SELECT id FROM chat_rooms WHERE id = ?1 LIMIT 1",
            params![room_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if let Some(id) = exists {
        return Ok(id);
    }

    let now_iso = chrono::Utc::now().to_rfc3339();
    let is_group = participants.len() > 1;
    let p_json = serde_json::to_string(&participants).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO chat_rooms (
            id, title, participants_json, account_id, is_group, is_pinned,
            last_message_preview, last_message_at, unread_count, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, 0, '', '', 0, ?6, ?6)",
        params![
            room_id,
            title,
            p_json,
            account_id,
            if is_group { 1 } else { 0 },
            now_iso
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(room_id.to_string())
}

pub fn delete_chat_room(db_path: &Path, room_id: &str) -> Result<(), String> {
    let mut conn = open_chat_conn(db_path)?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM chat_messages WHERE room_id = ?1", params![room_id])
        .map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM chat_rooms WHERE id = ?1", params![room_id])
        .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn mark_room_read(db_path: &Path, room_id: &str) -> Result<(), String> {
    let conn = open_chat_conn(db_path)?;
    conn.execute(
        "UPDATE chat_rooms SET unread_count = 0 WHERE id = ?1",
        params![room_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn list_chat_messages(
    db_path: &Path,
    room_id: &str,
    limit: usize,
) -> Result<Vec<ChatMessageRecord>, String> {
    let conn = open_chat_conn(db_path)?;
    let lim = limit.clamp(10, 500) as i64;
    let mut stmt = conn
        .prepare(
            "SELECT id, room_id, account_id, external_uid, rfc_message_id, in_reply_to,
                    direction, sender_name, sender_address, body_text, COALESCE(body_html, ''), raw_body_text,
                    attachments_json, sent_at, is_pinned, intake_count, marhnote_deep_link
             FROM (
                SELECT * FROM chat_messages
                WHERE room_id = ?1
                ORDER BY sent_at DESC
                LIMIT ?2
             )
             ORDER BY sent_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![room_id, lim], |r| {
            let att_json: String = r.get(12)?;
            let attachments: Vec<AttachmentMeta> =
                serde_json::from_str(&att_json).unwrap_or_default();
            Ok(ChatMessageRecord {
                id: r.get(0)?,
                room_id: r.get(1)?,
                account_id: r.get(2)?,
                external_uid: r.get(3)?,
                rfc_message_id: r.get(4)?,
                in_reply_to: r.get(5)?,
                direction: r.get(6)?,
                sender_name: r.get(7)?,
                sender_address: r.get(8)?,
                body_text: r.get(9)?,
                body_html: r.get(10)?,
                raw_body_text: r.get(11)?,
                attachments,
                sent_at: r.get(13)?,
                is_pinned: r.get::<_, i64>(14)? != 0,
                intake_count: r.get(15)?,
                marhnote_deep_link: r.get(16)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.flatten().collect())
}

pub fn insert_chat_message(db_path: &Path, msg: &ChatMessageRecord) -> Result<bool, String> {
    let conn = open_chat_conn(db_path)?;

    // Deduplicate by (account_id, external_uid) or rfc_message_id if already present
    if !msg.external_uid.trim().is_empty() && !msg.account_id.trim().is_empty() {
        let dup: Option<String> = conn
            .query_row(
                "SELECT id FROM chat_messages WHERE account_id = ?1 AND external_uid = ?2 LIMIT 1",
                params![msg.account_id, msg.external_uid],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if dup.is_some() {
            return Ok(false);
        }
    }
    if !msg.rfc_message_id.trim().is_empty() {
        let dup: Option<String> = conn
            .query_row(
                "SELECT id FROM chat_messages
                 WHERE rfc_message_id = ?1 AND account_id = ?2
                 LIMIT 1",
                params![msg.rfc_message_id, msg.account_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if dup.is_some() {
            return Ok(false);
        }
    }

    let att_json = serde_json::to_string(&msg.attachments).map_err(|e| e.to_string())?;
    let deep_link = if msg.marhnote_deep_link.trim().is_empty() {
        format!("marhhub://chat/room/{}/msg/{}", msg.room_id, msg.id)
    } else {
        msg.marhnote_deep_link.clone()
    };

    conn.execute(
        "INSERT OR IGNORE INTO chat_messages (
            id, room_id, account_id, external_uid, rfc_message_id, in_reply_to,
            direction, sender_name, sender_address, body_text, body_html, raw_body_text,
            attachments_json, sent_at, is_pinned, intake_count, marhnote_deep_link
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
        params![
            msg.id,
            msg.room_id,
            msg.account_id,
            msg.external_uid,
            msg.rfc_message_id,
            msg.in_reply_to,
            msg.direction,
            msg.sender_name,
            msg.sender_address,
            msg.body_text,
            msg.body_html,
            msg.raw_body_text,
            att_json,
            msg.sent_at,
            if msg.is_pinned { 1 } else { 0 },
            msg.intake_count,
            deep_link
        ],
    )
    .map_err(|e| e.to_string())?;

    let preview: String = msg
        .body_text
        .lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(120)
        .collect();
    let unread_delta = if msg.direction == "incoming" { 1 } else { 0 };
    let now_iso = chrono::Utc::now().to_rfc3339();

    conn.execute(
        "UPDATE chat_rooms
         SET last_message_preview = CASE WHEN last_message_at <= ?2 THEN ?1 ELSE last_message_preview END,
             last_message_at = CASE WHEN last_message_at <= ?2 THEN ?2 ELSE last_message_at END,
             unread_count = unread_count + ?3,
             updated_at = ?4
         WHERE id = ?5",
        params![preview, msg.sent_at, unread_delta, now_iso, msg.room_id],
    )
    .map_err(|e| e.to_string())?;

    Ok(true)
}

pub fn toggle_message_pinned(
    db_path: &Path,
    message_id: &str,
    pinned: bool,
) -> Result<(), String> {
    let conn = open_chat_conn(db_path)?;
    conn.execute(
        "UPDATE chat_messages SET is_pinned = ?1 WHERE id = ?2",
        params![if pinned { 1 } else { 0 }, message_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn mark_message_intake_linked(db_path: &Path, message_id: &str) -> Result<(), String> {
    let conn = open_chat_conn(db_path)?;
    // Automatically pin any message linked to MarhNote/FileIntake so it is never pruned
    conn.execute(
        "UPDATE chat_messages
         SET intake_count = intake_count + 1,
             is_pinned = 1
         WHERE id = ?1",
        params![message_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn get_hourly_stats(db_path: &Path) -> Result<ChatHourlyStats, String> {
    let conn = open_chat_conn(db_path)?;
    let cutoff = (chrono::Utc::now() - chrono::Duration::hours(1)).to_rfc3339();

    let sent: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM chat_messages WHERE direction = 'outgoing' AND sent_at >= ?1",
            params![cutoff],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let received: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM chat_messages WHERE direction = 'incoming' AND sent_at >= ?1",
            params![cutoff],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let sent_u = sent.max(0) as usize;
    let recv_u = received.max(0) as usize;
    Ok(ChatHourlyStats {
        sent_last_hour: sent_u,
        received_last_hour: recv_u,
        total_last_hour: sent_u + recv_u,
    })
}

pub fn list_account_external_uids(
    db_path: &Path,
    account_id: &str,
) -> Result<HashSet<String>, String> {
    let conn = open_chat_conn(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT external_uid FROM chat_messages WHERE account_id = ?1 AND external_uid != ''",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![account_id], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

pub fn find_room_for_incoming(
    db_path: &Path,
    account_id: &str,
    explicit_room_id: Option<&str>,
    in_reply_to: Option<&str>,
    references: Option<&str>,
) -> Result<Option<String>, String> {
    let conn = open_chat_conn(db_path)?;
    let clean_acc = account_id.trim();
    if let Some(rid) = explicit_room_id.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        // Match exact room_id for this account (or scoped "{rid}-{account_id}" if shared DB)
        let scoped_rid = format!("{rid}-{clean_acc}");
        let found: Option<String> = conn
            .query_row(
                "SELECT id FROM chat_rooms
                 WHERE (id = ?1 AND (account_id = '' OR account_id = ?2))
                    OR (id = ?3 AND account_id = ?2)
                 LIMIT 1",
                params![rid, clean_acc, scoped_rid],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if found.is_some() {
            return Ok(found);
        }
    }

    // Match In-Reply-To or any token in References against known rfc_message_id for this account
    let mut candidates = Vec::new();
    if let Some(irt) = in_reply_to {
        for tok in irt.split_whitespace() {
            if tok.contains('@') {
                candidates.push(tok.trim().to_string());
            }
        }
    }
    if let Some(refs) = references {
        for tok in refs.split_whitespace() {
            if tok.contains('@') {
                candidates.push(tok.trim().to_string());
            }
        }
    }

    for msg_id in candidates {
        let found: Option<String> = conn
            .query_row(
                "SELECT room_id FROM chat_messages
                 WHERE rfc_message_id = ?1
                   AND (account_id = '' OR account_id = ?2)
                 LIMIT 1",
                params![msg_id, clean_acc],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if found.is_some() {
            return Ok(found);
        }
    }

    Ok(None)
}

pub fn get_latest_rfc_message_id(
    db_path: &Path,
    room_id: &str,
) -> Result<Option<String>, String> {
    let conn = open_chat_conn(db_path)?;
    conn.query_row(
        "SELECT rfc_message_id FROM chat_messages
         WHERE room_id = ?1 AND rfc_message_id != ''
         ORDER BY sent_at DESC LIMIT 1",
        params![room_id],
        |r| r.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

pub fn batch_set_messages_pinned(
    db_path: &Path,
    message_ids: &[String],
    pinned: bool,
) -> Result<usize, String> {
    if message_ids.is_empty() {
        return Ok(0);
    }
    let mut conn = open_chat_conn(db_path)?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let val: i64 = if pinned { 1 } else { 0 };
    let mut updated = 0usize;
    for id in message_ids {
        let n = tx
            .execute(
                "UPDATE chat_messages SET is_pinned = ?1 WHERE id = ?2",
                params![val, id],
            )
            .map_err(|e| e.to_string())?;
        updated += n;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(updated)
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatRetentionPreview {
    pub eligible_count: usize,
    pub protected_pinned_count: usize,
    pub protected_intake_count: usize,
    pub cutoff_iso: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatRetentionCleanupResult {
    pub deleted_local_count: usize,
    pub deleted_server_count: usize,
    pub deleted_rfc_message_ids: Vec<String>,
}

pub fn preview_retention_cleanup(
    db_path: &Path,
    account_id: Option<&str>,
    older_than_days: u32,
) -> Result<ChatRetentionPreview, String> {
    let conn = open_chat_conn(db_path)?;
    let cutoff = chrono::Utc::now() - chrono::Duration::days(older_than_days.max(1) as i64);
    let cutoff_iso = cutoff.to_rfc3339();
    let acc_filter = account_id.map(|s| s.trim()).filter(|s| !s.is_empty());

    let (eligible, pinned, intake): (i64, i64, i64) = if let Some(acc) = acc_filter {
        let e: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM chat_messages
                 WHERE sent_at < ?1 AND is_pinned = 0 AND intake_count = 0
                   AND (account_id = ?2 OR account_id = '')",
                params![cutoff_iso, acc],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let p: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM chat_messages
                 WHERE sent_at < ?1 AND is_pinned != 0
                   AND (account_id = ?2 OR account_id = '')",
                params![cutoff_iso, acc],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let i: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM chat_messages
                 WHERE sent_at < ?1 AND intake_count > 0
                   AND (account_id = ?2 OR account_id = '')",
                params![cutoff_iso, acc],
                |r| r.get(0),
            )
            .unwrap_or(0);
        (e, p, i)
    } else {
        let e: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM chat_messages
                 WHERE sent_at < ?1 AND is_pinned = 0 AND intake_count = 0",
                params![cutoff_iso],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let p: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM chat_messages
                 WHERE sent_at < ?1 AND is_pinned != 0",
                params![cutoff_iso],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let i: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM chat_messages
                 WHERE sent_at < ?1 AND intake_count > 0",
                params![cutoff_iso],
                |r| r.get(0),
            )
            .unwrap_or(0);
        (e, p, i)
    };

    Ok(ChatRetentionPreview {
        eligible_count: eligible.max(0) as usize,
        protected_pinned_count: pinned.max(0) as usize,
        protected_intake_count: intake.max(0) as usize,
        cutoff_iso,
    })
}

pub fn execute_retention_cleanup(
    db_path: &Path,
    account_id: Option<&str>,
    older_than_days: u32,
) -> Result<ChatRetentionCleanupResult, String> {
    let mut conn = open_chat_conn(db_path)?;
    let cutoff = chrono::Utc::now() - chrono::Duration::days(older_than_days.max(1) as i64);
    let cutoff_iso = cutoff.to_rfc3339();
    let acc_filter = account_id.map(|s| s.trim()).filter(|s| !s.is_empty());

    let rfc_ids: Vec<String> = if let Some(acc) = acc_filter {
        let mut stmt = conn
            .prepare(
                "SELECT rfc_message_id FROM chat_messages
                 WHERE sent_at < ?1 AND is_pinned = 0 AND intake_count = 0
                   AND (account_id = ?2 OR account_id = '')
                   AND rfc_message_id != ''",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![cutoff_iso, acc], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        rows.flatten().collect()
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT rfc_message_id FROM chat_messages
                 WHERE sent_at < ?1 AND is_pinned = 0 AND intake_count = 0
                   AND rfc_message_id != ''",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![cutoff_iso], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        rows.flatten().collect()
    };

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let deleted = if let Some(acc) = acc_filter {
        tx.execute(
            "DELETE FROM chat_messages
             WHERE sent_at < ?1 AND is_pinned = 0 AND intake_count = 0
               AND (account_id = ?2 OR account_id = '')",
            params![cutoff_iso, acc],
        )
        .map_err(|e| e.to_string())?
    } else {
        tx.execute(
            "DELETE FROM chat_messages
             WHERE sent_at < ?1 AND is_pinned = 0 AND intake_count = 0",
            params![cutoff_iso],
        )
        .map_err(|e| e.to_string())?
    };
    tx.commit().map_err(|e| e.to_string())?;

    Ok(ChatRetentionCleanupResult {
        deleted_local_count: deleted,
        deleted_server_count: 0,
        deleted_rfc_message_ids: rfc_ids,
    })
}
