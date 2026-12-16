export type SyncLogLevel = "info" | "step" | "success" | "warn" | "error";

export interface SyncLogEntry {
  id: string;
  timestamp: string;
  accountId?: string;
  accountLabel?: string;
  provider?: string;
  level: SyncLogLevel;
  message: string;
  detail?: string;
}

export type SyncAccountStatus =
  | "pending"
  | "syncing"
  | "done"
  | "skipped"
  | "error"
  | "stopped";

export interface SyncAccountProgress {
  accountId: string;
  label: string;
  email: string;
  provider: string;
  status: SyncAccountStatus;
  fetchedCount: number;
  newCount: number;
  remainingCount: number;
  batchCount: number;
  error?: string;
}

export interface SyncSessionSnapshot {
  runId: string;
  startedAt: string;
  finishedAt?: string | null;
  isRunning: boolean;
  wasCancelled: boolean;
  summary: string;
  totalFetched: number;
  totalNew: number;
  accounts: SyncAccountProgress[];
  entries: SyncLogEntry[];
}

export const SYNC_LOG_STORAGE_KEY = "marhhub_sync_log_snapshot_v1";

export function nowHms(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function loadSyncLogSnapshot(): SyncSessionSnapshot | null {
  try {
    const raw = localStorage.getItem(SYNC_LOG_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SyncSessionSnapshot;
  } catch {
    return null;
  }
}

export function saveSyncLogSnapshot(snapshot: SyncSessionSnapshot): void {
  try {
    localStorage.setItem(SYNC_LOG_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore quota errors
  }
  window.dispatchEvent(
    new CustomEvent<SyncSessionSnapshot>("marhhub:sync-log-local", { detail: snapshot })
  );
}

export function formatSyncLogPlainText(snapshot: SyncSessionSnapshot): string {
  const lines: string[] = [];
  lines.push(`=== MarhHub Mail Sync Log (${snapshot.startedAt}) ===`);
  lines.push(`Status: ${snapshot.isRunning ? "Running" : snapshot.summary}`);
  lines.push(`Totals: Fetched ${snapshot.totalFetched}, New ${snapshot.totalNew}`);
  lines.push("");
  lines.push("--- Accounts ---");
  for (const a of snapshot.accounts) {
    lines.push(
      `[${a.status.toUpperCase()}] ${a.label} (${a.provider}) — fetched: ${a.fetchedCount}, new: ${a.newCount}, remaining: ${a.remainingCount}${a.error ? ` | ERROR: ${a.error}` : ""}`
    );
  }
  lines.push("");
  lines.push("--- Steps ---");
  for (const e of snapshot.entries) {
    const acct = e.accountLabel ? ` [${e.accountLabel}]` : "";
    lines.push(`${e.timestamp} [${e.level.toUpperCase()}]${acct} ${e.message}`);
    if (e.detail) {
      lines.push(`  Detail: ${e.detail}`);
    }
  }
  return lines.join("\n");
}
