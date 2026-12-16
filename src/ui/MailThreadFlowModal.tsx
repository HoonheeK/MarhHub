import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowDownUp,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Forward,
  GitBranch,
  List,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Paperclip,
  Quote,
  Reply,
  ReplyAll,
  Rows3,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import {
  detectEmailLanguage,
  loadAppGeneralPreferences,
  resolveEmailFontStack,
  type AppGeneralPreferences,
} from "../core/generalPreferences";
import type { ConnectedAccount, MailFolder, UnifiedMessage } from "../core/models";
import {
  BRANCH_COLORS,
  buildThreadTreeRows,
  classifyFlowKind,
  extractTopQuotedReply,
  stripThreadPrefixes,
  type ExtractedQuote,
  type VirtualThreadNode,
} from "../core/threadFlowBuilder";
import { EmailBodyViewer } from "./EmailBodyViewer";

interface MailThreadFlowModalProps {
  seedMessage: UnifiedMessage;
  initialThreadMessages?: UnifiedMessage[];
  accounts: ConnectedAccount[];
  mailFolders: MailFolder[];
  standalone?: boolean;
  onClose: () => void;
  onJumpToMessage?: (msg: UnifiedMessage) => void;
  onComposeAction?: (mode: "reply" | "replyAll" | "forward", msg: UnifiedMessage) => void;
  onOpenViewerWindow?: (msg: UnifiedMessage) => void;
}

