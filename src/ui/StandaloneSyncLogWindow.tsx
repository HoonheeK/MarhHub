import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Square,
  X,
  XCircle,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import {
  formatSyncLogPlainText,
  loadSyncLogSnapshot,
  SYNC_LOG_STORAGE_KEY,
  type SyncAccountStatus,
  type SyncLogEntry,
  type SyncSessionSnapshot,
} from "../core/syncLog";
import { ProviderBadge } from "./ProviderBadge";
import type { ProviderType } from "../core/models";

function accountStatusStyle(status: SyncAccountStatus): {
  label: string;
  cls: string;
} {
  switch (status) {
    case "syncing":
      return {
        label: "Syncing...",
        cls: "bg-sky-500/20 border-sky-400/40 text-sky-300",
      };
    case "done":
      return {
        label: "Done",
        cls: "bg-emerald-500/20 border-emerald-400/40 text-emerald-300",
      };
    case "error":
      return {
        label: "Error",
        cls: "bg-rose-500/20 border-rose-400/40 text-rose-300",
      };
    case "skipped":
      return {
        label: "Skipped",
        cls: "bg-slate-700/60 border-slate-600 text-slate-400",
      };
    case "stopped":
      return {
        label: "Stopped",
        cls: "bg-amber-500/20 border-amber-400/40 text-amber-300",
      };
    default:
      return {
        label: "Queued",
        cls: "bg-slate-800 border-slate-700 text-slate-400",
      };
  }
}

