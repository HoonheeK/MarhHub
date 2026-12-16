import type { UnifiedMessage } from "./models";

function stripHtmlToReadableText(html: string): string {
  if (!html) return "";
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    doc.querySelectorAll("script, style, noscript").forEach((el) => el.remove());
    return (doc.body?.innerText || doc.body?.textContent || "").trim();
  } catch {
    return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }
}

export function buildMarkdownExportFilename(message: UnifiedMessage): string {
  const datePart = (() => {
    try {
      const d = new Date(message.receivedAt);
      if (!isNaN(d.getTime())) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${y}${m}${day}`;
      }
    } catch {}
    return "email";
  })();

  const safeSubj = (message.subject || "No_Subject")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);

  return `${datePart}_${safeSubj || "Email"}.md`;
}

export function formatMessageToMarkdown(message: UnifiedMessage): string {
  const subject = message.subject?.trim() || "(No Subject)";
  const fromLine = message.senderName
    ? `${message.senderName} <${message.senderAddress || ""}>`
    : message.senderAddress || "Unknown";
  const received = (() => {
    try {
      const d = new Date(message.receivedAt);
      return isNaN(d.getTime()) ? message.receivedAt : d.toLocaleString();
    } catch {
      return message.receivedAt;
    }
  })();

  const bodyRaw =
    (message.bodyText && message.bodyText.trim()) ||
    stripHtmlToReadableText(message.bodyHtml || "") ||
    message.snippet ||
    "";

  const lines: string[] = [
    `# ${subject}`,
    "",
    `- **From:** ${fromLine}`,
  ];
  if (message.toRecipients?.trim()) {
    lines.push(`- **To:** ${message.toRecipients.trim()}`);
  }
  if (message.ccRecipients?.trim()) {
    lines.push(`- **Cc:** ${message.ccRecipients.trim()}`);
  }
  lines.push(`- **Date:** ${received}`);
  lines.push(`- **Provider:** ${message.provider}`);
  if (message.tags && message.tags.length > 0) {
    lines.push(`- **Tags:** ${message.tags.join(", ")}`);
  }

  if (message.attachments && message.attachments.length > 0) {
    lines.push("", "## Attachments", "");
    for (const att of message.attachments) {
      const sizeKb = att.sizeBytes ? ` (${Math.max(1, Math.round(att.sizeBytes / 1024))} KB)` : "";
      const pathHint = att.sourceLocalPath ? ` — \`${att.sourceLocalPath}\`` : "";
      lines.push(`- ${att.fileName}${sizeKb}${pathHint}`);
    }
  }

  lines.push("", "---", "", bodyRaw, "");
  return lines.join("\n");
}
