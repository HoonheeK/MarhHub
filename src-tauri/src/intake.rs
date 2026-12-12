use crate::db::{
    append_intake_to_marhnote, open_wal_connection, save_intake_record, AttachmentMeta,
    FileIntakeRecord, ProjectSpace, UnifiedMessageRecord,
};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IntakeRequest {
    pub message: UnifiedMessageRecord,
    pub project_space: ProjectSpace,
    pub selected_attachment_ids: Vec<String>,
    pub review_memo: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IntakeResult {
    pub records: Vec<FileIntakeRecord>,
    pub marhnote_deep_link: String,
    pub target_folder: String,
}

fn sanitize_segment(input: &str) -> String {
    let cleaned: String = input
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            other => other,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "External".to_string()
    } else {
        trimmed.chars().take(48).collect()
    }
}

pub fn compute_bytes_sha256(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn compute_file_sha256(path: &Path) -> Result<String, String> {
    let mut f = std::fs::File::open(path).map_err(|e| format!("Cannot open file: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    Ok(digest.iter().map(|b| format!("{b:02x}")).collect())
}

fn inspect_and_extract_zip(
    zip_path: &Path,
    auto_extract: bool,
) -> (Vec<String>, Option<String>, Option<String>) {
    let Ok(file) = std::fs::File::open(zip_path) else {
        return (Vec::new(), None, None);
    };
    let Ok(mut archive) = zip::ZipArchive::new(file) else {
        return (Vec::new(), None, Some("Archive header could not be parsed.".to_string()));
    };

    let mut entries = Vec::new();
    let mut risky_ext = Vec::new();
    let dangerous = [".exe", ".bat", ".cmd", ".ps1", ".vbs", ".scr", ".msi"];

    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            let name = entry.name().to_string();
            let lower = name.to_lowercase();
            if dangerous.iter().any(|ext| lower.ends_with(ext)) {
                risky_ext.push(name.clone());
            }
            entries.push(name);
        }
    }

    let warning = if !risky_ext.is_empty() {
        Some(format!(
            "Executable script/binary detected inside archive ({}) — auto-extraction skipped for safety.",
            risky_ext.join(", ")
        ))
    } else {
        None
    };

    let mut extracted_dir_str = None;
    if auto_extract && warning.is_none() && !entries.is_empty() {
        let stem = zip_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("extracted");
        let dest_dir = zip_path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join(format!("{stem}_unzipped"));
        if std::fs::create_dir_all(&dest_dir).is_ok() {
            for i in 0..archive.len() {
                if let Ok(mut entry) = archive.by_index(i) {
                    if let Some(enclosed) = entry.enclosed_name() {
                        let out_path = dest_dir.join(enclosed);
                        if entry.is_dir() {
                            let _ = std::fs::create_dir_all(&out_path);
                        } else {
                            if let Some(p) = out_path.parent() {
                                let _ = std::fs::create_dir_all(p);
                            }
                            if let Ok(mut outfile) = std::fs::File::create(&out_path) {
                                let _ = std::io::copy(&mut entry, &mut outfile);
                            }
                        }
                    }
                }
            }
            extracted_dir_str = Some(dest_dir.to_string_lossy().to_string());
        }
    }

    (entries, extracted_dir_str, warning)
}

fn build_target_folder(space: &ProjectSpace, msg: &UnifiedMessageRecord) -> PathBuf {
    let root = PathBuf::from(&space.mhzipy_root_folder);
    let date_part = msg
        .received_at
        .get(0..10)
        .unwrap_or("2026-12-05")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .collect::<String>();
    let vendor_part = sanitize_segment(if !msg.sender_org.trim().is_empty() {
        &msg.sender_org
    } else {
        &msg.sender_name
    });

    match space.folder_naming_rule.as_str() {
        "sender_date" => root.join(&vendor_part).join(&date_part),
        "flat" => root,
        _ => root.join(format!("{date_part}_{vendor_part}")),
    }
}

fn resolve_attachment_bytes(att: &AttachmentMeta, msg: &UnifiedMessageRecord) -> Result<Vec<u8>, String> {
    if let Some(ref src_path) = att.source_local_path {
        let p = Path::new(src_path);
        if p.exists() {
            return std::fs::read(p).map_err(|e| format!("Failed reading local attachment {src_path}: {e}"));
        }
    }
    if let Some(ref content) = att.demo_content {
        return Ok(content.as_bytes().to_vec());
    }
    let fallback = format!(
        "Attachment Stub generated by MarhHub\nFile: {}\nFrom: {} <{}>\nSubject: {}\nReceived: {}\n",
        att.file_name, msg.sender_name, msg.sender_address, msg.subject, msg.received_at
    );
    Ok(fallback.into_bytes())
}

pub fn execute_intake_workflow(collab_db_path: &Path, req: IntakeRequest) -> Result<IntakeResult, String> {
    let target_folder = build_target_folder(&req.project_space, &req.message);
    std::fs::create_dir_all(&target_folder)
        .map_err(|e| format!("Failed creating project folder {:?}: {e}", target_folder))?;

    let now = chrono::Utc::now().to_rfc3339();
    let date_short = req.message.received_at.get(0..10).unwrap_or("2026-12-05");
    let vendor_tag = sanitize_segment(if !req.message.sender_org.trim().is_empty() {
        &req.message.sender_org
    } else {
        &req.message.sender_name
    });

    let chosen_attachments: Vec<&AttachmentMeta> = req
        .message
        .attachments
        .iter()
        .filter(|a| req.selected_attachment_ids.is_empty() || req.selected_attachment_ids.contains(&a.id))
        .collect();

    if chosen_attachments.is_empty() {
        return Err("No attachments selected for intake.".to_string());
    }

    let target_page_id = if req.project_space.marhnote_intake_page_id.trim().is_empty() {
        format!("page-intake-{}", req.project_space.code.to_lowercase())
    } else {
        req.project_space.marhnote_intake_page_id.clone()
    };

    let mut saved_records = Vec::new();
    let mut md_lines = Vec::new();

    md_lines.push(format!(
        "## [{date_short}] {} — _{}_",
        req.message.subject, req.message.sender_org
    ));
    md_lines.push(format!(
        "- **Channel / Sender:** `{}` · {} (`{}`)",
        req.message.provider.to_uppercase(),
        req.message.sender_name,
        req.message.sender_address
    ));
    if !req.message.deep_link_url.is_empty() {
        md_lines.push(format!(
            "- **Original Thread:** [Open Original Message]({})",
            req.message.deep_link_url
        ));
    }
    if !req.review_memo.trim().is_empty() {
        md_lines.push(format!("- **Review Memo:** {}", req.review_memo.trim()));
    }
    md_lines.push("- **Saved Files (MHZipy Project Folder):**".to_string());

    for (idx, att) in chosen_attachments.iter().enumerate() {
        let bytes = resolve_attachment_bytes(att, &req.message)?;
        let sha256_hash = compute_bytes_sha256(&bytes);

        let clean_file_name = sanitize_segment(&att.file_name);
        let prefixed_name = format!("{date_short}_{vendor_tag}_{clean_file_name}");
        let mut final_path = target_folder.join(&prefixed_name);

        // Clean collision handling without messy "(1)" — if identical SHA-256 already exists, reuse path; else append rev timestamp
        if final_path.exists() {
            if let Ok(existing_hash) = compute_file_sha256(&final_path) {
                if existing_hash != sha256_hash {
                    let stem = final_path
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("file")
                        .to_string();
                    let ext = final_path
                        .extension()
                        .and_then(|s| s.to_str())
                        .map(|e| format!(".{e}"))
                        .unwrap_or_default();
                    let stamp = chrono::Local::now().format("%H%M%S");
                    final_path = target_folder.join(format!("{stem}_rev{stamp}{ext}"));
                }
            }
        }

        std::fs::write(&final_path, &bytes)
            .map_err(|e| format!("Failed writing attachment to {:?}: {e}", final_path))?;

        let is_zip = final_path
            .extension()
            .and_then(|s| s.to_str())
            .map(|e| e.eq_ignore_ascii_case("zip"))
            .unwrap_or(false);

        let (zip_entries, extracted_folder_path, safety_warning) = if is_zip {
            inspect_and_extract_zip(&final_path, req.project_space.auto_extract_zip)
        } else {
            (Vec::new(), None, None)
        };

        let saved_path_str = final_path.to_string_lossy().to_string();
        let file_url = format!("file:///{}", saved_path_str.replace('\\', "/"));
        md_lines.push(format!(
            "  - [{}]({}) (`{} bytes`, SHA256: `{}...`)",
            final_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or(&att.file_name),
            file_url,
            bytes.len(),
            &sha256_hash[..12]
        ));

        let rec = FileIntakeRecord {
            id: format!(
                "019395f0-{:04x}-7000-8000-{:012x}",
                idx + 1,
                chrono::Utc::now().timestamp_millis() as u64
            ),
            project_space_id: req.project_space.id.clone(),
            project_name: req.project_space.name.clone(),
            message_id: req.message.id.clone(),
            provider: req.message.provider.clone(),
            kind: req.message.kind.clone(),
            sender_name: req.message.sender_name.clone(),
            sender_address: req.message.sender_address.clone(),
            sender_org: req.message.sender_org.clone(),
            subject: req.message.subject.clone(),
            message_received_at: req.message.received_at.clone(),
            message_deep_link: req.message.deep_link_url.clone(),
            original_file_name: att.file_name.clone(),
            saved_file_path: saved_path_str,
            saved_folder_path: target_folder.to_string_lossy().to_string(),
            extracted_folder_path,
            sha256_hash,
            size_bytes: bytes.len() as u64,
            zip_entries,
            safety_warning,
            marhnote_ws_db_path: req.project_space.marhnote_ws_db_path.clone(),
            marhnote_project_id: req.project_space.marhnote_project_id.clone(),
            marhnote_page_id: target_page_id.clone(),
            review_memo: req.review_memo.clone(),
            ingested_at: now.clone(),
        };

        save_intake_record(collab_db_path, &rec)?;
        saved_records.push(rec);
    }

    // Write provenance log directly into MarhNote's SQLite WAL database
    if !req.project_space.marhnote_ws_db_path.trim().is_empty() {
        let _ = append_intake_to_marhnote(
            &req.project_space.marhnote_ws_db_path,
            &req.project_space.marhnote_project_id,
            &req.project_space.name,
            &target_page_id,
            &md_lines.join("\n"),
        )?;
    }

    let ws_folder = Path::new(&req.project_space.marhnote_ws_db_path)
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let ws_file = Path::new(&req.project_space.marhnote_ws_db_path)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("workspace.db");

    let marhnote_deep_link = format!(
        "marhnote://open?folder={}&file={}&project={}&page={}&comp=MarkdownComp",
        urlencoded(&ws_folder),
        urlencoded(ws_file),
        urlencoded(&req.project_space.marhnote_project_id),
        urlencoded(&target_page_id),
    );

    Ok(IntakeResult {
        records: saved_records,
        marhnote_deep_link,
        target_folder: target_folder.to_string_lossy().to_string(),
    })
}

/// Reverse provenance lookup by exact path OR SHA-256 content fingerprint!
/// Even if the user moved or renamed the file after saving, SHA-256 still traces its exact origin email & MarhNote page.
pub fn lookup_file_provenance(collab_db_path: &Path, file_path: &str) -> Result<Option<FileIntakeRecord>, String> {
    let p = Path::new(file_path);
    let conn = open_wal_connection(collab_db_path)?;

    let hash_opt = if p.exists() && p.is_file() {
        compute_file_sha256(p).ok()
    } else {
        None
    };

    let matched_id: Option<String> = if let Some(ref h) = hash_opt {
        conn.query_row(
            "SELECT id FROM file_intake_records
             WHERE (LOWER(saved_file_path) = LOWER(?1) OR sha256_hash = ?2)
               AND deleted_at IS NULL
             ORDER BY ingested_at DESC LIMIT 1",
            params![file_path, h],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?
    } else {
        conn.query_row(
            "SELECT id FROM file_intake_records
             WHERE LOWER(saved_file_path) = LOWER(?1) AND deleted_at IS NULL
             ORDER BY ingested_at DESC LIMIT 1",
            params![file_path],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?
    };

    let Some(target_id) = matched_id else {
        return Ok(None);
    };

    let all = crate::db::list_intake_records(collab_db_path, None, None)?;
    Ok(all.into_iter().find(|r| r.id == target_id))
}

fn urlencoded(input: &str) -> String {
    let mut out = String::new();
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}
