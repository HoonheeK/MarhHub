use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;
use std::sync::Arc;
use std::time::Instant;

/// Optional real-time progress logger callback: (level, message)
/// level is one of: "info", "step", "success", "warn", "error".
pub type ProgressCallback = Arc<dyn Fn(&str, &str) + Send + Sync>;

fn emit_progress(cb: &Option<ProgressCallback>, level: &str, msg: impl AsRef<str>) {
    if let Some(f) = cb {
        f(level, msg.as_ref());
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookLocalAccount {
    pub display_name: String,
    pub smtp_address: String,
    pub account_type: String,
    pub store_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookLocalTestOutput {
    pub ok: bool,
    pub display_name: String,
    pub smtp_address: String,
    pub inbox_count: usize,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookLocalAttachment {
    pub file_name: String,
    pub size_bytes: u64,
    pub local_path: String,
}

fn default_inbox_folder() -> String {
    "inbox".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookLocalMessage {
    pub entry_id: String,
    #[serde(default = "default_inbox_folder")]
    pub triage_folder: String,
    pub subject: String,
    pub sender_name: String,
    pub sender_address: String,
    pub to_recipients: String,
    pub cc_recipients: String,
    pub received_at: String,
    pub is_unread: bool,
    pub body_text: String,
    pub body_html: String,
    #[serde(default)]
    pub attachments: Vec<OutlookLocalAttachment>,
    #[serde(default)]
    pub rfc_message_id: String,
    #[serde(default)]
    pub in_reply_to: String,
    #[serde(default)]
    pub references: String,
    #[serde(default)]
    pub conversation_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookRepairInput {
    pub message_id: String,
    pub entry_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookRepairResult {
    pub message_id: String,
    pub body_html: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookLocalSyncBatch {
    pub messages: Vec<OutlookLocalMessage>,
    pub remaining_unsynced: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookLocalDraftSaved {
    pub entry_id: String,
    pub folder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookMoveItemInput {
    pub message_id: String,
    pub account_email: String,
    pub entry_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookMoveItemResult {
    pub message_id: String,
    pub new_entry_id: String,
}

// ============================================================================
// Non-Windows stubs
// ============================================================================

#[cfg(not(target_os = "windows"))]
pub fn detect_accounts() -> Result<Vec<OutlookLocalAccount>, String> {
    Err("Outlook Local (Classic COM) is only supported on Windows.".to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn test_connection(_email: &str) -> Result<OutlookLocalTestOutput, String> {
    Err("Outlook Local (Classic COM) is only supported on Windows.".to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn fetch_unsynced_messages(
    _email: &str,
    _limit: usize,
    _existing_ids: &HashSet<String>,
    _cache_base: &Path,
) -> Result<OutlookLocalSyncBatch, String> {
    Err("Outlook Local (Classic COM) is only supported on Windows.".to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn fetch_unsynced_messages_with_progress(
    _email: &str,
    _limit: usize,
    _existing_ids: &HashSet<String>,
    _cache_base: &Path,
    _progress: Option<ProgressCallback>,
) -> Result<OutlookLocalSyncBatch, String> {
    Err("Outlook Local (Classic COM) is only supported on Windows.".to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn send_mail(
    _from_email: &str,
    _to: &[String],
    _cc: &[String],
    _subject: &str,
    _body_text: &str,
    _body_html: Option<&str>,
    _attachment_paths: &[String],
) -> Result<(), String> {
    Err("Outlook Local (Classic COM) is only supported on Windows.".to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn save_draft(
    _from_email: &str,
    _existing_entry_id: Option<&str>,
    _to: &[String],
    _cc: &[String],
    _subject: &str,
    _body_text: &str,
    _body_html: Option<&str>,
) -> Result<OutlookLocalDraftSaved, String> {
    Err("Outlook Local (Classic COM) is only supported on Windows.".to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn delete_draft(_entry_id: &str) -> Result<(), String> {
    Err("Outlook Local (Classic COM) is only supported on Windows.".to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn move_messages_to_folder(
    _items: &[OutlookMoveItemInput],
    _target_folder: &str,
) -> Result<Vec<OutlookMoveItemResult>, String> {
    Err("Outlook Local (Classic COM) is only supported on Windows.".to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn set_messages_read(_entry_ids: &[String], _is_unread: bool) -> Result<(), String> {
    Err("Outlook Local (Classic COM) is only supported on Windows.".to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn repair_inline_images(_items: &[OutlookRepairInput]) -> Result<Vec<OutlookRepairResult>, String> {
    Err("Outlook Local (Classic COM) is only supported on Windows.".to_string())
}

// ============================================================================
// Windows Native Rust COM Implementation (Zero PowerShell!)
// ============================================================================

#[cfg(target_os = "windows")]
mod win_com {
    use super::*;
    use base64::Engine;
    use chrono::{Duration, Local, NaiveDate, TimeZone};
    use std::path::PathBuf;
    use windows::core::{IUnknown, Interface, BSTR, GUID, PCWSTR};
    use windows::Win32::Foundation::{CloseHandle, HANDLE, RPC_E_CHANGED_MODE, S_FALSE, S_OK};
    use windows::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows::Win32::System::Com::{
        CLSIDFromProgID, CoCreateInstance, IDispatch, CLSCTX_LOCAL_SERVER, DISPATCH_FLAGS,
        DISPATCH_METHOD, DISPATCH_PROPERTYGET, DISPATCH_PROPERTYPUT, DISPATCH_PROPERTYPUTREF,
        DISPPARAMS,
    };
    use windows::Win32::System::Ole::{
        GetActiveObject, OleInitialize, OleUninitialize, DISPID_PROPERTYPUT,
    };
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
    use windows::Win32::System::Variant::{VARIANT, VT_DATE};

    pub fn is_process_elevated() -> bool {
        unsafe {
            let mut token = HANDLE::default();
            if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
                return false;
            }
            let mut elevation = TOKEN_ELEVATION::default();
            let mut ret_len = 0u32;
            let ok = GetTokenInformation(
                token,
                TokenElevation,
                Some(&mut elevation as *mut _ as *mut core::ffi::c_void),
                std::mem::size_of::<TOKEN_ELEVATION>() as u32,
                &mut ret_len,
            )
            .is_ok();
            let _ = CloseHandle(token);
            ok && elevation.TokenIsElevated != 0
        }
    }

    pub fn should_fallback_out_of_proc(err: &str) -> bool {
        let lower = err.to_lowercase();
        lower.contains("80080005")
            || lower.contains("80004002")
            || lower.contains("server execution failed")
            || lower.contains("서버 실행")
            || lower.contains("e_nointerface")
            || lower.contains("인터페이스")
    }

    /// Runs a COM operation on a fresh dedicated OLE STA thread so it is never affected by
    /// Tokio/WebView2 worker threads that may already be initialized as MTA.
    pub fn run_on_sta_thread<T, F>(f: F) -> Result<T, String>
    where
        T: Send + 'static,
        F: FnOnce() -> Result<T, String> + Send + 'static,
    {
        std::thread::spawn(f)
            .join()
            .map_err(|_| "Outlook COM STA thread panicked.".to_string())?
    }

    struct ComGuard(bool);

    impl ComGuard {
        fn init() -> Result<Self, String> {
            match unsafe { OleInitialize(None) } {
                Ok(()) => Ok(Self(true)),
                Err(e) if e.code() == S_FALSE || e.code() == S_OK => Ok(Self(true)),
                Err(e) if e.code() == RPC_E_CHANGED_MODE => Ok(Self(false)),
                Err(e) => Err(format!("Failed to initialize Windows OLE/COM: {e}")),
            }
        }
    }

    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.0 {
                unsafe { OleUninitialize() };
            }
        }
    }

    struct TempFileGuard(PathBuf);
    impl Drop for TempFileGuard {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
        }
    }

    #[derive(Clone)]
    struct ComObj(IDispatch);

    impl ComObj {
        fn create_outlook_with_log(progress: &Option<ProgressCallback>) -> Result<Self, String> {
            let prog_id: Vec<u16> = "Outlook.Application"
                .encode_utf16()
                .chain(std::iter::once(0))
                .collect();
            let clsid = unsafe { CLSIDFromProgID(PCWSTR(prog_id.as_ptr())) }
                .map_err(|e| friendly_outlook_com_error(&format!("CLSIDFromProgID: {e}")))?;

            // 1) Attach directly to an already-running Classic Outlook instance via ROT
            let t_rot = Instant::now();
            let mut active_unk = None;
            if unsafe { GetActiveObject(&clsid, None, &mut active_unk) }.is_ok() {
                if let Some(unk) = active_unk {
                    if let Ok(disp) = unk.cast::<IDispatch>() {
                        emit_progress(
                            progress,
                            "info",
                            format!(
                                "COM: Attached to running Classic Outlook via ROT ({}ms).",
                                t_rot.elapsed().as_millis()
                            ),
                        );
                        return Ok(Self(disp));
                    }
                }
            }

            emit_progress(
                progress,
                "step",
                format!(
                    "COM: No active Outlook in ROT ({}ms); launching via CoCreateInstance...",
                    t_rot.elapsed().as_millis()
                ),
            );

            // 2) Create via IUnknown first (same as .NET Activator.CreateInstance / PowerShell New-Object),
            //    then QueryInterface to IDispatch.
            let t_create = Instant::now();
            let unk: IUnknown = unsafe { CoCreateInstance(&clsid, None, CLSCTX_LOCAL_SERVER) }
                .map_err(|e| {
                    let ms = t_create.elapsed().as_millis();
                    emit_progress(
                        progress,
                        "warn",
                        format!("COM: CoCreateInstance failed after {ms}ms: {e}"),
                    );
                    friendly_outlook_com_error(&format!("CoCreateInstance(IUnknown): {e}"))
                })?;
            let disp: IDispatch = unk
                .cast::<IDispatch>()
                .map_err(|e| friendly_outlook_com_error(&format!("QueryInterface(IDispatch): {e}")))?;
            emit_progress(
                progress,
                "info",
                format!(
                    "COM: CoCreateInstance succeeded ({}ms).",
                    t_create.elapsed().as_millis()
                ),
            );
            Ok(Self(disp))
        }

        fn dispid(&self, name: &str) -> Result<i32, String> {
            let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
            let ptr = PCWSTR(wide.as_ptr());
            let mut id = 0i32;
            unsafe {
                self.0
                    .GetIDsOfNames(&GUID::zeroed(), &ptr, 1, 0x0409, &mut id)
            }
            .map_err(|e| format!("COM GetIDsOfNames({name}): {e}"))?;
            Ok(id)
        }

        fn invoke(
            &self,
            name: &str,
            flags: DISPATCH_FLAGS,
            args: &[VARIANT],
            is_put: bool,
        ) -> Result<VARIANT, String> {
            let id = self.dispid(name)?;
            let mut rev_args: Vec<VARIANT> = args.iter().rev().cloned().collect();
            let mut named_put = DISPID_PROPERTYPUT;
            let dp = DISPPARAMS {
                rgvarg: if rev_args.is_empty() {
                    std::ptr::null_mut()
                } else {
                    rev_args.as_mut_ptr()
                },
                cArgs: rev_args.len() as u32,
                rgdispidNamedArgs: if is_put {
                    &mut named_put
                } else {
                    std::ptr::null_mut()
                },
                cNamedArgs: if is_put { 1 } else { 0 },
            };
            let mut result = VARIANT::default();
            unsafe {
                self.0.Invoke(
                    id,
                    &GUID::zeroed(),
                    0x0409,
                    flags,
                    &dp,
                    if is_put { None } else { Some(&mut result) },
                    None,
                    None,
                )
            }
            .map_err(|e| format!("COM Invoke({name}): {e}"))?;
            Ok(result)
        }

        fn get(&self, name: &str) -> Result<VARIANT, String> {
            self.invoke(name, DISPATCH_PROPERTYGET, &[], false)
        }

        fn get_obj(&self, name: &str) -> Result<ComObj, String> {
            let v = self.get(name)?;
            let d = IDispatch::try_from(&v).map_err(|e| format!("COM {name} not IDispatch: {e}"))?;
            Ok(ComObj(d))
        }

        fn get_str(&self, name: &str) -> String {
            self.get(name)
                .ok()
                .and_then(|v| BSTR::try_from(&v).ok())
                .map(|b| b.to_string())
                .unwrap_or_default()
        }

        fn get_i32(&self, name: &str) -> Result<i32, String> {
            let v = self.get(name)?;
            i32::try_from(&v).map_err(|e| format!("COM {name} not i32: {e}"))
        }

        fn get_bool(&self, name: &str) -> Result<bool, String> {
            let v = self.get(name)?;
            bool::try_from(&v).map_err(|e| format!("COM {name} not bool: {e}"))
        }

        fn get_date_iso(&self, name: &str) -> Option<String> {
            let v = self.get(name).ok()?;
            if v.vt() != VT_DATE {
                return None;
            }
            let ole_days = unsafe { v.Anonymous.Anonymous.Anonymous.date };
            ole_date_to_local_iso(ole_days)
        }

        fn put(&self, name: &str, val: VARIANT) -> Result<(), String> {
            let _ = self.invoke(name, DISPATCH_PROPERTYPUT, &[val], true)?;
            Ok(())
        }

        fn put_ref(&self, name: &str, obj: &ComObj) -> Result<(), String> {
            let v = VARIANT::from(obj.0.clone());
            let _ = self.invoke(name, DISPATCH_PROPERTYPUTREF, &[v], true)?;
            Ok(())
        }

        fn call(&self, name: &str, args: &[VARIANT]) -> Result<VARIANT, String> {
            self.invoke(name, DISPATCH_METHOD | DISPATCH_PROPERTYGET, args, false)
        }

        fn call_obj(&self, name: &str, args: &[VARIANT]) -> Result<ComObj, String> {
            let v = self.call(name, args)?;
            let d = IDispatch::try_from(&v).map_err(|e| format!("COM {name}() not IDispatch: {e}"))?;
            Ok(ComObj(d))
        }

        fn item(&self, idx_1based: i32) -> Result<ComObj, String> {
            self.call_obj("Item", &[VARIANT::from(idx_1based)])
        }
    }

    fn v_str(s: &str) -> VARIANT {
        VARIANT::from(BSTR::from(s))
    }

    fn ole_date_to_local_iso(ole_days: f64) -> Option<String> {
        if !ole_days.is_finite() || ole_days < 29221.0 || ole_days > 401769.0 {
            // Valid range ~1980..3000 (filters Outlook's 4501-01-01 sentinel date)
            return None;
        }
        let base = NaiveDate::from_ymd_opt(1899, 12, 30)?.and_hms_opt(0, 0, 0)?;
        let secs = (ole_days * 86_400.0).round() as i64;
        let naive = base + Duration::seconds(secs);
        let local_dt = Local
            .from_local_datetime(&naive)
            .earliest()
            .unwrap_or_else(Local::now);
        Some(local_dt.format("%Y-%m-%dT%H:%M:%S%:z").to_string())
    }

    pub fn is_outlook_process_running() -> Option<bool> {
        use std::os::windows::process::CommandExt;
        let out = std::process::Command::new("tasklist")
            .args(["/FI", "IMAGENAME eq OUTLOOK.EXE", "/NH"])
            .creation_flags(0x08000000)
            .output()
            .ok()?;
        let text = String::from_utf8_lossy(&out.stdout).to_ascii_lowercase();
        Some(text.contains("outlook.exe"))
    }

    pub fn friendly_outlook_com_error(raw: &str) -> String {
        let lower = raw.to_lowercase();
        let priv_label = if is_process_elevated() {
            "Administrator (Elevated)"
        } else {
            "Normal User"
        };
        if lower.contains("80040154")
            || lower.contains("class not registered")
            || lower.contains("800401f3")
        {
            return format!(
                "Classic Outlook (Desktop) COM object could not be initialized. Ensure Microsoft Classic Outlook is installed (New Outlook web app does not support COM).\n[MarhHub privilege: {priv_label}]\n\nDetail: {raw}"
            );
        }
        if lower.contains("80080005")
            || lower.contains("server execution failed")
            || lower.contains("서버 실행")
            || lower.contains("800401e3")
        {
            let running = is_outlook_process_running();
            let running_label = match running {
                Some(true) => "Yes (Running)",
                Some(false) => "No (Not running)",
                None => "Unknown",
            };
            if running == Some(false) {
                return format!(
                    "Classic Outlook is not running and failed to start via background COM (0x80080005).\n[MarhHub privilege: {priv_label} | OUTLOOK.EXE running: {running_label}]\nOpen Classic Outlook once manually and ensure it loads your Inbox without a profile-selection, Safe Mode, or sign-in/MFA prompt (set 'Always use this profile'), then retry Sync.\n\nDetail: {raw}"
                );
            }
            return format!(
                "Could not attach to Classic Outlook (0x80080005).\n[MarhHub privilege: {priv_label} | OUTLOOK.EXE running: {running_label}]\nMake sure Classic Outlook is also running as {priv_label} (not Run as Administrator), has no modal dialog open, and has no stuck OUTLOOK.EXE process in Task Manager.\n\nDetail: {raw}"
            );
        }
        raw.to_string()
    }

    fn sanitize_file_name(name: &str) -> String {
        let mut clean: String = name
            .chars()
            .map(|c| {
                if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
                    || (c as u32) < 0x20
                {
                    '_'
                } else {
                    c
                }
            })
            .collect();
        clean = clean.trim().trim_matches('.').to_string();
        if clean.is_empty() {
            return "file".to_string();
        }
        if clean.chars().count() > 120 {
            clean = clean.chars().take(120).collect();
        }
        clean
    }

    fn get_mapi_prop_str(obj: &ComObj, prop_w: &str, prop_a: &str) -> String {
        let Ok(pa) = obj.get_obj("PropertyAccessor") else {
            return String::new();
        };
        if let Ok(v) = pa.call("GetProperty", &[v_str(prop_w)]) {
            if let Ok(b) = BSTR::try_from(&v) {
                let s = b.to_string().trim().to_string();
                if !s.is_empty() {
                    return s;
                }
            }
        }
        if !prop_a.is_empty() {
            if let Ok(v) = pa.call("GetProperty", &[v_str(prop_a)]) {
                if let Ok(b) = BSTR::try_from(&v) {
                    return b.to_string().trim().to_string();
                }
            }
        }
        String::new()
    }

    fn get_mapi_prop_bool(obj: &ComObj, prop: &str) -> bool {
        let Ok(pa) = obj.get_obj("PropertyAccessor") else {
            return false;
        };
        pa.call("GetProperty", &[v_str(prop)])
            .ok()
            .and_then(|v| bool::try_from(&v).ok())
            .unwrap_or(false)
    }

    fn guess_image_mime(mime_tag: &str, file_name: &str, cid: &str) -> &'static str {
        let mt = mime_tag.trim().to_ascii_lowercase();
        if mt == "image/png" {
            return "image/png";
        }
        if mt == "image/jpeg" || mt == "image/jpg" {
            return "image/jpeg";
        }
        if mt == "image/gif" {
            return "image/gif";
        }
        if mt == "image/webp" {
            return "image/webp";
        }
        if mt == "image/bmp" {
            return "image/bmp";
        }
        if mt == "image/svg+xml" {
            return "image/svg+xml";
        }
        if mt == "image/tiff" {
            return "image/tiff";
        }
        if mt == "image/x-icon" || mt == "image/vnd.microsoft.icon" {
            return "image/x-icon";
        }

        let probe = if !file_name.trim().is_empty() {
            file_name.to_ascii_lowercase()
        } else {
            cid.to_ascii_lowercase()
        };
        let has_ext = |ext: &str| {
            probe.ends_with(ext)
                || probe.contains(&format!("{ext}@"))
                || probe.contains(&format!("{ext}?"))
        };
        if has_ext(".png") {
            "image/png"
        } else if has_ext(".jpg") || has_ext(".jpeg") || has_ext(".jfif") {
            "image/jpeg"
        } else if has_ext(".gif") {
            "image/gif"
        } else if has_ext(".webp") {
            "image/webp"
        } else if has_ext(".bmp") {
            "image/bmp"
        } else if has_ext(".svg") {
            "image/svg+xml"
        } else if has_ext(".tif") || has_ext(".tiff") {
            "image/tiff"
        } else if has_ext(".ico") {
            "image/x-icon"
        } else {
            ""
        }
    }

    fn replace_case_insensitive(haystack: &str, needle: &str, replacement: &str) -> (String, bool) {
        if needle.is_empty() {
            return (haystack.to_string(), false);
        }
        let hay_lower = haystack.to_ascii_lowercase();
        let needle_lower = needle.to_ascii_lowercase();
        if !hay_lower.contains(&needle_lower) {
            return (haystack.to_string(), false);
        }
        // Only safe for ASCII needles (cid:... / filenames), which is always true here
        let mut out = String::with_capacity(haystack.len() + replacement.len());
        let mut last = 0usize;
        let mut replaced = false;
        while let Some(pos) = hay_lower[last..].find(&needle_lower) {
            let abs = last + pos;
            if haystack.is_char_boundary(abs) && haystack.is_char_boundary(abs + needle_lower.len())
            {
                out.push_str(&haystack[last..abs]);
                out.push_str(replacement);
                last = abs + needle_lower.len();
                replaced = true;
            } else {
                break;
            }
        }
        out.push_str(&haystack[last..]);
        (out, replaced)
    }

    fn url_encode_cid(cid: &str) -> String {
        let mut out = String::with_capacity(cid.len());
        for b in cid.as_bytes() {
            if b.is_ascii_alphanumeric() || matches!(*b, b'-' | b'_' | b'.' | b'~') {
                out.push(*b as char);
            } else {
                out.push_str(&format!("%{:02X}", b));
            }
        }
        out
    }

    fn resolve_sender_smtp(mail: &ComObj) -> String {
        let addr_type = mail.get_str("SenderEmailType");
        if addr_type.eq_ignore_ascii_case("EX") {
            if let Ok(sender) = mail.get_obj("Sender") {
                if let Ok(ex_user) = sender.call_obj("GetExchangeUser", &[]) {
                    let primary = ex_user.get_str("PrimarySmtpAddress");
                    if !primary.trim().is_empty() {
                        return primary.trim().to_string();
                    }
                }
                let prop = get_mapi_prop_str(
                    &sender,
                    "http://schemas.microsoft.com/mapi/proptag/0x39FE001F",
                    "http://schemas.microsoft.com/mapi/proptag/0x39FE001E",
                );
                if !prop.is_empty() {
                    return prop;
                }
            }
        }
        mail.get_str("SenderEmailAddress").trim().to_string()
    }

    fn open_outlook_namespace() -> Result<(ComGuard, ComObj, ComObj), String> {
        open_outlook_namespace_with_log(&None)
    }

    fn open_outlook_namespace_with_log(
        progress: &Option<ProgressCallback>,
    ) -> Result<(ComGuard, ComObj, ComObj), String> {
        let guard = ComGuard::init()?;
        let ol = ComObj::create_outlook_with_log(progress)?;
        let t_ns = Instant::now();
        let ns = ol.call_obj("GetNamespace", &[v_str("MAPI")])?;
        emit_progress(
            progress,
            "info",
            format!("COM: Opened MAPI namespace ({}ms).", t_ns.elapsed().as_millis()),
        );
        Ok((guard, ol, ns))
    }

    fn find_account(ns: &ComObj, target_email: &str) -> Option<ComObj> {
        let target = target_email.trim();
        if target.is_empty() {
            return None;
        }
        let accounts = ns.get_obj("Accounts").ok()?;
        let count = accounts.get_i32("Count").unwrap_or(0);
        for i in 1..=count {
            if let Ok(acc) = accounts.item(i) {
                let smtp = acc.get_str("SmtpAddress");
                let disp = acc.get_str("DisplayName");
                if smtp.eq_ignore_ascii_case(target) || disp.eq_ignore_ascii_case(target) {
                    return Some(acc);
                }
            }
        }
        None
    }

    fn resolve_outlook_folder(ns: &ComObj, store: Option<&ComObj>, kind: &str) -> Option<ComObj> {
        let code = match kind {
            "inbox" => Some(6),
            "sent" => Some(5),
            "draft" => Some(16),
            "spam" => Some(23),
            "trash" => Some(3),
            _ => None,
        };
        if let Some(c) = code {
            if let Some(st) = store {
                if let Ok(f) = st.call_obj("GetDefaultFolder", &[VARIANT::from(c)]) {
                    return Some(f);
                }
            }
            return ns.call_obj("GetDefaultFolder", &[VARIANT::from(c)]).ok();
        }
        if kind == "archive" {
            let root = store
                .and_then(|st| st.call_obj("GetRootFolder", &[]).ok())
                .or_else(|| {
                    ns.get_obj("DefaultStore")
                        .ok()
                        .and_then(|st| st.call_obj("GetRootFolder", &[]).ok())
                })?;
            let folders = root.get_obj("Folders").ok()?;
            let count = folders.get_i32("Count").unwrap_or(0);
            for i in 1..=count {
                if let Ok(f) = folders.item(i) {
                    let n = f.get_str("Name").trim().to_lowercase();
                    if matches!(n.as_str(), "archive" | "보관함" | "보관" | "アーカイブ") {
                        return Some(f);
                    }
                }
            }
        }
        None
    }

    fn resolve_inline_images_and_attachments(
        item: &ComObj,
        body_html: &mut String,
        msg_cache_dir: Option<&Path>,
        collect_attachments: bool,
    ) -> (Vec<OutlookLocalAttachment>, bool) {
        let mut att_list = Vec::new();
        let mut replaced_any = false;

        let Ok(atts) = item.get_obj("Attachments") else {
            return (att_list, false);
        };
        let att_count = atts.get_i32("Count").unwrap_or(0);
        if att_count <= 0 {
            return (att_list, false);
        }

        for a in 1..=att_count {
            let Ok(att) = atts.item(a) else { continue };
            // Type 1 = olByValue (regular file or inline CID image)
            if att.get_i32("Type").unwrap_or(0) != 1 {
                continue;
            }
            let mut raw_name = att.get_str("FileName").trim().to_string();
            if raw_name.is_empty() {
                raw_name = att.get_str("DisplayName").trim().to_string();
            }

            let is_hidden = get_mapi_prop_bool(
                &att,
                "http://schemas.microsoft.com/mapi/proptag/0x7FFE000B",
            );
            let raw_cid = get_mapi_prop_str(
                &att,
                "http://schemas.microsoft.com/mapi/proptag/0x3712001F",
                "http://schemas.microsoft.com/mapi/proptag/0x3712001E",
            );
            let cid = raw_cid.trim().trim_matches(|c| c == '<' || c == '>').to_string();
            let content_loc = get_mapi_prop_str(
                &att,
                "http://schemas.microsoft.com/mapi/proptag/0x3713001F",
                "http://schemas.microsoft.com/mapi/proptag/0x3713001E",
            );
            let mime_tag = get_mapi_prop_str(
                &att,
                "http://schemas.microsoft.com/mapi/proptag/0x370E001F",
                "http://schemas.microsoft.com/mapi/proptag/0x370E001E",
            );
            let img_mime = guess_image_mime(&mime_tag, &raw_name, &cid);

            let lower_html = body_html.to_ascii_lowercase();
            let cid_needle = if !cid.is_empty() {
                format!("cid:{cid}")
            } else {
                String::new()
            };
            let url_cid = if !cid.is_empty() {
                url_encode_cid(&cid)
            } else {
                String::new()
            };
            let url_cid_needle = if !url_cid.is_empty() && url_cid != cid {
                format!("cid:{url_cid}")
            } else {
                String::new()
            };

            let cid_referenced = (!cid_needle.is_empty()
                && lower_html.contains(&cid_needle.to_ascii_lowercase()))
                || (!url_cid_needle.is_empty()
                    && lower_html.contains(&url_cid_needle.to_ascii_lowercase()));
            let loc_referenced = !content_loc.is_empty()
                && lower_html.contains(&content_loc.to_ascii_lowercase());

            let is_inline_img = !img_mime.is_empty()
                && (cid_referenced || loc_referenced || (!cid.is_empty() && is_hidden));

            if is_inline_img {
                let mut temp_guard: Option<TempFileGuard> = None;
                let saved_path: Option<PathBuf> = if is_hidden || !collect_attachments {
                    let nanos = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_nanos())
                        .unwrap_or(0);
                    let tmp = std::env::temp_dir().join(format!(
                        "marhhub_cid_{}_{}_{}.bin",
                        std::process::id(),
                        nanos,
                        a
                    ));
                    if att
                        .call("SaveAsFile", &[v_str(&tmp.to_string_lossy())])
                        .is_ok()
                    {
                        temp_guard = Some(TempFileGuard(tmp.clone()));
                        Some(tmp)
                    } else {
                        None
                    }
                } else if let Some(cache_dir) = msg_cache_dir {
                    let _ = std::fs::create_dir_all(cache_dir);
                    if raw_name.is_empty() {
                        raw_name = "inline_image".to_string();
                    }
                    let dest = cache_dir.join(format!("{}_{}", a, sanitize_file_name(&raw_name)));
                    if !dest.exists() {
                        let _ = att.call("SaveAsFile", &[v_str(&dest.to_string_lossy())]);
                    }
                    if dest.exists() { Some(dest) } else { None }
                } else {
                    None
                };

                if let Some(ref p) = saved_path {
                    if let Ok(meta) = std::fs::metadata(p) {
                        let len = meta.len();
                        if len > 0 && len <= 3 * 1024 * 1024 {
                            if let Ok(bytes) = std::fs::read(p) {
                                let data_uri = format!(
                                    "data:{};base64,{}",
                                    img_mime,
                                    base64::engine::general_purpose::STANDARD.encode(&bytes)
                                );
                                if !cid_needle.is_empty() {
                                    let (next, did) =
                                        replace_case_insensitive(body_html, &cid_needle, &data_uri);
                                    if did {
                                        *body_html = next;
                                        replaced_any = true;
                                    }
                                }
                                if !url_cid_needle.is_empty() {
                                    let (next, did) = replace_case_insensitive(
                                        body_html,
                                        &url_cid_needle,
                                        &data_uri,
                                    );
                                    if did {
                                        *body_html = next;
                                        replaced_any = true;
                                    }
                                }
                                if loc_referenced {
                                    let q1 = format!("src=\"{content_loc}\"");
                                    let r1 = format!("src=\"{data_uri}\"");
                                    let (next1, did1) = replace_case_insensitive(body_html, &q1, &r1);
                                    if did1 {
                                        *body_html = next1;
                                        replaced_any = true;
                                    }
                                    let q2 = format!("src='{content_loc}'");
                                    let r2 = format!("src='{data_uri}'");
                                    let (next2, did2) = replace_case_insensitive(body_html, &q2, &r2);
                                    if did2 {
                                        *body_html = next2;
                                        replaced_any = true;
                                    }
                                }
                            }
                        }
                        if !is_hidden && collect_attachments && temp_guard.is_none() {
                            att_list.push(OutlookLocalAttachment {
                                file_name: raw_name,
                                size_bytes: len,
                                local_path: p.to_string_lossy().to_string(),
                            });
                        }
                    }
                }
                drop(temp_guard);
                continue;
            }

            if !collect_attachments || is_hidden || raw_name.is_empty() {
                continue;
            }
            let Some(cache_dir) = msg_cache_dir else {
                continue;
            };
            let _ = std::fs::create_dir_all(cache_dir);
            let dest = cache_dir.join(format!("{}_{}", a, sanitize_file_name(&raw_name)));
            if !dest.exists() {
                if att
                    .call("SaveAsFile", &[v_str(&dest.to_string_lossy())])
                    .is_err()
                {
                    continue;
                }
            }
            if let Ok(meta) = std::fs::metadata(&dest) {
                att_list.push(OutlookLocalAttachment {
                    file_name: raw_name,
                    size_bytes: meta.len(),
                    local_path: dest.to_string_lossy().to_string(),
                });
            }
        }

        (att_list, replaced_any)
    }

    pub fn detect_accounts() -> Result<Vec<OutlookLocalAccount>, String> {
        let (_guard, _ol, ns) = open_outlook_namespace()?;
        let accounts = ns.get_obj("Accounts")?;
        let count = accounts.get_i32("Count").unwrap_or(0);
        let mut out = Vec::new();
        for i in 1..=count {
            let Ok(acc) = accounts.item(i) else { continue };
            let acc_type = acc.get_i32("AccountType").unwrap_or(-1);
            let type_label = match acc_type {
                0 => "Exchange".to_string(),
                1 => "IMAP".to_string(),
                2 => "POP3".to_string(),
                3 => "HTTP".to_string(),
                4 => "EAS".to_string(),
                other => format!("Other ({other})"),
            };
            let store_name = acc
                .get_obj("DeliveryStore")
                .ok()
                .map(|st| st.get_str("DisplayName"))
                .unwrap_or_default();
            out.push(OutlookLocalAccount {
                display_name: acc.get_str("DisplayName"),
                smtp_address: acc.get_str("SmtpAddress"),
                account_type: type_label,
                store_name,
            });
        }
        Ok(out)
    }

    pub fn test_connection(email: &str) -> Result<OutlookLocalTestOutput, String> {
        let (_guard, _ol, ns) = open_outlook_namespace()?;
        let mut matched = find_account(&ns, email);
        if matched.is_none() {
            if let Ok(accounts) = ns.get_obj("Accounts") {
                if accounts.get_i32("Count").unwrap_or(0) > 0 {
                    matched = accounts.item(1).ok();
                }
            }
        }
        let store = matched
            .as_ref()
            .and_then(|acc| acc.get_obj("DeliveryStore").ok());
        let inbox = resolve_outlook_folder(&ns, store.as_ref(), "inbox");
        let count = inbox
            .and_then(|f| f.get_obj("Items").ok())
            .and_then(|items| items.get_i32("Count").ok())
            .unwrap_or(0)
            .max(0) as usize;
        let disp = matched
            .as_ref()
            .map(|a| a.get_str("DisplayName"))
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Default Outlook Profile".to_string());
        let smtp = matched
            .as_ref()
            .map(|a| a.get_str("SmtpAddress"))
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| email.trim().to_string());

        Ok(OutlookLocalTestOutput {
            ok: true,
            display_name: disp,
            smtp_address: smtp.clone(),
            inbox_count: count,
            message: format!("Connected to Classic Outlook ({smtp}) — Inbox has {count} items."),
        })
    }

    pub fn fetch_unsynced_messages(
        email: &str,
        limit: usize,
        existing_ids: &HashSet<String>,
        cache_base: &Path,
        progress: &Option<ProgressCallback>,
    ) -> Result<OutlookLocalSyncBatch, String> {
        let t_total = Instant::now();
        std::fs::create_dir_all(cache_base).map_err(|e| e.to_string())?;
        let (_guard, ol, ns) = open_outlook_namespace_with_log(progress)?;

        let target_email = email.trim();
        let matched = find_account(&ns, target_email);
        if !target_email.is_empty() && matched.is_none() {
            emit_progress(
                progress,
                "warn",
                format!("COM: Account '{target_email}' not found in Classic Outlook profile."),
            );
            return Ok(OutlookLocalSyncBatch {
                messages: Vec::new(),
                remaining_unsynced: 0,
            });
        }

        let was_headless = ol
            .get_obj("Explorers")
            .and_then(|e| e.get_i32("Count"))
            .map(|c| c == 0)
            .unwrap_or(true);
        let wait_ms = if was_headless { 2500 } else { 800 };
        emit_progress(
            progress,
            "step",
            format!(
                "COM: SendAndReceive ({}) + waiting {}ms...",
                if was_headless { "headless background" } else { "Outlook window open" },
                wait_ms
            ),
        );
        let t_sr = Instant::now();
        let _ = ns.call("SendAndReceive", &[VARIANT::from(false)]);
        std::thread::sleep(std::time::Duration::from_millis(wait_ms));
        emit_progress(
            progress,
            "info",
            format!("COM: SendAndReceive finished ({}ms).", t_sr.elapsed().as_millis()),
        );

        let store = matched
            .as_ref()
            .and_then(|acc| acc.get_obj("DeliveryStore").ok())
            .or_else(|| ns.get_obj("DefaultStore").ok());

        let limit = limit.clamp(1, 200);
        let folder_specs: [(&str, &str, usize); 4] = [
            ("inbox", "[ReceivedTime]", limit),
            ("sent", "[SentOn]", limit.min(30)),
            ("draft", "[LastModificationTime]", limit.min(25)),
            ("archive", "[ReceivedTime]", limit.min(30)),
        ];

        let mut messages = Vec::new();
        let mut remaining_unsynced = 0usize;
        let mut seen_in_batch: HashSet<String> = HashSet::new();

        for (triage_key, sort_prop, folder_limit) in folder_specs {
            let t_folder = Instant::now();
            let Some(folder_obj) = resolve_outlook_folder(&ns, store.as_ref(), triage_key) else {
                continue;
            };
            let Ok(items) = folder_obj.get_obj("Items") else {
                continue;
            };
            let t_sort = Instant::now();
            if items
                .call("Sort", &[v_str(sort_prop), VARIANT::from(true)])
                .is_err()
            {
                let _ = items.call("Sort", &[v_str("[ReceivedTime]"), VARIANT::from(true)]);
            }
            let sort_ms = t_sort.elapsed().as_millis();

            let total = items.get_i32("Count").unwrap_or(0).max(0) as usize;
            if total == 0 {
                emit_progress(
                    progress,
                    "info",
                    format!("COM: Folder '{triage_key}' is empty ({}ms).", t_folder.elapsed().as_millis()),
                );
                continue;
            }
            let max_scan = total.min((folder_limit * 4).max(200));
            let mut folder_fetched = 0usize;
            let mut folder_remaining = 0usize;
            emit_progress(
                progress,
                "step",
                format!(
                    "COM: Scanning '{triage_key}' (total {total}, sort {sort_ms}ms, scanning top {max_scan})..."
                ),
            );

            for i in 1..=(max_scan as i32) {
                let Ok(item) = items.item(i) else { continue };
                // 43 = olMail
                if item.get_i32("Class").unwrap_or(0) != 43 {
                    continue;
                }
                let entry_id = item.get_str("EntryID").trim().to_string();
                if entry_id.is_empty()
                    || existing_ids.contains(&entry_id)
                    || seen_in_batch.contains(&entry_id)
                {
                    continue;
                }
                if folder_fetched >= folder_limit {
                    remaining_unsynced += 1;
                    folder_remaining += 1;
                    continue;
                }

                seen_in_batch.insert(entry_id.clone());
                folder_fetched += 1;

                let mut subj = item.get_str("Subject").trim().to_string();
                if subj.is_empty() {
                    subj = "(No Subject)".to_string();
                }
                let to_str = item.get_str("To").trim().to_string();
                let cc_str = item.get_str("CC").trim().to_string();

                let mut sender_addr = resolve_sender_smtp(&item);
                if sender_addr.is_empty() && matches!(triage_key, "sent" | "draft") {
                    sender_addr = target_email.to_string();
                }
                let mut sender_name = item.get_str("SenderName").trim().to_string();
                if matches!(triage_key, "sent" | "draft") {
                    if !to_str.is_empty() {
                        sender_name = format!("To: {to_str}");
                    } else if sender_name.is_empty() {
                        sender_name = if triage_key == "draft" {
                            "To: (No recipients)".to_string()
                        } else {
                            sender_addr.clone()
                        };
                    }
                } else if sender_name.is_empty() {
                    sender_name = sender_addr.clone();
                }

                let recv_iso = match triage_key {
                    "draft" => item
                        .get_date_iso("LastModificationTime")
                        .or_else(|| item.get_date_iso("CreationTime")),
                    "sent" => item
                        .get_date_iso("SentOn")
                        .or_else(|| item.get_date_iso("ReceivedTime")),
                    _ => item.get_date_iso("ReceivedTime"),
                }
                .or_else(|| item.get_date_iso("CreationTime"))
                .unwrap_or_else(|| Local::now().format("%Y-%m-%dT%H:%M:%S%:z").to_string());

                let is_unread = if matches!(triage_key, "sent" | "draft") {
                    false
                } else {
                    item.get_bool("UnRead").unwrap_or(true)
                };

                let body_text = item.get_str("Body");
                let mut body_html = item.get_str("HTMLBody");

                let rfc_message_id = get_mapi_prop_str(
                    &item,
                    "http://schemas.microsoft.com/mapi/proptag/0x1035001F",
                    "http://schemas.microsoft.com/mapi/proptag/0x1035001E",
                );
                let in_reply_to = get_mapi_prop_str(
                    &item,
                    "http://schemas.microsoft.com/mapi/proptag/0x1042001F",
                    "http://schemas.microsoft.com/mapi/proptag/0x1042001E",
                );
                let references = get_mapi_prop_str(
                    &item,
                    "http://schemas.microsoft.com/mapi/proptag/0x1039001F",
                    "http://schemas.microsoft.com/mapi/proptag/0x1039001E",
                );
                let conversation_id = item.get_str("ConversationID").trim().to_string();

                let short_id = if entry_id.len() > 28 {
                    &entry_id[entry_id.len() - 28..]
                } else {
                    &entry_id
                };
                let msg_cache_dir = cache_base.join(sanitize_file_name(short_id));
                let (attachments, _) = resolve_inline_images_and_attachments(
                    &item,
                    &mut body_html,
                    Some(&msg_cache_dir),
                    true,
                );

                messages.push(OutlookLocalMessage {
                    entry_id,
                    triage_folder: triage_key.to_string(),
                    subject: subj,
                    sender_name,
                    sender_address: sender_addr,
                    to_recipients: to_str,
                    cc_recipients: cc_str,
                    received_at: recv_iso,
                    is_unread,
                    body_text,
                    body_html,
                    attachments,
                    rfc_message_id,
                    in_reply_to,
                    references,
                    conversation_id,
                });
            }
            emit_progress(
                progress,
                "info",
                format!(
                    "COM: Folder '{triage_key}' done — +{folder_fetched} new, {folder_remaining} remaining ({}ms).",
                    t_folder.elapsed().as_millis()
                ),
            );
        }

        emit_progress(
            progress,
            "info",
            format!(
                "COM: Fetch batch complete — {} fetched, {} remaining ({}ms total).",
                messages.len(),
                remaining_unsynced,
                t_total.elapsed().as_millis()
            ),
        );

        Ok(OutlookLocalSyncBatch {
            messages,
            remaining_unsynced,
        })
    }

    pub fn send_mail(
        from_email: &str,
        to: &[String],
        cc: &[String],
        subject: &str,
        body_text: &str,
        body_html: Option<&str>,
        attachment_paths: &[String],
    ) -> Result<(), String> {
        let (_guard, ol, ns) = open_outlook_namespace()?;
        let mail = ol.call_obj("CreateItem", &[VARIANT::from(0i32)])?;

        if let Some(acc) = find_account(&ns, from_email) {
            let _ = mail.put_ref("SendUsingAccount", &acc);
        }

        mail.put("To", v_str(&to.join("; ")))?;
        if !cc.is_empty() {
            mail.put("CC", v_str(&cc.join("; ")))?;
        }
        mail.put("Subject", v_str(subject))?;

        if let Some(html) = body_html.filter(|h| !h.trim().is_empty()) {
            mail.put("HTMLBody", v_str(html))?;
        } else {
            mail.put("Body", v_str(body_text))?;
        }

        if !attachment_paths.is_empty() {
            if let Ok(atts) = mail.get_obj("Attachments") {
                for ap in attachment_paths {
                    let clean = ap.trim();
                    if !clean.is_empty() && std::path::Path::new(clean).is_file() {
                        let _ = atts.call("Add", &[v_str(clean)]);
                    }
                }
            }
        }

        let _ = mail.call("Send", &[])?;
        let headless = ol
            .get_obj("Explorers")
            .and_then(|e| e.get_i32("Count"))
            .map(|c| c == 0)
            .unwrap_or(false);
        if headless {
            let _ = ns.call("SendAndReceive", &[VARIANT::from(false)]);
            std::thread::sleep(std::time::Duration::from_millis(1500));
        }
        Ok(())
    }

    pub fn save_draft(
        from_email: &str,
        existing_entry_id: Option<&str>,
        to: &[String],
        cc: &[String],
        subject: &str,
        body_text: &str,
        body_html: Option<&str>,
    ) -> Result<OutlookLocalDraftSaved, String> {
        let (_guard, ol, ns) = open_outlook_namespace()?;
        let matched = find_account(&ns, from_email);
        let store = matched
            .as_ref()
            .and_then(|acc| acc.get_obj("DeliveryStore").ok());
        let drafts_folder = resolve_outlook_folder(&ns, store.as_ref(), "draft");

        let mut mail: Option<ComObj> = None;
        if let Some(eid) = existing_entry_id.map(|s| s.trim()).filter(|s| !s.is_empty() && !s.starts_with("draft-")) {
            if let Ok(found) = ns.call_obj("GetItemFromID", &[v_str(eid)]) {
                if found.get_i32("Class").unwrap_or(0) == 43 {
                    mail = Some(found);
                }
            }
        }
        let mail = match mail {
            Some(m) => m,
            None => {
                if let Some(ref df) = drafts_folder {
                    df.get_obj("Items")
                        .and_then(|items| items.call_obj("Add", &[VARIANT::from(0i32)]))
                        .or_else(|_| ol.call_obj("CreateItem", &[VARIANT::from(0i32)]))?
                } else {
                    ol.call_obj("CreateItem", &[VARIANT::from(0i32)])?
                }
            }
        };

        if let Some(ref acc) = matched {
            let _ = mail.put_ref("SendUsingAccount", acc);
        }
        let _ = mail.put("To", v_str(&to.join("; ")));
        let _ = mail.put("CC", v_str(&cc.join("; ")));
        let _ = mail.put("Subject", v_str(subject));
        if let Some(html) = body_html.filter(|h| !h.trim().is_empty()) {
            let _ = mail.put("HTMLBody", v_str(html));
        } else {
            let _ = mail.put("Body", v_str(body_text));
        }
        let _ = mail.call("Save", &[])?;

        let headless = ol
            .get_obj("Explorers")
            .and_then(|e| e.get_i32("Count"))
            .map(|c| c == 0)
            .unwrap_or(false);
        if headless {
            let _ = ns.call("SendAndReceive", &[VARIANT::from(false)]);
            std::thread::sleep(std::time::Duration::from_millis(1200));
        }

        let folder_name = drafts_folder
            .map(|f| f.get_str("Name"))
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Drafts".to_string());
        Ok(OutlookLocalDraftSaved {
            entry_id: mail.get_str("EntryID"),
            folder: format!("Outlook {folder_name}"),
        })
    }

    pub fn delete_draft(entry_id: &str) -> Result<(), String> {
        let trimmed = entry_id.trim();
        if trimmed.is_empty() || trimmed.starts_with("draft-") {
            return Ok(());
        }
        let (_guard, _ol, ns) = open_outlook_namespace()?;
        if let Ok(item) = ns.call_obj("GetItemFromID", &[v_str(trimmed)]) {
            let _ = item.call("Delete", &[]);
        }
        Ok(())
    }

    pub fn move_messages_to_folder(
        items: &[OutlookMoveItemInput],
        target_folder: &str,
    ) -> Result<Vec<OutlookMoveItemResult>, String> {
        if items.is_empty() {
            return Ok(Vec::new());
        }
        let normalized = target_folder.trim().to_lowercase();
        if !matches!(normalized.as_str(), "spam" | "trash" | "inbox" | "archive") {
            return Ok(Vec::new());
        }

        let (_guard, ol, ns) = open_outlook_namespace()?;
        let mut results = Vec::new();

        for entry in items {
            let eid = entry.entry_id.trim();
            if eid.is_empty() || eid.starts_with("draft-") || eid.starts_with("sent-") {
                continue;
            }
            let Ok(item) = ns.call_obj("GetItemFromID", &[v_str(eid)]) else {
                continue;
            };
            let parent = item.get_obj("Parent").ok();
            let store = parent
                .as_ref()
                .and_then(|p| p.get_obj("Store").ok())
                .or_else(|| {
                    find_account(&ns, &entry.account_email)
                        .and_then(|acc| acc.get_obj("DeliveryStore").ok())
                });
            let Some(dest) = resolve_outlook_folder(&ns, store.as_ref(), &normalized) else {
                continue;
            };
            if let Some(ref p) = parent {
                if !p.get_str("EntryID").is_empty()
                    && p.get_str("EntryID") == dest.get_str("EntryID")
                {
                    continue;
                }
            }
            if let Ok(moved) = item.call_obj("Move", &[VARIANT::from(dest.0.clone())]) {
                let new_id = moved.get_str("EntryID");
                if !new_id.is_empty() {
                    results.push(OutlookMoveItemResult {
                        message_id: entry.message_id.clone(),
                        new_entry_id: new_id,
                    });
                }
            }
        }

        if !results.is_empty() {
            let headless = ol
                .get_obj("Explorers")
                .and_then(|e| e.get_i32("Count"))
                .map(|c| c == 0)
                .unwrap_or(false);
            if headless {
                let _ = ns.call("SendAndReceive", &[VARIANT::from(false)]);
                std::thread::sleep(std::time::Duration::from_millis(1000));
            }
        }

        Ok(results)
    }

    pub fn set_messages_read(entry_ids: &[String], is_unread: bool) -> Result<(), String> {
        let valid_ids: Vec<&str> = entry_ids
            .iter()
            .map(|s| s.trim())
            .filter(|t| !t.is_empty() && !t.starts_with("draft-") && !t.starts_with("sent-"))
            .collect();
        if valid_ids.is_empty() {
            return Ok(());
        }
        let (_guard, _ol, ns) = open_outlook_namespace()?;
        for eid in valid_ids {
            if let Ok(item) = ns.call_obj("GetItemFromID", &[v_str(eid)]) {
                if item.get_bool("UnRead").ok() != Some(is_unread) {
                    let _ = item.put("UnRead", VARIANT::from(is_unread));
                    let _ = item.call("Save", &[]);
                }
            }
        }
        Ok(())
    }

    pub fn repair_inline_images(
        items: &[OutlookRepairInput],
    ) -> Result<Vec<OutlookRepairResult>, String> {
        if items.is_empty() {
            return Ok(Vec::new());
        }
        let (_guard, _ol, ns) = open_outlook_namespace()?;
        let mut results = Vec::new();
        for entry in items {
            let eid = entry.entry_id.trim();
            if eid.is_empty() || eid.starts_with("draft-") || eid.starts_with("sent-") {
                continue;
            }
            let Ok(item) = ns.call_obj("GetItemFromID", &[v_str(eid)]) else {
                continue;
            };
            let mut body_html = item.get_str("HTMLBody");
            if body_html.is_empty() {
                continue;
            }
            let (_, replaced_any) =
                resolve_inline_images_and_attachments(&item, &mut body_html, None, false);
            if replaced_any {
                results.push(OutlookRepairResult {
                    message_id: entry.message_id.clone(),
                    body_html,
                });
            }
        }
        Ok(results)
    }
}

#[cfg(target_os = "windows")]
mod ps_fallback {
    use super::*;
    use std::path::PathBuf;
    use std::process::Command;

    struct TempGuard(PathBuf);
    impl Drop for TempGuard {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
        }
    }

    fn temp_path(prefix: &str, ext: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!(
            "marhhub_fb_{}_{}_{}.{}",
            prefix,
            std::process::id(),
            nanos,
            ext
        ))
    }

    fn run_ps_file(script: &str) -> Result<String, String> {
        use std::os::windows::process::CommandExt;

        let full = format!(
            "\u{FEFF}$ErrorActionPreference = 'Stop'\r\n\
             [Console]::InputEncoding = [System.Text.Encoding]::UTF8\r\n\
             [Console]::OutputEncoding = [System.Text.Encoding]::UTF8\r\n\
             $OutputEncoding = [System.Text.Encoding]::UTF8\r\n\
             {}",
            script
        );
        let ps1 = temp_path("script", "ps1");
        let _guard = TempGuard(ps1.clone());
        std::fs::write(&ps1, full.as_bytes()).map_err(|e| e.to_string())?;

        let mut cmd = Command::new("powershell.exe");
        cmd.args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
        ]);
        cmd.arg(&ps1);
        cmd.creation_flags(0x08000000);

        let out = cmd
            .output()
            .map_err(|e| format!("Failed to launch Outlook fallback helper: {e}"))?;
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        if !out.status.success() {
            let detail = if !stderr.is_empty() { stderr } else { stdout };
            return Err(win_com::friendly_outlook_com_error(&detail));
        }
        Ok(stdout)
    }

    pub fn detect_accounts() -> Result<Vec<OutlookLocalAccount>, String> {
        let script = r#"
$ol = New-Object -ComObject Outlook.Application
$ns = $ol.GetNamespace("MAPI")
$list = @()
foreach ($acc in $ns.Accounts) {
    $typeLabel = switch ($acc.AccountType) {
        0 { "Exchange" } 1 { "IMAP" } 2 { "POP3" } 3 { "HTTP" } 4 { "EAS" }
        default { "Other ($($acc.AccountType))" }
    }
    $storeName = ""
    try { if ($acc.DeliveryStore) { $storeName = [string]$acc.DeliveryStore.DisplayName } } catch {}
    $list += [PSCustomObject]@{
        displayName = [string]$acc.DisplayName
        smtpAddress = [string]$acc.SmtpAddress
        accountType = $typeLabel
        storeName   = $storeName
    }
}
if ($list.Count -eq 0) { Write-Output "[]" }
else {
    $j = $list | ConvertTo-Json -Depth 4 -Compress
    if ($list.Count -eq 1) { $j = "[$j]" }
    Write-Output $j
}
"#;
        let stdout = run_ps_file(script)?;
        if stdout.is_empty() {
            return Ok(Vec::new());
        }
        serde_json::from_str(&stdout).map_err(|e| format!("Fallback parse error: {e}"))
    }

    pub fn test_connection(email: &str) -> Result<OutlookLocalTestOutput, String> {
        let req = temp_path("test", "json");
        let _g = TempGuard(req.clone());
        std::fs::write(&req, serde_json::json!({ "email": email.trim() }).to_string())
            .map_err(|e| e.to_string())?;
        let req_esc = req.to_string_lossy().replace('\'', "''");
        let script = format!(
            r#"
$req = Get-Content -LiteralPath '{req_esc}' -Raw -Encoding UTF8 | ConvertFrom-Json
$targetEmail = [string]$req.email
$ol = New-Object -ComObject Outlook.Application
$ns = $ol.GetNamespace("MAPI")
$matched = $null
foreach ($acc in $ns.Accounts) {{
    if ($targetEmail -and ($acc.SmtpAddress -ieq $targetEmail -or $acc.DisplayName -ieq $targetEmail)) {{ $matched = $acc; break }}
}}
if (-not $matched -and $ns.Accounts.Count -gt 0) {{ $matched = $ns.Accounts.Item(1) }}
$inbox = $null
if ($matched -and $matched.DeliveryStore) {{ try {{ $inbox = $matched.DeliveryStore.GetDefaultFolder(6) }} catch {{}} }}
if (-not $inbox) {{ $inbox = $ns.GetDefaultFolder(6) }}
$count = if ($inbox) {{ [int]$inbox.Items.Count }} else {{ 0 }}
$disp = if ($matched) {{ [string]$matched.DisplayName }} else {{ "Default Outlook Profile" }}
$smtp = if ($matched) {{ [string]$matched.SmtpAddress }} else {{ $targetEmail }}
Write-Output (([PSCustomObject]@{{ ok = $true; displayName = $disp; smtpAddress = $smtp; inboxCount = $count; message = "Connected to Classic Outlook ($smtp) — Inbox has $count items." }}) | ConvertTo-Json -Depth 4 -Compress)
"#
        );
        let stdout = run_ps_file(&script)?;
        serde_json::from_str(&stdout).map_err(|e| format!("Fallback parse error: {e}"))
    }

    pub fn fetch_unsynced_messages(
        email: &str,
        limit: usize,
        existing_ids: &HashSet<String>,
        cache_base: &Path,
    ) -> Result<OutlookLocalSyncBatch, String> {
        std::fs::create_dir_all(cache_base).map_err(|e| e.to_string())?;
        let req = temp_path("sync_req", "json");
        let out = temp_path("sync_out", "json");
        let _g1 = TempGuard(req.clone());
        let _g2 = TempGuard(out.clone());
        let payload = serde_json::json!({
            "email": email.trim(),
            "limit": limit.clamp(1, 200),
            "cacheBase": cache_base.to_string_lossy().to_string(),
            "existingIds": existing_ids.iter().collect::<Vec<_>>(),
            "outputPath": out.to_string_lossy().to_string(),
        });
        std::fs::write(&req, payload.to_string()).map_err(|e| e.to_string())?;
        let req_esc = req.to_string_lossy().replace('\'', "''");
        let script = format!(
            r#"
$req = Get-Content -LiteralPath '{req_esc}' -Raw -Encoding UTF8 | ConvertFrom-Json
$targetEmail = [string]$req.email
$limit = [int]$req.limit
$cacheBase = [string]$req.cacheBase
$outputPath = [string]$req.outputPath
$existing = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
foreach ($id in $req.existingIds) {{ if ($id) {{ [void]$existing.Add([string]$id) }} }}
function Sanitize-FileName([string]$name) {{
    if (-not $name) {{ return "file" }}
    $c = ($name -replace '[<>:"/\\|?*\x00-\x1F]', '_').Trim().Trim('.')
    if (-not $c) {{ return "file" }}
    if ($c.Length -gt 120) {{ $c = $c.Substring(0, 120) }}
    return $c
}}
function Get-MapiStr($o, [string]$w, [string]$a) {{
    try {{ $v = $o.PropertyAccessor.GetProperty($w); if ($null -ne $v) {{ return ([string]$v).Trim() }} }} catch {{}}
    if ($a) {{ try {{ $v = $o.PropertyAccessor.GetProperty($a); if ($null -ne $v) {{ return ([string]$v).Trim() }} }} catch {{}} }}
    return ""
}}
function Guess-ImgMime([string]$mt, [string]$fn, [string]$cid) {{
    $m = if ($mt) {{ $mt.Trim().ToLowerInvariant() }} else {{ "" }}
    if ($m.StartsWith("image/")) {{ return $m }}
    $p = if ($fn) {{ $fn.ToLowerInvariant() }} else {{ $cid.ToLowerInvariant() }}
    if ($p -match '\.png(\b|@|$)') {{ return "image/png" }}
    if ($p -match '\.(jpg|jpeg|jfif)(\b|@|$)') {{ return "image/jpeg" }}
    if ($p -match '\.gif(\b|@|$)') {{ return "image/gif" }}
    if ($p -match '\.webp(\b|@|$)') {{ return "image/webp" }}
    if ($p -match '\.bmp(\b|@|$)') {{ return "image/bmp" }}
    return ""
}}
$ol = New-Object -ComObject Outlook.Application
$ns = $ol.GetNamespace("MAPI")
$matched = $null
foreach ($acc in $ns.Accounts) {{
    if ($targetEmail -and ($acc.SmtpAddress -ieq $targetEmail -or $acc.DisplayName -ieq $targetEmail)) {{ $matched = $acc; break }}
}}
if ($targetEmail -and -not $matched) {{
    [System.IO.File]::WriteAllText($outputPath, '{{"messages":[],"remainingUnsynced":0}}', [System.Text.UTF8Encoding]::new($false))
    Write-Output "OK"; exit 0
}}
$store = if ($matched -and $matched.DeliveryStore) {{ $matched.DeliveryStore }} else {{ $ns.DefaultStore }}
$folders = @(
    @{{ key = "inbox"; code = 6; sort = "[ReceivedTime]"; lim = $limit }},
    @{{ key = "sent"; code = 5; sort = "[SentOn]"; lim = [Math]::Min($limit, 30) }},
    @{{ key = "draft"; code = 16; sort = "[LastModificationTime]"; lim = [Math]::Min($limit, 25) }},
    @{{ key = "archive"; code = 0; sort = "[ReceivedTime]"; lim = [Math]::Min($limit, 30) }}
)
$messages = New-Object System.Collections.ArrayList
$remaining = 0
$seen = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
foreach ($fs in $folders) {{
    $fObj = $null
    if ($fs.code -gt 0) {{
        try {{ $fObj = $store.GetDefaultFolder($fs.code) }} catch {{ try {{ $fObj = $ns.GetDefaultFolder($fs.code) }} catch {{}} }}
    }} else {{
        try {{
            foreach ($rf in $store.GetRootFolder().Folders) {{
                $rn = ([string]$rf.Name).Trim().ToLowerInvariant()
                if ($rn -eq "archive" -or $rn -eq "보관함" -or $rn -eq "보관" -or $rn -eq "アーカイブ") {{ $fObj = $rf; break }}
            }}
        }} catch {{}}
    }}
    if (-not $fObj) {{ continue }}
    $items = $null
    try {{ $items = $fObj.Items; try {{ $items.Sort($fs.sort, $true) }} catch {{ try {{ $items.Sort("[ReceivedTime]", $true) }} catch {{}} }} }} catch {{ continue }}
    $tot = 0; try {{ $tot = [int]$items.Count }} catch {{ continue }}
    $maxScan = [Math]::Min($tot, [Math]::Max($fs.lim * 4, 200))
    $got = 0
    for ($i = 1; $i -le $maxScan; $i++) {{
        $it = $null; try {{ $it = $items.Item($i) }} catch {{ continue }}
        if (-not $it) {{ continue }}
        try {{ if ([int]$it.Class -ne 43) {{ continue }} }} catch {{ continue }}
        $eid = ""; try {{ $eid = [string]$it.EntryID }} catch {{ continue }}
        if (-not $eid -or $existing.Contains($eid) -or $seen.Contains($eid)) {{ continue }}
        if ($got -ge $fs.lim) {{ $remaining++; continue }}
        [void]$seen.Add($eid); $got++
        $subj = ""; try {{ $subj = [string]$it.Subject }} catch {{}}; if (-not $subj) {{ $subj = "(No Subject)" }}
        $toStr = ""; try {{ $toStr = [string]$it.To }} catch {{}}
        $ccStr = ""; try {{ $ccStr = [string]$it.CC }} catch {{}}
        $sAddr = ""; try {{ $sAddr = [string]$it.SenderEmailAddress }} catch {{}}
        if (-not $sAddr -and ($fs.key -eq "sent" -or $fs.key -eq "draft")) {{ $sAddr = $targetEmail }}
        $sName = ""; try {{ $sName = [string]$it.SenderName }} catch {{}}
        if ($fs.key -eq "sent" -or $fs.key -eq "draft") {{ if ($toStr) {{ $sName = "To: $toStr" }} }}
        if (-not $sName) {{ $sName = $sAddr }}
        $recvIso = (Get-Date).ToString("yyyy-MM-ddTHH:mm:sszzz")
        try {{
            $dt = if ($fs.key -eq "draft") {{ [DateTime]$it.LastModificationTime }} elseif ($fs.key -eq "sent") {{ [DateTime]$it.SentOn }} else {{ [DateTime]$it.ReceivedTime }}
            if ($dt.Year -ge 1980 -and $dt.Year -le 3000) {{
                if ($dt.Kind -eq [DateTimeKind]::Utc) {{ $dt = $dt.ToLocalTime() }}
                elseif ($dt.Kind -eq [DateTimeKind]::Unspecified) {{ $dt = [DateTime]::SpecifyKind($dt, [DateTimeKind]::Local) }}
                $recvIso = $dt.ToString("yyyy-MM-ddTHH:mm:sszzz")
            }}
        }} catch {{}}
        $unread = $false; if ($fs.key -ne "sent" -and $fs.key -ne "draft") {{ try {{ $unread = [bool]$it.UnRead }} catch {{ $unread = $true }} }}
        $bText = ""; try {{ $bText = [string]$it.Body }} catch {{}}
        $bHtml = ""; try {{ $bHtml = [string]$it.HTMLBody }} catch {{}}
        $rfcId = Get-MapiStr $it "http://schemas.microsoft.com/mapi/proptag/0x1035001F" "http://schemas.microsoft.com/mapi/proptag/0x1035001E"
        $irt = Get-MapiStr $it "http://schemas.microsoft.com/mapi/proptag/0x1042001F" "http://schemas.microsoft.com/mapi/proptag/0x1042001E"
        $refs = Get-MapiStr $it "http://schemas.microsoft.com/mapi/proptag/0x1039001F" "http://schemas.microsoft.com/mapi/proptag/0x1039001E"
        $convId = ""; try {{ $convId = [string]$it.ConversationID }} catch {{}}
        $attList = New-Object System.Collections.ArrayList
        $ac = 0; try {{ $ac = [int]$it.Attachments.Count }} catch {{}}
        if ($ac -gt 0) {{
            $sid = if ($eid.Length -gt 28) {{ $eid.Substring($eid.Length - 28) }} else {{ $eid }}
            $dir = Join-Path $cacheBase (Sanitize-FileName $sid)
            for ($a = 1; $a -le $ac; $a++) {{
                try {{
                    $att = $it.Attachments.Item($a)
                    if ([int]$att.Type -ne 1) {{ continue }}
                    $fn = [string]$att.FileName
                    $hid = $false; try {{ $hid = [bool]$att.PropertyAccessor.GetProperty("http://schemas.microsoft.com/mapi/proptag/0x7FFE000B") }} catch {{}}
                    $cid = (Get-MapiStr $att "http://schemas.microsoft.com/mapi/proptag/0x3712001F" "http://schemas.microsoft.com/mapi/proptag/0x3712001E").Trim('<', '>')
                    $mt = Get-MapiStr $att "http://schemas.microsoft.com/mapi/proptag/0x370E001F" "http://schemas.microsoft.com/mapi/proptag/0x370E001E"
                    $im = Guess-ImgMime $mt $fn $cid
                    if ($im -and $cid -and $bHtml -imatch ("cid:" + [Regex]::Escape($cid))) {{
                        $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("marhhub_fb_cid_" + [Guid]::NewGuid().ToString("N") + ".bin")
                        try {{
                            $att.SaveAsFile($tmp)
                            $fl = [int64](Get-Item -LiteralPath $tmp).Length
                            if ($fl -gt 0 -and $fl -le 3145728) {{
                                $du = "data:$im;base64," + [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($tmp))
                                $bHtml = [Regex]::Replace($bHtml, "(?i)cid:" + [Regex]::Escape($cid), $du)
                            }}
                        }} finally {{ try {{ Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }} catch {{}} }}
                        if ($hid) {{ continue }}
                    }}
                    if ($hid -or -not $fn) {{ continue }}
                    if (-not (Test-Path -LiteralPath $dir)) {{ [void](New-Item -ItemType Directory -Path $dir -Force) }}
                    $dest = Join-Path $dir ("$a`_" + (Sanitize-FileName $fn))
                    if (-not (Test-Path -LiteralPath $dest)) {{ $att.SaveAsFile($dest) }}
                    $sz = [int64](Get-Item -LiteralPath $dest).Length
                    [void]$attList.Add([PSCustomObject]@{{ fileName = $fn; sizeBytes = $sz; localPath = $dest }})
                }} catch {{}}
            }}
        }}
        [void]$messages.Add([PSCustomObject]@{{
            entryId = $eid; triageFolder = $fs.key; subject = $subj; senderName = $sName; senderAddress = $sAddr;
            toRecipients = $toStr; ccRecipients = $ccStr; receivedAt = $recvIso; isUnread = $unread;
            bodyText = $bText; bodyHtml = $bHtml; attachments = @($attList);
            rfcMessageId = $rfcId; inReplyTo = $irt; references = $refs; conversationId = $convId
        }})
    }}
}}
$res = [PSCustomObject]@{{ messages = @($messages); remainingUnsynced = $remaining }}
[System.IO.File]::WriteAllText($outputPath, ($res | ConvertTo-Json -Depth 6 -Compress), [System.Text.UTF8Encoding]::new($false))
Write-Output "OK"
"#
        );
        let _ = run_ps_file(&script)?;
        let raw = std::fs::read_to_string(&out).map_err(|e| e.to_string())?;
        serde_json::from_str(&raw).map_err(|e| format!("Fallback parse error: {e}"))
    }
}

#[cfg(target_os = "windows")]
pub fn detect_accounts() -> Result<Vec<OutlookLocalAccount>, String> {
    match win_com::run_on_sta_thread(win_com::detect_accounts) {
        Ok(v) => Ok(v),
        Err(e) if win_com::should_fallback_out_of_proc(&e) => ps_fallback::detect_accounts(),
        Err(e) => Err(e),
    }
}

#[cfg(target_os = "windows")]
pub fn test_connection(email: &str) -> Result<OutlookLocalTestOutput, String> {
    let email_c = email.to_string();
    match win_com::run_on_sta_thread(move || win_com::test_connection(&email_c)) {
        Ok(v) => Ok(v),
        Err(e) if win_com::should_fallback_out_of_proc(&e) => ps_fallback::test_connection(email),
        Err(e) => Err(e),
    }
}

#[cfg(target_os = "windows")]
pub fn fetch_unsynced_messages(
    email: &str,
    limit: usize,
    existing_ids: &HashSet<String>,
    cache_base: &Path,
) -> Result<OutlookLocalSyncBatch, String> {
    fetch_unsynced_messages_with_progress(email, limit, existing_ids, cache_base, None)
}

#[cfg(target_os = "windows")]
pub fn fetch_unsynced_messages_with_progress(
    email: &str,
    limit: usize,
    existing_ids: &HashSet<String>,
    cache_base: &Path,
    progress: Option<ProgressCallback>,
) -> Result<OutlookLocalSyncBatch, String> {
    let email_c = email.to_string();
    let existing = existing_ids.clone();
    let cache = cache_base.to_path_buf();
    let progress_com = progress.clone();
    match win_com::run_on_sta_thread(move || {
        win_com::fetch_unsynced_messages(&email_c, limit, &existing, &cache, &progress_com)
    }) {
        Ok(v) => Ok(v),
        Err(e) if win_com::should_fallback_out_of_proc(&e) => {
            let first_line = e.lines().next().unwrap_or(&e);
            emit_progress(
                &progress,
                "warn",
                format!("COM: Native COM failed ({first_line}); retrying via PowerShell COM fallback..."),
            );
            let t_ps = Instant::now();
            let res = ps_fallback::fetch_unsynced_messages(email, limit, existing_ids, cache_base);
            match &res {
                Ok(b) => emit_progress(
                    &progress,
                    "info",
                    format!(
                        "PowerShell COM fallback finished in {}ms ({} fetched, {} remaining).",
                        t_ps.elapsed().as_millis(),
                        b.messages.len(),
                        b.remaining_unsynced
                    ),
                ),
                Err(pe) => emit_progress(
                    &progress,
                    "error",
                    format!(
                        "PowerShell COM fallback failed after {}ms: {}",
                        t_ps.elapsed().as_millis(),
                        pe.lines().next().unwrap_or(pe)
                    ),
                ),
            }
            res
        }
        Err(e) => Err(e),
    }
}

#[cfg(target_os = "windows")]
pub fn send_mail(
    from_email: &str,
    to: &[String],
    cc: &[String],
    subject: &str,
    body_text: &str,
    body_html: Option<&str>,
    attachment_paths: &[String],
) -> Result<(), String> {
    let from_email = from_email.to_string();
    let to = to.to_vec();
    let cc = cc.to_vec();
    let subject = subject.to_string();
    let body_text = body_text.to_string();
    let body_html = body_html.map(|s| s.to_string());
    let attachment_paths = attachment_paths.to_vec();
    win_com::run_on_sta_thread(move || {
        win_com::send_mail(
            &from_email,
            &to,
            &cc,
            &subject,
            &body_text,
            body_html.as_deref(),
            &attachment_paths,
        )
    })
}

#[cfg(target_os = "windows")]
pub fn save_draft(
    from_email: &str,
    existing_entry_id: Option<&str>,
    to: &[String],
    cc: &[String],
    subject: &str,
    body_text: &str,
    body_html: Option<&str>,
) -> Result<OutlookLocalDraftSaved, String> {
    let from_email = from_email.to_string();
    let existing_entry_id = existing_entry_id.map(|s| s.to_string());
    let to = to.to_vec();
    let cc = cc.to_vec();
    let subject = subject.to_string();
    let body_text = body_text.to_string();
    let body_html = body_html.map(|s| s.to_string());
    win_com::run_on_sta_thread(move || {
        win_com::save_draft(
            &from_email,
            existing_entry_id.as_deref(),
            &to,
            &cc,
            &subject,
            &body_text,
            body_html.as_deref(),
        )
    })
}

#[cfg(target_os = "windows")]
pub fn delete_draft(entry_id: &str) -> Result<(), String> {
    let entry_id = entry_id.to_string();
    win_com::run_on_sta_thread(move || win_com::delete_draft(&entry_id))
}

#[cfg(target_os = "windows")]
pub fn move_messages_to_folder(
    items: &[OutlookMoveItemInput],
    target_folder: &str,
) -> Result<Vec<OutlookMoveItemResult>, String> {
    let items = items.to_vec();
    let target_folder = target_folder.to_string();
    win_com::run_on_sta_thread(move || win_com::move_messages_to_folder(&items, &target_folder))
}

#[cfg(target_os = "windows")]
pub fn set_messages_read(entry_ids: &[String], is_unread: bool) -> Result<(), String> {
    let entry_ids = entry_ids.to_vec();
    win_com::run_on_sta_thread(move || win_com::set_messages_read(&entry_ids, is_unread))
}

#[cfg(target_os = "windows")]
pub fn repair_inline_images(
    items: &[OutlookRepairInput],
) -> Result<Vec<OutlookRepairResult>, String> {
    let items = items.to_vec();
    win_com::run_on_sta_thread(move || win_com::repair_inline_images(&items))
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;

    #[test]
    #[ignore]
    fn smoke_outlook_com_detect_accounts() {
        let accs = detect_accounts().expect("detect_accounts failed");
        println!("Detected {} Outlook accounts: {:#?}", accs.len(), accs);
        if let Some(first) = accs.first() {
            let res = test_connection(&first.smtp_address).expect("test_connection failed");
            println!("test_connection: {:#?}", res);
        }
    }
}
