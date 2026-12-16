use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use mailparse::{parse_mail, DispositionType, MailHeaderMap, ParsedMail};
use native_tls::{TlsConnector, TlsStream};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NaverServerConfig {
    /// Naver ID (`k2tek` or `k2tek@naver.com` — automatically normalized to `k2tek` for auth)
    pub login_id: String,
    /// Naver 2FA Application Password
    pub app_password: String,
    /// "pop3" (default: pop.naver.com:995 SSL) or "imap" (imap.naver.com:993 SSL)
    pub protocol: String,
    pub pop3_host: String,
    pub pop3_port: u16,
    pub imap_host: String,
    pub imap_port: u16,
    pub smtp_host: String,
    pub smtp_port: u16,
}

impl Default for NaverServerConfig {
    fn default() -> Self {
        Self {
            login_id: String::new(),
            app_password: String::new(),
            protocol: "pop3".to_string(),
            pop3_host: "pop.naver.com".to_string(),
            pop3_port: 995,
            imap_host: "imap.naver.com".to_string(),
            imap_port: 993,
            smtp_host: "smtp.naver.com".to_string(),
            smtp_port: 465,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedNaverAttachment {
    pub file_name: String,
    pub mime_type: String,
    pub bytes: Vec<u8>,
}

fn default_inbox_triage() -> String {
    "inbox".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedNaverMessage {
    pub uid: String,
    #[serde(default = "default_inbox_triage")]
    pub triage_folder: String,
    pub subject: String,
    pub sender_name: String,
    pub sender_address: String,
    pub received_at: String,
    pub snippet: String,
    pub body_text: String,
    pub body_html: String,
    pub attachments: Vec<ParsedNaverAttachment>,
    #[serde(default)]
    pub message_id: Option<String>,
    #[serde(default)]
    pub in_reply_to: Option<String>,
    #[serde(default)]
    pub references: Option<String>,
    #[serde(default)]
    pub marhhub_chat: Option<String>,
    #[serde(default)]
    pub marhhub_room_id: Option<String>,
    #[serde(default)]
    pub has_list_unsubscribe: bool,
    #[serde(default)]
    pub is_auto_submitted: bool,
    #[serde(default)]
    pub to_recipients: String,
    #[serde(default)]
    pub cc_recipients: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NaverConnectionTestResult {
    pub ok: bool,
    pub protocol_used: String,
    pub normalized_id: String,
    pub message_count: usize,
    pub total_bytes: u64,
    pub smtp_ok: bool,
    pub detail: String,
}

/// Normalizes `"k2tek@naver.com"` -> `"k2tek"` as required by Naver POP3/IMAP/SMTP servers.
pub fn normalize_naver_id(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some((local, domain)) = trimmed.split_once('@') {
        if domain.eq_ignore_ascii_case("naver.com") {
            return local.trim().to_string();
        }
    }
    trimmed.to_string()
}

pub fn normalize_naver_email(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.contains('@') {
        trimmed.to_string()
    } else {
        format!("{trimmed}@naver.com")
    }
}

/// Cleans pasted Naver 2FA Application Passwords (strips accidental spaces/newlines only).
pub fn clean_app_password(raw: &str) -> String {
    raw.chars().filter(|c| !c.is_whitespace()).collect()
}

fn open_tls_stream(host: &str, port: u16) -> Result<TlsStream<TcpStream>, String> {
    let addr = format!("{host}:{port}")
        .to_socket_addrs()
        .map_err(|e| format!("DNS resolution failed for {host}:{port}: {e}"))?
        .next()
        .ok_or_else(|| format!("Could not resolve address for {host}:{port}"))?;

    let tcp = TcpStream::connect_timeout(&addr, Duration::from_secs(10))
        .map_err(|e| format!("TCP connection to {host}:{port} failed: {e}"))?;
    tcp.set_read_timeout(Some(Duration::from_secs(15))).ok();
    tcp.set_write_timeout(Some(Duration::from_secs(15))).ok();

    let connector = TlsConnector::new().map_err(|e| format!("TLS initialization failed: {e}"))?;
    connector
        .connect(host, tcp)
        .map_err(|e| format!("SSL/TLS handshake with {host}:{port} failed: {e}"))
}

// ============================================================================
// POP3 over Implicit SSL (`pop.naver.com:995`)
// SAFETY RULE: NEVER send `DELE` so emails are ALWAYS preserved on Naver server!
// ============================================================================

fn pop3_read_single_line(reader: &mut BufReader<TlsStream<TcpStream>>) -> Result<String, String> {
    let mut line = String::new();
    let n = reader
        .read_line(&mut line)
        .map_err(|e| format!("POP3 read error: {e}"))?;
    if n == 0 {
        return Err("POP3 server closed connection unexpectedly.".to_string());
    }
    let trimmed = line.trim_end_matches(&['\r', '\n'][..]).to_string();
    if trimmed.starts_with("+OK") {
        Ok(trimmed)
    } else {
        Err(format!("POP3 server rejected command: {trimmed}"))
    }
}

fn pop3_cmd(
    reader: &mut BufReader<TlsStream<TcpStream>>,
    cmd: &str,
) -> Result<String, String> {
    let payload = format!("{cmd}\r\n");
    reader
        .get_mut()
        .write_all(payload.as_bytes())
        .map_err(|e| format!("POP3 write error: {e}"))?;
    reader
        .get_mut()
        .flush()
        .map_err(|e| format!("POP3 flush error: {e}"))?;
    pop3_read_single_line(reader)
}

fn pop3_read_multiline_bytes(reader: &mut BufReader<TlsStream<TcpStream>>) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    loop {
        let mut buf = Vec::new();
        let n = reader
            .read_until(b'\n', &mut buf)
            .map_err(|e| format!("POP3 multiline read error: {e}"))?;
        if n == 0 {
            break;
        }
        if buf == b".\r\n" || buf == b".\n" {
            break;
        }
        // RFC 1939 byte-unstuffing for lines starting with ".."
        if buf.starts_with(b"..") {
            out.extend_from_slice(&buf[1..]);
        } else {
            out.extend_from_slice(&buf);
        }
    }
    Ok(out)
}

fn verify_smtp_465(host: &str, port: u16) -> bool {
    let Ok(stream) = open_tls_stream(host, port) else {
        return false;
    };
    let mut reader = BufReader::new(stream);
    let mut greeting = String::new();
    if reader.read_line(&mut greeting).is_ok() && greeting.starts_with("220") {
        let _ = reader.get_mut().write_all(b"QUIT\r\n");
        return true;
    }
    false
}

fn smtp_read_response(reader: &mut BufReader<TlsStream<TcpStream>>) -> Result<(u16, String), String> {
    let mut full = String::new();
    let mut code = 0u16;
    loop {
        let mut line = String::new();
        let n = reader
            .read_line(&mut line)
            .map_err(|e| format!("SMTP read error: {e}"))?;
        if n == 0 {
            break;
        }
        let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
        if trimmed.len() >= 3 {
            code = trimmed[..3].parse::<u16>().unwrap_or(code);
        }
        full.push_str(trimmed);
        full.push('\n');
        // Multi-line SMTP responses have '-' at index 3; final line has ' ' or end
        if trimmed.len() < 4 || trimmed.as_bytes()[3] != b'-' {
            break;
        }
    }
    Ok((code, full.trim().to_string()))
}

fn smtp_send_cmd(
    reader: &mut BufReader<TlsStream<TcpStream>>,
    cmd: &str,
    expected_prefix: u16,
) -> Result<String, String> {
    let payload = format!("{cmd}\r\n");
    reader
        .get_mut()
        .write_all(payload.as_bytes())
        .map_err(|e| format!("SMTP write error: {e}"))?;
    reader.get_mut().flush().ok();
    let (code, resp) = smtp_read_response(reader)?;
    if code / 100 != expected_prefix / 100 {
        return Err(format!("SMTP rejected `{}` -> ({code}) {resp}", cmd.split_whitespace().next().unwrap_or("")));
    }
    Ok(resp)
}

/// Sends a real UTF-8 email (Plain Text or `multipart/alternative` Text+HTML) over Implicit SSL SMTPS (Port 465) using AUTH LOGIN.
/// Works with Naver (`smtp.naver.com:465`), Gmail (`smtp.gmail.com:465`), Yandex (`smtp.yandex.com:465`), and Custom SMTP SSL servers.
pub fn send_smtp_ssl_mail(
    cfg: &NaverServerConfig,
    from_email: &str,
    to_list: &[String],
    cc_list: &[String],
    subject: &str,
    body_text: &str,
    body_html: Option<&str>,
    attachment_paths: &[String],
) -> Result<(), String> {
    if cfg.smtp_host.trim().is_empty() {
        return Err("SMTP host is not configured for this account.".to_string());
    }
    if to_list.is_empty() {
        return Err("At least one recipient (To) is required.".to_string());
    }

    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);
    let stream = open_tls_stream(&cfg.smtp_host, cfg.smtp_port)?;
    let mut reader = BufReader::new(stream);

    let (greet_code, greet_msg) = smtp_read_response(&mut reader)?;
    if greet_code != 220 {
        return Err(format!("SMTP greeting failed ({greet_code}): {greet_msg}"));
    }

    smtp_send_cmd(&mut reader, "EHLO marhhub.local", 250)?;
    smtp_send_cmd(&mut reader, "AUTH LOGIN", 334)?;
    smtp_send_cmd(&mut reader, &B64.encode(user_id.as_bytes()), 334)?;
    smtp_send_cmd(&mut reader, &B64.encode(app_pw.as_bytes()), 235)?;

    smtp_send_cmd(&mut reader, &format!("MAIL FROM:<{}>", from_email.trim()), 250)?;
    for rcpt in to_list.iter().chain(cc_list.iter()) {
        let clean_rcpt = rcpt.trim();
        if !clean_rcpt.is_empty() {
            smtp_send_cmd(&mut reader, &format!("RCPT TO:<{clean_rcpt}>"), 250)?;
        }
    }

    smtp_send_cmd(&mut reader, "DATA", 354)?;

    let encoded_subject = format!("=?UTF-8?B?{}?=", B64.encode(subject.as_bytes()));
    let to_header = to_list.join(", ");
    let cc_header = if cc_list.is_empty() {
        String::new()
    } else {
        format!("Cc: {}\r\n", cc_list.join(", "))
    };
    let date_header = chrono::Local::now().to_rfc2822();
    let wrap_b64 = |bytes: &[u8]| -> String {
        let encoded = B64.encode(bytes);
        let mut wrapped = String::with_capacity(encoded.len() + encoded.len() / 38);
        for chunk in encoded.as_bytes().chunks(76) {
            wrapped.push_str(std::str::from_utf8(chunk).unwrap_or(""));
            wrapped.push_str("\r\n");
        }
        wrapped
    };

    let wrapped_text = wrap_b64(body_text.as_bytes());
    let html_trimmed = body_html.map(|h| h.trim()).filter(|h| !h.is_empty());
    let valid_attachments: Vec<&String> = attachment_paths
        .iter()
        .filter(|p| !p.trim().is_empty() && std::path::Path::new(p.trim()).is_file())
        .collect();

    let ts_ms = chrono::Utc::now().timestamp_millis();

    let raw_data = if !valid_attachments.is_empty() {
        let mixed_boundary = format!("----=_MarhHub_Mixed_{ts_ms}");
        let mut msg = format!(
            "From: <{from_email}>\r\nTo: {to_header}\r\n{cc_header}Subject: {encoded_subject}\r\nDate: {date_header}\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=\"{mixed_boundary}\"\r\n\r\n"
        );
        if let Some(html) = html_trimmed {
            let alt_boundary = format!("----=_MarhHub_Alt_{ts_ms}");
            let wrapped_html = wrap_b64(html.as_bytes());
            msg.push_str(&format!(
                "--{mixed_boundary}\r\nContent-Type: multipart/alternative; boundary=\"{alt_boundary}\"\r\n\r\n--{alt_boundary}\r\nContent-Type: text/plain; charset=\"UTF-8\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{wrapped_text}--{alt_boundary}\r\nContent-Type: text/html; charset=\"UTF-8\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{wrapped_html}--{alt_boundary}--\r\n"
            ));
        } else {
            msg.push_str(&format!(
                "--{mixed_boundary}\r\nContent-Type: text/plain; charset=\"UTF-8\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{wrapped_text}"
            ));
        }
        for att_path in valid_attachments {
            let p = std::path::Path::new(att_path.trim());
            let file_bytes = std::fs::read(p)
                .map_err(|e| format!("Failed to read attachment '{}': {e}", p.display()))?;
            let fname = p
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("attachment.bin");
            let encoded_fname = format!("=?UTF-8?B?{}?=", B64.encode(fname.as_bytes()));
            let wrapped_file = wrap_b64(&file_bytes);
            msg.push_str(&format!(
                "--{mixed_boundary}\r\nContent-Type: application/octet-stream; name=\"{encoded_fname}\"\r\nContent-Disposition: attachment; filename=\"{encoded_fname}\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{wrapped_file}"
            ));
        }
        msg.push_str(&format!("--{mixed_boundary}--\r\n.\r\n"));
        msg
    } else if let Some(html) = html_trimmed {
        let boundary = format!("----=_MarhHub_Alt_{ts_ms}");
        let wrapped_html = wrap_b64(html.as_bytes());
        format!(
            "From: <{from_email}>\r\nTo: {to_header}\r\n{cc_header}Subject: {encoded_subject}\r\nDate: {date_header}\r\nMIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary=\"{boundary}\"\r\n\r\n--{boundary}\r\nContent-Type: text/plain; charset=\"UTF-8\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{wrapped_text}--{boundary}\r\nContent-Type: text/html; charset=\"UTF-8\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{wrapped_html}--{boundary}--\r\n.\r\n"
        )
    } else {
        format!(
            "From: <{from_email}>\r\nTo: {to_header}\r\n{cc_header}Subject: {encoded_subject}\r\nDate: {date_header}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=\"UTF-8\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{wrapped_text}.\r\n"
        )
    };

    reader
        .get_mut()
        .write_all(raw_data.as_bytes())
        .map_err(|e| format!("SMTP DATA write failed: {e}"))?;
    reader.get_mut().flush().ok();

    let (data_code, data_resp) = smtp_read_response(&mut reader)?;
    if data_code / 100 != 2 {
        return Err(format!("SMTP server rejected message ({data_code}): {data_resp}"));
    }

    let _ = smtp_send_cmd(&mut reader, "QUIT", 221);
    Ok(())
}

fn encode_rfc2047_if_needed(text: &str) -> String {
    let trimmed = text.trim();
    if trimmed.is_ascii() && !trimmed.contains('\r') && !trimmed.contains('\n') {
        trimmed.to_string()
    } else {
        format!("=?UTF-8?B?{}?=", B64.encode(trimmed.as_bytes()))
    }
}

fn encode_quoted_printable_body(text: &str) -> String {
    let normalized = text.replace("\r\n", "\n").replace('\r', "\n");
    let mut out = String::with_capacity(normalized.len() * 2);

    for raw_line in normalized.split('\n') {
        let mut line_len = 0usize;
        let bytes = raw_line.as_bytes();
        for (idx, &b) in bytes.iter().enumerate() {
            let is_last = idx + 1 == bytes.len();
            // Encode non-printable, '=', non-ASCII, trailing space/tab, and leading '.' (SMTP dot-stuffing)
            let must_encode = b == b'='
                || b < 32
                || b > 126
                || (is_last && matches!(b, b' ' | b'\t'))
                || (line_len == 0 && b == b'.');

            let token = if must_encode {
                format!("={b:02X}")
            } else {
                (b as char).to_string()
            };

            if line_len + token.len() > 74 {
                out.push_str("=\r\n");
                line_len = 0;
                // Avoid unescaped leading dot after soft wrap
                if token == "." {
                    out.push_str("=2E");
                    line_len = 3;
                    continue;
                }
            }
            out.push_str(&token);
            line_len += token.len();
        }
        out.push_str("\r\n");
    }

    out
}

#[derive(Debug, Clone)]
pub struct OutgoingChatAttachment {
    pub file_name: String,
    pub mime_type: String,
    pub bytes: Vec<u8>,
}

/// Sanitizes untrusted HTML for safe rendering in chat bubbles.
pub fn sanitize_chat_html(html: &str) -> String {
    sanitize_email_html(html)
}

struct InlineCidImage {
    cid: String,
    mime_type: String,
    file_name: String,
    bytes: Vec<u8>,
}

/// Converts inline `<img src="data:image/...;base64,...">` URIs into standard RFC 2387 `cid:`
/// references + binary parts so strict spam filters (Yandex, Gmail, Outlook) do not flag
/// base64 data URIs inside HTML bodies.
fn extract_data_uri_images_to_cid(html: &str, domain: &str) -> (String, Vec<InlineCidImage>) {
    let mut out = String::with_capacity(html.len());
    let mut images = Vec::new();
    let mut rest = html;
    let mut idx = 0usize;

    while let Some(pos) = rest.find("data:image/") {
        out.push_str(&rest[..pos]);
        let after = &rest[pos..];
        // Find end of attribute value (quote or whitespace)
        let end = after
            .find(|c: char| c == '"' || c == '\'' || c == ')' || c.is_whitespace())
            .unwrap_or(after.len());
        let uri = &after[..end];

        if let Some(b64_marker) = uri.find(";base64,") {
            let mime = &uri["data:".len()..b64_marker];
            let b64_data = &uri[b64_marker + ";base64,".len()..];
            let clean_b64: String = b64_data.chars().filter(|c| !c.is_whitespace()).collect();
            if let Ok(bytes) = B64.decode(clean_b64.as_bytes()) {
                idx += 1;
                let ext = mime
                    .split('/')
                    .nth(1)
                    .unwrap_or("png")
                    .split('+')
                    .next()
                    .unwrap_or("png");
                let cid = format!("img{idx}.{}@{domain}", chrono::Utc::now().timestamp_millis());
                images.push(InlineCidImage {
                    cid: cid.clone(),
                    mime_type: mime.to_string(),
                    file_name: format!("image{idx}.{ext}"),
                    bytes,
                });
                out.push_str(&format!("cid:{cid}"));
                rest = &after[end..];
                continue;
            }
        }
        // Fallback: keep original URI if not valid base64 image
        out.push_str(uri);
        rest = &after[end..];
    }
    out.push_str(rest);
    (out, images)
}

/// Wraps bare HTML fragments from WYSIWYG editors in a clean RFC-compliant HTML document
/// so spam engines do not penalize `HTML_MIME_NO_HTML_TAG`.
fn ensure_full_html_document(html: &str) -> String {
    let lower = html.trim_start().to_ascii_lowercase();
    if lower.starts_with("<!doctype") || lower.starts_with("<html") {
        return html.to_string();
    }
    format!(
        "<!DOCTYPE html>\r\n<html><head><meta charset=\"utf-8\"></head><body style=\"font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Malgun Gothic',sans-serif;font-size:14px;line-height:1.6;color:#1e293b;\">{html}</body></html>"
    )
}

/// Sends a zero-server chat message over SMTPS with natural RFC-5322 headers
/// (`From: Display Name <email>`, `quoted-printable` plain/HTML text, optional `multipart/mixed` attachments)
/// plus `X-MarhHub-Chat: v1`, `X-MarhHub-Room-ID`, `In-Reply-To`, and `References`.
/// Returns the generated RFC-5322 `Message-ID`.
pub fn send_smtp_chat_mail(
    cfg: &NaverServerConfig,
    from_name: &str,
    from_email: &str,
    to_list: &[String],
    subject: &str,
    body_text: &str,
    body_html: Option<&str>,
    attachments: &[OutgoingChatAttachment],
    room_id: &str,
    in_reply_to: Option<&str>,
    references: Option<&str>,
) -> Result<String, String> {
    if cfg.smtp_host.trim().is_empty() {
        return Err("SMTP host is not configured for this account.".to_string());
    }
    if to_list.is_empty() {
        return Err("At least one chat participant is required.".to_string());
    }

    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);
    let domain_part = from_email
        .trim()
        .split_once('@')
        .map(|(_, d)| d.trim())
        .filter(|d| !d.is_empty())
        .unwrap_or("localhost");

    let stream = open_tls_stream(&cfg.smtp_host, cfg.smtp_port)?;
    let mut reader = BufReader::new(stream);

    let (greet_code, greet_msg) = smtp_read_response(&mut reader)?;
    if greet_code != 220 {
        return Err(format!("SMTP greeting failed ({greet_code}): {greet_msg}"));
    }

    smtp_send_cmd(&mut reader, &format!("EHLO {domain_part}"), 250)?;
    smtp_send_cmd(&mut reader, "AUTH LOGIN", 334)?;
    smtp_send_cmd(&mut reader, &B64.encode(user_id.as_bytes()), 334)?;
    smtp_send_cmd(&mut reader, &B64.encode(app_pw.as_bytes()), 235)?;

    smtp_send_cmd(&mut reader, &format!("MAIL FROM:<{}>", from_email.trim()), 250)?;
    for rcpt in to_list {
        let clean_rcpt = rcpt.trim();
        if !clean_rcpt.is_empty() {
            smtp_send_cmd(&mut reader, &format!("RCPT TO:<{clean_rcpt}>"), 250)?;
        }
    }

    smtp_send_cmd(&mut reader, "DATA", 354)?;

    let clean_from_name = from_name.trim().replace('"', "");
    let from_header = if clean_from_name.is_empty()
        || clean_from_name.eq_ignore_ascii_case(from_email.trim())
    {
        format!("<{}>", from_email.trim())
    } else if clean_from_name.is_ascii() {
        format!("\"{clean_from_name}\" <{}>", from_email.trim())
    } else {
        format!(
            "{} <{}>",
            encode_rfc2047_if_needed(&clean_from_name),
            from_email.trim()
        )
    };

    let encoded_subject = encode_rfc2047_if_needed(subject);
    let to_header = to_list.join(", ");
    let date_header = chrono::Local::now().to_rfc2822();
    let now_utc = chrono::Utc::now();
    let msg_id = format!(
        "<{}.{:x}@{}>",
        now_utc.format("%Y%m%d%H%M%S"),
        now_utc.timestamp_subsec_nanos(),
        domain_part
    );

    let mut extra_headers = format!(
        "Message-ID: {msg_id}\r\nX-MarhHub-Chat: v1\r\nX-MarhHub-Room-ID: {room_id}\r\n"
    );
    if let Some(irt) = in_reply_to.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        extra_headers.push_str(&format!("In-Reply-To: {irt}\r\n"));
    }
    if let Some(refs) = references.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        extra_headers.push_str(&format!("References: {refs}\r\n"));
    }

