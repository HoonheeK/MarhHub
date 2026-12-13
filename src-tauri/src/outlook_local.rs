use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Command;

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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookLocalMessage {
    pub entry_id: String,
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
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlookLocalSyncBatch {
    pub messages: Vec<OutlookLocalMessage>,
    pub remaining_unsynced: usize,
}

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

#[cfg(target_os = "windows")]
fn encode_ps_utf16le(script: &str) -> String {
    let mut bytes = Vec::with_capacity(script.len() * 2);
    for unit in script.encode_utf16() {
        bytes.extend_from_slice(&unit.to_le_bytes());
    }
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

#[cfg(target_os = "windows")]
fn run_powershell_utf8(script: &str) -> Result<String, String> {
    use std::os::windows::process::CommandExt;

    let full_script = format!(
        "$ErrorActionPreference = 'Stop'\n\
         [Console]::InputEncoding = [System.Text.Encoding]::UTF8\n\
         [Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n\
         $OutputEncoding = [System.Text.Encoding]::UTF8\n\
         {}",
        script
    );
    let encoded = encode_ps_utf16le(&full_script);

    let mut cmd = Command::new("powershell.exe");
    cmd.args([
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-EncodedCommand",
        &encoded,
    ]);
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to launch PowerShell for Outlook COM bridge: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();

    if !output.status.success() {
        let detail = if !stderr.is_empty() {
            stderr
        } else if !stdout.is_empty() {
            stdout
        } else {
            format!("PowerShell exited with status {}", output.status)
        };
        return Err(friendly_outlook_com_error(&detail));
    }

    Ok(stdout)
}

#[cfg(target_os = "windows")]
fn friendly_outlook_com_error(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("80040154") || lower.contains("class not registered") || lower.contains("outlook.application") && lower.contains("cannot load") {
        return format!(
            "Classic Outlook (Desktop) COM object could not be initialized. Ensure Microsoft Classic Outlook is installed (New Outlook web app does not support COM).\n\nDetail: {}",
            raw
        );
    }
    if lower.contains("80080005") || lower.contains("server execution failed") || lower.contains("800401e3") {
        return format!(
            "Could not attach to Classic Outlook. Make sure Classic Outlook and MarhHub are running with the same Windows privilege level (both as normal user, not Run as Administrator).\n\nDetail: {}",
            raw
        );
    }
    raw.to_string()
}

#[cfg(target_os = "windows")]
fn temp_json_path(prefix: &str) -> PathBuf {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    std::env::temp_dir().join(format!(
        "marhhub_{}_{}_{}.json",
        prefix,
        std::process::id(),
        nanos
    ))
}

#[cfg(target_os = "windows")]
struct TempFileGuard(PathBuf);

#[cfg(target_os = "windows")]
impl Drop for TempFileGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

#[cfg(target_os = "windows")]
pub fn detect_accounts() -> Result<Vec<OutlookLocalAccount>, String> {
    let script = r#"
$ol = New-Object -ComObject Outlook.Application
$ns = $ol.GetNamespace("MAPI")
$list = @()
foreach ($acc in $ns.Accounts) {
    $typeLabel = switch ($acc.AccountType) {
        0 { "Exchange" }
        1 { "IMAP" }
        2 { "POP3" }
        3 { "HTTP" }
        4 { "EAS" }
        default { "Other ($($acc.AccountType))" }
    }
    $storeName = ""
    try {
        if ($acc.DeliveryStore) { $storeName = [string]$acc.DeliveryStore.DisplayName }
    } catch {}
    $list += [PSCustomObject]@{
        displayName = [string]$acc.DisplayName
        smtpAddress = [string]$acc.SmtpAddress
        accountType = $typeLabel
        storeName   = $storeName
    }
}
if ($list.Count -eq 0) {
    Write-Output "[]"
} else {
    $json = $list | ConvertTo-Json -Depth 4 -Compress
    if ($list.Count -eq 1) { $json = "[$json]" }
    Write-Output $json
}
"#;

    let stdout = run_powershell_utf8(script)?;
    if stdout.is_empty() {
        return Ok(Vec::new());
    }
    serde_json::from_str::<Vec<OutlookLocalAccount>>(&stdout)
        .map_err(|e| format!("Failed to parse Outlook accounts JSON: {} (raw: {})", e, stdout))
}

#[cfg(target_os = "windows")]
pub fn test_connection(email: &str) -> Result<OutlookLocalTestOutput, String> {
    let req_path = temp_json_path("outlook_test");
    let _guard = TempFileGuard(req_path.clone());
    let payload = serde_json::json!({ "email": email.trim() });
    std::fs::write(&req_path, payload.to_string()).map_err(|e| e.to_string())?;

    let req_path_escaped = req_path.to_string_lossy().replace('\'', "''");
    let script = format!(
        r#"
$req = Get-Content -LiteralPath '{req_path}' -Raw -Encoding UTF8 | ConvertFrom-Json
$targetEmail = [string]$req.email
$ol = New-Object -ComObject Outlook.Application
$ns = $ol.GetNamespace("MAPI")
$matched = $null
foreach ($acc in $ns.Accounts) {{
    if ($targetEmail -and ($acc.SmtpAddress -ieq $targetEmail -or $acc.DisplayName -ieq $targetEmail)) {{
        $matched = $acc
        break
    }}
}}
if (-not $matched -and $ns.Accounts.Count -gt 0) {{
    $matched = $ns.Accounts.Item(1)
}}
$inbox = $null
if ($matched -and $matched.DeliveryStore) {{
    try {{ $inbox = $matched.DeliveryStore.GetDefaultFolder(6) }} catch {{}}
}}
if (-not $inbox) {{
    $inbox = $ns.GetDefaultFolder(6)
}}
$count = 0
if ($inbox) {{ $count = [int]$inbox.Items.Count }}
$disp = if ($matched) {{ [string]$matched.DisplayName }} else {{ "Default Outlook Profile" }}
$smtp = if ($matched) {{ [string]$matched.SmtpAddress }} else {{ $targetEmail }}
$res = [PSCustomObject]@{{
    ok          = $true
    displayName = $disp
    smtpAddress = $smtp
    inboxCount  = $count
    message     = "Connected to Classic Outlook ($smtp) — Inbox has $count items."
}}
Write-Output ($res | ConvertTo-Json -Depth 4 -Compress)
"#,
        req_path = req_path_escaped
    );

    let stdout = run_powershell_utf8(&script)?;
    serde_json::from_str::<OutlookLocalTestOutput>(&stdout)
        .map_err(|e| format!("Failed to parse Outlook test result: {} (raw: {})", e, stdout))
}

#[cfg(target_os = "windows")]
pub fn fetch_unsynced_messages(
    email: &str,
    limit: usize,
    existing_ids: &HashSet<String>,
    cache_base: &Path,
) -> Result<OutlookLocalSyncBatch, String> {
    std::fs::create_dir_all(cache_base).map_err(|e| e.to_string())?;

    let req_path = temp_json_path("outlook_sync_req");
    let out_path = temp_json_path("outlook_sync_out");
    let _guard_req = TempFileGuard(req_path.clone());
    let _guard_out = TempFileGuard(out_path.clone());

    let existing_vec: Vec<&String> = existing_ids.iter().collect();
    let payload = serde_json::json!({
        "email": email.trim(),
        "limit": limit.max(1).min(200),
        "cacheBase": cache_base.to_string_lossy().to_string(),
        "existingIds": existing_vec,
        "outputPath": out_path.to_string_lossy().to_string(),
    });
    std::fs::write(&req_path, payload.to_string()).map_err(|e| e.to_string())?;

    let req_path_escaped = req_path.to_string_lossy().replace('\'', "''");
    let script = format!(
        r#"
$req = Get-Content -LiteralPath '{req_path}' -Raw -Encoding UTF8 | ConvertFrom-Json
$targetEmail = [string]$req.email
$limit = [int]$req.limit
$cacheBase = [string]$req.cacheBase
$outputPath = [string]$req.outputPath

$existing = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
foreach ($id in $req.existingIds) {{
    if ($id) {{ [void]$existing.Add([string]$id) }}
}}

function Sanitize-FileName([string]$name) {{
    if (-not $name) {{ return "file" }}
    $clean = $name -replace '[<>:"/\\|?*\x00-\x1F]', '_'
    $clean = $clean.Trim().Trim('.')
    if (-not $clean) {{ return "file" }}
    if ($clean.Length -gt 120) {{ $clean = $clean.Substring(0, 120) }}
    return $clean
}}

function Resolve-SenderSmtp($mailItem) {{
    try {{
        $addrType = [string]$mailItem.SenderEmailType
        if ($addrType -eq "EX") {{
            $sender = $mailItem.Sender
            if ($sender) {{
                try {{
                    $exUser = $sender.GetExchangeUser()
                    if ($exUser -and $exUser.PrimarySmtpAddress) {{
                        return [string]$exUser.PrimarySmtpAddress
                    }}
                }} catch {{}}
                try {{
                    $smtpProp = $sender.PropertyAccessor.GetProperty("http://schemas.microsoft.com/mapi/proptag/0x39FE001E")
                    if ($smtpProp) {{ return [string]$smtpProp }}
                }} catch {{}}
            }}
        }}
        return [string]$mailItem.SenderEmailAddress
    }} catch {{
        return ""
    }}
}}

$ol = New-Object -ComObject Outlook.Application
$ns = $ol.GetNamespace("MAPI")

$matched = $null
foreach ($acc in $ns.Accounts) {{
    if ($targetEmail -and ($acc.SmtpAddress -ieq $targetEmail -or $acc.DisplayName -ieq $targetEmail)) {{
        $matched = $acc
        break
    }}
}}
$inbox = $null
if ($matched -and $matched.DeliveryStore) {{
    try {{ $inbox = $matched.DeliveryStore.GetDefaultFolder(6) }} catch {{}}
}}
if (-not $inbox) {{
    $inbox = $ns.GetDefaultFolder(6)
}}
if (-not $inbox) {{
    throw "Could not access Outlook Inbox folder."
}}

$items = $inbox.Items
$items.Sort("[ReceivedTime]", $true)
$total = [int]$items.Count
$maxScan = [Math]::Min($total, [Math]::Max($limit * 4, 250))

$messages = New-Object System.Collections.ArrayList
$remainingUnsynced = 0

for ($i = 1; $i -le $maxScan; $i++) {{
    $item = $null
    try {{ $item = $items.Item($i) }} catch {{ continue }}
    if (-not $item) {{ continue }}
    # 43 = olMail
    $cls = 0
    try {{ $cls = [int]$item.Class }} catch {{ continue }}
    if ($cls -ne 43) {{ continue }}

    $entryId = ""
    try {{ $entryId = [string]$item.EntryID }} catch {{ continue }}
    if (-not $entryId) {{ continue }}
    if ($existing.Contains($entryId)) {{ continue }}

    if ($messages.Count -ge $limit) {{
        $remainingUnsynced++
        continue
    }}

    $subj = ""
    try {{ $subj = [string]$item.Subject }} catch {{}}
    if (-not $subj) {{ $subj = "(No Subject)" }}

    $senderName = ""
    try {{ $senderName = [string]$item.SenderName }} catch {{}}
    $senderAddr = Resolve-SenderSmtp $item
    if (-not $senderName) {{ $senderName = $senderAddr }}

    $toStr = ""
    try {{ $toStr = [string]$item.To }} catch {{}}
    $ccStr = ""
    try {{ $ccStr = [string]$item.CC }} catch {{}}

    $recvIso = (Get-Date).ToUniversalTime().ToString("o")
    try {{ $recvIso = ([DateTime]$item.ReceivedTime).ToUniversalTime().ToString("o") }} catch {{}}

    $unread = $true
    try {{ $unread = [bool]$item.UnRead }} catch {{}}

    $bodyText = ""
    try {{ $bodyText = [string]$item.Body }} catch {{}}
    $bodyHtml = ""
    try {{ $bodyHtml = [string]$item.HTMLBody }} catch {{}}

    $attList = New-Object System.Collections.ArrayList
    $attCount = 0
    try {{ $attCount = [int]$item.Attachments.Count }} catch {{}}
    if ($attCount -gt 0) {{
        $shortId = if ($entryId.Length -gt 28) {{ $entryId.Substring($entryId.Length - 28) }} else {{ $entryId }}
        $msgCacheDir = Join-Path $cacheBase (Sanitize-FileName $shortId)
        for ($a = 1; $a -le $attCount; $a++) {{
            try {{
                $att = $item.Attachments.Item($a)
                # Type 1 = olByValue (regular file attachment)
                if ([int]$att.Type -ne 1) {{ continue }}
                $rawName = [string]$att.FileName
                if (-not $rawName) {{ continue }}
                # Skip inline CID images if hidden flag is set
                $isHidden = $false
                try {{
                    $isHidden = [bool]$att.PropertyAccessor.GetProperty("http://schemas.microsoft.com/mapi/proptag/0x7FFE000B")
                }} catch {{}}
                if ($isHidden) {{ continue }}

                if (-not (Test-Path -LiteralPath $msgCacheDir)) {{
                    [void](New-Item -ItemType Directory -Path $msgCacheDir -Force)
                }}
                $safeName = Sanitize-FileName $rawName
                $destPath = Join-Path $msgCacheDir ("$a`_" + $safeName)
                if (-not (Test-Path -LiteralPath $destPath)) {{
                    $att.SaveAsFile($destPath)
                }}
                $sizeBytes = 0
                try {{ $sizeBytes = [int64](Get-Item -LiteralPath $destPath).Length }} catch {{}}
                [void]$attList.Add([PSCustomObject]@{{
                    fileName  = $rawName
                    sizeBytes = $sizeBytes
                    localPath = $destPath
                }})
            }} catch {{}}
        }}
    }}

    [void]$messages.Add([PSCustomObject]@{{
        entryId       = $entryId
        subject       = $subj
        senderName    = $senderName
        senderAddress = $senderAddr
        toRecipients  = $toStr
        ccRecipients  = $ccStr
        receivedAt    = $recvIso
        isUnread      = $unread
        bodyText      = $bodyText
        bodyHtml      = $bodyHtml
        attachments   = @($attList)
    }})
}}

$outObj = [PSCustomObject]@{{
    messages          = @($messages)
    remainingUnsynced = $remainingUnsynced
}}
$jsonText = $outObj | ConvertTo-Json -Depth 6 -Compress
[System.IO.File]::WriteAllText($outputPath, $jsonText, [System.Text.UTF8Encoding]::new($false))
Write-Output "OK"
"#,
        req_path = req_path_escaped
    );

    let _ = run_powershell_utf8(&script)?;
    let raw = std::fs::read_to_string(&out_path)
        .map_err(|e| format!("Failed to read Outlook sync output: {}", e))?;
    serde_json::from_str::<OutlookLocalSyncBatch>(&raw)
        .map_err(|e| format!("Failed to parse Outlook sync JSON: {}", e))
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
    let req_path = temp_json_path("outlook_send");
    let _guard = TempFileGuard(req_path.clone());
    let payload = serde_json::json!({
        "fromEmail": from_email.trim(),
        "to": to,
        "cc": cc,
        "subject": subject,
        "bodyText": body_text,
        "bodyHtml": body_html.unwrap_or(""),
    });
    std::fs::write(&req_path, payload.to_string()).map_err(|e| e.to_string())?;

    let req_path_escaped = req_path.to_string_lossy().replace('\'', "''");
    let script = format!(
        r#"
$req = Get-Content -LiteralPath '{req_path}' -Raw -Encoding UTF8 | ConvertFrom-Json
$ol = New-Object -ComObject Outlook.Application
$ns = $ol.GetNamespace("MAPI")
$mail = $ol.CreateItem(0)

$fromEmail = [string]$req.fromEmail
if ($fromEmail) {{
    foreach ($acc in $ns.Accounts) {{
        if ($acc.SmtpAddress -ieq $fromEmail -or $acc.DisplayName -ieq $fromEmail) {{
            try {{ $mail.SendUsingAccount = $acc }} catch {{}}
            break
        }}
    }}
}}

$mail.To = ($req.to -join "; ")
if ($req.cc -and $req.cc.Count -gt 0) {{
    $mail.CC = ($req.cc -join "; ")
}}
$mail.Subject = [string]$req.subject
$html = [string]$req.bodyHtml
if ($html -and $html.Trim().Length -gt 0) {{
    $mail.HTMLBody = $html
}} else {{
    $mail.Body = [string]$req.bodyText
}}
$mail.Send()
Write-Output "SENT"
"#,
        req_path = req_path_escaped
    );

    let _ = run_powershell_utf8(&script)?;
    Ok(())
}