function formatFlowDate(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso || "";
  const d = new Date(t);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function formatShortRecipient(raw?: string): string {
  if (!raw || !raw.trim()) return "";
  const first = raw
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (first.length === 0) return "";
  const label = first[0].replace(/<[^>]+>/g, "").trim() || first[0];
  return first.length > 1 ? `${label} +${first.length - 1}` : label;
}

function formatFolderLabel(folderId: string | undefined, mailFolders: MailFolder[]): string {
  const f = (folderId || "inbox").toLowerCase();
  if (f === "inbox") return "Inbox";
  if (f === "sent") return "Sent";
  if (f === "draft") return "Drafts";
  if (f === "archive") return "Archive";
  if (f === "saved") return "Saved";
  if (f === "spam") return "Spam";
  if (f === "trash") return "Trash";
  const found = mailFolders.find((mf) => mf.id === folderId);
  return found ? found.name : folderId || "Inbox";
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const MailThreadFlowModal: React.FC<MailThreadFlowModalProps> = ({
  seedMessage,
  initialThreadMessages,
  accounts,
  mailFolders,
  standalone = false,
  onClose,
  onJumpToMessage,
  onComposeAction,
  onOpenViewerWindow,
}) => {
  const adapter = getPlatformAdapter();
  const isDesktop = adapter.env === "tauri-windows";
  const [loading, setLoading] = useState(!initialThreadMessages);
  const [error, setError] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<UnifiedMessage[]>(() =>
    initialThreadMessages && initialThreadMessages.length > 0
      ? initialThreadMessages
      : [seedMessage]
  );
  const [activeId, setActiveId] = useState<string>(seedMessage.id);
  const [viewMode, setViewMode] = useState<"tree" | "timeline">("tree");
  const [compactFlow, setCompactFlow] = useState<boolean>(() => {
    try {
      return localStorage.getItem("marhhub_thread_flow_compact") === "1";
    } catch {
      return false;
    }
  });
  const [showInferredNodes, setShowInferredNodes] = useState(true);
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [isMaximized, setIsMaximized] = useState(false);
  const [modalFullscreen, setModalFullscreen] = useState(false);
  const [quotedByMsgId, setQuotedByMsgId] = useState<Map<string, ExtractedQuote>>(
    () => new Map()
  );
  const flowListRef = useRef<HTMLDivElement>(null);
  const headerDragStartRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);

  const toggleCompactFlow = useCallback(() => {
    setCompactFlow((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("marhhub_thread_flow_compact", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const [generalPrefs, setGeneralPrefs] = useState<AppGeneralPreferences>(() =>
    loadAppGeneralPreferences()
  );

  useEffect(() => {
    const syncGeneral = () => setGeneralPrefs(loadAppGeneralPreferences());
    window.addEventListener("marhhub:general-preferences-changed", syncGeneral);
    window.addEventListener("storage", syncGeneral);
    return () => {
      window.removeEventListener("marhhub:general-preferences-changed", syncGeneral);
      window.removeEventListener("storage", syncGeneral);
    };
  }, []);

  const emailFontByLang = useMemo(
    () => ({
      latin: resolveEmailFontStack(generalPrefs, "latin"),
      ko: resolveEmailFontStack(generalPrefs, "ko"),
      ja: resolveEmailFontStack(generalPrefs, "ja"),
      zh: resolveEmailFontStack(generalPrefs, "zh"),
    }),
    [generalPrefs]
  );

  // On-demand full body cache (keeps listThreadMessages instant <5ms even on huge threads)
  const bodyCacheRef = useRef<Map<string, UnifiedMessage>>(new Map());
  const [activeFullMsg, setActiveFullMsg] = useState<UnifiedMessage | null>(() => {
    if (seedMessage.bodyHtml || seedMessage.bodyText) {
      bodyCacheRef.current.set(seedMessage.id, seedMessage);
      return seedMessage;
    }
    return null;
  });
  const [loadingBody, setLoadingBody] = useState(false);

  const { myEmailSet, myNameSet } = useMemo(() => {
    const emails = new Set<string>();
    const names = new Set<string>();
    for (const acc of accounts) {
      if (acc.email) emails.add(acc.email.trim().toLowerCase());
      if (acc.displayName) names.add(acc.displayName.trim().toLowerCase());
    }
    return { myEmailSet: emails, myNameSet: names };
  }, [accounts]);

  useEffect(() => {
    if (!standalone || !isDesktop) return;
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
  }, [standalone, isDesktop, adapter]);

  useEffect(() => {
    if (seedMessage.bodyHtml || seedMessage.bodyText) {
      bodyCacheRef.current.set(seedMessage.id, seedMessage);
    }
    setQuotedByMsgId(new Map());
    if (initialThreadMessages && initialThreadMessages.length > 0) {
      setThreadMessages(initialThreadMessages);
      setActiveId(seedMessage.id);
      setLoading(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    adapter
      .listThreadMessages(seedMessage.id)
      .then((list) => {
        if (cancelled) return;
        const resolved = list.length > 0 ? list : [seedMessage];
        setThreadMessages(resolved);
        setActiveId((prev) =>
          resolved.some((m) => m.id === prev) ? prev : seedMessage.id
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setThreadMessages([seedMessage]);
        setActiveId(seedMessage.id);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [adapter, seedMessage, initialThreadMessages]);

  const chronoMessages = useMemo(() => {
    const copy = [...threadMessages];
    copy.sort((a, b) => (Date.parse(a.receivedAt) || 0) - (Date.parse(b.receivedAt) || 0));
    return copy;
  }, [threadMessages]);

  const isOutgoing = useCallback(
    (msg: UnifiedMessage) => {
      if ((msg.triageFolder || "").toLowerCase() === "sent") return true;
      const addr = (msg.senderAddress || "").trim().toLowerCase();
      return Boolean(addr && myEmailSet.has(addr));
    },
    [myEmailSet]
  );

  // Layer 2 background quote extraction (runs asynchronously after fast initial render)
  useEffect(() => {
    if (loading || chronoMessages.length === 0) return;
    let cancelled = false;
    const candidates = chronoMessages
      .filter((m) => !isOutgoing(m) || !m.toRecipients)
      .slice(-16); // prioritize up to 16 most recent messages (including older Sent missing To)

    const run = async () => {
      const extracted = new Map<string, ExtractedQuote>();
      for (const m of candidates) {
        if (cancelled) return;
        let full = bodyCacheRef.current.get(m.id);
        if (!full) {
          if (m.bodyText || m.bodyHtml) {
            full = m;
            bodyCacheRef.current.set(m.id, m);
          } else {
            try {
              const fetched = await adapter.getMessageById(m.id);
              if (cancelled) return;
              if (fetched) {
                full = fetched;
                bodyCacheRef.current.set(m.id, fetched);
              }
            } catch {
              continue;
            }
          }
        }
        if (!full) continue;
        const quote = extractTopQuotedReply(full, myEmailSet, myNameSet);
        if (quote) {
          extracted.set(m.id, quote);
        }
      }
      if (!cancelled && extracted.size > 0) {
        setQuotedByMsgId(extracted);
      }
    };

    const timer = window.setTimeout(() => {
      void run();
    }, 30);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loading, chronoMessages, isOutgoing, adapter, myEmailSet, myNameSet]);

  const chronoIndexById = useMemo(() => {
    const map = new Map<string, number>();
    chronoMessages.forEach((m, idx) => map.set(m.id, idx));
    return map;
  }, [chronoMessages]);

  const {
    rows: treeRows,
    branchCount,
    inferredCount,
    virtualNodesById,
  } = useMemo(
    () => buildThreadTreeRows(chronoMessages, myEmailSet, quotedByMsgId, showInferredNodes),
    [chronoMessages, myEmailSet, quotedByMsgId, showInferredNodes]
  );

  const timelineMessages = useMemo(() => {
    return sortOrder === "asc" ? chronoMessages : [...chronoMessages].reverse();
  }, [chronoMessages, sortOrder]);

  // Flat list of navigable row IDs (includes virtual nodes in Tree mode)
  const navigableIds = useMemo(() => {
    return viewMode === "tree"
      ? treeRows.map((r) => r.id)
      : timelineMessages.map((m) => m.id);
  }, [viewMode, treeRows, timelineMessages]);

  const activeVirtualNode: VirtualThreadNode | null = useMemo(() => {
    if (viewMode !== "tree") return null;
    return virtualNodesById.get(activeId) || null;
  }, [viewMode, virtualNodesById, activeId]);

  const activeMessageMeta = useMemo(() => {
    return (
      threadMessages.find((m) => m.id === activeId) ||
      chronoMessages[chronoMessages.length - 1] ||
      seedMessage
    );
  }, [threadMessages, activeId, chronoMessages, seedMessage]);

  const activeMessage = useMemo(() => {
    if (activeFullMsg && activeFullMsg.id === activeMessageMeta.id) {
      return activeFullMsg;
    }
    const cached = bodyCacheRef.current.get(activeMessageMeta.id);
    return cached || activeMessageMeta;
  }, [activeFullMsg, activeMessageMeta]);

  // Lazy-load full body for active real message
  useEffect(() => {
    if (activeVirtualNode) {
      setLoadingBody(false);
      return;
    }
    const targetId = activeMessageMeta.id;
    const cached = bodyCacheRef.current.get(targetId);
    if (cached) {
      setActiveFullMsg(cached);
      setLoadingBody(false);
    } else if (activeMessageMeta.bodyHtml || activeMessageMeta.bodyText) {
      bodyCacheRef.current.set(targetId, activeMessageMeta);
      setActiveFullMsg(activeMessageMeta);
      setLoadingBody(false);
    } else {
      let cancelled = false;
      setLoadingBody(true);
      adapter
        .getMessageById(targetId)
        .then((full) => {
          if (cancelled) return;
          if (full) {
            bodyCacheRef.current.set(targetId, full);
            setActiveFullMsg(full);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingBody(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [adapter, activeMessageMeta, activeVirtualNode]);

  const activeDisplayIndex = useMemo(() => {
    return navigableIds.indexOf(activeVirtualNode ? activeVirtualNode.id : activeMessage.id);
  }, [navigableIds, activeVirtualNode, activeMessage.id]);

  const normalizedTopic = useMemo(
    () => stripThreadPrefixes(seedMessage.subject),
    [seedMessage.subject]
  );

  const participants = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const m of chronoMessages) {
      const label =
        (m.triageFolder || "").toLowerCase() === "sent"
          ? "Me"
          : (m.senderName || m.senderAddress || "").trim();
      const key = label.toLowerCase();
      if (label && !seen.has(key)) {
        seen.add(key);
        names.push(label);
      }
    }
    return names;
  }, [chronoMessages]);

  const handleOpenStandalone = useCallback(
    (msg: UnifiedMessage) => {
      if (onOpenViewerWindow) {
        onOpenViewerWindow(msg);
      } else {
        adapter.openViewerWindow(msg.id, msg.subject).catch(() => {});
      }
    },
    [adapter, onOpenViewerWindow]
  );

  const stepActive = useCallback(
    (delta: -1 | 1) => {
      if (navigableIds.length === 0) return;
      const curIdx = navigableIds.indexOf(activeId);
      const nextIdx = Math.max(
        0,
        Math.min(navigableIds.length - 1, (curIdx < 0 ? 0 : curIdx) + delta)
      );
      setActiveId(navigableIds[nextIdx]);
    },
    [navigableIds, activeId]
  );

  // Keep the active flow card scrolled smoothly into view when navigating with ↑/↓ or Prev/Next
  useEffect(() => {
    const container = flowListRef.current;
    if (!container || !activeId) return;
    const rows = container.querySelectorAll<HTMLElement>("[data-flow-id]");
    for (const el of rows) {
      if (el.dataset.flowId === activeId) {
        el.scrollIntoView({ block: "nearest", behavior: "smooth" });
        break;
      }
    }
  }, [activeId, viewMode, compactFlow]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (!inInput && e.key === "ArrowUp") {
        e.preventDefault();
        stepActive(-1);
      } else if (!inInput && e.key === "ArrowDown") {
        e.preventDefault();
        stepActive(1);
      } else if (!inInput && e.key === "Enter" && !activeVirtualNode && activeMessage) {
        e.preventDefault();
        handleOpenStandalone(activeMessage);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, stepActive, activeVirtualNode, activeMessage, handleOpenStandalone]);

  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!standalone || !isDesktop || e.button !== 0) return;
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
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input, select, a, [data-no-drag='true']")) {
      return;
    }
    headerDragStartRef.current = null;
    if (standalone && isDesktop) {
      void adapter
        .toggleMaximizeWindow()
        .then((next) => setIsMaximized(next))
        .catch(() => {});
    } else {
      setModalFullscreen((prev) => !prev);
    }
  };

  const panel = (
    <div
      className={
        standalone
          ? "h-screen w-screen bg-slate-900 flex flex-col overflow-hidden text-slate-100"
          : modalFullscreen
          ? "w-screen h-screen bg-slate-900 flex flex-col overflow-hidden text-slate-100"
          : "w-[95vw] max-w-6xl h-[86vh] rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl flex flex-col overflow-hidden text-slate-100"
      }
    >
      {/* Header / Frameless Title Bar */}
      <div
        onMouseDown={handleHeaderMouseDown}
        onMouseMove={handleHeaderMouseMove}
        onMouseUp={handleHeaderMouseUp}
        onMouseLeave={handleHeaderMouseUp}
        onDoubleClick={handleHeaderDoubleClick}
        className="shrink-0 px-5 py-3 border-b border-slate-800 bg-slate-900/95 flex items-center justify-between gap-3 select-none"
      >
        <div className="min-w-0 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center shrink-0">
            <GitBranch className="w-4.5 h-4.5 text-indigo-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2
                className="text-sm font-bold text-slate-100 truncate"
                style={{
                  fontFamily: emailFontByLang[detectEmailLanguage(normalizedTopic)],
                }}
              >
                {normalizedTopic}
              </h2>
              <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/20 border border-indigo-400/30 text-indigo-200">
                {chronoMessages.length}{" "}
                {chronoMessages.length === 1 ? "message" : "messages"}
              </span>
              {branchCount > 1 && (
                <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 border border-amber-400/30 text-amber-200">
                  {branchCount} branches
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 truncate mt-0.5">
              Participants: {participants.slice(0, 6).join(", ")}
              {participants.length > 6 ? ` +${participants.length - 6} more` : ""}
              <span className="mx-2 text-slate-600">•</span>
              <span>↑/↓ Navigate · Double-click / Enter to Open · Esc to Close</span>
            </div>
          </div>
        </div>

        <div data-no-drag="true" className="flex items-center gap-1.5 shrink-0">
          {/* Tree / Timeline View Toggle */}
          <div className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("tree")}
              className={`px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1 transition cursor-pointer ${
                viewMode === "tree"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Show branching reply/forward tree"
            >
              <GitBranch className="w-3.5 h-3.5" />
              Tree
            </button>
            <button
              type="button"
              onClick={() => setViewMode("timeline")}
              className={`px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1 transition cursor-pointer ${
                viewMode === "timeline"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Show flat chronological timeline"
            >
              <List className="w-3.5 h-3.5" />
              Timeline
            </button>
          </div>

          <button
            type="button"
            onClick={toggleCompactFlow}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition cursor-pointer ${
              compactFlow
                ? "bg-indigo-600/25 border-indigo-400/60 text-indigo-200"
                : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
            }`}
            title="Toggle compact flow pane width and card density"
          >
            <Rows3 className="w-3.5 h-3.5 text-indigo-300" />
            Compact
          </button>

          {viewMode === "timeline" && (
            <button
              type="button"
              onClick={() => setSortOrder((s) => (s === "asc" ? "desc" : "asc"))}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
              title="Toggle conversation flow order"
            >
              <ArrowDownUp className="w-3.5 h-3.5 text-indigo-300" />
              {sortOrder === "asc" ? "Oldest First" : "Newest First"}
            </button>
          )}

          {standalone && isDesktop && (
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
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-rose-600/80 transition cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Split Content */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Pane: Send/Receive Flow Timeline / Branch Tree */}
        <div
          className={`${
            compactFlow ? "w-72" : "w-105"
          } shrink-0 border-r border-slate-800 bg-slate-950/40 flex flex-col min-h-0 transition-[width] duration-150`}
        >
          <div className="px-3.5 py-2 border-b border-slate-800/80 flex items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>
              {viewMode === "tree"
                ? "Branch Tree (Re / Fw)"
                : "Conversation Timeline (Re / Fw)"}
            </span>
            {viewMode === "tree" ? (
              <button
                type="button"
                onClick={() => setShowInferredNodes((v) => !v)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border flex items-center gap-1 transition cursor-pointer ${
                  showInferredNodes
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                    : "bg-slate-800/80 border-slate-700 text-slate-400 hover:text-slate-200"
                }`}
                title="Reconstruct missing Sent hops from References headers and quoted replies"
              >
                <Sparkles className="w-3 h-3" />
                Inferred Sent{inferredCount > 0 ? ` (${inferredCount})` : ""}
              </button>
            ) : (
              <span>Click: Preview · Double-click: Pop out</span>
            )}
          </div>

          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
              <span>Loading linked messages...</span>
            </div>
          ) : error ? (
            <div className="p-4 text-xs text-rose-300">{error}</div>
          ) : viewMode === "tree" ? (
            <div
              ref={flowListRef}
              className={`flex-1 overflow-y-auto ${
                compactFlow ? "p-2 space-y-1" : "p-3 space-y-2"
              }`}
            >
              {treeRows.map((treeRow) => {
                const branchPalette =
                  BRANCH_COLORS[treeRow.branchColorIdx % BRANCH_COLORS.length];
                const visualDepth = Math.min(treeRow.depth, 4);

                // --- Render Virtual / Quoted Sent Node ---
                if (treeRow.virtualNode) {
                  const vNode = treeRow.virtualNode;
                  const isActive = activeId === vNode.id;
                  const isQuoted = vNode.virtualKind === "quoted-sent";
                  const recipientShort = formatShortRecipient(vNode.toRecipients);

                  return (
                    <div
                      key={vNode.id}
                      data-flow-id={vNode.id}
                      className="relative flex items-stretch"
                    >
                      {visualDepth > 0 && (
                        <div className="flex items-stretch shrink-0">
                          {Array.from({ length: visualDepth - 1 }).map((_, lvl) => {
                            const continues = treeRow.ancestorContinues[lvl] ?? false;
                            return (
                              <div
                                key={lvl}
                                className={`${compactFlow ? "w-3" : "w-4"} shrink-0 flex justify-center relative`}
                              >
                                {continues && (
                                  <div className="w-px h-full bg-slate-700/70" />
                                )}
                              </div>
                            );
                          })}
                          <div className={`${compactFlow ? "w-3" : "w-4"} shrink-0 relative`}>
                            <div
                              className={`absolute ${compactFlow ? "left-1.5" : "left-2"} top-0 w-px ${
                                treeRow.isLastChild
                                  ? compactFlow
                                    ? "h-3.5"
                                    : "h-5"
                                  : "h-full"
                              } border-l border-dashed ${branchPalette.line}`}
                            />
                            <div
                              className={`absolute ${compactFlow ? "left-1.5 top-3.5 w-2" : "left-2 top-5 w-2.5"} border-t border-dashed ${branchPalette.line}`}
                            />
                          </div>
                        </div>
                      )}

                      <div
                        className={`flex flex-col items-center shrink-0 ${
                          compactFlow ? "pt-1.5 w-4 mr-1.5" : "pt-3 w-5 mr-2"
                        }`}
                      >
                        <div
                          className={`${
                            compactFlow ? "w-4 h-4" : "w-5 h-5"
                          } rounded-full flex items-center justify-center border border-dashed ${
                            isActive
                              ? "bg-emerald-500/30 border-emerald-300 text-emerald-100"
                              : isQuoted
                              ? "bg-emerald-950/60 border-emerald-500/60 text-emerald-300"
                              : "bg-slate-900 border-slate-500 text-slate-400"
                          }`}
                          title={
                            isQuoted
                              ? "Reconstructed from quoted reply"
                              : "Inferred from References header"
                          }
                        >
                          <Quote className="w-2.5 h-2.5" />
                        </div>
                      </div>

                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setActiveId(vNode.id)}
                        className={`flex-1 min-w-0 rounded-lg border border-dashed text-left transition cursor-pointer ${
                          compactFlow ? "px-2 py-1.5" : "rounded-xl p-2.5"
                        } ${
                          isActive
                            ? "bg-emerald-500/15 border-emerald-400/80 shadow-md"
                            : isQuoted
                            ? "bg-emerald-950/15 border-emerald-700/60 hover:bg-emerald-950/30"
                            : "bg-slate-900/45 border-slate-700/80 hover:bg-slate-800/50"
                        }`}
                      >
                        <div className={`flex items-center gap-1 flex-wrap ${compactFlow ? "mb-0.5" : "mb-1"}`}>
                          {treeRow.branchBadge && (
                            <span
                              className={`px-1 py-0.2 rounded text-[9px] font-semibold border ${branchPalette.badge}`}
                            >
                              {treeRow.branchBadge}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                            <Quote className="w-2.5 h-2.5" />
                            {isQuoted ? "Quoted Sent" : "Inferred"}
                          </span>
                          {!compactFlow && (
                            <span className="text-[10px] text-slate-500 truncate">
                              {vNode.dateLabel}
                            </span>
                          )}
                        </div>

                        <div
                          style={{
                            fontFamily:
                              emailFontByLang[
                                detectEmailLanguage(
                                  `${vNode.senderName} ${vNode.toRecipients} ${vNode.snippet}`
                                )
                              ],
                          }}
                        >
                          <div className={`${compactFlow ? "text-[11px]" : "text-xs"} font-semibold text-emerald-200/95 truncate`}>
                            <span>{vNode.senderName}</span>
                            {recipientShort && (
                              <span className="text-slate-400 font-normal">
                                {" "}
                                → {recipientShort}
                              </span>
                            )}
                          </div>
                          {!compactFlow && vNode.snippet && (
                            <div className="text-[11px] text-slate-400 line-clamp-2 mt-0.5 leading-relaxed italic">
                              “{vNode.snippet}”
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                // --- Render Real Message Node ---
                const msg = treeRow.msg!;
                const chronoIdx = treeRow.chronoIdx ?? 0;
                const kind = classifyFlowKind(msg.subject, chronoIdx);
                const outgoing = isOutgoing(msg);
                const isActive = !activeVirtualNode && msg.id === activeMessage.id;
                const isSeed = msg.id === seedMessage.id;
                const recipientShort = formatShortRecipient(msg.toRecipients);
                const folderLabel = formatFolderLabel(msg.triageFolder, mailFolders);
                const senderLabel = outgoing
                  ? "Me"
                  : msg.senderName || msg.senderAddress || "(Unknown)";

                return (
                  <div
                    key={msg.id}
                    data-flow-id={msg.id}
                    className="relative flex items-stretch"
                  >
                    {visualDepth > 0 && (
                      <div className="flex items-stretch shrink-0">
                        {Array.from({ length: visualDepth - 1 }).map((_, lvl) => {
                          const continues = treeRow.ancestorContinues[lvl] ?? false;
                          return (
                            <div
                              key={lvl}
                              className={`${compactFlow ? "w-3" : "w-4"} shrink-0 flex justify-center relative`}
                            >
                              {continues && (
                                <div className="w-px h-full bg-slate-700/70" />
                              )}
                            </div>
                          );
                        })}
                        <div className={`${compactFlow ? "w-3" : "w-4"} shrink-0 relative`}>
                          <div
                            className={`absolute ${compactFlow ? "left-1.5" : "left-2"} top-0 w-px ${
                              treeRow.isLastChild
                                ? compactFlow
                                  ? "h-3.5"
                                  : "h-5"
                                : "h-full"
                            } border-l ${branchPalette.line}`}
                          />
                          <div
                            className={`absolute ${compactFlow ? "left-1.5 top-3.5 w-2" : "left-2 top-5 w-2.5"} border-t ${branchPalette.line}`}
                          />
                        </div>
                      </div>
                    )}

                    <div
                      className={`flex flex-col items-center shrink-0 ${
                        compactFlow ? "pt-1.5 w-4 mr-1.5" : "pt-3 w-5 mr-2"
                      }`}
                    >
                      <div
                        className={`${
                          compactFlow ? "w-4 h-4 text-[9px]" : "w-5 h-5 text-[10px]"
                        } rounded-full flex items-center justify-center font-bold border ${
                          isActive
                            ? "bg-indigo-500 border-indigo-300 text-white shadow-sm shadow-indigo-500/40"
                            : treeRow.branchColorIdx > 0
                            ? branchPalette.dot
                            : outgoing
                            ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                            : "bg-slate-800 border-slate-600 text-slate-300"
                        }`}
                      >
                        {chronoIdx + 1}
                      </div>
                    </div>

                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveId(msg.id)}
                      onDoubleClick={() => handleOpenStandalone(msg)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleOpenStandalone(msg);
                        }
                      }}
                      className={`group flex-1 min-w-0 border text-left transition cursor-pointer ${
                        compactFlow ? "rounded-lg px-2 py-1.5" : "rounded-xl p-2.5"
                      } ${
                        isActive
                          ? "bg-indigo-500/15 border-indigo-400/70 shadow-md shadow-indigo-950/40"
                          : outgoing
                          ? "bg-emerald-950/20 border-emerald-800/40 hover:bg-emerald-950/35 hover:border-emerald-700/60"
                          : "bg-slate-900/70 border-slate-800 hover:bg-slate-800/70 hover:border-slate-700"
                      }`}
                    >
                      <div className={`flex items-center justify-between gap-1 ${compactFlow ? "mb-0.5" : "mb-1"}`}>
                        <div className="flex items-center gap-1 flex-wrap min-w-0">
                          {treeRow.branchBadge && (
                            <span
                              className={`px-1 py-0.2 rounded text-[9px] font-semibold border ${branchPalette.badge}`}
                            >
                              {treeRow.branchBadge}
                            </span>
                          )}
                          {outgoing ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              <Send className="w-2.5 h-2.5" />
                              Sent
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                              <ArrowDownLeft className="w-2.5 h-2.5" />
                              Recv
                            </span>
                          )}
                          {kind === "origin" && (
                            <span className="px-1 py-0.2 rounded text-[9.5px] font-semibold bg-slate-700/80 text-slate-200">
                              Origin
                            </span>
                          )}
                          {kind === "reply" && (
                            <span className="px-1 py-0.2 rounded text-[9.5px] font-semibold bg-blue-500/20 text-blue-200 border border-blue-400/30">
                              Re
                            </span>
                          )}
                          {kind === "forward" && (
                            <span className="px-1 py-0.2 rounded text-[9.5px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                              Fw
                            </span>
                          )}
                          {!compactFlow && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800/90 text-slate-400 truncate max-w-22.5">
                              {folderLabel}
                            </span>
                          )}
                          {isSeed && (
                            <span className="px-1 py-0.2 rounded text-[9.5px] font-semibold bg-indigo-500/25 text-indigo-200">
                              {compactFlow ? "★" : "Selected"}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenStandalone(msg);
                          }}
                          className="opacity-70 group-hover:opacity-100 p-0.5 rounded-md hover:bg-slate-700/80 text-slate-300 hover:text-white transition shrink-0 cursor-pointer"
                          title="Open this message in a new window"
                        >
                          <ExternalLink className={compactFlow ? "w-3 h-3" : "w-3.5 h-3.5"} />
                        </button>
                      </div>

                      <div
                        style={{
                          fontFamily:
                            emailFontByLang[
                              detectEmailLanguage(
                                `${msg.subject || ""} ${msg.senderName || ""} ${msg.snippet || ""}`
                              )
                            ],
                        }}
                      >
                        <div className={`${compactFlow ? "text-[11px]" : "text-xs"} font-semibold text-slate-100 truncate`}>
                          <span>{senderLabel}</span>
                          {recipientShort && (
                            <span className="text-slate-400 font-normal">
                              {" "}
                              → {recipientShort}
                            </span>
                          )}
                        </div>
                        {!compactFlow && (
                          <>
                            <div className="text-[11px] text-slate-300 truncate mt-0.5">
                              {msg.subject}
                            </div>
                            {msg.snippet && (
                              <div className="text-[11px] text-slate-400 line-clamp-2 mt-0.5 leading-relaxed">
                                {msg.snippet}
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      <div className={`flex items-center justify-between gap-2 text-[10px] text-slate-500 ${compactFlow ? "mt-0.5" : "mt-1.5"}`}>
                        <span>{formatFlowDate(msg.receivedAt)}</span>
                        {msg.attachments && msg.attachments.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-slate-400">
                            <Paperclip className="w-3 h-3" />
                            {msg.attachments.length}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              ref={flowListRef}
              className={`flex-1 overflow-y-auto ${
                compactFlow ? "p-2 space-y-1" : "p-3 space-y-2"
              }`}
            >
              {timelineMessages.map((msg, displayIdx) => {
                const chronoIdx = chronoIndexById.get(msg.id) ?? displayIdx;
                const kind = classifyFlowKind(msg.subject, chronoIdx);
                const outgoing = isOutgoing(msg);
                const isActive = msg.id === activeMessage.id;
                const isSeed = msg.id === seedMessage.id;
                const recipientShort = formatShortRecipient(msg.toRecipients);
                const folderLabel = formatFolderLabel(msg.triageFolder, mailFolders);
                const senderLabel = outgoing
                  ? "Me"
                  : msg.senderName || msg.senderAddress || "(Unknown)";

                return (
                  <div
                    key={msg.id}
                    data-flow-id={msg.id}
                    className="relative flex items-stretch"
                  >
                    <div
                      className={`flex flex-col items-center shrink-0 ${
                        compactFlow ? "pt-1.5 w-4 mr-1.5" : "pt-3 w-5 mr-2"
                      }`}
                    >
                      <div
                        className={`${
                          compactFlow ? "w-4 h-4 text-[9px]" : "w-5 h-5 text-[10px]"
                        } rounded-full flex items-center justify-center font-bold border ${
                          isActive
                            ? "bg-indigo-500 border-indigo-300 text-white shadow-sm shadow-indigo-500/40"
                            : outgoing
                            ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                            : "bg-slate-800 border-slate-600 text-slate-300"
                        }`}
                      >
                        {chronoIdx + 1}
                      </div>
                      {displayIdx < timelineMessages.length - 1 && (
                        <div className="w-px flex-1 bg-slate-700/70 mt-1" />
                      )}
                    </div>

                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveId(msg.id)}
                      onDoubleClick={() => handleOpenStandalone(msg)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleOpenStandalone(msg);
                        }
                      }}
                      className={`group flex-1 min-w-0 border text-left transition cursor-pointer ${
                        compactFlow ? "rounded-lg px-2 py-1.5" : "rounded-xl p-2.5"
                      } ${
                        isActive
                          ? "bg-indigo-500/15 border-indigo-400/70 shadow-md shadow-indigo-950/40"
                          : outgoing
                          ? "bg-emerald-950/20 border-emerald-800/40 hover:bg-emerald-950/35 hover:border-emerald-700/60"
                          : "bg-slate-900/70 border-slate-800 hover:bg-slate-800/70 hover:border-slate-700"
                      }`}
                    >
                      <div className={`flex items-center justify-between gap-1 ${compactFlow ? "mb-0.5" : "mb-1"}`}>
                        <div className="flex items-center gap-1 flex-wrap min-w-0">
                          {outgoing ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              <Send className="w-2.5 h-2.5" />
                              Sent
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                              <ArrowDownLeft className="w-2.5 h-2.5" />
                              Recv
                            </span>
                          )}
                          {kind === "origin" && (
                            <span className="px-1 py-0.2 rounded text-[9.5px] font-semibold bg-slate-700/80 text-slate-200">
                              Origin
                            </span>
                          )}
                          {kind === "reply" && (
                            <span className="px-1 py-0.2 rounded text-[9.5px] font-semibold bg-blue-500/20 text-blue-200 border border-blue-400/30">
                              Re
                            </span>
                          )}
                          {kind === "forward" && (
                            <span className="px-1 py-0.2 rounded text-[9.5px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                              Fw
                            </span>
                          )}
                          {!compactFlow && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800/90 text-slate-400 truncate max-w-22.5">
                              {folderLabel}
                            </span>
                          )}
                          {isSeed && (
                            <span className="px-1 py-0.2 rounded text-[9.5px] font-semibold bg-indigo-500/25 text-indigo-200">
                              {compactFlow ? "★" : "Selected"}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenStandalone(msg);
                          }}
                          className="opacity-70 group-hover:opacity-100 p-0.5 rounded-md hover:bg-slate-700/80 text-slate-300 hover:text-white transition shrink-0 cursor-pointer"
                          title="Open this message in a new window"
                        >
                          <ExternalLink className={compactFlow ? "w-3 h-3" : "w-3.5 h-3.5"} />
                        </button>
                      </div>

                      <div
                        style={{
                          fontFamily:
                            emailFontByLang[
                              detectEmailLanguage(
                                `${msg.subject || ""} ${msg.senderName || ""} ${msg.snippet || ""}`
                              )
                            ],
                        }}
                      >
                        <div className={`${compactFlow ? "text-[11px]" : "text-xs"} font-semibold text-slate-100 truncate`}>
                          <span>{senderLabel}</span>
                          {recipientShort && (
                            <span className="text-slate-400 font-normal">
                              {" "}
                              → {recipientShort}
                            </span>
                          )}
                        </div>
                        {!compactFlow && (
                          <>
                            <div className="text-[11px] text-slate-300 truncate mt-0.5">
                              {msg.subject}
                            </div>
                            {msg.snippet && (
                              <div className="text-[11px] text-slate-400 line-clamp-2 mt-0.5 leading-relaxed">
                                {msg.snippet}
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      <div className={`flex items-center justify-between gap-2 text-[10px] text-slate-500 ${compactFlow ? "mt-0.5" : "mt-1.5"}`}>
                        <span>{formatFlowDate(msg.receivedAt)}</span>
                        {msg.attachments && msg.attachments.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-slate-400">
                            <Paperclip className="w-3 h-3" />
                            {msg.attachments.length}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Pane: Instant Preview & Quick Open Controls */}
        <div className="flex-1 min-w-0 flex flex-col bg-slate-900">
          {activeVirtualNode ? (
            <>
              <div className="shrink-0 px-5 py-3 border-b border-slate-800 bg-emerald-950/20 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        <Quote className="w-3 h-3" />
                        {activeVirtualNode.virtualKind === "quoted-sent"
                          ? "Reconstructed Sent Reply (from Quote)"
                          : "Inferred Missing Hop (from References)"}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span>
                        <span className="text-slate-500">From:</span>{" "}
                        {activeVirtualNode.senderName}
                        {activeVirtualNode.senderAddress && (
                          <span className="text-slate-400">
                            {" "}
                            &lt;{activeVirtualNode.senderAddress}&gt;
                          </span>
                        )}
                      </span>
                      {activeVirtualNode.toRecipients && (
                        <span className="truncate max-w-90">
                          <span className="text-slate-500">To:</span>{" "}
                          {activeVirtualNode.toRecipients}
                        </span>
                      )}
                      <span className="text-slate-400">{activeVirtualNode.dateLabel}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={activeDisplayIndex <= 0}
                      onClick={() => stepActive(-1)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 border border-slate-700 text-slate-200 transition cursor-pointer"
                      title="Previous item (↑)"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={
                        activeDisplayIndex < 0 ||
                        activeDisplayIndex >= navigableIds.length - 1
                      }
                      onClick={() => stepActive(1)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 border border-slate-700 text-slate-200 transition cursor-pointer"
                      title="Next item (↓)"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {activeVirtualNode.sourceMessageId && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] text-slate-400 truncate">
                      Source: {activeVirtualNode.sourceMessageSubject || "(No Subject)"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveId(activeVirtualNode.sourceMessageId!)}
                      className="shrink-0 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center gap-1 transition cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5 text-sky-300" />
                      View Source Message
                    </button>
                  </div>
                )}
              </div>

              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <EmailBodyViewer
                  messageId={activeVirtualNode.id}
                  bodyText={activeVirtualNode.bodyText}
                  bodyHtml=""
                />
              </div>
            </>
          ) : (
            <>
              {/* Mail Preview Header + Actions */}
              <div className="shrink-0 px-5 py-3 border-b border-slate-800 bg-slate-900/90 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="min-w-0"
                    style={{
                      fontFamily:
                        emailFontByLang[
                          detectEmailLanguage(
                            `${activeMessage.subject || ""} ${activeMessage.senderName || ""} ${activeMessage.snippet || ""}`
                          )
                        ],
                    }}
                  >
                    <div className="text-sm font-bold text-slate-100 wrap-break-word">
                      {activeMessage.subject || "(No Subject)"}
                    </div>
                    <div className="text-xs text-slate-300 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span>
                        <span className="text-slate-500">From:</span>{" "}
                        {activeMessage.senderName}
                        {activeMessage.senderAddress &&
                          activeMessage.senderAddress !== activeMessage.senderName && (
                            <span className="text-slate-400">
                              {" "}
                              &lt;{activeMessage.senderAddress}&gt;
                            </span>
                          )}
                      </span>
                      {activeMessage.toRecipients && (
                        <span className="truncate max-w-90">
                          <span className="text-slate-500">To:</span>{" "}
                          {activeMessage.toRecipients}
                        </span>
                      )}
                      {activeMessage.ccRecipients && (
                        <span className="truncate max-w-65">
                          <span className="text-slate-500">Cc:</span>{" "}
                          {activeMessage.ccRecipients}
                        </span>
                      )}
                      <span className="text-slate-400">
                        {formatFlowDate(activeMessage.receivedAt)}
                      </span>
                    </div>
                  </div>

                  {/* Prev / Next step buttons */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={activeDisplayIndex <= 0}
                      onClick={() => stepActive(-1)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 border border-slate-700 text-slate-200 transition cursor-pointer"
                      title="Previous message (↑)"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={
                        activeDisplayIndex < 0 ||
                        activeDisplayIndex >= navigableIds.length - 1
                      }
                      onClick={() => stepActive(1)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 border border-slate-700 text-slate-200 transition cursor-pointer"
                      title="Next message (↓)"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Action Toolbar */}
                <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleOpenStandalone(activeMessage)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1.5 transition shadow-sm cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open in New Window
                    </button>

                    {onJumpToMessage && (
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToMessage(activeMessage);
                          if (!standalone) onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5 text-sky-300" />
                        Select in List
                      </button>
                    )}
                  </div>

                  {onComposeAction && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onComposeAction("reply", activeMessage)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center gap-1 transition cursor-pointer"
                      >
                        <Reply className="w-3.5 h-3.5" />
                        Reply
                      </button>
                      <button
                        type="button"
                        onClick={() => onComposeAction("replyAll", activeMessage)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center gap-1 transition cursor-pointer"
                      >
                        <ReplyAll className="w-3.5 h-3.5" />
                        Reply All
                      </button>
                      <button
                        type="button"
                        onClick={() => onComposeAction("forward", activeMessage)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center gap-1 transition cursor-pointer"
                      >
                        <Forward className="w-3.5 h-3.5" />
                        Forward
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Email Body Viewer */}
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <EmailBodyViewer
                  messageId={activeMessage.id}
                  bodyText={activeMessage.bodyText || ""}
                  bodyHtml={activeMessage.bodyHtml || ""}
                  isLoadingBody={loadingBody}
                />
              </div>

              {/* Compact Attachments Strip */}
              {activeMessage.attachments && activeMessage.attachments.length > 0 && (
                <div className="shrink-0 px-4 py-2 border-t border-slate-800 bg-slate-950/60 flex items-center gap-2 overflow-x-auto">
                  <span className="text-[11px] font-semibold text-slate-400 shrink-0 flex items-center gap-1">
                    <Paperclip className="w-3.5 h-3.5" />
                    Attachments ({activeMessage.attachments.length})
                  </span>
                  {activeMessage.attachments.map((att) => (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => {
                        adapter.openAttachment(att).catch(() => {});
                      }}
                      className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
                      title={`Open ${att.fileName}`}
                    >
                      <span className="truncate max-w-45">{att.fileName}</span>
                      <span className="text-[10px] text-slate-400">
                        {formatBytes(att.sizeBytes)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (standalone) {
    return panel;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {panel}
    </div>
  );
};