export const StandaloneSyncLogWindow: React.FC = () => {
  const adapter = getPlatformAdapter();
  const isDesktop = adapter.env === "tauri-windows";
  const [snapshot, setSnapshot] = useState<SyncSessionSnapshot | null>(() =>
    loadSyncLogSnapshot()
  );
  const [filter, setFilter] = useState<"all" | "error" | "success">("all");
  const [copied, setCopied] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const logEndRef = useRef<HTMLDivElement>(null);
  const headerDragStartRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const sawRunningRef = useRef<boolean>(Boolean(snapshot?.isRunning));

  useEffect(() => {
    if (!isDesktop) return;
    let mounted = true;
    const syncMax = async () => {
      try {
        const maxed = await adapter.isWindowMaximized();
        if (mounted) setIsMaximized(maxed);
      } catch {
        // ignore
      }
    };
    void syncMax();
    window.addEventListener("resize", syncMax);
    return () => {
      mounted = false;
      window.removeEventListener("resize", syncMax);
    };
  }, [isDesktop, adapter]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    adapter
      .onSyncLogUpdatedEvent((payload) => {
        if (payload && typeof payload === "object") {
          setSnapshot(payload as SyncSessionSnapshot);
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    const onStorage = (e: StorageEvent) => {
      if (e.key === SYNC_LOG_STORAGE_KEY) {
        setSnapshot(loadSyncLogSnapshot());
      }
    };
    const onLocal = (e: Event) => {
      const ce = e as CustomEvent<SyncSessionSnapshot>;
      if (ce.detail) setSnapshot(ce.detail);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("marhhub:sync-log-local", onLocal);

    // Re-read once on mount in case an update landed right before listener attached
    setSnapshot(loadSyncLogSnapshot());

    return () => {
      unlisten?.();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("marhhub:sync-log-local", onLocal);
    };
  }, [adapter]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        void adapter.closeCurrentWindow();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [adapter]);

  const filteredEntries = useMemo<SyncLogEntry[]>(() => {
    const all = snapshot?.entries || [];
    if (filter === "error") {
      return all.filter((e) => e.level === "error" || e.level === "warn");
    }
    if (filter === "success") {
      return all.filter((e) => e.level === "success");
    }
    return all;
  }, [snapshot?.entries, filter]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [filteredEntries.length]);

  const errorCount = useMemo(
    () => (snapshot?.entries || []).filter((e) => e.level === "error").length,
    [snapshot?.entries]
  );

  const hasAccountError = useMemo(
    () => (snapshot?.accounts || []).some((a) => a.status === "error"),
    [snapshot?.accounts]
  );

  // Auto-close the Sync Activity window shortly after a clean (error-free, non-cancelled) sync finishes.
  // If any error occurred or the user stopped it, keep the window open so they can inspect & copy the log.
  useEffect(() => {
    if (!snapshot) return;
    if (snapshot.isRunning) {
      sawRunningRef.current = true;
      return;
    }
    if (!sawRunningRef.current) return;
    if (snapshot.wasCancelled || errorCount > 0 || hasAccountError) {
      return;
    }
    const timer = window.setTimeout(() => {
      void adapter.closeCurrentWindow();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [snapshot, errorCount, hasAccountError, adapter]);

  const handleCopyAll = async () => {
    if (!snapshot) return;
    const text = formatSyncLogPlainText(snapshot);
    try {
      await adapter.copyToClipboard(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    const onCopyShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        void handleCopyAll();
      }
    };
    window.addEventListener("keydown", onCopyShortcut);
    return () => window.removeEventListener("keydown", onCopyShortcut);
  }, [snapshot]);

  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDesktop || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input, select, a, [data-no-drag='true']")) {
      return;
    }
    if (e.detail === 2) {
      e.preventDefault();
      void adapter
        .toggleMaximizeWindow()
        .then((next) => setIsMaximized(next))
        .catch(() => {});
      return;
    }
    void adapter.startWindowDragging();
  };

  const handleHeaderMouseMove = (_e: React.MouseEvent<HTMLDivElement>) => {};

  const handleHeaderMouseUp = () => {
    headerDragStartRef.current = null;
  };

  const handleHeaderDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDesktop) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input, select, a, [data-no-drag='true']")) {
      return;
    }
    headerDragStartRef.current = null;
    void adapter
      .toggleMaximizeWindow()
      .then((next) => setIsMaximized(next))
      .catch(() => {});
  };

  return (
    <div className="h-screen w-screen bg-slate-900 text-slate-100 flex flex-col overflow-hidden">
      {/* Frameless Draggable Header (double-click to maximize) */}
      <div
        onMouseDown={handleHeaderMouseDown}
        onMouseMove={handleHeaderMouseMove}
        onMouseUp={handleHeaderMouseUp}
        onMouseLeave={handleHeaderMouseUp}
        onDoubleClick={handleHeaderDoubleClick}
        className="shrink-0 px-4 py-3 border-b border-slate-800 bg-slate-900/95 flex items-center justify-between gap-3 select-none"
      >
        <div className="min-w-0 flex items-center gap-2.5">
          <div
            className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
              snapshot?.isRunning
                ? "bg-sky-500/15 border-sky-400/35 text-sky-300"
                : errorCount > 0
                ? "bg-rose-500/15 border-rose-400/35 text-rose-300"
                : "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
            }`}
          >
            {snapshot?.isRunning ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : errorCount > 0 ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <Activity className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-slate-100 truncate">
                Mail Sync Activity
              </h1>
              {snapshot && (
                <span className="text-[11px] font-mono text-slate-400 shrink-0">
                  {snapshot.startedAt}
                  {snapshot.finishedAt ? ` – ${snapshot.finishedAt}` : ""}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {snapshot
                ? snapshot.summary
                : "Waiting for a Sync Mail session to start..."}
            </div>
          </div>
        </div>

        <div data-no-drag="true" className="flex items-center gap-1.5 shrink-0">
          {snapshot?.isRunning && (
            <button
              type="button"
              onClick={() => void adapter.emitSyncLogStop()}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-1.5 transition cursor-pointer"
              title="Stop ongoing mail sync"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop Sync
            </button>
          )}

          <button
            type="button"
            disabled={!snapshot}
            onClick={() => void handleCopyAll()}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium disabled:opacity-40 border flex items-center gap-1.5 transition cursor-pointer ${
              !snapshot?.isRunning && (errorCount > 0 || hasAccountError)
                ? "bg-rose-600/25 hover:bg-rose-600/40 border-rose-500/50 text-rose-100"
                : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
            }`}
            title="Copy full sync log to clipboard (Ctrl+Shift+C)"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Copied All
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-indigo-300" />
                Copy All Log
              </>
            )}
          </button>

          {isDesktop && (
            <>
              <div className="h-4 w-px bg-slate-800 mx-0.5" />
              <button
                type="button"
                onClick={() => void adapter.minimizeWindow()}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition cursor-pointer"
                title="Minimize"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  void adapter
                    .toggleMaximizeWindow()
                    .then((next) => setIsMaximized(next))
                    .catch(() => {})
                }
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition cursor-pointer"
                title={isMaximized ? "Restore" : "Maximize"}
              >
                {isMaximized ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => void adapter.closeCurrentWindow()}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-rose-600/80 transition cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Per-Account Status Strip */}
      {snapshot && snapshot.accounts.length > 0 && (
        <div className="shrink-0 px-4 py-3 border-b border-slate-800 bg-slate-950/40">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Accounts ({snapshot.accounts.length})
            </span>
            <span className="text-[11px] text-slate-400">
              Total fetched:{" "}
              <strong className="text-slate-200">{snapshot.totalFetched}</strong> · New:{" "}
              <strong className="text-emerald-300">+{snapshot.totalNew}</strong>
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-0.5">
            {snapshot.accounts.map((acc) => {
              const st = accountStatusStyle(acc.status);
              return (
                <div
                  key={acc.accountId}
                  className="rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ProviderBadge
                        provider={acc.provider as ProviderType}
                        accountId={acc.accountId}
                      />
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {acc.label}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${st.cls}`}
                    >
                      {st.label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span className="truncate">{acc.email}</span>
                    <span className="shrink-0 font-mono">
                      +{acc.newCount} new / {acc.fetchedCount} fetched
                      {acc.remainingCount > 0 ? ` (${acc.remainingCount} left)` : ""}
                    </span>
                  </div>
                  {acc.error && (
                    <div className="text-[10px] text-rose-300 truncate" title={acc.error}>
                      {acc.error}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Detailed Step & Error Log */}
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="shrink-0 px-4 py-2 border-b border-slate-800/80 flex items-center justify-between gap-2 bg-slate-900/80">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Activity Log ({filteredEntries.length})
          </span>
          <div className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
            {(
              [
                { id: "all", label: "All" },
                { id: "error", label: `Errors (${errorCount})` },
                { id: "success", label: "Success" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2 py-0.5 rounded-md font-medium transition cursor-pointer ${
                  filter === tab.id
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-2.5 space-y-1.5 bg-slate-950/30 font-sans select-text">
          {filteredEntries.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              No log entries match this filter.
            </div>
          ) : (
            filteredEntries.map((entry) => (
              <div
                key={entry.id}
                className={`rounded-lg border px-3 py-2 text-xs ${
                  entry.level === "error"
                    ? "bg-rose-950/25 border-rose-500/40"
                    : entry.level === "warn"
                    ? "bg-amber-950/20 border-amber-500/35"
                    : entry.level === "success"
                    ? "bg-emerald-950/15 border-emerald-700/35"
                    : "bg-slate-900/60 border-slate-800/80"
                }`}
              >
                <div className="flex items-start gap-2">
                  <span className="shrink-0 mt-0.5">
                    {entry.level === "error" ? (
                      <XCircle className="w-3.5 h-3.5 text-rose-400" />
                    ) : entry.level === "warn" ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                    ) : entry.level === "success" ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    ) : entry.level === "step" ? (
                      <Activity className="w-3.5 h-3.5 text-sky-400" />
                    ) : (
                      <Info className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {entry.timestamp}
                      </span>
                      {entry.accountLabel && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                          {entry.accountLabel}
                        </span>
                      )}
                      <span
                        className={`text-xs wrap-break-word ${
                          entry.level === "error"
                            ? "text-rose-200 font-semibold"
                            : entry.level === "warn"
                            ? "text-amber-200"
                            : entry.level === "success"
                            ? "text-emerald-200"
                            : "text-slate-200"
                        }`}
                      >
                        {entry.message}
                      </span>
                    </div>

                    {entry.detail && (
                      <pre className="mt-1.5 p-2 rounded-md bg-slate-950/80 border border-slate-800 text-[11px] font-mono text-rose-200 whitespace-pre-wrap break-all select-text">
                        {entry.detail}
                      </pre>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
          <div ref={logEndRef} />
        </div>
      </div>
    </div>
  );
};