    let qp_text = encode_quoted_printable_body(body_text);
    let html_trimmed = body_html.map(|h| h.trim()).filter(|h| !h.is_empty());
    let now_ms = now_utc.timestamp_millis();
    let now_ns = now_utc.timestamp_subsec_nanos();

    let wrap_b64 = |bytes: &[u8]| -> String {
        let encoded = B64.encode(bytes);
        let mut wrapped = String::with_capacity(encoded.len() + encoded.len() / 38);
        for chunk in encoded.as_bytes().chunks(76) {
            wrapped.push_str(std::str::from_utf8(chunk).unwrap_or(""));
            wrapped.push_str("\r\n");
        }
        wrapped
    };

    let build_body_mime = |out: &mut String| {
        if let Some(raw_html) = html_trimmed {
            let wrapped_html = ensure_full_html_document(raw_html);
            let (cid_html, inline_imgs) = extract_data_uri_images_to_cid(&wrapped_html, domain_part);
            let qp_html = encode_quoted_printable_body(&cid_html);
            let alt_boundary = format!("=_Part_Alt_{now_ms}_{now_ns:x}");

            if inline_imgs.is_empty() {
                out.push_str(&format!(
                    "Content-Type: multipart/alternative; boundary=\"{alt_boundary}\"\r\n\r\n"
                ));
                out.push_str(&format!("--{alt_boundary}\r\n"));
                out.push_str("Content-Type: text/plain; charset=\"UTF-8\"; format=flowed\r\n");
                out.push_str("Content-Transfer-Encoding: quoted-printable\r\n\r\n");
                out.push_str(&qp_text);
                out.push_str(&format!("--{alt_boundary}\r\n"));
                out.push_str("Content-Type: text/html; charset=\"UTF-8\"\r\n");
                out.push_str("Content-Transfer-Encoding: quoted-printable\r\n\r\n");
                out.push_str(&qp_html);
                out.push_str(&format!("--{alt_boundary}--\r\n"));
            } else {
                let rel_boundary = format!("=_Part_Rel_{now_ms}_{now_ns:x}");
                out.push_str(&format!(
                    "Content-Type: multipart/related; boundary=\"{rel_boundary}\"\r\n\r\n"
                ));
                out.push_str(&format!("--{rel_boundary}\r\n"));
                out.push_str(&format!(
                    "Content-Type: multipart/alternative; boundary=\"{alt_boundary}\"\r\n\r\n"
                ));
                out.push_str(&format!("--{alt_boundary}\r\n"));
                out.push_str("Content-Type: text/plain; charset=\"UTF-8\"; format=flowed\r\n");
                out.push_str("Content-Transfer-Encoding: quoted-printable\r\n\r\n");
                out.push_str(&qp_text);
                out.push_str(&format!("--{alt_boundary}\r\n"));
                out.push_str("Content-Type: text/html; charset=\"UTF-8\"\r\n");
                out.push_str("Content-Transfer-Encoding: quoted-printable\r\n\r\n");
                out.push_str(&qp_html);
                out.push_str(&format!("--{alt_boundary}--\r\n"));

                for img in inline_imgs {
                    out.push_str(&format!("--{rel_boundary}\r\n"));
                    out.push_str(&format!(
                        "Content-Type: {}; name=\"{}\"\r\n",
                        img.mime_type, img.file_name
                    ));
                    out.push_str("Content-Transfer-Encoding: base64\r\n");
                    out.push_str(&format!("Content-ID: <{}>\r\n", img.cid));
                    out.push_str(&format!(
                        "Content-Disposition: inline; filename=\"{}\"\r\n\r\n",
                        img.file_name
                    ));
                    out.push_str(&wrap_b64(&img.bytes));
                }
                out.push_str(&format!("--{rel_boundary}--\r\n"));
            }
        } else {
            out.push_str("Content-Type: text/plain; charset=\"UTF-8\"; format=flowed\r\n");
            out.push_str("Content-Transfer-Encoding: quoted-printable\r\n\r\n");
            out.push_str(&qp_text);
        }
    };

