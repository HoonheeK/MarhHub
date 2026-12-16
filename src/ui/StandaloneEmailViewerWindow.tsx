import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FileDown,
  Forward,
  Mail,
  Minus,
  Paperclip,
  Plus,
  Reply,
  ReplyAll,
  Square,
  StickyNote,
  X,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import type { EmailMemoRecord, UnifiedMessage } from "../core/models";
import { useHubStore } from "../core/useHubStore";
import { ProviderBadge } from "./ProviderBadge";
import { EmailBodyViewer, type EmailBodyViewerHandle } from "./EmailBodyViewer";
import { EmailPostItOverlay } from "./EmailPostItOverlay";
import {
  buildMarkdownExportFilename,
  formatMessageToMarkdown,
} from "../core/mailMarkdownExport";
import {
  detectEmailLanguage,
  getAreaFontStyle,
  resolveEmailFontStack,
  useAppGeneralPreferences,
} from "../core/generalPreferences";

interface StandaloneEmailViewerWindowProps {
  message: UnifiedMessage | null;
}

export const StandaloneEmailViewerWindow: React.FC<
  StandaloneEmailViewerWindowProps
> = ({ message }) => {
  const generalPrefs = useAppGeneralPreferences();
  const headerFontStyle = getAreaFontStyle(generalPrefs, "windowHeaders");
  const emailFontStack = useMemo(() => {
    if (!message) return undefined;
    const bodySample =
      message.bodyText && message.bodyText.trim().length > 0
        ? message.bodyText
        : (message.bodyHtml || "")
            .replace(/<style[\s\S]*?<\/style>/gi, " ")
            .replace(/<script[\s\S]*?<\/script>/gi, " ")
            .replace(/<[^>]+>/g, " ");
    const sample = `${message.subject || ""} ${message.senderName || ""} ${bodySample}`.trim();
    const lang = detectEmailLanguage(sample);
    return resolveEmailFontStack(generalPrefs, lang);
  }, [message, generalPrefs]);
  const adapter = getPlatformAdapter();
  const isDesktop = adapter.env === "tauri-windows";
  const { showToast, toastMessage, accounts } = useHubStore();
  const [isMaximized, setIsMaximized] = useState(false);
  const [showHeaderDetails, setShowHeaderDetails] = useState(false);
  const [memos, setMemos] = useState<EmailMemoRecord[]>([]);
  const [postItsVisible, setPostItsVisible] = useState(true);
  const [postItCreateTrigger, setPostItCreateTrigger] = useState(0);
  const dragStartRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const viewerRef = useRef<EmailBodyViewerHandle>(null);

  const loadMemos = useCallback(async () => {
    if (!message?.id) {
      setMemos([]);
      return;
    }
    try {
      const list = await adapter.listEmailMemos(message.id);
      setMemos(list);
    } catch {
      setMemos([]);
    }
  }, [adapter, message?.id]);

  useEffect(() => {
    void loadMemos();
  }, [loadMemos]);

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
    syncMax();
    window.addEventListener("resize", syncMax);
    return () => {
      mounted = false;
      window.removeEventListener("resize", syncMax);
    };
  }, [isDesktop, adapter]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        adapter
          .toggleFullscreenWindow()
          .then((isFs) => setIsMaximized(isFs))
          .catch(() => {});
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        viewerRef.current?.openFind();
      } else if (e.key === "Escape") {
        const active = document.activeElement as HTMLElement | null;
        if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
          return;
        }
        e.preventDefault();
        adapter.closeCurrentWindow();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [adapter]);

  const handleToggleMaximize = async () => {
    try {
      const next = await adapter.toggleMaximizeWindow();
      setIsMaximized(next);
    } catch {
      // ignore
    }
  };

  const handleTitleMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (!isDesktop || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input, select, [data-no-drag='true']")) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, dragged: false };
  };

  const handleTitleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (!dragStartRef.current || dragStartRef.current.dragged) return;
    if (
      Math.abs(e.clientX - dragStartRef.current.x) > 4 ||
      Math.abs(e.clientY - dragStartRef.current.y) > 4
    ) {
      dragStartRef.current.dragged = true;
      adapter.startWindowDragging();
    }
  };

  const handleTitleMouseUp = () => {
    dragStartRef.current = null;
  };

  const handleTitleDoubleClick = (e: React.MouseEvent<HTMLElement>) => {
    if (!isDesktop) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input, select, [data-no-drag='true']")) return;
    e.preventDefault();
    dragStartRef.current = null;
    handleToggleMaximize();
  };

  const handleOpenCompose = async (mode: "reply" | "reply-all" | "forward") => {
    if (!message) return;
    try {
      await adapter.openComposeWindow(mode, message.id);
    } catch (err: unknown) {
      showToast(`Failed to open composer: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleExportPdf = async () => {
    if (!message) return;
    try {
      const saved = await adapter.exportMessagePdf(message);
      if (saved) showToast(`Saved PDF: ${saved}`);
    } catch (err: unknown) {
      showToast(`PDF export failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleExportEml = async () => {
    if (!message) return;
    try {
      const saved = await adapter.exportMessageEml(message);
      if (saved) showToast(`Saved EML: ${saved}`);
    } catch (err: unknown) {
      showToast(`EML export failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleExportMarkdownInMhzipy = async () => {
    if (!message) return;
    try {
      const md = formatMessageToMarkdown(message);
      const fname = buildMarkdownExportFilename(message);
      const saved = await adapter.exportMessageMarkdown(fname, md, true);
      if (saved) showToast(`Saved Markdown & opened in MHZipy: ${saved}`);
    } catch (err: unknown) {
      showToast(`Markdown export failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden border border-slate-800/90">
      {/* Frameless Custom Titlebar */}
      <header
        onMouseDown={handleTitleMouseDown}
        onMouseMove={handleTitleMouseMove}
        onMouseUp={handleTitleMouseUp}
        onDoubleClick={handleTitleDoubleClick}
        style={{ ...headerFontStyle, fontFamily: emailFontStack }}
        className="min-h-9 py-1 shrink-0 border-b border-slate-800 bg-slate-900 px-3 flex items-center justify-between gap-2 select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-5 h-5 rounded bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
            <Mail className="w-3.5 h-3.5 text-indigo-400" />
          </div>
          <span className="text-xs font-bold text-slate-100 truncate">
            {message?.subject || "Email Viewer"} — MarhHub
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
          {isDesktop && (
            <>
              <button
                type="button"
                onClick={() => adapter.minimizeWindow()}
                className="w-7 h-6.5 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                title="Minimize"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleToggleMaximize}
                className="w-7 h-6.5 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                title={isMaximized ? "Restore Down (F11)" : "Maximize (F11)"}
              >
                {isMaximized ? (
                  <Copy className="w-3 h-3 rotate-90" />
                ) : (
                  <Square className="w-3 h-3" />
                )}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => adapter.closeCurrentWindow()}
            className="w-7 h-6.5 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-rose-600 transition cursor-pointer"
            title="Close Viewer (Esc)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {!message ? (
        <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
          Message not found or deleted.
        </div>
      ) : (
        <>
          {/* Email Subject, Action Buttons & Sender Bar */}
          <div
            style={{ ...headerFontStyle, fontFamily: emailFontStack }}
            className="shrink-0 px-4 py-2.5 border-b border-slate-800 bg-slate-900/40 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                className="text-base font-bold text-slate-100 truncate min-w-0"
                title={message.subject}
              >
                {message.subject || "(No Subject)"}
              </h2>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleOpenCompose("reply")}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-indigo-600/30 border border-slate-700 hover:border-indigo-500/50 px-2 py-1 text-xs font-medium text-slate-200 transition cursor-pointer"
                  title="Reply"
                >
                  <Reply className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Reply</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCompose("reply-all")}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-indigo-600/30 border border-slate-700 hover:border-indigo-500/50 px-2 py-1 text-xs font-medium text-slate-200 transition cursor-pointer"
                  title="Reply All"
                >
                  <ReplyAll className="w-3.5 h-3.5 text-sky-400" />
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCompose("forward")}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-indigo-600/30 border border-slate-700 hover:border-indigo-500/50 px-2 py-1 text-xs font-medium text-slate-200 transition cursor-pointer"
                  title="Forward"
                >
                  <Forward className="w-3.5 h-3.5 text-emerald-400" />
                </button>
                <div className="inline-flex items-stretch shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (memos.length === 0) {
                        setPostItsVisible(true);
                        setPostItCreateTrigger((c) => c + 1);
                      } else {
                        setPostItsVisible((v) => !v);
                      }
                    }}
                    className={`inline-flex items-center gap-1 border px-2 py-1 text-xs font-medium transition cursor-pointer ${
                      memos.length > 0 ? "rounded-l-md" : "rounded-md"
                    } ${
                      memos.length > 0 && postItsVisible
                        ? "bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-200"
                        : memos.length > 0
                          ? "bg-amber-500/10 hover:bg-amber-500/20 border-amber-400/35 text-amber-300"
                          : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
                    }`}
                    title={
                      memos.length === 0
                        ? "Add a Post-it memo on this email"
                        : postItsVisible
                          ? "Hide Post-it memos"
                          : "Show Post-it memos"
                    }
                  >
                    <StickyNote className="w-3.5 h-3.5 text-amber-400" />
                    <span>Memo</span>
                    {memos.length > 0 && (
                      <span className="px-1 rounded bg-amber-500/25 text-[10px] font-bold">
                        {memos.length}
                      </span>
                    )}
                  </button>
                  {memos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPostItsVisible(true);
                        setPostItCreateTrigger((c) => c + 1);
                      }}
                      className="inline-flex items-center justify-center rounded-r-md border border-l-0 border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/30 px-1.5 text-amber-200 transition cursor-pointer"
                      title="Add new Post-it memo"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="h-4 w-px bg-slate-800 mx-0.5" />
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-xs font-medium text-slate-300 transition cursor-pointer"
                  title="Export as PDF"
                >
                  <FileDown className="w-3.5 h-3.5 text-rose-400" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportEml}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-xs font-medium text-slate-300 transition cursor-pointer"
                  title="Export as EML"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-sky-400" />
                  <span>EML</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportMarkdownInMhzipy}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-sky-600/25 border border-slate-700 hover:border-sky-500/50 px-2 py-1 text-xs font-medium text-sky-200 transition cursor-pointer"
                  title="Save as Markdown and open in MHZipy Markdown Editor"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>MD (MHZipy)</span>
                </button>
                {message.deepLinkUrl && (
                  <button
                    type="button"
                    onClick={() => adapter.openExternalUrl(message.deepLinkUrl)}
                    className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-xs font-medium text-slate-300 transition cursor-pointer"
                    title="Open Original Web"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Web</span>
                  </button>
                )}
              </div>
            </div>

            <div
              onClick={() => setShowHeaderDetails((v) => !v)}
              className="flex flex-wrap items-center gap-2 text-xs text-slate-400 rounded-md px-1.5 py-1 -mx-1.5 hover:bg-slate-800/60 transition cursor-pointer select-none"
              title="Click to toggle full email header details"
            >
              <ProviderBadge
                provider={message.provider}
                kind={message.kind}
                accountId={message.accountId}
              />
              <span className="text-slate-200 font-medium">{message.senderName}</span>
              <span className="truncate">
                &lt;{message.senderAddress}&gt; · {message.senderOrg}
              </span>
              <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0">
                <span>{message.receivedAt.slice(0, 19).replace("T", " ")}</span>
                <span className="inline-flex items-center gap-0.5 text-indigo-400 font-medium">
                  Headers
                  {showHeaderDetails ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </span>
              </span>
            </div>

            {(() => {
              const displayTo =
                message.toRecipients?.trim() ||
                (message.senderName?.startsWith("To: ")
                  ? message.senderName.slice(4).trim()
                  : "") ||
                accounts.find((a) => a.id === message.accountId)?.email ||
                "";
              const displayCc =
                message.ccRecipients?.trim() ||
                (message.senderOrg?.startsWith("Cc: ")
                  ? message.senderOrg.slice(4).trim()
                  : "");
              if (!displayTo && !displayCc) return null;
              return (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400 px-0.5 select-text">
                  {displayTo && (
                    <span className="min-w-0 truncate max-w-full" title={`To: ${displayTo}`}>
                      <span className="text-slate-500 font-semibold">To: </span>
                      <span className="text-slate-300">{displayTo}</span>
                    </span>
                  )}
                  {displayCc && (
                    <span className="min-w-0 truncate max-w-full" title={`Cc: ${displayCc}`}>
                      <span className="text-slate-500 font-semibold">Cc: </span>
                      <span className="text-slate-300">{displayCc}</span>
                    </span>
                  )}
                </div>
              );
            })()}

            {showHeaderDetails && (
              <div
                style={{ fontFamily: emailFontStack }}
                className="rounded-lg bg-slate-950/90 border border-slate-800 p-2.5 text-[11px] text-slate-300 space-y-1"
              >
                <div>
                  <span className="text-slate-500">From: </span>
                  {message.senderName} &lt;{message.senderAddress}&gt;
                </div>
                <div>
                  <span className="text-slate-500">To: </span>
                  {message.toRecipients?.trim() ||
                    (message.senderName?.startsWith("To: ")
                      ? message.senderName.slice(4).trim()
                      : "") ||
                    accounts.find((a) => a.id === message.accountId)?.email ||
                    "—"}
                </div>
                {(message.ccRecipients?.trim() ||
                  message.senderOrg?.startsWith("Cc: ")) && (
                  <div>
                    <span className="text-slate-500">Cc: </span>
                    {message.ccRecipients?.trim() || message.senderOrg.slice(4).trim()}
                  </div>
                )}
                <div>
                  <span className="text-slate-500">Organization: </span>
                  {message.senderOrg}
                </div>
                <div>
                  <span className="text-slate-500">Received: </span>
                  {message.receivedAt}
                </div>
                <div>
                  <span className="text-slate-500">Message ID: </span>
                  {message.externalId || message.id}
                </div>
              </div>
            )}
          </div>

          {/* Full-Height Email Body Viewer */}
          <div className="flex-1 min-h-0 flex flex-col p-3 gap-2.5 overflow-hidden">
            <div className="relative flex-1 min-h-0 flex flex-col">
              <EmailBodyViewer
                ref={viewerRef}
                messageId={message.id}
                bodyHtml={message.bodyHtml}
                bodyText={message.bodyText}
              />
              <EmailPostItOverlay
                messageId={message.id}
                memos={memos}
                visible={postItsVisible}
                createTrigger={postItCreateTrigger}
                onToggleVisible={setPostItsVisible}
                onMemosChanged={loadMemos}
                onToast={showToast}
              />
            </div>

            {/* Attachments Strip */}
            {message.attachments.length > 0 && (
              <div className="shrink-0 rounded-lg bg-slate-900/70 border border-slate-800 px-3 py-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                  <Paperclip className="w-3.5 h-3.5 text-sky-400" />
                  Attachments ({message.attachments.length})
                </span>
                {message.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-950 border border-slate-800 px-2 py-1 text-xs"
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const msg = await adapter.openAttachment(att);
                          showToast(msg);
                        } catch (err: unknown) {
                          showToast(
                            `Cannot open attachment: ${err instanceof Error ? err.message : String(err)}`
                          );
                        }
                      }}
                      className="text-slate-200 hover:text-sky-300 max-w-48 truncate cursor-pointer"
                      title={`Preview / Open "${att.fileName}"`}
                    >
                      {att.fileName}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const msg = await adapter.openAttachment(att);
                          showToast(msg);
                        } catch (err: unknown) {
                          showToast(
                            `Cannot open attachment: ${err instanceof Error ? err.message : String(err)}`
                          );
                        }
                      }}
                      title="Preview / Open"
                      className="rounded p-0.5 text-slate-400 hover:text-sky-300 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const saved = await adapter.downloadAttachment(att);
                          if (saved) showToast(`Saved: ${saved}`);
                        } catch (err: unknown) {
                          showToast(
                            `Download failed: ${err instanceof Error ? err.message : String(err)}`
                          );
                        }
                      }}
                      title="Download / Save As..."
                      className="rounded p-0.5 text-slate-400 hover:text-emerald-300 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {toastMessage && (
        <div className="fixed bottom-4 right-4 z-50 rounded-lg bg-slate-900 border border-indigo-500/50 px-3.5 py-2 text-xs text-slate-100 shadow-2xl">
          {toastMessage}
        </div>
      )}
    </div>
  );
};
