import { getPlatformAdapter } from "../adapters";

export interface AppErrorRecord {
  title: string;
  detail: string;
  context?: string;
  timestamp: string;
}

export function formatErrorDetail(err: unknown): string {
  if (typeof err === "string") {
    return err;
  }
  if (err instanceof Error) {
    return err.stack && !err.stack.includes(err.message)
      ? `${err.message}\n${err.stack}`
      : err.message;
  }
  if (err && typeof err === "object") {
    const anyErr = err as Record<string, unknown>;
    if (typeof anyErr.message === "string" && anyErr.message.trim()) {
      return anyErr.message;
    }
    try {
      return JSON.stringify(err, null, 2);
    } catch {
      return String(err);
    }
  }
  return String(err);
}

export function formatErrorClipboardPayload(record: AppErrorRecord): string {
  const lines = [
    `[MarhHub Error Report]`,
    `Operation : ${record.title}`,
    `Timestamp : ${record.timestamp}`,
  ];
  if (record.context) {
    lines.push(`Context   : ${record.context}`);
  }
  lines.push(`Details   : ${record.detail}`);
  return lines.join("\n");
}

/**
 * Triple-fallback clipboard copy so copying an error NEVER fails:
 * 1) PlatformAdapter (`@tauri-apps/plugin-clipboard-manager` in Tauri)
 * 2) Browser `navigator.clipboard.writeText`
 * 3) Classic DOM `<textarea>` selection copy
 */
export async function copyTextGuaranteed(text: string): Promise<boolean> {
  try {
    await getPlatformAdapter().copyToClipboard(text);
    return true;
  } catch {
    // fallback 2
  }

  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback 3
  }

  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