    let mut raw_data = format!(
        "From: {from_header}\r\nTo: {to_header}\r\nSubject: {encoded_subject}\r\nDate: {date_header}\r\n{extra_headers}MIME-Version: 1.0\r\n"
    );

    if attachments.is_empty() {
        build_body_mime(&mut raw_data);
    } else {
        let mixed_boundary = format!("=_Part_Mix_{now_ms}_{now_ns:x}");
        raw_data.push_str(&format!(
            "Content-Type: multipart/mixed; boundary=\"{mixed_boundary}\"\r\n\r\n"
        ));
        raw_data.push_str(&format!("--{mixed_boundary}\r\n"));
        build_body_mime(&mut raw_data);

        for att in attachments {
            let encoded_name = encode_rfc2047_if_needed(&att.file_name);
            let mime = if att.mime_type.trim().is_empty() {
                "application/octet-stream"
            } else {
                att.mime_type.trim()
            };
            raw_data.push_str(&format!("--{mixed_boundary}\r\n"));
            raw_data.push_str(&format!("Content-Type: {mime}; name=\"{encoded_name}\"\r\n"));
            raw_data.push_str(&format!(
                "Content-Disposition: attachment; filename=\"{encoded_name}\"\r\n"
            ));
            raw_data.push_str("Content-Transfer-Encoding: base64\r\n\r\n");
            raw_data.push_str(&wrap_b64(&att.bytes));
        }
        raw_data.push_str(&format!("--{mixed_boundary}--\r\n"));
    }
    raw_data.push_str(".\r\n");

    reader
        .get_mut()
        .write_all(raw_data.as_bytes())
        .map_err(|e| format!("SMTP DATA write failed: {e}"))?;
    reader.get_mut().flush().ok();

    let (data_code, data_resp) = smtp_read_response(&mut reader)?;
    if data_code / 100 != 2 {
        return Err(format!("SMTP server rejected chat message ({data_code}): {data_resp}"));
    }

    let _ = smtp_send_cmd(&mut reader, "QUIT", 221);
    Ok(msg_id)
}

/// Strips quoted reply history & signature separators so standard email replies render as clean chat bubbles.
pub fn strip_chat_quoted_reply(text: &str) -> String {
    let normalized = text.replace("\r\n", "\n");
    let mut kept = Vec::new();
    for line in normalized.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('>') {
            break;
        }
        let lower = trimmed.to_lowercase();
        if lower.starts_with("-----original message-----")
            || lower.starts_with("-----원본 메시지-----")
            || lower.starts_with("from:")
            || lower.starts_with("보낸 사람:")
            || (lower.starts_with("on ") && lower.ends_with("wrote:"))
            || trimmed == "--"
            || trimmed == "-- "
        {
            break;
        }
        kept.push(line);
    }
    let joined = kept.join("\n").trim().to_string();
    if joined.is_empty() {
        text.trim().to_string()
    } else {
        joined
    }
}

