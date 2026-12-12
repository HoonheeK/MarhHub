import type { UnifiedMessage } from "./models";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Renders a print-ready document (Header block + HTML or Plain Text body)
 * inside a hidden iframe and invokes the OS Print / Save-as-PDF dialog.
 */
export function exportMessageToPdf(message: UnifiedMessage): void {
  const safeTitle =
    (message.subject || "Email").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim() || "Email";

  const hasHtml = Boolean(message.bodyHtml && message.bodyHtml.trim().length > 0);
  const bodyBlock = hasHtml
    ? `<div class="mail-body-html">${message.bodyHtml}</div>`
    : `<pre class="mail-body-text">${escapeHtml(message.bodyText || "")}</pre>`;

  const attNames =
    message.attachments.length > 0
      ? message.attachments.map((a) => escapeHtml(a.fileName)).join(", ")
      : "None";

  const printableDoc = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(safeTitle)}</title>
<style>
  @page {
    margin: 14mm;
  }
  * {
    box-sizing: border-box;
  }
  body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #0f172a;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif;
    font-size: 13px;
    line-height: 1.55;
  }
  .mail-header {
    border-bottom: 2px solid #cbd5e1;
    padding-bottom: 10px;
    margin-bottom: 16px;
  }
  .mail-subject {
    margin: 0 0 8px 0;
    font-size: 18px;
    font-weight: 700;
    color: #0f172a;
  }
  .mail-meta {
    display: grid;
    grid-template-columns: 82px 1fr;
    gap: 3px 8px;
    font-size: 12px;
    color: #334155;
  }
  .mail-meta .label {
    font-weight: 600;
    color: #64748b;
  }
  .mail-body-html img {
    max-width: 100%;
    height: auto;
  }
  .mail-body-html table {
    max-width: 100% !important;
  }
  .mail-body-text {
    white-space: pre-wrap;
    word-break: break-word;
    font-family: inherit;
    font-size: 13px;
    margin: 0;
  }
</style>
</head>
<body>
  <div class="mail-header">
    <h1 class="mail-subject">${escapeHtml(message.subject || "(No Subject)")}</h1>
    <div class="mail-meta">
      <div class="label">From</div>
      <div>${escapeHtml(message.senderName)} &lt;${escapeHtml(message.senderAddress)}&gt;</div>
      <div class="label">Date</div>
      <div>${escapeHtml(message.receivedAt.slice(0, 19).replace("T", " "))}</div>
      <div class="label">Attachments</div>
      <div>${attNames}</div>
    </div>
  </div>
  ${bodyBlock}
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 500);
  };

  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) {
      cleanup();
      return;
    }
    win.onafterprint = cleanup;
    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } finally {
        // Fallback cleanup if onafterprint does not fire
        setTimeout(cleanup, 30000);
      }
    }, 150);
  };

  iframe.srcdoc = printableDoc;
}
