use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;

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
pub fn send_mail(
    _from_email: &str,
    _to: &[String],
    _cc: &[String],
    _subject: &str,
    _body_text: &str,
    _body_html: Option<&str>,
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
    use windows::Win32::Foundation::{RPC_E_CHANGED_MODE, S_FALSE, S_OK};
    use windows::Win32::System::Com::{
        CLSIDFromProgID, CoCreateInstance, IDispatch, CLSCTX_LOCAL_SERVER, DISPATCH_FLAGS,
        DISPATCH_METHOD, DISPATCH_PROPERTYGET, DISPATCH_PROPERTYPUT, DISPATCH_PROPERTYPUTREF,
        DISPPARAMS,
    };
    use windows::Win32::System::Ole::{
        GetActiveObject, OleInitialize, OleUninitialize, DISPID_PROPERTYPUT,
    };
    use windows::Win32::System::Variant::{VARIANT, VT_DATE};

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
        fn create_outlook() -> Result<Self, String> {
            let prog_id: Vec<u16> = "Outlook.Application"
                .encode_utf16()
                .chain(std::iter::once(0))
                .collect();
            let clsid = unsafe { CLSIDFromProgID(PCWSTR(prog_id.as_ptr())) }
                .map_err(|e| friendly_outlook_com_error(&format!("CLSIDFromProgID: {e}")))?;

            // 1) Attach directly to an already-running Classic Outlook instance via ROT
            let mut active_unk = None;
            if unsafe { GetActiveObject(&clsid, None, &mut active_unk) }.is_ok() {
                if let Some(unk) = active_unk {
                    if let Ok(disp) = unk.cast::<IDispatch>() {
                        return Ok(Self(disp));
                    }
                }
            }

            // 2) Create via IUnknown first (same as .NET Activator.CreateInstance / PowerShell New-Object),
            //    then QueryInterface to IDispatch.
            let unk: IUnknown = unsafe { CoCreateInstance(&clsid, None, CLSCTX_LOCAL_SERVER) }
                .map_err(|e| friendly_outlook_com_error(&format!("CoCreateInstance(IUnknown): {e}")))?;
            let disp: IDispatch = unk
                .cast::<IDispatch>()
                .map_err(|e| friendly_outlook_com_error(&format!("QueryInterface(IDispatch): {e}")))?;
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

    fn friendly_outlook_com_error(raw: &str) -> String {
        let lower = raw.to_lowercase();
        if lower.contains("80040154")
            || lower.contains("class not registered")
            || lower.contains("800401f3")
        {
            return format!(
                "Classic Outlook (Desktop) COM object could not be initialized. Ensure Microsoft Classic Outlook is installed (New Outlook web app does not support COM).\n\nDetail: {}",
                raw
            );
        }
        if lower.contains("80080005")
            || lower.contains("server execution failed")
            || lower.contains("800401e3")
        {
            return format!(
                "Could not attach to Classic Outlook. Make sure Classic Outlook and MarhHub are running with the same Windows privilege level (both as normal user, not Run as Administrator).\n\nDetail: {}",
                raw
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
        let guard = ComGuard::init()?;
        let ol = ComObj::create_outlook()?;
        let ns = ol.call_obj("GetNamespace", &[v_str("MAPI")])?;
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
    ) -> Result<OutlookLocalSyncBatch, String> {
        std::fs::create_dir_all(cache_base).map_err(|e| e.to_string())?;
        let (_guard, ol, ns) = open_outlook_namespace()?;

        let target_email = email.trim();
        let matched = find_account(&ns, target_email);
        if !target_email.is_empty() && matched.is_none() {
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
        let _ = ns.call("SendAndReceive", &[VARIANT::from(false)]);
        std::thread::sleep(std::time::Duration::from_millis(if was_headless {
            2500
        } else {
            800
        }));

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
            let Some(folder_obj) = resolve_outlook_folder(&ns, store.as_ref(), triage_key) else {
                continue;
            };
            let Ok(items) = folder_obj.get_obj("Items") else {
                continue;
            };
            if items
                .call("Sort", &[v_str(sort_prop), VARIANT::from(true)])
                .is_err()
            {
                let _ = items.call("Sort", &[v_str("[ReceivedTime]"), VARIANT::from(true)]);
            }

            let total = items.get_i32("Count").unwrap_or(0).max(0) as usize;
            if total == 0 {
                continue;
            }
            let max_scan = total.min((folder_limit * 4).max(200));
            let mut folder_fetched = 0usize;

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
        }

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
pub fn detect_accounts() -> Result<Vec<OutlookLocalAccount>, String> {
    win_com::run_on_sta_thread(win_com::detect_accounts)
}

#[cfg(target_os = "windows")]
pub fn test_connection(email: &str) -> Result<OutlookLocalTestOutput, String> {
    let email = email.to_string();
    win_com::run_on_sta_thread(move || win_com::test_connection(&email))
}

#[cfg(target_os = "windows")]
pub fn fetch_unsynced_messages(
    email: &str,
    limit: usize,
    existing_ids: &HashSet<String>,
    cache_base: &Path,
) -> Result<OutlookLocalSyncBatch, String> {
    let email = email.to_string();
    let existing = existing_ids.clone();
    let cache = cache_base.to_path_buf();
    win_com::run_on_sta_thread(move || {
        win_com::fetch_unsynced_messages(&email, limit, &existing, &cache)
    })
}

#[cfg(target_os = "windows")]
pub fn send_mail(
    from_email: &str,
    to: &[String],
    cc: &[String],
    subject: &str,
    body_text: &str,
    body_html: Option<&str>,
) -> Result<(), String> {
    let from_email = from_email.to_string();
    let to = to.to_vec();
    let cc = cc.to_vec();
    let subject = subject.to_string();
    let body_text = body_text.to_string();
    let body_html = body_html.map(|s| s.to_string());
    win_com::run_on_sta_thread(move || {
        win_com::send_mail(
            &from_email,
            &to,
            &cc,
            &subject,
            &body_text,
            body_html.as_deref(),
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