/// Tests Naver POP3S (`pop.naver.com:995`) or IMAPS (`imap.naver.com:993`) + SMTPS (`smtp.naver.com:465`).
pub fn test_naver_connection(cfg: &NaverServerConfig) -> Result<NaverConnectionTestResult, String> {
    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);
    if user_id.is_empty() {
        return Err("Naver Login ID is empty (e.g., enter `k2tek`).".to_string());
    }
    if app_pw.is_empty() {
        return Err("Naver 2FA Application Password is empty.".to_string());
    }

    let smtp_ok = verify_smtp_465(&cfg.smtp_host, cfg.smtp_port);

    if cfg.protocol.eq_ignore_ascii_case("imap") {
        let count = test_imap_inbox_count(&cfg.imap_host, cfg.imap_port, &user_id, &app_pw)?;
        return Ok(NaverConnectionTestResult {
            ok: true,
            protocol_used: format!("IMAPS ({}:{})", cfg.imap_host, cfg.imap_port),
            normalized_id: user_id,
            message_count: count,
            total_bytes: 0,
            smtp_ok,
            detail: format!(
                "IMAPS authenticated ({count} message(s) in INBOX). SMTP {}:{} SSL {}.",
                cfg.smtp_host,
                cfg.smtp_port,
                if smtp_ok { "reachable" } else { "unreachable" }
            ),
        });
    }

    // Default: POP3 SSL (pop.naver.com:995) matching user's Naver Mail settings screen
    let stream = open_tls_stream(&cfg.pop3_host, cfg.pop3_port)?;
    let mut reader = BufReader::new(stream);
    let _greeting = pop3_read_single_line(&mut reader)?;

    pop3_cmd(&mut reader, &format!("USER {user_id}")).map_err(|e| {
        format!("POP3 USER rejected for `{user_id}`: {e}")
    })?;

    pop3_cmd(&mut reader, &format!("PASS {app_pw}")).map_err(|e| {
        format!(
            "POP3 authentication failed ({e}). Ensure POP3/IMAP access is enabled in your mail provider settings and use a 2FA Application Password (not your regular login password)."
        )
    })?;

    let stat_line = pop3_cmd(&mut reader, "STAT")?;
    // "+OK <count> <bytes>"
    let parts: Vec<&str> = stat_line.split_whitespace().collect();
    let msg_count = parts.get(1).and_then(|s| s.parse::<usize>().ok()).unwrap_or(0);
    let total_bytes = parts.get(2).and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);

    let _ = pop3_cmd(&mut reader, "QUIT");

    let detail = if msg_count == 0 {
        format!(
            "Authenticated on {}:{} SSL! Currently 0 messages exposed in POP3 queue (check your provider's POP3 date/scope setting or try IMAP port 993).",
            cfg.pop3_host, cfg.pop3_port
        )
    } else {
        format!(
            "Authenticated on {}:{} SSL! {} message(s) ready ({:.1} KB). Original messages are preserved on server.",
            cfg.pop3_host,
            cfg.pop3_port,
            msg_count,
            total_bytes as f64 / 1024.0
        )
    };

    Ok(NaverConnectionTestResult {
        ok: true,
        protocol_used: format!("POP3S ({}:{})", cfg.pop3_host, cfg.pop3_port),
        normalized_id: user_id,
        message_count: msg_count,
        total_bytes,
        smtp_ok,
        detail,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NaverImapHeader {
    pub uid: String,
    pub subject: String,
    pub from: String,
    pub date: String,
}

/// Backward-compatible header helper delegating to `fetch_recent_naver_messages` (POP3S 995 by default).
pub fn fetch_recent_naver_headers(
    email_or_id: &str,
    app_password: &str,
    limit: usize,
) -> Result<Vec<NaverImapHeader>, String> {
    let cfg = NaverServerConfig {
        login_id: email_or_id.to_string(),
        app_password: app_password.to_string(),
        ..Default::default()
    };
    let msgs = fetch_recent_naver_messages(&cfg, limit)?;
    Ok(msgs
        .into_iter()
        .map(|m| NaverImapHeader {
            uid: m.uid,
            subject: m.subject,
            from: format!("{} <{}>", m.sender_name, m.sender_address),
            date: m.received_at,
        })
        .collect())
}

#[derive(Debug, Clone)]
pub struct FetchBatchResult {
    pub messages: Vec<ParsedNaverMessage>,
    pub remaining_unsynced: usize,
}

/// Fetches recent messages + real decoded attachments via POP3S (`pop.naver.com:995`) or IMAPS (`imap.naver.com:993`).
/// NEVER sends `DELE`, preserving all messages on Naver Mail.
pub fn fetch_recent_naver_messages(
    cfg: &NaverServerConfig,
    limit: usize,
) -> Result<Vec<ParsedNaverMessage>, String> {
    let empty = HashSet::new();
    fetch_unsynced_messages(cfg, limit, &empty).map(|r| r.messages)
}

/// Fetches ONLY messages whose UID is not yet in `existing_uids` (up to `limit` per batch),
/// returning both the fetched messages and how many unsynced messages remain on the server.
pub fn fetch_unsynced_messages(
    cfg: &NaverServerConfig,
    limit: usize,
    existing_uids: &HashSet<String>,
) -> Result<FetchBatchResult, String> {
    if cfg.protocol.eq_ignore_ascii_case("imap") {
        return fetch_via_imap_batch(cfg, limit, existing_uids);
    }
    fetch_via_pop3_batch(cfg, limit, existing_uids)
}

fn fetch_via_pop3_batch(
    cfg: &NaverServerConfig,
    limit: usize,
    existing_uids: &HashSet<String>,
) -> Result<FetchBatchResult, String> {
    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);

    let stream = open_tls_stream(&cfg.pop3_host, cfg.pop3_port)?;
    let mut reader = BufReader::new(stream);
    let _greeting = pop3_read_single_line(&mut reader)?;

    pop3_cmd(&mut reader, &format!("USER {user_id}"))?;
    pop3_cmd(&mut reader, &format!("PASS {app_pw}")).map_err(|e| {
        format!(
            "POP3 login failed ({e}). Ensure POP3 is enabled in your mail provider settings and a 2FA Application Password is used."
        )
    })?;

    let stat_line = pop3_cmd(&mut reader, "STAT")?;
    let parts: Vec<&str> = stat_line.split_whitespace().collect();
    let msg_count = parts.get(1).and_then(|s| s.parse::<usize>().ok()).unwrap_or(0);

    if msg_count == 0 {
        let _ = pop3_cmd(&mut reader, "QUIT");
        return Ok(FetchBatchResult {
            messages: Vec::new(),
            remaining_unsynced: 0,
        });
    }

    // Map msg_num -> UIDL so we skip already-synced messages in O(1) without downloading them again!
    let mut uidl_map: HashMap<usize, String> = HashMap::new();
    if pop3_cmd(&mut reader, "UIDL").is_ok() {
        if let Ok(raw_uidls) = pop3_read_multiline_bytes(&mut reader) {
            let text = String::from_utf8_lossy(&raw_uidls);
            for line in text.lines() {
                let mut sp = line.split_whitespace();
                if let (Some(num_s), Some(uid_s)) = (sp.next(), sp.next()) {
                    if let Ok(num) = num_s.parse::<usize>() {
                        uidl_map.insert(num, uid_s.to_string());
                    }
                }
            }
        }
    }

    // Collect only unsynced message numbers (newest first)
    let mut unsynced_nums: Vec<(usize, String)> = Vec::new();
    for num in (1..=msg_count).rev() {
        let uid = uidl_map
            .get(&num)
            .cloned()
            .unwrap_or_else(|| format!("pop3-{num}"));
        if !existing_uids.contains(&uid) {
            unsynced_nums.push((num, uid));
        }
    }

    if unsynced_nums.is_empty() {
        let _ = pop3_cmd(&mut reader, "QUIT");
        return Ok(FetchBatchResult {
            messages: Vec::new(),
            remaining_unsynced: 0,
        });
    }

    // Map msg_num -> byte size via LIST
    let mut size_map: HashMap<usize, u64> = HashMap::new();
    if pop3_cmd(&mut reader, "LIST").is_ok() {
        if let Ok(raw_list) = pop3_read_multiline_bytes(&mut reader) {
            let text = String::from_utf8_lossy(&raw_list);
            for line in text.lines() {
                let mut sp = line.split_whitespace();
                if let (Some(num_s), Some(sz_s)) = (sp.next(), sp.next()) {
                    if let (Ok(num), Ok(sz)) = (num_s.parse::<usize>(), sz_s.parse::<u64>()) {
                        size_map.insert(num, sz);
                    }
                }
            }
        }
    }

    let take_count = limit.clamp(1, 200);
    let total_unsynced = unsynced_nums.len();
    let remaining_unsynced = total_unsynced.saturating_sub(take_count);
    let max_full_retr_bytes: u64 = 25 * 1024 * 1024; // 25 MB safety cap

    let mut messages = Vec::new();
    for (num, uid) in unsynced_nums.into_iter().take(take_count) {
        let sz = size_map.get(&num).copied().unwrap_or(0);
        let cmd = if sz > max_full_retr_bytes {
            format!("TOP {num} 150")
        } else {
            format!("RETR {num}")
        };

        if pop3_cmd(&mut reader, &cmd).is_ok() {
            if let Ok(raw_mime) = pop3_read_multiline_bytes(&mut reader) {
                if let Ok(parsed) = parse_mime_message(&uid, &raw_mime) {
                    messages.push(parsed);
                }
            }
        }
    }

    // Explicitly QUIT without DELE -> preserves all messages on server
    let _ = pop3_cmd(&mut reader, "QUIT");
    Ok(FetchBatchResult {
        messages,
        remaining_unsynced,
    })
}

/// Deletes specific POP3 messages (by UIDL) from the server INBOX and commits with `QUIT`.
/// Used exclusively for MarhHub Chat messages that have already been saved into local `chat.db`
/// so they do not clutter the Webmail Inbox on POP3-configured accounts.
pub fn pop3_delete_uids(
    cfg: &NaverServerConfig,
    target_uidls: &[String],
) -> Result<usize, String> {
    if target_uidls.is_empty() || cfg.pop3_host.trim().is_empty() {
        return Ok(0);
    }
    let targets: HashSet<&str> = target_uidls.iter().map(|s| s.as_str()).collect();
    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);

    let stream = open_tls_stream(&cfg.pop3_host, cfg.pop3_port)?;
    let mut reader = BufReader::new(stream);
    let _greeting = pop3_read_single_line(&mut reader)?;

    pop3_cmd(&mut reader, &format!("USER {user_id}"))?;
    pop3_cmd(&mut reader, &format!("PASS {app_pw}"))?;

    let mut nums_to_delete: Vec<usize> = Vec::new();
    if pop3_cmd(&mut reader, "UIDL").is_ok() {
        if let Ok(raw_uidls) = pop3_read_multiline_bytes(&mut reader) {
            let text = String::from_utf8_lossy(&raw_uidls);
            for line in text.lines() {
                let mut sp = line.split_whitespace();
                if let (Some(num_s), Some(uid_s)) = (sp.next(), sp.next()) {
                    if targets.contains(uid_s) {
                        if let Ok(num) = num_s.parse::<usize>() {
                            nums_to_delete.push(num);
                        }
                    }
                }
            }
        }
    }

    let mut deleted = 0usize;
    for num in nums_to_delete {
        if pop3_cmd(&mut reader, &format!("DELE {num}")).is_ok() {
            deleted += 1;
        }
    }
    let _ = pop3_cmd(&mut reader, "QUIT");
    Ok(deleted)
}

// ============================================================================
// IMAP over Implicit SSL (`imap.naver.com:993`) Fallback / Option
// ============================================================================

fn imap_send_cmd(
    reader: &mut BufReader<TlsStream<TcpStream>>,
    tag: &str,
    cmd: &str,
) -> Result<Vec<String>, String> {
    let full = format!("{tag} {cmd}\r\n");
    reader
        .get_mut()
        .write_all(full.as_bytes())
        .map_err(|e| format!("IMAP write error: {e}"))?;
    reader
        .get_mut()
        .flush()
        .map_err(|e| format!("IMAP flush error: {e}"))?;

    let mut lines = Vec::new();
    loop {
        let mut line = String::new();
        let n = reader
            .read_line(&mut line)
            .map_err(|e| format!("IMAP read error: {e}"))?;
        if n == 0 {
            break;
        }
        let trimmed = line.trim_end_matches(&['\r', '\n'][..]).to_string();
        let is_tagged = trimmed.starts_with(tag);
        lines.push(trimmed.clone());
        if is_tagged {
            if !trimmed.contains(&format!("{tag} OK")) {
                return Err(format!("Naver IMAP `{tag}` rejected: {trimmed}"));
            }
            break;
        }
    }
    Ok(lines)
}

fn test_imap_inbox_count(
    host: &str,
    port: u16,
    user_id: &str,
    app_pw: &str,
) -> Result<usize, String> {
    let stream = open_tls_stream(host, port)?;
    let mut reader = BufReader::new(stream);
    let mut greeting = String::new();
    reader
        .read_line(&mut greeting)
        .map_err(|e| format!("IMAP greeting error: {e}"))?;

    let esc_u = user_id.replace('\\', "\\\\").replace('"', "\\\"");
    let esc_p = app_pw.replace('\\', "\\\\").replace('"', "\\\"");
    imap_send_cmd(&mut reader, "A01", &format!("LOGIN \"{esc_u}\" \"{esc_p}\""))?;
    let sel = imap_send_cmd(&mut reader, "A02", "SELECT INBOX")?;
    let mut exists = 0usize;
    for l in sel {
        if l.ends_with("EXISTS") {
            let parts: Vec<&str> = l.split_whitespace().collect();
            if parts.len() >= 2 {
                exists = parts[1].parse::<usize>().unwrap_or(0);
            }
        }
    }
    let _ = imap_send_cmd(&mut reader, "A03", "LOGOUT");
    Ok(exists)
}

fn extract_imap_list_mailbox_name(line: &str) -> Option<String> {
    let trimmed = line.trim();
    if trimmed.ends_with('"') {
        let end = trimmed.len() - 1;
        let start = trimmed[..end].rfind('"')?;
        let name = trimmed[start + 1..end].to_string();
        if !name.is_empty() {
            return Some(name);
        }
    } else if let Some(last) = trimmed.split_whitespace().last() {
        let name = last.trim_matches('"').to_string();
        if !name.is_empty() {
            return Some(name);
        }
    }
    None
}

fn fetch_via_imap_batch(
    cfg: &NaverServerConfig,
    limit: usize,
    existing_uids: &HashSet<String>,
) -> Result<FetchBatchResult, String> {
    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);
    let stream = open_tls_stream(&cfg.imap_host, cfg.imap_port)?;
    let mut reader = BufReader::new(stream);
    let mut greeting = String::new();
    reader.read_line(&mut greeting).map_err(|e| e.to_string())?;

    let esc_u = user_id.replace('\\', "\\\\").replace('"', "\\\"");
    let esc_p = app_pw.replace('\\', "\\\\").replace('"', "\\\"");
    imap_send_cmd(&mut reader, "A01", &format!("LOGIN \"{esc_u}\" \"{esc_p}\""))?;

    // Discover special-use folders (\Sent, \Drafts, \Archive) in 1 LIST round-trip
    let mut sent_candidates: Vec<String> = Vec::new();
    let mut draft_candidates: Vec<String> = Vec::new();
    let mut archive_candidates: Vec<String> = Vec::new();

    if let Ok(list_lines) = imap_send_cmd(&mut reader, "L01", "LIST \"\" \"*\"") {
        for line in list_lines {
            if !line.starts_with("* LIST") {
                continue;
            }
            let lower = line.to_lowercase();
            let Some(name) = extract_imap_list_mailbox_name(&line) else {
                continue;
            };
            let name_lower = name.trim().to_lowercase();
            if lower.contains("\\noselect") {
                continue;
            }
            if lower.contains("\\sent") {
                if !sent_candidates.iter().any(|s| s.eq_ignore_ascii_case(&name)) {
                    sent_candidates.push(name.clone());
                }
            }
            if lower.contains("\\drafts") {
                if !draft_candidates.iter().any(|s| s.eq_ignore_ascii_case(&name)) {
                    draft_candidates.push(name.clone());
                }
            }
            if lower.contains("\\archive")
                || name_lower == "archive"
                || name_lower == "archives"
                || name_lower == "inbox.archive"
            {
                if !archive_candidates.iter().any(|s| s.eq_ignore_ascii_case(&name)) {
                    archive_candidates.push(name);
                }
            }
        }
    }

    for fb in ["[Gmail]/Sent Mail", "Sent Messages", "Sent", "SENT", "INBOX.Sent"] {
        if !sent_candidates.iter().any(|s| s.eq_ignore_ascii_case(fb)) {
            sent_candidates.push(fb.to_string());
        }
    }
    for fb in ["[Gmail]/Drafts", "Drafts", "Draft", "DRAFTS", "INBOX.Drafts"] {
        if !draft_candidates.iter().any(|s| s.eq_ignore_ascii_case(fb)) {
            draft_candidates.push(fb.to_string());
        }
    }
    for fb in ["Archive", "Archives", "ARCHIVE", "INBOX.Archive"] {
        if !archive_candidates.iter().any(|s| s.eq_ignore_ascii_case(fb)) {
            archive_candidates.push(fb.to_string());
        }
    }

    let inbox_limit = limit.clamp(1, 200);
    let aux_limit = limit.clamp(1, 30);
    let draft_limit = limit.clamp(1, 25);

    let folder_groups: Vec<(&str, &str, Vec<String>, usize)> = vec![
        ("inbox", "", vec!["INBOX".to_string()], inbox_limit),
        ("sent", "sent:", sent_candidates, aux_limit),
        ("draft", "draft:", draft_candidates, draft_limit),
        ("archive", "archive:", archive_candidates, aux_limit),
    ];

    let mut out = Vec::new();
    let mut remaining_unsynced = 0usize;
    let mut cmd_seq = 10usize;

    for (triage_key, uid_prefix, candidates, per_limit) in folder_groups {
        let mut selected_ok = false;
        let mut exists = 0usize;

        for box_name in candidates {
            cmd_seq += 1;
            let sel_tag = format!("S{cmd_seq}");
            let esc_box = box_name.replace('\\', "\\\\").replace('"', "\\\"");
            let sel_cmd = if box_name.eq_ignore_ascii_case("INBOX") {
                "SELECT INBOX".to_string()
            } else {
                format!("SELECT \"{esc_box}\"")
            };
            if let Ok(sel_lines) = imap_send_cmd(&mut reader, &sel_tag, &sel_cmd) {
                for l in sel_lines {
                    if l.ends_with("EXISTS") {
                        let parts: Vec<&str> = l.split_whitespace().collect();
                        if parts.len() >= 2 {
                            exists = parts[1].parse::<usize>().unwrap_or(0);
                        }
                    }
                }
                selected_ok = true;
                break;
            }
        }

        if !selected_ok || exists == 0 {
            continue;
        }

        cmd_seq += 1;
        let search_tag = format!("U{cmd_seq}");
        let mut all_uids: Vec<String> = Vec::new();
        if let Ok(search_lines) = imap_send_cmd(&mut reader, &search_tag, "UID SEARCH ALL") {
            for line in search_lines {
                if let Some(rest) = line.strip_prefix("* SEARCH") {
                    for tok in rest.split_whitespace() {
                        if tok.chars().all(|c| c.is_ascii_digit()) {
                            all_uids.push(tok.to_string());
                        }
                    }
                }
            }
        }

        let mut unsynced_uids: Vec<(String, String)> = all_uids
            .into_iter()
            .rev()
            .filter_map(|raw_uid| {
                let full_uid = if uid_prefix.is_empty() {
                    raw_uid.clone()
                } else {
                    format!("{uid_prefix}{raw_uid}")
                };
                if existing_uids.contains(&full_uid) {
                    None
                } else {
                    Some((raw_uid, full_uid))
                }
            })
            .collect();

        if unsynced_uids.is_empty() {
            continue;
        }

        let total_unsynced = unsynced_uids.len();
        remaining_unsynced += total_unsynced.saturating_sub(per_limit);
        unsynced_uids.truncate(per_limit);

        for (raw_uid, full_uid) in unsynced_uids {
            cmd_seq += 1;
            let tag = format!("F{cmd_seq}");
            let cmd = format!("UID FETCH {raw_uid} (UID BODY.PEEK[])");
            let full = format!("{tag} {cmd}\r\n");
            reader
                .get_mut()
                .write_all(full.as_bytes())
                .map_err(|e| e.to_string())?;
            reader.get_mut().flush().ok();

            let mut first_line = String::new();
            reader.read_line(&mut first_line).map_err(|e| e.to_string())?;
            if first_line.starts_with(&tag) {
                continue;
            }

            let mut eff_uid = full_uid.clone();
            if let Some(u_idx) = first_line.find("UID ") {
                let parsed_uid: String = first_line[u_idx + 4..]
                    .chars()
                    .take_while(|c| c.is_ascii_digit())
                    .collect();
                if !parsed_uid.is_empty() {
                    eff_uid = if uid_prefix.is_empty() {
                        parsed_uid
                    } else {
                        format!("{uid_prefix}{parsed_uid}")
                    };
                }
            }

            let literal_len = first_line
                .trim_end()
                .rsplit_once('{')
                .and_then(|(_, r)| r.strip_suffix('}'))
                .and_then(|n| n.parse::<usize>().ok())
                .unwrap_or(0);

            if literal_len > 0 {
                let mut raw_buf = vec![0u8; literal_len];
                use std::io::Read;
                if reader.read_exact(&mut raw_buf).is_ok() {
                    if let Ok(mut parsed) = parse_mime_message(&eff_uid, &raw_buf) {
                        parsed.triage_folder = triage_key.to_string();
                        out.push(parsed);
                    }
                }
            }

            loop {
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap_or(0) == 0 {
                    break;
                }
                if line.starts_with(&tag) {
                    break;
                }
            }
        }
    }

    let _ = imap_send_cmd(&mut reader, "A99", "LOGOUT");
    Ok(FetchBatchResult {
        messages: out,
        remaining_unsynced,
    })
}

fn imap_move_uid_set(
    reader: &mut BufReader<TlsStream<TcpStream>>,
    uid_set: &str,
    dest_folder: &str,
) -> Result<(), String> {
    let esc_dest = dest_folder.replace('\\', "\\\\").replace('"', "\\\"");
    // Mark as Seen first so moved chat mails don't show unread badges in webmail
    let _ = imap_send_cmd(
        reader,
        "M01",
        &format!("UID STORE {uid_set} +FLAGS.SILENT (\\Seen)"),
    );
    // Try RFC 6851 UID MOVE first
    if imap_send_cmd(reader, "M02", &format!("UID MOVE {uid_set} \"{esc_dest}\"")).is_ok() {
        return Ok(());
    }
    // Fallback: UID COPY + STORE \Deleted + EXPUNGE
    imap_send_cmd(reader, "M03", &format!("UID COPY {uid_set} \"{esc_dest}\""))?;
    imap_send_cmd(
        reader,
        "M04",
        &format!("UID STORE {uid_set} +FLAGS.SILENT (\\Deleted)"),
    )?;
    let _ = imap_send_cmd(reader, "M05", "EXPUNGE");
    Ok(())
}

/// Phase 2: Creates the dedicated `MarhHub-Chats` IMAP folder (if missing) and moves
/// the given incoming chat UIDs out of `INBOX` into `MarhHub-Chats` so Webmail Inbox stays clean.
pub fn imap_move_inbox_uids_to_chat_folder(
    cfg: &NaverServerConfig,
    uids: &[String],
    folder_name: &str,
) -> Result<usize, String> {
    if uids.is_empty() || cfg.imap_host.trim().is_empty() {
        return Ok(0);
    }
    let clean_uids: Vec<&str> = uids
        .iter()
        .map(|u| u.trim())
        .filter(|u| !u.is_empty() && u.chars().all(|c| c.is_ascii_digit()))
        .collect();
    if clean_uids.is_empty() {
        return Ok(0);
    }

    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);
    let stream = open_tls_stream(&cfg.imap_host, cfg.imap_port)?;
    let mut reader = BufReader::new(stream);
    let mut greeting = String::new();
    reader.read_line(&mut greeting).map_err(|e| e.to_string())?;

    let esc_u = user_id.replace('\\', "\\\\").replace('"', "\\\"");
    let esc_p = app_pw.replace('\\', "\\\\").replace('"', "\\\"");
    let esc_folder = folder_name.replace('\\', "\\\\").replace('"', "\\\"");

    imap_send_cmd(&mut reader, "A01", &format!("LOGIN \"{esc_u}\" \"{esc_p}\""))?;
    let _ = imap_send_cmd(&mut reader, "A02", &format!("CREATE \"{esc_folder}\""));
    let _ = imap_send_cmd(&mut reader, "A03", &format!("SUBSCRIBE \"{esc_folder}\""));
    imap_send_cmd(&mut reader, "A04", "SELECT INBOX")?;

    let uid_set = clean_uids.join(",");
    imap_move_uid_set(&mut reader, &uid_set, folder_name)?;

    let _ = imap_send_cmd(&mut reader, "A99", "LOGOUT");
    Ok(clean_uids.len())
}

/// Phase 2: Finds an outgoing chat message in the server's `Sent` mailbox by `Message-ID`
/// and moves it into `MarhHub-Chats` so Webmail Sent stays clean.
pub fn imap_isolate_sent_chat_message(
    cfg: &NaverServerConfig,
    rfc_message_id: &str,
    folder_name: &str,
) -> Result<bool, String> {
    let clean_mid = rfc_message_id.trim();
    if clean_mid.is_empty() || cfg.imap_host.trim().is_empty() {
        return Ok(false);
    }

    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);
    let stream = open_tls_stream(&cfg.imap_host, cfg.imap_port)?;
    let mut reader = BufReader::new(stream);
    let mut greeting = String::new();
    reader.read_line(&mut greeting).map_err(|e| e.to_string())?;

    let esc_u = user_id.replace('\\', "\\\\").replace('"', "\\\"");
    let esc_p = app_pw.replace('\\', "\\\\").replace('"', "\\\"");
    let esc_folder = folder_name.replace('\\', "\\\\").replace('"', "\\\"");

    imap_send_cmd(&mut reader, "S01", &format!("LOGIN \"{esc_u}\" \"{esc_p}\""))?;
    let _ = imap_send_cmd(&mut reader, "S02", &format!("CREATE \"{esc_folder}\""));

    // Discover the server's Sent mailbox via LIST (looking for \Sent flag) + common fallbacks
    let mut sent_candidates: Vec<String> = Vec::new();
    if let Ok(list_lines) = imap_send_cmd(&mut reader, "S03", "LIST \"\" \"*\"") {
        for line in list_lines {
            let lower = line.to_lowercase();
            if lower.contains("\\sent") {
                if let Some(last_quote_end) = line.rfind('"') {
                    if let Some(prev_quote_start) = line[..last_quote_end].rfind('"') {
                        let name = line[prev_quote_start + 1..last_quote_end].to_string();
                        if !name.is_empty() && !sent_candidates.contains(&name) {
                            sent_candidates.push(name);
                        }
                    }
                }
            }
        }
    }
    for fallback in ["[Gmail]/Sent Mail", "Sent Messages", "Sent", "SENT"] {
        if !sent_candidates.iter().any(|s| s.eq_ignore_ascii_case(fallback)) {
            sent_candidates.push(fallback.to_string());
        }
    }

    let esc_mid = clean_mid.replace('\\', "\\\\").replace('"', "\\\"");
    let mut moved = false;

    for sent_box in sent_candidates {
        let esc_box = sent_box.replace('\\', "\\\\").replace('"', "\\\"");
        if imap_send_cmd(&mut reader, "S04", &format!("SELECT \"{esc_box}\"")).is_err() {
            continue;
        }
        if let Ok(search_lines) = imap_send_cmd(
            &mut reader,
            "S05",
            &format!("UID SEARCH HEADER Message-ID \"{esc_mid}\""),
        ) {
            let mut matched_uids: Vec<String> = Vec::new();
            for line in search_lines {
                if let Some(rest) = line.strip_prefix("* SEARCH") {
                    for tok in rest.split_whitespace() {
                        if tok.chars().all(|c| c.is_ascii_digit()) {
                            matched_uids.push(tok.to_string());
                        }
                    }
                }
            }
            if !matched_uids.is_empty() {
                let uid_set = matched_uids.join(",");
                if imap_move_uid_set(&mut reader, &uid_set, folder_name).is_ok() {
                    moved = true;
                    break;
                }
            }
        }
    }

    let _ = imap_send_cmd(&mut reader, "S99", "LOGOUT");
    Ok(moved)
}

/// Deletes specific messages (by RFC `Message-ID`) from the IMAP `MarhHub-Chats` folder
/// during Phase 3 Retention Cleanup. Only messages already confirmed eligible (not pinned / not linked)
/// are passed here.
pub fn imap_delete_chat_folder_messages_by_ids(
    cfg: &NaverServerConfig,
    folder_name: &str,
    rfc_message_ids: &[String],
) -> Result<usize, String> {
    if cfg.imap_host.trim().is_empty() || rfc_message_ids.is_empty() {
        return Ok(0);
    }
    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);
    let target_folder = if folder_name.trim().is_empty() {
        "MarhHub-Chats"
    } else {
        folder_name.trim()
    };

    let stream = open_tls_stream(&cfg.imap_host, cfg.imap_port)?;
    let mut reader = BufReader::new(stream);
    let mut greeting = String::new();
    reader.read_line(&mut greeting).map_err(|e| e.to_string())?;

    imap_send_cmd(&mut reader, "D1", &format!("LOGIN \"{user_id}\" \"{app_pw}\""))?;
    if imap_send_cmd(&mut reader, "D2", &format!("SELECT \"{target_folder}\"")).is_err() {
        let _ = imap_send_cmd(&mut reader, "D99", "LOGOUT");
        return Ok(0);
    }

    let mut matched_uids: Vec<String> = Vec::new();
    for (i, mid) in rfc_message_ids.iter().take(200).enumerate() {
        let clean = mid.trim().replace('"', "");
        if clean.is_empty() {
            continue;
        }
        let tag = format!("DS{i}");
        if let Ok(lines) =
            imap_send_cmd(&mut reader, &tag, &format!("UID SEARCH HEADER Message-ID \"{clean}\""))
        {
            for line in lines {
                if let Some(rest) = line.strip_prefix("* SEARCH") {
                    for tok in rest.split_whitespace() {
                        if tok.chars().all(|c| c.is_ascii_digit()) {
                            matched_uids.push(tok.to_string());
                        }
                    }
                }
            }
        }
    }

    let count = matched_uids.len();
    if !matched_uids.is_empty() {
        let uid_set = matched_uids.join(",");
        let _ = imap_send_cmd(
            &mut reader,
            "D3",
            &format!("UID STORE {uid_set} +FLAGS.SILENT (\\Deleted)"),
        );
        let _ = imap_send_cmd(&mut reader, "D4", "EXPUNGE");
    }
    let _ = imap_send_cmd(&mut reader, "D99", "LOGOUT");
    Ok(count)
}

fn discover_imap_drafts_folder(
    reader: &mut BufReader<TlsStream<TcpStream>>,
) -> Result<String, String> {
    let mut candidates: Vec<String> = Vec::new();
    if let Ok(list_lines) = imap_send_cmd(reader, "DR0", "LIST \"\" \"*\"") {
        for line in list_lines {
            let lower = line.to_lowercase();
            if lower.contains("\\drafts") {
                if let Some(last_quote_end) = line.rfind('"') {
                    if let Some(prev_quote_start) = line[..last_quote_end].rfind('"') {
                        let name = line[prev_quote_start + 1..last_quote_end].to_string();
                        if !name.is_empty() && !candidates.contains(&name) {
                            candidates.push(name);
                        }
                    }
                }
            }
        }
    }
    for fallback in ["[Gmail]/Drafts", "Drafts", "Draft", "DRAFTS", "INBOX.Drafts"] {
        if !candidates.iter().any(|s| s.eq_ignore_ascii_case(fallback)) {
            candidates.push(fallback.to_string());
        }
    }
    for (idx, box_name) in candidates.iter().enumerate() {
        let esc = box_name.replace('\\', "\\\\").replace('"', "\\\"");
        let tag = format!("DRL{idx}");
        if imap_send_cmd(reader, &tag, &format!("SELECT \"{esc}\"")).is_ok() {
            return Ok(box_name.clone());
        }
    }
    Err("Could not locate a Drafts mailbox on the IMAP server.".to_string())
}

fn build_draft_rfc5322_bytes(
    draft_id: &str,
    from_email: &str,
    to_list: &[String],
    cc_list: &[String],
    subject: &str,
    body_text: &str,
    body_html: Option<&str>,
) -> Vec<u8> {
    let encoded_subject = if subject.trim().is_empty() {
        String::new()
    } else {
        format!("=?UTF-8?B?{}?=", B64.encode(subject.as_bytes()))
    };
    let to_header = if to_list.is_empty() {
        String::new()
    } else {
        format!("To: {}\r\n", to_list.join(", "))
    };
    let cc_header = if cc_list.is_empty() {
        String::new()
    } else {
        format!("Cc: {}\r\n", cc_list.join(", "))
    };
    let date_header = chrono::Local::now().to_rfc2822();
    let clean_draft_id: String = draft_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.')
        .collect();
    let msg_id = format!("<{clean_draft_id}@marhhub.local>");

    let wrap_b64 = |bytes: &[u8]| -> String {
        let encoded = B64.encode(bytes);
        let mut wrapped = String::with_capacity(encoded.len() + encoded.len() / 38 + 4);
        for chunk in encoded.as_bytes().chunks(76) {
            wrapped.push_str(std::str::from_utf8(chunk).unwrap_or(""));
            wrapped.push_str("\r\n");
        }
        wrapped
    };

    let wrapped_text = wrap_b64(body_text.as_bytes());
    let html_trimmed = body_html.map(|h| h.trim()).filter(|h| !h.is_empty());

    let raw = if let Some(html) = html_trimmed {
        let boundary = format!(
            "----=_MarhHub_Draft_{}",
            chrono::Utc::now().timestamp_millis()
        );
        let wrapped_html = wrap_b64(html.as_bytes());
        format!(
            "From: <{from_email}>\r\n{to_header}{cc_header}Subject: {encoded_subject}\r\nDate: {date_header}\r\nMessage-ID: {msg_id}\r\nX-MarhHub-Draft-Id: {clean_draft_id}\r\nMIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary=\"{boundary}\"\r\n\r\n--{boundary}\r\nContent-Type: text/plain; charset=\"UTF-8\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{wrapped_text}--{boundary}\r\nContent-Type: text/html; charset=\"UTF-8\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{wrapped_html}--{boundary}--\r\n"
        )
    } else {
        format!(
            "From: <{from_email}>\r\n{to_header}{cc_header}Subject: {encoded_subject}\r\nDate: {date_header}\r\nMessage-ID: {msg_id}\r\nX-MarhHub-Draft-Id: {clean_draft_id}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=\"UTF-8\"\r\nContent-Transfer-Encoding: base64\r\n\r\n{wrapped_text}"
        )
    };
    raw.into_bytes()
}

fn delete_draft_by_id_in_selected_box(
    reader: &mut BufReader<TlsStream<TcpStream>>,
    draft_id: &str,
) -> usize {
    let clean_id: String = draft_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.')
        .collect();
    if clean_id.is_empty() {
        return 0;
    }
    let target_mid = format!("<{clean_id}@marhhub.local>");
    let mut matched_uids: Vec<String> = Vec::new();
    if let Ok(lines) = imap_send_cmd(
        reader,
        "DRSCH",
        &format!("UID SEARCH HEADER Message-ID \"{target_mid}\""),
    ) {
        for line in lines {
            if let Some(rest) = line.strip_prefix("* SEARCH") {
                for tok in rest.split_whitespace() {
                    if tok.chars().all(|c| c.is_ascii_digit()) {
                        matched_uids.push(tok.to_string());
                    }
                }
            }
        }
    }
    let count = matched_uids.len();
    if !matched_uids.is_empty() {
        let uid_set = matched_uids.join(",");
        let _ = imap_send_cmd(
            reader,
            "DRDEL",
            &format!("UID STORE {uid_set} +FLAGS.SILENT (\\Deleted)"),
        );
        let _ = imap_send_cmd(reader, "DREXP", "EXPUNGE");
    }
    count
}

/// Uploads (or replaces) a draft message inside the sender account's remote IMAP Drafts folder
/// using RFC 3501 `APPEND` with `(\Draft \Seen)` flags. Returns the remote Drafts mailbox name.
pub fn imap_save_draft_message(
    cfg: &NaverServerConfig,
    draft_id: &str,
    from_email: &str,
    to_list: &[String],
    cc_list: &[String],
    subject: &str,
    body_text: &str,
    body_html: Option<&str>,
) -> Result<String, String> {
    if cfg.imap_host.trim().is_empty() {
        return Err("IMAP host is not configured for this account.".to_string());
    }
    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);
    if user_id.is_empty() || app_pw.is_empty() {
        return Err("Missing IMAP credentials.".to_string());
    }

    let stream = open_tls_stream(&cfg.imap_host, cfg.imap_port)?;
    let mut reader = BufReader::new(stream);
    let mut greeting = String::new();
    reader.read_line(&mut greeting).map_err(|e| e.to_string())?;

    let esc_u = user_id.replace('\\', "\\\\").replace('"', "\\\"");
    let esc_p = app_pw.replace('\\', "\\\\").replace('"', "\\\"");
    imap_send_cmd(&mut reader, "DA1", &format!("LOGIN \"{esc_u}\" \"{esc_p}\""))?;

    let drafts_box = discover_imap_drafts_folder(&mut reader)?;

    // Remove previous revision of this draft (if any) so Drafts folder doesn't accumulate duplicates
    let _ = delete_draft_by_id_in_selected_box(&mut reader, draft_id);

    let mime_bytes = build_draft_rfc5322_bytes(
        draft_id,
        from_email,
        to_list,
        cc_list,
        subject,
        body_text,
        body_html,
    );

    let esc_box = drafts_box.replace('\\', "\\\\").replace('"', "\\\"");
    let append_cmd = format!(
        "DA2 APPEND \"{esc_box}\" (\\Draft \\Seen) {{{}}}\r\n",
        mime_bytes.len()
    );
    reader
        .get_mut()
        .write_all(append_cmd.as_bytes())
        .map_err(|e| format!("IMAP APPEND write error: {e}"))?;
    reader.get_mut().flush().ok();

    // Wait for server literal continuation ('+')
    let mut cont_line = String::new();
    let n = reader
        .read_line(&mut cont_line)
        .map_err(|e| format!("IMAP APPEND continuation read error: {e}"))?;
    if n == 0 || !cont_line.starts_with('+') {
        let _ = imap_send_cmd(&mut reader, "DA9", "LOGOUT");
        return Err(format!(
            "IMAP server rejected APPEND literal: {}",
            cont_line.trim()
        ));
    }

    // Send literal MIME payload + CRLF
    reader
        .get_mut()
        .write_all(&mime_bytes)
        .map_err(|e| format!("IMAP APPEND payload write error: {e}"))?;
    reader
        .get_mut()
        .write_all(b"\r\n")
        .map_err(|e| format!("IMAP APPEND CRLF write error: {e}"))?;
    reader.get_mut().flush().ok();

    // Read tagged response for DA2
    let mut ok = false;
    let mut last_line = String::new();
    loop {
        let mut line = String::new();
        let bytes_read = reader
            .read_line(&mut line)
            .map_err(|e| format!("IMAP APPEND response read error: {e}"))?;
        if bytes_read == 0 {
            break;
        }
        let trimmed = line.trim_end_matches(&['\r', '\n'][..]).to_string();
        if trimmed.starts_with("DA2 OK") {
            ok = true;
            break;
        }
        if trimmed.starts_with("DA2 NO") || trimmed.starts_with("DA2 BAD") {
            last_line = trimmed;
            break;
        }
        last_line = trimmed;
    }

    let _ = imap_send_cmd(&mut reader, "DA9", "LOGOUT");
    if ok {
        Ok(drafts_box)
    } else {
        Err(format!("IMAP APPEND failed: {last_line}"))
    }
}

/// Removes a previously synced MarhHub draft from the sender account's remote IMAP Drafts folder.
pub fn imap_delete_draft_message(
    cfg: &NaverServerConfig,
    draft_id: &str,
) -> Result<usize, String> {
    if cfg.imap_host.trim().is_empty() || draft_id.trim().is_empty() {
        return Ok(0);
    }
    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);
    if user_id.is_empty() || app_pw.is_empty() {
        return Ok(0);
    }

    let stream = open_tls_stream(&cfg.imap_host, cfg.imap_port)?;
    let mut reader = BufReader::new(stream);
    let mut greeting = String::new();
    reader.read_line(&mut greeting).map_err(|e| e.to_string())?;

    let esc_u = user_id.replace('\\', "\\\\").replace('"', "\\\"");
    let esc_p = app_pw.replace('\\', "\\\\").replace('"', "\\\"");
    imap_send_cmd(&mut reader, "DD1", &format!("LOGIN \"{esc_u}\" \"{esc_p}\""))?;

    let count = if discover_imap_drafts_folder(&mut reader).is_ok() {
        delete_draft_by_id_in_selected_box(&mut reader, draft_id)
    } else {
        0
    };

    let _ = imap_send_cmd(&mut reader, "DD9", "LOGOUT");
    Ok(count)
}

/// Phase 2: Holds a single RFC 2177 `IMAP IDLE` session on `INBOX` for up to `max_wait_secs`
/// (typically 25 minutes). Returns `Ok(true)` immediately when new mail (`EXISTS` / `RECENT`)
/// arrives, or `Ok(false)` when `cancel_flag` is triggered or `max_wait_secs` elapses cleanly.
pub fn imap_idle_wait_once(
    cfg: &NaverServerConfig,
    max_wait_secs: u64,
    cancel_flag: &AtomicBool,
) -> Result<bool, String> {
    if cfg.imap_host.trim().is_empty() {
        return Err("IMAP host is not configured.".to_string());
    }
    let user_id = normalize_naver_id(&cfg.login_id);
    let app_pw = clean_app_password(&cfg.app_password);
    let stream = open_tls_stream(&cfg.imap_host, cfg.imap_port)?;
    let _ = stream.get_ref().set_read_timeout(Some(Duration::from_secs(2)));
    let mut reader = BufReader::new(stream);

    let mut greeting = String::new();
    reader.read_line(&mut greeting).map_err(|e| e.to_string())?;

    let esc_u = user_id.replace('\\', "\\\\").replace('"', "\\\"");
    let esc_p = app_pw.replace('\\', "\\\\").replace('"', "\\\"");
    imap_send_cmd(&mut reader, "I01", &format!("LOGIN \"{esc_u}\" \"{esc_p}\""))?;
    imap_send_cmd(&mut reader, "I02", "SELECT INBOX")?;

    // Enter IDLE mode
    reader
        .get_mut()
        .write_all(b"I03 IDLE\r\n")
        .map_err(|e| format!("IMAP IDLE write failed: {e}"))?;
    reader.get_mut().flush().ok();

    let started = Instant::now();
    let max_dur = Duration::from_secs(max_wait_secs.clamp(30, 1600));
    let mut got_new_mail = false;

    while started.elapsed() < max_dur {
        if cancel_flag.load(Ordering::Relaxed) {
            break;
        }
        let mut line = String::new();
        match reader.read_line(&mut line) {
            Ok(0) => {
                return Err("IMAP IDLE connection closed by server.".to_string());
            }
            Ok(_) => {
                let upper = line.trim().to_ascii_uppercase();
                if upper.starts_with('*')
                    && (upper.contains(" EXISTS") || upper.contains(" RECENT"))
                {
                    got_new_mail = true;
                    break;
                }
                if upper.starts_with("I03 BAD") || upper.starts_with("I03 NO") {
                    return Err(format!("Server rejected IDLE: {}", line.trim()));
                }
            }
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                ) =>
            {
                // Normal 2s poll tick to check cancel_flag
                continue;
            }
            Err(e) => {
                return Err(format!("IMAP IDLE read error: {e}"));
            }
        }
    }

    // Exit IDLE gracefully
    let _ = reader.get_mut().write_all(b"DONE\r\n");
    let _ = reader.get_mut().flush();
    for _ in 0..8 {
        let mut done_line = String::new();
        match reader.read_line(&mut done_line) {
            Ok(0) | Err(_) => break,
            Ok(_) => {
                if done_line.starts_with("I03 ") {
                    break;
                }
            }
        }
    }
    let _ = imap_send_cmd(&mut reader, "I99", "LOGOUT");
    Ok(got_new_mail)
}

// ============================================================================
// RFC-5322 / RFC-2047 (UTF-8 & EUC-KR) + Multipart Attachment Extractor
// ============================================================================

fn parse_mime_message(uid: &str, raw_bytes: &[u8]) -> Result<ParsedNaverMessage, String> {
    let parsed = parse_mail(raw_bytes).map_err(|e| format!("MIME parse error: {e}"))?;

    let subject_raw = parsed
        .headers
        .get_first_value("Subject")
        .unwrap_or_else(|| "(No Subject)".to_string());
    let subject = decode_rfc2047_lenient(&subject_raw);
    let from_raw = decode_rfc2047_lenient(
        &parsed
            .headers
            .get_first_value("From")
            .unwrap_or_else(|| "Unknown Sender".to_string()),
    );
    let (sender_name, sender_address) = split_sender(&from_raw);
    let to_recipients = parsed
        .headers
        .get_first_value("To")
        .map(|s| decode_rfc2047_lenient(&s).trim().to_string())
        .unwrap_or_default();
    let cc_recipients = parsed
        .headers
        .get_first_value("Cc")
        .map(|s| decode_rfc2047_lenient(&s).trim().to_string())
        .unwrap_or_default();

    let date_raw = parsed.headers.get_first_value("Date").unwrap_or_default();
    let received_at = mailparse::dateparse(&date_raw)
        .ok()
        .and_then(|ts| chrono::DateTime::from_timestamp(ts, 0))
        .map(|dt| dt.with_timezone(&chrono::FixedOffset::east_opt(9 * 3600).unwrap()).to_rfc3339())
        .unwrap_or_else(|| chrono::Local::now().to_rfc3339());

    let mut plain_parts = Vec::new();
    let mut html_parts = Vec::new();
    let mut attachments = Vec::new();
    let mut cid_images: HashMap<String, String> = HashMap::new();

    collect_mime_parts(
        &parsed,
        &mut plain_parts,
        &mut html_parts,
        &mut attachments,
        &mut cid_images,
    );

    let raw_html = html_parts.join("\n");
    let body_html = if !raw_html.trim().is_empty() {
        let with_cids = resolve_cid_images(&raw_html, &cid_images);
        sanitize_email_html(&with_cids)
    } else {
        String::new()
    };

    let body_text = if !plain_parts.is_empty() {
        collapse_blank_lines(&plain_parts.join("\n\n"))
    } else if !body_html.is_empty() {
        let rendered = html2text::from_read(body_html.as_bytes(), 96);
        collapse_blank_lines(&rendered)
    } else {
        "(No text body)".to_string()
    };

    let snippet: String = body_text
        .lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(160)
        .collect();

    let message_id = parsed
        .headers
        .get_first_value("Message-ID")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let in_reply_to = parsed
        .headers
        .get_first_value("In-Reply-To")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let references = parsed
        .headers
        .get_first_value("References")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let marhhub_chat = parsed
        .headers
        .get_first_value("X-MarhHub-Chat")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let marhhub_room_id = parsed
        .headers
        .get_first_value("X-MarhHub-Room-ID")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let has_list_unsubscribe = parsed
        .headers
        .get_first_value("List-Unsubscribe")
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false)
        || parsed
            .headers
            .get_first_value("List-Unsubscribe-Post")
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false);

    let is_auto_submitted = parsed
        .headers
        .get_first_value("Auto-Submitted")
        .map(|s| {
            let v = s.trim().to_ascii_lowercase();
            !v.is_empty() && v != "no"
        })
        .unwrap_or(false)
        || parsed
            .headers
            .get_first_value("Precedence")
            .map(|s| {
                let v = s.trim().to_ascii_lowercase();
                v == "bulk" || v == "list" || v == "junk"
            })
            .unwrap_or(false)
        || parsed
            .headers
            .get_first_value("X-Auto-Response-Suppress")
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false);

    Ok(ParsedNaverMessage {
        uid: uid.to_string(),
        triage_folder: "inbox".to_string(),
        subject: if subject.trim().is_empty() {
            "(No Subject)".to_string()
        } else {
            subject.trim().to_string()
        },
        sender_name,
        sender_address,
        received_at,
        snippet,
        body_text,
        body_html,
        attachments,
        message_id,
        in_reply_to,
        references,
        marhhub_chat,
        marhhub_room_id,
        has_list_unsubscribe,
        is_auto_submitted,
        to_recipients,
        cc_recipients,
    })
}

fn collect_mime_parts(
    part: &ParsedMail<'_>,
    plain_out: &mut Vec<String>,
    html_out: &mut Vec<String>,
    att_out: &mut Vec<ParsedNaverAttachment>,
    cid_out: &mut HashMap<String, String>,
) {
    if !part.subparts.is_empty() {
        for sp in &part.subparts {
            collect_mime_parts(sp, plain_out, html_out, att_out, cid_out);
        }
        return;
    }

    let ctype = part.ctype.mimetype.to_lowercase();
    let disp = part.get_content_disposition();
    let disp_filename = disp
        .params
        .get("filename")
        .cloned()
        .or_else(|| part.ctype.params.get("name").cloned());

    // Capture inline `cid:` images (up to 3MB each) for Rich HTML rendering
    if let Some(raw_cid) = part.headers.get_first_value("Content-ID") {
        let cid = raw_cid.trim().trim_matches(|c| c == '<' || c == '>').to_string();
        if !cid.is_empty() && ctype.starts_with("image/") {
            if let Ok(bytes) = part.get_body_raw() {
                if !bytes.is_empty() && bytes.len() <= 3 * 1024 * 1024 {
                    let data_uri = format!("data:{ctype};base64,{}", B64.encode(&bytes));
                    cid_out.insert(cid, data_uri);
                }
            }
            if disp.disposition != DispositionType::Attachment {
                return;
            }
        }
    }

    // Skip cryptographic signature metadata parts (e.g. smime.p7s, PGP signature.asc)
    let is_signature_meta = ctype == "application/pkcs7-signature"
        || ctype == "application/x-pkcs7-signature"
        || ctype == "application/pgp-signature"
        || disp_filename
            .as_deref()
            .map(|f| {
                let lower = f.trim().to_ascii_lowercase();
                lower == "smime.p7s" || lower.ends_with(".p7s")
            })
            .unwrap_or(false);
    if is_signature_meta {
        return;
    }

    let is_attachment = disp.disposition == DispositionType::Attachment
        || (disp_filename.is_some()
            && !ctype.starts_with("text/plain")
            && !ctype.starts_with("text/html"));

    if is_attachment {
        if let Ok(bytes) = part.get_body_raw() {
            if !bytes.is_empty() {
                let fname = disp_filename
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "attachment.bin".to_string());
                att_out.push(ParsedNaverAttachment {
                    file_name: fname,
                    mime_type: ctype,
                    bytes,
                });
            }
        }
        return;
    }

    if ctype == "text/plain" {
        if let Ok(txt) = part.get_body() {
            if !txt.trim().is_empty() {
                plain_out.push(txt);
            }
        }
    } else if ctype == "text/html" {
        if let Ok(html) = part.get_body() {
            if !html.trim().is_empty() {
                html_out.push(html);
            }
        }
    }
}

fn resolve_cid_images(html: &str, cid_map: &HashMap<String, String>) -> String {
    if cid_map.is_empty() {
        return html.to_string();
    }
    let mut result = html.to_string();
    for (cid, data_uri) in cid_map {
        let needle_lower = format!("cid:{cid}");
        result = result.replace(&needle_lower, data_uri);
        let needle_upper = format!("CID:{cid}");
        result = result.replace(&needle_upper, data_uri);
    }
    result
}

/// Native Rust HTML5 sanitizer (`ammonia`) tailored for business HTML emails:
/// - Strips `<script>`, `<iframe>`, `<object>`, event handlers, and all `<!-- ... -->` / Outlook MSO conditional comments
/// - Preserves safe email table layout, styling, links, and resolved `data:` (`cid:`) inline images
pub fn sanitize_email_html(raw_html: &str) -> String {
    let mut builder = ammonia::Builder::default();
    builder
        .add_clean_content_tags(["title", "noscript", "template"])
        .add_tags(["center", "font"])
        .add_generic_attributes([
            "style",
            "class",
            "align",
            "valign",
            "width",
            "height",
            "bgcolor",
            "color",
            "border",
            "cellpadding",
            "cellspacing",
            "colspan",
            "rowspan",
            "dir",
        ])
        .add_url_schemes(["http", "https", "mailto", "data"])
        .link_rel(Some("noopener noreferrer"))
        .strip_comments(true);

    builder.clean(raw_html).to_string()
}

fn collapse_blank_lines(input: &str) -> String {
    let mut out = Vec::new();
    let mut blank_run = 0usize;
    for line in input.lines() {
        let trimmed_end = line.trim_end();
        if trimmed_end.trim().is_empty() {
            blank_run += 1;
            if blank_run <= 1 {
                out.push("");
            }
        } else {
            blank_run = 0;
            out.push(trimmed_end);
        }
    }
    out.join("\n").trim().to_string()
}

/// Strips legacy HTML/MSO comments and collapses excess blank lines from plain text.
pub fn clean_legacy_plain_text(input: &str) -> String {
    let mut cleaned = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(start) = rest.find("<!--") {
        cleaned.push_str(&rest[..start]);
        let after_start = &rest[start + 4..];
        if let Some(end) = after_start.find("-->") {
            rest = &after_start[end + 3..];
        } else {
            rest = "";
            break;
        }
    }
    cleaned.push_str(rest);
    collapse_blank_lines(&cleaned)
}

fn parse_single_rfc2047_word(s: &str) -> Option<(String, usize)> {
    let bytes = s.as_bytes();
    if bytes.len() < 8 || &bytes[..2] != b"=?" {
        return None;
    }
    // Find first '?' after '=?'
    let mut q1 = 2usize;
    while q1 < bytes.len() && bytes[q1] != b'?' {
        let b = bytes[q1];
        if !(b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'*')) {
            return None;
        }
        q1 += 1;
    }
    if q1 == 2 || q1 - 2 > 40 || q1 + 3 >= bytes.len() {
        return None;
    }
    let charset = &s[2..q1];
    let enc_byte = bytes[q1 + 1];
    if !matches!(enc_byte, b'B' | b'b' | b'Q' | b'q') || bytes[q1 + 2] != b'?' {
        return None;
    }
    let enc = (enc_byte as char).to_ascii_uppercase();
    let payload_start = q1 + 3;

    // Scan for closing '?' followed by optional spaces/tabs and '='
    let mut p = payload_start;
    while p < bytes.len() {
        if bytes[p] == b'?' {
            let mut eq_pos = p + 1;
            while eq_pos < bytes.len() && matches!(bytes[eq_pos], b' ' | b'\t') {
                eq_pos += 1;
            }
            if eq_pos < bytes.len() && bytes[eq_pos] == b'=' {
                let raw_payload = &s[payload_start..p];
                let clean_payload: String = if enc == 'B' {
                    raw_payload
                        .chars()
                        .filter(|c| !c.is_ascii_whitespace())
                        .collect()
                } else {
                    raw_payload
                        .chars()
                        .filter(|c| !matches!(c, '\r' | '\n'))
                        .collect()
                };
                if clean_payload.is_empty() {
                    return None;
                }
                return Some((format!("=?{charset}?{enc}?{clean_payload}?="), eq_pos + 1));
            }
        }
        p += 1;
    }
    None
}

/// Lenient RFC 2047 MIME encoded-word decoder that repairs malformed headers
/// left undecoded by strict parsers (e.g., missing whitespace before `=?`,
/// broken closing `? =` delimiters with injected spaces, or wrapped base64).
pub fn decode_rfc2047_lenient(input: &str) -> String {
    if !input.contains("=?") {
        return input.to_string();
    }

    let mut out = String::with_capacity(input.len());
    let mut pos = 0usize;

    while pos < input.len() {
        let rest = &input[pos..];
        let Some(rel) = rest.find("=?") else {
            out.push_str(rest);
            break;
        };

        out.push_str(&rest[..rel]);
        let run_start = pos + rel;
        let mut cur = run_start;
        let mut tokens: Vec<String> = Vec::new();

        if let Some((first_norm, first_len)) = parse_single_rfc2047_word(&input[cur..]) {
            tokens.push(first_norm);
            cur += first_len;

            loop {
                let mut ws_end = cur;
                let bytes = input.as_bytes();
                while ws_end < bytes.len()
                    && matches!(bytes[ws_end], b' ' | b'\t' | b'\r' | b'\n')
                {
                    ws_end += 1;
                }
                if ws_end < input.len() && input[ws_end..].starts_with("=?") {
                    if let Some((next_norm, next_len)) =
                        parse_single_rfc2047_word(&input[ws_end..])
                    {
                        tokens.push(next_norm);
                        cur = ws_end + next_len;
                        continue;
                    }
                }
                break;
            }

            let joined = tokens.join(" ");
            let synthetic = format!("X: {joined}\r\n");
            match mailparse::parse_header(synthetic.as_bytes()) {
                Ok((hdr, _)) => {
                    let decoded = hdr.get_value();
                    if !decoded.is_empty() && decoded != joined {
                        out.push_str(&decoded);
                    } else {
                        out.push_str(&input[run_start..cur]);
                    }
                }
                Err(_) => {
                    out.push_str(&input[run_start..cur]);
                }
            }
            pos = cur;
        } else {
            out.push_str("=?");
            pos = run_start + 2;
        }
    }

    out
}

fn split_sender(raw: &str) -> (String, String) {
    let trimmed = raw.trim();
    if let Some((left, right)) = trimmed.rsplit_once('<') {
        let email = right.trim_end_matches('>').trim().to_string();
        let name = left.trim().trim_matches('"').trim().to_string();
        if name.is_empty() {
            (email.clone(), email)
        } else {
            (name, email)
        }
    } else {
        (trimmed.to_string(), trimmed.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_outlook_mso_comments_and_renders_clean_html_and_text() {
        let sample = r#"
        <html><head><title>Hidden HTML Head Title</title></head><body>
        <!-- 아웃룩용 max-width 핵 -->
        <!--[if (gte mso 9)|(IE)]><table border="0"><tr><td width="595"><![endif]-->
        <!-- Header -->
        <table><tr><td style="padding:12px"><h2>2단계 인증을 위한 애플리케이션 비밀번호가 생성되었습니다.</h2></td></tr></table>
        <!-- //Header -->
        <p>안녕하세요 회원님.</p>
        <!-- footer -->Copyright NAVER Corp.<!-- //footer -->
        <!--[if mso]></td></tr></table><![endif]-->
        </body></html>
        "#;
        let sanitized = sanitize_email_html(sample);
        assert!(!sanitized.contains("<!--"));
        assert!(!sanitized.contains("[if"));
        assert!(!sanitized.contains("Hidden HTML Head Title"));
        assert!(sanitized.contains("<table"));
        assert!(sanitized.contains("애플리케이션 비밀번호가 생성되었습니다"));

        let text = collapse_blank_lines(&html2text::from_read(sanitized.as_bytes(), 96));
        assert!(!text.contains("<!--"));
        assert!(!text.contains("[if"));
        assert!(text.contains("애플리케이션 비밀번호가 생성되었습니다"));
    }

    #[test]
    fn decodes_malformed_rfc2047_subjects_leniently() {
        // Case 1: Missing whitespace before =?iso-2022-jp?...
        let case1 = "11=?iso-2022-jp?B?GyRCN24hJhsoQjEyGyRCN24kTjJxMHclaSVzJS8kSyREGyhC?= きまして";
        let decoded1 = decode_rfc2047_lenient(case1);
        assert!(!decoded1.contains("=?"));
        assert!(decoded1.starts_with("11月"));
        assert!(decoded1.contains("12月"));
        assert!(decoded1.ends_with("きまして"));

        // Case 2: Space injected inside closing '? =' delimiter with shift_jis
        let case2 = "=?shift_jis?B?aUNsb3VkKyCOn4nxkL+LgYLJgsKCooLEgsyCqJJtgueCuQ==? =";
        let decoded2 = decode_rfc2047_lenient(case2);
        assert!(!decoded2.contains("=?"));
        assert!(decoded2.starts_with("iCloud+"));

        // Case 3: Plain text without encoded-words stays untouched
        let plain = "Normal Subject (한국어 / 日本語)";
        assert_eq!(decode_rfc2047_lenient(plain), plain);
    }
}
