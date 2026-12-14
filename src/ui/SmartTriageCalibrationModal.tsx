import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FolderInput,
  Loader2,
  MailOpen,
  Maximize2,
  Minimize2,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { MailFolder, UnifiedMessage } from "../core/models";
import { getPlatformAdapter } from "../adapters";
import {
  getAreaFontStyle,
  useAppGeneralPreferences,
} from "../core/generalPreferences";
import {
  addSmartTriageCustomKeywords,
  classifyEmailSmartTriage,
  clearSmartTriageReviewed,
  DEFAULT_TRIAGE_CRITERIA,
  exportSmartTriageBundle,
  getTopLearnedFeatures,
  importSmartTriageBundle,
  inferDefaultBucketForSender,
  recordSmartTriageReviews,
  removeSmartTriageCustomKeyword,
  resetSmartTriageModel,
  setSenderTriageOverride,
  trainSmartTriageModel,
  type SmartTriageBucket,
  type SmartTriageCustomKeywords,
  type SmartTriageModel,
  type SmartTriageOverrides,
  type SmartTriageReviewedMap,
} from "../core/smartTriage";
import {
  AI_PROVIDER_DEFAULTS,
  classifyBatchWithAi,
  loadAiCalibrationConfig,
  saveAiCalibrationConfig,
  suggestCriteriaKeywordsWithAi,
  type AiCalibrationConfig,
  type AiCalibrationProvider,
  type AiTriagePrediction,
} from "../core/aiCalibrationService";

type SamplingMode = "unique-senders" | "unreviewed" | "paged";
type RowFilterMode = "all" | "pending" | "mismatches" | "updated";

const LAB_SIZE_STORAGE_KEY = "marhhub_triage_lab_size_v1";

function formatRowDateTime(iso: string): { date: string; time: string; full: string } {
  if (!iso) return { date: "—", time: "", full: "" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { date: iso.slice(0, 10), time: iso.slice(11, 16), full: iso };
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return { date, time, full: d.toLocaleString() };
}

interface SmartTriageCalibrationModalProps {
  open: boolean;
  standalone?: boolean;
  onClose: () => void;
  messages: UnifiedMessage[];
  folderLabel: string;
  currentFolderId: string;
  mailFolders: MailFolder[];
  folderPathLabels: Map<string, string>;
  knownContactEmails: Set<string>;
  model: SmartTriageModel;
  overrides: SmartTriageOverrides;
  reviewedMap: SmartTriageReviewedMap;
  customKeywords: SmartTriageCustomKeywords;
  onModelUpdated: (
    model: SmartTriageModel,
    overrides: SmartTriageOverrides,
    reviewedMap: SmartTriageReviewedMap,
    customKeywords: SmartTriageCustomKeywords
  ) => void;
  onMoveMessages: (ids: string[], targetFolderId: string) => Promise<void>;
  onMarkRead?: (ids: string[], isRead: boolean) => Promise<void>;
  onOpenMessageWindow?: (msg: UnifiedMessage) => void;
  onToast?: (msg: string) => void;
}

const BUCKET_META: Record<
  SmartTriageBucket,
  { label: string; dot: string; activeCls: string; badgeCls: string }
> = {
  reply: {
    label: "Reply",
    dot: "bg-rose-400",
    activeCls: "bg-rose-500/25 border-rose-400/70 text-rose-200",
    badgeCls: "bg-rose-500/15 border-rose-500/40 text-rose-300",
  },
  updates: {
    label: "Info",
    dot: "bg-amber-400",
    activeCls: "bg-amber-500/25 border-amber-400/70 text-amber-200",
    badgeCls: "bg-amber-500/15 border-amber-500/40 text-amber-300",
  },
  promo: {
    label: "Promo",
    dot: "bg-slate-400",
    activeCls: "bg-slate-600 border-slate-500 text-white",
    badgeCls: "bg-slate-800 border-slate-700 text-slate-300",
  },
  spam: {
    label: "Spam",
    dot: "bg-orange-400",
    activeCls: "bg-orange-500/25 border-orange-400/70 text-orange-200",
    badgeCls: "bg-orange-500/15 border-orange-500/40 text-orange-300",
  },
};

export const SmartTriageCalibrationModal: React.FC<SmartTriageCalibrationModalProps> = ({
  open,
  standalone = false,
  onClose,
  messages,
  folderLabel,
  currentFolderId,
  mailFolders,
  folderPathLabels,
  knownContactEmails,
  model,
  overrides,
  reviewedMap,
  customKeywords,
  onModelUpdated,
  onMoveMessages,
  onMarkRead,
  onOpenMessageWindow,
  onToast,
}) => {
  const generalPrefs = useAppGeneralPreferences();
  const [activeTab, setActiveTab] = useState<"compare" | "model">("compare");
  const [aiConfig, setAiConfig] = useState<AiCalibrationConfig>(() => loadAiCalibrationConfig());
  const [showSettings, setShowSettings] = useState<boolean>(() => !loadAiCalibrationConfig().enabled);
  const [labZoom, setLabZoom] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem("marhhub_triage_lab_zoom_v1"));
      if (Number.isFinite(raw) && raw >= 0.75 && raw <= 1.5) return Math.round(raw * 100) / 100;
    } catch {
      // ignore
    }
    return 1;
  });
  const nativeDragStartRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);

  const updateLabZoom = (next: number) => {
    const clamped = Math.round(Math.min(1.5, Math.max(0.75, next)) * 100) / 100;
    setLabZoom(clamped);
    try {
      localStorage.setItem("marhhub_triage_lab_zoom_v1", String(clamped));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!open) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      setLabZoom((prev) => {
        const clamped = Math.round(Math.min(1.5, Math.max(0.75, prev + delta)) * 100) / 100;
        try {
          localStorage.setItem("marhhub_triage_lab_zoom_v1", String(clamped));
        } catch {
          // ignore
        }
        return clamped;
      });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        setLabZoom((prev) => {
          const clamped = Math.round(Math.min(1.5, Math.max(0.75, prev + 0.05)) * 100) / 100;
          try {
            localStorage.setItem("marhhub_triage_lab_zoom_v1", String(clamped));
          } catch {
            // ignore
          }
          return clamped;
        });
      } else if (e.key === "-") {
        e.preventDefault();
        setLabZoom((prev) => {
          const clamped = Math.round(Math.min(1.5, Math.max(0.75, prev - 0.05)) * 100) / 100;
          try {
            localStorage.setItem("marhhub_triage_lab_zoom_v1", String(clamped));
          } catch {
            // ignore
          }
          return clamped;
        });
      } else if (e.key === "0") {
        e.preventDefault();
        updateLabZoom(1);
      }
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);
  const [showApiKey, setShowApiKey] = useState(false);

  const [samplingMode, setSamplingMode] = useState<SamplingMode>(() =>
    messages.length > 200 ? "unique-senders" : "unreviewed"
  );
  const [batchSize, setBatchSize] = useState<number>(50);
  const [pageIndex, setPageIndex] = useState<number>(0);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [aiStatusMsg, setAiStatusMsg] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTrainSummary, setLastTrainSummary] = useState<string | null>(null);

  const [aiPredictions, setAiPredictions] = useState<Map<string, AiTriagePrediction>>(new Map());
  const [finalChoices, setFinalChoices] = useState<Record<string, SmartTriageBucket>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [rowFilter, setRowFilter] = useState<RowFilterMode>("all");
  const [bucketFilter, setBucketFilter] = useState<SmartTriageBucket | null>(null);
  const [dateSortDir, setDateSortDir] = useState<"desc" | "asc">("desc");
  const [alsoSaveSenderOverride, setAlsoSaveSenderOverride] = useState(false);
  const [resetOverridesToo, setResetOverridesToo] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [showDefaultCriteria, setShowDefaultCriteria] = useState(true);
  const [learnedFilterKind, setLearnedFilterKind] = useState<"all" | "added" | "modified">("all");
  const [aiKwTopic, setAiKwTopic] = useState<string>("Japanese (日本語) business & everyday emails");
  const [aiKwLoading, setAiKwLoading] = useState(false);
  const [aiKwError, setAiKwError] = useState<string | null>(null);
  const [aiKwSuggestions, setAiKwSuggestions] = useState<SmartTriageCustomKeywords | null>(null);
  const [aiKwSelected, setAiKwSelected] = useState<Record<SmartTriageBucket, Set<string>>>({
    reply: new Set(),
    updates: new Set(),
    promo: new Set(),
    spam: new Set(),
  });
  const [manualKwDraft, setManualKwDraft] = useState<Record<SmartTriageBucket, string>>({
    reply: "",
    updates: "",
    promo: "",
    spam: "",
  });
  const [moveTargetFolderId, setMoveTargetFolderId] = useState<string>("archive");
  const [actionBusy, setActionBusy] = useState(false);
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);

  // Freeze current batch while AI is analyzing or until user advances to next batch
  const [pinnedBatchIds, setPinnedBatchIds] = useState<string[] | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const selectionAnchorIdRef = useRef<string | null>(null);
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});
  const keyActionRef = useRef<{
    deleteIds: (ids: string[]) => void;
    setChoice: (id: string, bucket: SmartTriageBucket) => void;
  }>({
    deleteIds: () => {},
    setChoice: () => {},
  });

  // Draggable & resizable modeless window position/size
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 90, y: 40 });
  const [size, setSize] = useState<{ width: number; height: number }>(() => {
    try {
      const raw = localStorage.getItem(LAB_SIZE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { width?: number; height?: number };
        if (typeof parsed.width === "number" && typeof parsed.height === "number") {
          return {
            width: Math.max(680, Math.min(1600, parsed.width)),
            height: Math.max(460, Math.min(1100, parsed.height)),
          };
        }
      }
    } catch {
      // ignore
    }
    return { width: 1040, height: 680 };
  });
  const [isMaximized, setIsMaximized] = useState(false);

  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizeRef = useRef<{
    dir: "e" | "s" | "se";
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const effW = Math.min(size.width, window.innerWidth - 32);
    const effH = Math.min(size.height, window.innerHeight - 48);
    const x = Math.max(16, Math.round((window.innerWidth - effW) / 2));
    const y = Math.max(16, Math.round((window.innerHeight - effH) / 2));
    setPos({ x, y });
    setSize({ width: effW, height: effH });
  }, [open]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (dragRef.current) {
        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;
        setPos({
          x: Math.max(0, Math.min(window.innerWidth - 260, dragRef.current.origX + dx)),
          y: Math.max(0, Math.min(window.innerHeight - 100, dragRef.current.origY + dy)),
        });
      } else if (resizeRef.current) {
        const { dir, startX, startY, origW, origH } = resizeRef.current;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        setSize((prev) => {
          const nextW =
            dir === "e" || dir === "se"
              ? Math.max(660, Math.min(window.innerWidth - 20, origW + dx))
              : prev.width;
          const nextH =
            dir === "s" || dir === "se"
              ? Math.max(420, Math.min(window.innerHeight - 20, origH + dy))
              : prev.height;
          return { width: nextW, height: nextH };
        });
      }
    };
    const onUp = () => {
      if (resizeRef.current) {
        resizeRef.current = null;
        setSize((cur) => {
          try {
            localStorage.setItem(LAB_SIZE_STORAGE_KEY, JSON.stringify(cur));
          } catch {
            // ignore
          }
          return cur;
        });
      }
      dragRef.current = null;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  // Coverage metrics across the entire folder (even 3,000+ emails)
  const coverage = useMemo(() => {
    let reviewed = 0;
    let updated = 0;
    const reviewedSenders = new Set<string>();
    const allSenders = new Set<string>();
    for (const m of messages) {
      const addr = (m.senderAddress || "").trim().toLowerCase();
      if (addr) allSenders.add(addr);
      const rec = reviewedMap[m.id];
      if (rec) {
        reviewed += 1;
        if (rec.changed) updated += 1;
        if (addr) reviewedSenders.add(addr);
      }
    }
    const unreviewedSenders = Math.max(0, allSenders.size - reviewedSenders.size);
    return {
      total: messages.length,
      reviewed,
      remaining: Math.max(0, messages.length - reviewed),
      updated,
      totalSenders: allSenders.size,
      unreviewedSenders,
    };
  }, [messages, reviewedMap]);

  // Candidate pool according to sampling mode
  const candidatePool = useMemo(() => {
    if (samplingMode === "paged") {
      return messages;
    }
    if (samplingMode === "unreviewed") {
      return messages.filter((m) => !reviewedMap[m.id]);
    }
    // "unique-senders": 1 unreviewed representative email per unique sender (ideal for 3,000+ emails)
    const seenSenders = new Set<string>();
    for (const m of messages) {
      if (reviewedMap[m.id]) {
        const addr = (m.senderAddress || "").trim().toLowerCase();
        if (addr) seenSenders.add(addr);
      }
    }
    const reps: UnifiedMessage[] = [];
    for (const m of messages) {
      if (reviewedMap[m.id]) continue;
      const addr = (m.senderAddress || "").trim().toLowerCase();
      const key = addr || m.id;
      if (seenSenders.has(key)) continue;
      seenSenders.add(key);
      reps.push(m);
    }
    return reps;
  }, [messages, samplingMode, reviewedMap]);

  const totalPages = Math.max(1, Math.ceil(candidatePool.length / batchSize));
  const safePageIndex = Math.min(pageIndex, totalPages - 1);

  const msgById = useMemo(() => {
    const map = new Map<string, UnifiedMessage>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const batchMessages = useMemo(() => {
    if (pinnedBatchIds && pinnedBatchIds.length > 0) {
      const list: UnifiedMessage[] = [];
      for (const id of pinnedBatchIds) {
        const found = msgById.get(id);
        if (found) list.push(found);
      }
      if (list.length > 0) return list;
    }
    const start = safePageIndex * batchSize;
    return candidatePool.slice(start, start + batchSize);
  }, [pinnedBatchIds, msgById, candidatePool, safePageIndex, batchSize]);

  // Live local predictions (updates immediately when user trains!)
  const localPredictions = useMemo(() => {
    const map = new Map<string, ReturnType<typeof classifyEmailSmartTriage>>();
    for (const m of batchMessages) {
      map.set(
        m.id,
        classifyEmailSmartTriage(m, {
          knownContactEmails,
          overrides,
          model,
          customKeywords,
        })
      );
    }
    return map;
  }, [batchMessages, knownContactEmails, overrides, model, customKeywords]);

  const stats = useMemo(() => {
    let compared = 0;
    let agreed = 0;
    let mismatches = 0;
    let updatedInBatch = 0;
    let pendingInBatch = 0;
    for (const m of batchMessages) {
      const ai = aiPredictions.get(m.id);
      const loc = localPredictions.get(m.id);
      if (ai && loc) {
        compared += 1;
        if (ai.bucket === loc.bucket) agreed += 1;
        else mismatches += 1;
      }
      if (!reviewedMap[m.id]) {
        pendingInBatch += 1;
      }
      if (reviewedMap[m.id]?.changed) {
        updatedInBatch += 1;
      }
    }
    const agreementPct = compared > 0 ? Math.round((agreed / compared) * 100) : null;
    return { compared, agreed, mismatches, agreementPct, updatedInBatch, pendingInBatch };
  }, [batchMessages, aiPredictions, localPredictions, reviewedMap]);

  const rowFilteredBatch = useMemo(() => {
    let list = batchMessages;
    if (rowFilter === "pending") {
      list = batchMessages.filter((m) => !reviewedMap[m.id]);
    } else if (rowFilter === "mismatches") {
      list = batchMessages.filter((m) => {
        const ai = aiPredictions.get(m.id);
        const loc = localPredictions.get(m.id);
        return Boolean(ai && loc && ai.bucket !== loc.bucket);
      });
    } else if (rowFilter === "updated") {
      list = batchMessages.filter((m) => Boolean(reviewedMap[m.id]?.changed));
    }
    return list;
  }, [batchMessages, rowFilter, aiPredictions, localPredictions, reviewedMap]);

  const visibleRows = useMemo(() => {
    let list = rowFilteredBatch;
    if (bucketFilter) {
      list = list.filter((m) => {
        const effective =
          finalChoices[m.id] ||
          aiPredictions.get(m.id)?.bucket ||
          localPredictions.get(m.id)?.bucket;
        return effective === bucketFilter;
      });
    }
    return [...list].sort((a, b) => {
      const ta = new Date(a.receivedAt || 0).getTime() || 0;
      const tb = new Date(b.receivedAt || 0).getTime() || 0;
      return dateSortDir === "desc" ? tb - ta : ta - tb;
    });
  }, [rowFilteredBatch, bucketFilter, finalChoices, aiPredictions, localPredictions, dateSortDir]);

  const topFeaturesByBucket = useMemo(() => {
    return {
      reply: getTopLearnedFeatures(model, "reply", 14),
      updates: getTopLearnedFeatures(model, "updates", 14),
      promo: getTopLearnedFeatures(model, "promo", 14),
      spam: getTopLearnedFeatures(model, "spam", 14),
    };
  }, [model]);

  const customFolders = useMemo(() => {
    return (mailFolders || []).filter((f) => !f.isSystem && f.id !== currentFolderId);
  }, [mailFolders, currentFolderId]);

  // Keep focusedRowId valid when visibleRows changes
  useEffect(() => {
    if (!open) return;
    if (visibleRows.length === 0) {
      setFocusedRowId(null);
      return;
    }
    setFocusedRowId((prev) =>
      prev && visibleRows.some((m) => m.id === prev) ? prev : visibleRows[0].id
    );
  }, [open, visibleRows]);

  // Keyboard navigation & selection mode (↑/↓, Space, Shift+↑/↓, 1/2/3, Ctrl+A, Del, Esc)
  useEffect(() => {
    if (!open || activeTab !== "compare") return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        const isTextInput =
          (tag === "INPUT" &&
            !["checkbox", "radio", "button", "submit"].includes(
              ((target as HTMLInputElement).type || "").toLowerCase()
            )) ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target.isContentEditable;
        if (isTextInput) return;
      }

      if (visibleRows.length === 0) return;

      // Prevent background InboxIntakeView from also receiving arrow/space/delete keys
      const handledKeys = ["ArrowDown", "ArrowUp", " ", "Delete", "1", "2", "3", "Escape"];
      if (handledKeys.includes(e.key) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a")) {
        e.stopPropagation();
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const curIdx = visibleRows.findIndex((m) => m.id === focusedRowId);
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const nextIdx =
          curIdx < 0
            ? 0
            : Math.max(0, Math.min(visibleRows.length - 1, curIdx + delta));
        const nextRow = visibleRows[nextIdx];
        if (!nextRow) return;

        if (e.shiftKey) {
          const anchorId = selectionAnchorIdRef.current || (curIdx >= 0 ? visibleRows[curIdx].id : nextRow.id);
          selectionAnchorIdRef.current = anchorId;
          const anchorIdx = visibleRows.findIndex((m) => m.id === anchorId);
          if (anchorIdx >= 0) {
            const start = Math.min(anchorIdx, nextIdx);
            const end = Math.max(anchorIdx, nextIdx);
            setSelectedIds((prev) => {
              const next = new Set(prev);
              for (let i = start; i <= end; i++) next.add(visibleRows[i].id);
              return next;
            });
          }
        } else {
          selectionAnchorIdRef.current = nextRow.id;
        }

        setFocusedRowId(nextRow.id);
        rowRefs.current[nextRow.id]?.scrollIntoView({ block: "nearest" });
        return;
      }

      if (e.key === " ") {
        // Let Space toggle selection on the focused row (blur checkbox if focused so it doesn't double-toggle)
        e.preventDefault();
        const targetId = focusedRowId || visibleRows[0]?.id;
        if (!targetId) return;
        selectionAnchorIdRef.current = targetId;
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(targetId)) next.delete(targetId);
          else next.add(targetId);
          return next;
        });
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelectedIds(new Set(visibleRows.map((m) => m.id)));
        return;
      }

      if (e.key === "Escape") {
        if (selectedIds.size > 0) {
          e.preventDefault();
          setSelectedIds(new Set());
        }
        return;
      }

      if (e.key === "1" || e.key === "2" || e.key === "3" || e.key === "4") {
        const targetId = focusedRowId || visibleRows[0]?.id;
        if (!targetId) return;
        e.preventDefault();
        const bucket: SmartTriageBucket =
          e.key === "1"
            ? "reply"
            : e.key === "2"
              ? "updates"
              : e.key === "3"
                ? "promo"
                : "spam";
        keyActionRef.current.setChoice(targetId, bucket);
        return;
      }

      if (e.key === "Delete" && !running && !actionBusy) {
        e.preventDefault();
        const idsToTrash =
          selectedIds.size > 0
            ? Array.from(selectedIds)
            : focusedRowId
              ? [focusedRowId]
              : [];
        if (idsToTrash.length > 0) {
          keyActionRef.current.deleteIds(idsToTrash);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, activeTab, visibleRows, focusedRowId, selectedIds, running, actionBusy]);

  if (!open) return null;

  const updateConfig = (patch: Partial<AiCalibrationConfig>) => {
    setAiConfig((prev) => {
      const next = { ...prev, ...patch };
      saveAiCalibrationConfig(next);
      return next;
    });
  };

  const handleProviderChange = (provider: AiCalibrationProvider) => {
    const def = AI_PROVIDER_DEFAULTS[provider];
    updateConfig({
      provider,
      model: def.defaultModel,
      customUrl: provider === "custom" ? aiConfig.customUrl || def.defaultUrl || "" : aiConfig.customUrl,
    });
  };

  const handleLoadNextBatch = () => {
    // Auto-record any AI-agreed rows from this batch as Verified so Next Batch always advances to truly Pending emails
    if (aiPredictions.size > 0) {
      const agreedEntries: Array<{
        msgId: string;
        bucket: SmartTriageBucket;
        prevBucket?: SmartTriageBucket;
        source: "ai";
      }> = [];
      for (const m of batchMessages) {
        if (reviewedMap[m.id]) continue;
        const ai = aiPredictions.get(m.id);
        const loc = localPredictions.get(m.id);
        if (ai && loc && ai.bucket === loc.bucket) {
          agreedEntries.push({
            msgId: m.id,
            bucket: loc.bucket,
            prevBucket: loc.bucket,
            source: "ai",
          });
        }
      }
      if (agreedEntries.length > 0) {
        const nextReviewed = recordSmartTriageReviews(agreedEntries, reviewedMap);
        onModelUpdated(model, overrides, nextReviewed, customKeywords);
      }
    }
    setPinnedBatchIds(null);
    setAiPredictions(new Map());
    setFinalChoices({});
    setSelectedIds(new Set());
    setRowFilter("all");
    setBucketFilter(null);
    setLastTrainSummary(null);
    setErrorMsg(null);
    if (samplingMode === "paged") {
      setPageIndex((p) => Math.min(totalPages - 1, p + 1));
    } else {
      setPageIndex(0);
    }
  };

  const handleStopAi = () => {
    abortRef.current?.abort();
  };

  const handleRunAiComparison = async () => {
    if (batchMessages.length === 0) {
      setErrorMsg("No emails in the current batch to compare.");
      return;
    }
    // Pin the exact batch IDs so rows don't jump away while user inspects or trains
    const targetBatch = [...batchMessages];
    setPinnedBatchIds(targetBatch.map((m) => m.id));
    setErrorMsg(null);
    setLastTrainSummary(null);
    setRunning(true);
    setAiStatusMsg("");
    setProgress({ done: 0, total: targetBatch.length });

    const controller = new AbortController();
    abortRef.current = controller;

    // Snapshot local predictions before AI results arrive
    const localSnapshot = new Map<string, SmartTriageBucket>();
    for (const m of targetBatch) {
      const loc = localPredictions.get(m.id);
      if (loc) localSnapshot.set(m.id, loc.bucket);
    }

    try {
      const { results: preds, aborted } = await classifyBatchWithAi(targetBatch, aiConfig, {
        signal: controller.signal,
        chunkSize: 20,
        onProgress: (done, total) => setProgress({ done, total }),
        onStatus: (status) => setAiStatusMsg(status),
        onChunkResult: (chunkPreds) => {
          setAiPredictions((prev) => {
            const next = new Map(prev);
            for (const p of chunkPreds) next.set(p.id, p);
            return next;
          });
          setFinalChoices((prev) => {
            const next = { ...prev };
            for (const p of chunkPreds) next[p.id] = p.bucket;
            return next;
          });
          setSelectedIds((prev) => {
            const next = new Set(prev);
            for (const p of chunkPreds) {
              const locBucket = localSnapshot.get(p.id);
              if (!locBucket || locBucket !== p.bucket) {
                next.add(p.id);
              }
            }
            return next;
          });
        },
      });

      setShowSettings(false);
      onToast?.(
        aborted
          ? `AI comparison stopped (${preds.size}/${targetBatch.length} analyzed)`
          : `AI comparison completed (${preds.size}/${targetBatch.length} emails)`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      abortRef.current = null;
      setRunning(false);
      setProgress(null);
    }
  };

  const handleSelectMismatches = () => {
    const next = new Set<string>();
    const nextChoices = { ...finalChoices };
    for (const m of batchMessages) {
      const ai = aiPredictions.get(m.id);
      const loc = localPredictions.get(m.id);
      if (ai && loc && ai.bucket !== loc.bucket) {
        next.add(m.id);
        if (!nextChoices[m.id]) nextChoices[m.id] = ai.bucket;
      }
    }
    setFinalChoices(nextChoices);
    setSelectedIds(next);
  };

  const handleAcceptAllAiMismatches = () => {
    const samples: Array<{
      msg: UnifiedMessage;
      bucket: SmartTriageBucket;
      prevBucket?: SmartTriageBucket;
    }> = [];
    for (const m of batchMessages) {
      const ai = aiPredictions.get(m.id);
      const loc = localPredictions.get(m.id);
      if (ai && loc && ai.bucket !== loc.bucket) {
        samples.push({ msg: m, bucket: ai.bucket, prevBucket: loc.bucket });
      }
    }
    if (samples.length === 0) {
      onToast?.("No mismatches found.");
      return;
    }
    applyTrainingSamples(samples, "ai", true);
  };

  const handleTrainSelected = () => {
    const samples: Array<{
      msg: UnifiedMessage;
      bucket: SmartTriageBucket;
      prevBucket?: SmartTriageBucket;
    }> = [];
    for (const m of batchMessages) {
      if (!selectedIds.has(m.id)) continue;
      const loc = localPredictions.get(m.id);
      const choice = finalChoices[m.id] || aiPredictions.get(m.id)?.bucket || loc?.bucket;
      if (choice) {
        samples.push({ msg: m, bucket: choice, prevBucket: loc?.bucket });
      }
    }
    if (samples.length === 0) {
      onToast?.("Select at least one email to train.");
      return;
    }
    applyTrainingSamples(samples, "ai", true);
  };

  const applyTrainingSamples = (
    samples: Array<{
      msg: UnifiedMessage;
      bucket: SmartTriageBucket;
      prevBucket?: SmartTriageBucket;
    }>,
    source: "ai" | "human",
    alsoMarkAgreedBatchReviewed: boolean
  ) => {
    const nextModel = trainSmartTriageModel(samples, knownContactEmails, model);
    let nextOverrides = overrides;
    if (alsoSaveSenderOverride) {
      for (const { msg, bucket } of samples) {
        if (msg.senderAddress) {
          nextOverrides = setSenderTriageOverride(msg.senderAddress, bucket);
        }
      }
    }

    const reviewEntries: Array<{
      msgId: string;
      bucket: SmartTriageBucket;
      prevBucket?: SmartTriageBucket;
      source: "ai" | "human";
    }> = samples.map((s) => ({
      msgId: s.msg.id,
      bucket: s.bucket,
      prevBucket: s.prevBucket,
      source,
    }));

    // Also mark AI-compared items in this batch that already agreed as reviewed so Next Batch skips them!
    if (alsoMarkAgreedBatchReviewed) {
      const trainedIds = new Set(samples.map((s) => s.msg.id));
      for (const m of batchMessages) {
        if (trainedIds.has(m.id)) continue;
        const ai = aiPredictions.get(m.id);
        const loc = localPredictions.get(m.id);
        if (ai && loc && ai.bucket === loc.bucket) {
          reviewEntries.push({
            msgId: m.id,
            bucket: loc.bucket,
            prevBucket: loc.bucket,
            source: "ai",
          });
        }
      }
    }

    const nextReviewed = recordSmartTriageReviews(reviewEntries, reviewedMap);
    onModelUpdated(nextModel, nextOverrides, nextReviewed, customKeywords);
    setSelectedIds(new Set());

    const changedCount = samples.filter((s) => s.prevBucket && s.prevBucket !== s.bucket).length;
    const summary = `Trained ${samples.length} emails (${changedCount} changed bucket) · Total trained: ${nextModel.totalTrained}`;
    setLastTrainSummary(summary);
    onToast?.(summary);
  };

  const handleExportJson = () => {
    const json = exportSmartTriageBundle();
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `marhhub-smart-triage-model-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast?.("Exported local Smart Triage model to JSON.");
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const imported = importSmartTriageBundle(text);
      onModelUpdated(imported.model, imported.overrides, imported.reviewed, imported.customKeywords);
      onToast?.(`Imported local model (${imported.model.totalTrained} trained samples)`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to import JSON.");
    }
  };

  const handleConfirmResetModel = () => {
    const res = resetSmartTriageModel(resetOverridesToo);
    onModelUpdated(res.model, res.overrides, reviewedMap, res.customKeywords);
    setConfirmResetOpen(false);
    onToast?.(
      resetOverridesToo
        ? "Reset local model, custom keywords, and sender overrides back to Default Criteria."
        : "Reset local Naive Bayes model back to Default Criteria."
    );
  };

  const handleRemoveSenderOverride = (email: string) => {
    const nextOverrides = setSenderTriageOverride(email, null);
    onModelUpdated(model, nextOverrides, reviewedMap, customKeywords);
    onToast?.(`Removed exact sender override for ${email}`);
  };

  const handleAddManualKeyword = (bucket: SmartTriageBucket) => {
    const raw = (manualKwDraft[bucket] || "").trim();
    if (!raw) return;
    const parts = raw.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return;
    const nextKw = addSmartTriageCustomKeywords({ [bucket]: parts }, customKeywords);
    onModelUpdated(model, overrides, reviewedMap, nextKw);
    setManualKwDraft((prev) => ({ ...prev, [bucket]: "" }));
    onToast?.(`Added ${parts.length} custom ${BUCKET_META[bucket].label} keyword(s)`);
  };

  const handleRemoveCustomKeyword = (bucket: SmartTriageBucket, kw: string) => {
    const nextKw = removeSmartTriageCustomKeyword(bucket, kw, customKeywords);
    onModelUpdated(model, overrides, reviewedMap, nextKw);
  };

  const handleSuggestKeywordsWithAi = async () => {
    setAiKwError(null);
    setAiKwLoading(true);
    try {
      const suggested = await suggestCriteriaKeywordsWithAi(aiKwTopic, customKeywords, aiConfig);
      setAiKwSuggestions(suggested);
      setAiKwSelected({
        reply: new Set(suggested.reply),
        updates: new Set(suggested.updates),
        promo: new Set(suggested.promo),
        spam: new Set(suggested.spam || []),
      });
    } catch (err) {
      setAiKwError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiKwLoading(false);
    }
  };

  const handleApplyAiSuggestedKeywords = () => {
    if (!aiKwSuggestions) return;
    const additions: Partial<Record<SmartTriageBucket, string[]>> = {
      reply: Array.from(aiKwSelected.reply),
      updates: Array.from(aiKwSelected.updates),
      promo: Array.from(aiKwSelected.promo),
      spam: Array.from(aiKwSelected.spam),
    };
    const total =
      (additions.reply?.length || 0) +
      (additions.updates?.length || 0) +
      (additions.promo?.length || 0) +
      (additions.spam?.length || 0);
    if (total === 0) return;
    const nextKw = addSmartTriageCustomKeywords(additions, customKeywords);
    onModelUpdated(model, overrides, reviewedMap, nextKw);
    setAiKwSuggestions(null);
    onToast?.(`Added ${total} AI-suggested keywords to local Zero-AI criteria`);
  };

  const handleClearReviewedHistory = () => {
    const empty = clearSmartTriageReviewed();
    setPinnedBatchIds(null);
    setPageIndex(0);
    onModelUpdated(model, overrides, empty, customKeywords);
    onToast?.("Cleared AI review progress history.");
  };

  const toggleRowSelect = (id: string, shiftKey = false) => {
    if (shiftKey && selectionAnchorIdRef.current) {
      const aIdx = visibleRows.findIndex((m) => m.id === selectionAnchorIdRef.current);
      const bIdx = visibleRows.findIndex((m) => m.id === id);
      if (aIdx >= 0 && bIdx >= 0) {
        const start = Math.min(aIdx, bIdx);
        const end = Math.max(aIdx, bIdx);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (let i = start; i <= end; i++) next.add(visibleRows[i].id);
          return next;
        });
        setFocusedRowId(id);
        return;
      }
    }
    selectionAnchorIdRef.current = id;
    setFocusedRowId(id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleRowClick = (id: string, e: React.MouseEvent<HTMLTableRowElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button, input, select")) return;
    if (e.shiftKey) {
      toggleRowSelect(id, true);
      return;
    }
    setFocusedRowId(id);
    selectionAnchorIdRef.current = id;
  };

  const setRowChoice = (id: string, bucket: SmartTriageBucket) => {
    setFinalChoices((prev) => ({ ...prev, [id]: bucket }));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const resolveMoveTargetLabel = (folderId: string): string => {
    if (folderId === "inbox") return "Inbox";
    if (folderId === "archive") return "Archive";
    if (folderId === "saved") return "Saved";
    if (folderId === "spam") return "Spam";
    if (folderId === "trash") return "Trash";
    return (
      folderPathLabels?.get(folderId) ||
      (mailFolders || []).find((f) => f.id === folderId)?.name ||
      folderId
    );
  };

  const handleMoveIdsToFolder = async (ids: string[], targetFolderId: string) => {
    if (ids.length === 0 || !targetFolderId) return;
    setActionBusy(true);
    setErrorMsg(null);
    try {
      await onMoveMessages(ids, targetFolderId);
      const idSet = new Set(ids);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
      setPinnedBatchIds((prev) => {
        if (!prev) return null;
        const remaining = prev.filter((id) => !idSet.has(id));
        return remaining.length > 0 ? remaining : null;
      });
      const label = resolveMoveTargetLabel(targetFolderId);
      onToast?.(
        targetFolderId === "trash"
          ? `Moved ${ids.length} email${ids.length > 1 ? "s" : ""} to Trash`
          : `Moved ${ids.length} email${ids.length > 1 ? "s" : ""} to "${label}"`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleMarkSelectedRead = async () => {
    if (!onMarkRead || selectedIds.size === 0) return;
    setActionBusy(true);
    try {
      const ids = Array.from(selectedIds);
      await onMarkRead(ids, true);
      onToast?.(`Marked ${ids.length} email${ids.length > 1 ? "s" : ""} as read`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleSelectByBucket = (targetBucket: SmartTriageBucket) => {
    const sourceRows = bucketFilter && bucketFilter !== targetBucket ? rowFilteredBatch : visibleRows;
    const next = new Set<string>();
    for (const m of sourceRows) {
      const effective =
        finalChoices[m.id] ||
        aiPredictions.get(m.id)?.bucket ||
        localPredictions.get(m.id)?.bucket;
      if (effective === targetBucket) {
        next.add(m.id);
      }
    }
    if (bucketFilter && bucketFilter !== targetBucket) {
      setBucketFilter(null);
    }
    setSelectedIds(next);
  };

  const handleSelectAndFilterByBucket = (targetBucket: SmartTriageBucket) => {
    if (bucketFilter === targetBucket) {
      setBucketFilter(null);
      return;
    }
    const next = new Set<string>();
    for (const m of rowFilteredBatch) {
      const effective =
        finalChoices[m.id] ||
        aiPredictions.get(m.id)?.bucket ||
        localPredictions.get(m.id)?.bucket;
      if (effective === targetBucket) {
        next.add(m.id);
      }
    }
    setBucketFilter(targetBucket);
    setSelectedIds(next);
  };

  keyActionRef.current = {
    deleteIds: (ids) => {
      void handleMoveIdsToFolder(ids, "trash");
    },
    setChoice: (id, bucket) => {
      setRowChoice(id, bucket);
    },
  };

  const vocabCount = Object.keys(model.tokenCounts || {}).length;
  const senderOverrideCount = Object.keys(overrides.senderOverrides || {}).length;
  const adapter = getPlatformAdapter();

  const windowContent = (
    <div
      style={
        standalone
          ? undefined
          : isMaximized
            ? { left: 12, top: 12, width: "calc(100vw - 24px)", height: "calc(100vh - 24px)" }
            : { left: pos.x, top: pos.y, width: size.width, height: size.height }
      }
      className={
        standalone
          ? "h-screen w-screen flex flex-col bg-slate-950 text-slate-100 border border-slate-800/90 overflow-hidden"
          : "fixed z-9995 flex flex-col rounded-xl border border-slate-700 bg-slate-950 text-slate-100 shadow-2xl shadow-black/40"
      }
    >
      {/* Draggable Header (Native OS Window Drag in standalone mode — threshold-gated so double-click works cleanly) */}
      <div
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          if ((e.target as HTMLElement).closest("button")) return;
          if (standalone) {
            nativeDragStartRef.current = { x: e.clientX, y: e.clientY, dragged: false };
            return;
          }
          if (isMaximized) return;
          dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
        }}
        onMouseMove={(e) => {
          if (!standalone || !nativeDragStartRef.current || nativeDragStartRef.current.dragged) return;
          if ((e.buttons & 1) === 0) {
            nativeDragStartRef.current = null;
            return;
          }
          const dx = Math.abs(e.clientX - nativeDragStartRef.current.x);
          const dy = Math.abs(e.clientY - nativeDragStartRef.current.y);
          if (dx > 4 || dy > 4) {
            nativeDragStartRef.current.dragged = true;
            void adapter.startWindowDragging();
          }
        }}
        onMouseUp={() => {
          nativeDragStartRef.current = null;
        }}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          nativeDragStartRef.current = null;
          if (standalone) {
            void adapter.toggleMaximizeWindow().then((maxed) => {
              setIsMaximized(Boolean(maxed));
            }).catch(() => {});
            return;
          }
          setIsMaximized((v) => !v);
        }}
        style={getAreaFontStyle(generalPrefs, "windowHeaders")}
        className={`flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-800 bg-slate-900/90 select-none ${
          standalone ? "" : "rounded-t-xl"
        } ${!standalone && isMaximized ? "cursor-default" : "cursor-move"}`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden flex-nowrap">
          <Brain className="w-4 h-4 text-cyan-400 shrink-0" />
          <span
            className="text-sm font-semibold truncate min-w-0 shrink"
            title="Smart Triage Calibration Lab"
          >
            Smart Triage Calibration Lab
          </span>
          <span
            className="hidden sm:inline-block text-[11px] px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 whitespace-nowrap truncate min-w-0 shrink"
            title={`${folderLabel}: ${coverage.total.toLocaleString()}`}
          >
            {folderLabel}: {coverage.total.toLocaleString()}
          </span>
          <span
            className="hidden md:inline-block text-[11px] px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 whitespace-nowrap truncate min-w-0 shrink"
            title={`Reviewed: ${coverage.reviewed.toLocaleString()} / ${coverage.total.toLocaleString()} (${coverage.remaining} remaining, ${coverage.unreviewedSenders} unreviewed unique senders)`}
          >
            Reviewed: {coverage.reviewed.toLocaleString()} / {coverage.total.toLocaleString()}
          </span>
          {coverage.updated > 0 && (
            <span
              className="hidden lg:inline-block text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 whitespace-nowrap truncate min-w-0 shrink"
              title={`Updated: ${coverage.updated.toLocaleString()}`}
            >
              Updated: {coverage.updated.toLocaleString()}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0 flex-nowrap">
          <button
            type="button"
            onClick={() => setActiveTab("compare")}
            className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === "compare"
                ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/50"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            }`}
          >
            AI Compare & Train
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("model")}
            className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === "model"
                ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/50"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            }`}
          >
            Criteria & Local Model
          </button>
          <div className="ml-1 inline-flex items-center rounded-md border border-slate-700 bg-slate-950/90 overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => updateLabZoom(labZoom - 0.05)}
              disabled={labZoom <= 0.75}
              className="px-1.5 py-0.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 transition cursor-pointer"
              title="Zoom Out (Ctrl + Wheel Down)"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => updateLabZoom(1)}
              className="px-1.5 py-0.5 text-[10px] font-mono text-slate-200 hover:bg-slate-800 border-x border-slate-800 tabular-nums cursor-pointer"
              title="Reset Zoom to 100% (Ctrl + 0)"
            >
              {Math.round(labZoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => updateLabZoom(labZoom + 0.05)}
              disabled={labZoom >= 1.5}
              className="px-1.5 py-0.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 transition cursor-pointer"
              title="Zoom In (Ctrl + Wheel Up)"
            >
              +
            </button>
          </div>
          {standalone && (
            <button
              type="button"
              onClick={() => void adapter.minimizeWindow()}
              className="ml-1 p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
              title="Minimize"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (standalone) {
                void adapter.toggleMaximizeWindow().then(() => {
                  void adapter.isWindowMaximized().then((m) => setIsMaximized(m)).catch(() => {});
                });
              } else {
                setIsMaximized((v) => !v);
              }
            }}
            className={`${standalone ? "" : "ml-1 "}p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer`}
            title={isMaximized ? "Restore size" : "Maximize"}
          >
            {isMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div
        style={{ zoom: labZoom }}
        className="flex-1 min-h-0 flex flex-col p-4 gap-3 overflow-hidden"
      >
        {activeTab === "compare" ? (
          <>
            {/* Collapsible AI Settings */}
            <div className="rounded-lg border border-slate-800 bg-slate-900/60">
              <div className="flex items-center justify-between px-3 py-2">
                <button
                  type="button"
                  onClick={() => setShowSettings((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-cyan-300"
                >
                  {showSettings ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  <Settings2 className="w-3.5 h-3.5 text-cyan-400" />
                  <span>AI Teacher Settings ({AI_PROVIDER_DEFAULTS[aiConfig.provider].label} · {aiConfig.model})</span>
                </button>
                <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={aiConfig.enabled}
                    onChange={(e) => updateConfig({ enabled: e.target.checked })}
                    className="rounded border-slate-600 bg-slate-800 text-cyan-500 focus:ring-cyan-500"
                  />
                  <span className={aiConfig.enabled ? "text-emerald-300 font-medium" : "text-slate-400"}>
                    AI Calibration {aiConfig.enabled ? "ON" : "OFF (Zero-AI Mode)"}
                  </span>
                </label>
              </div>

              {showSettings && (
                <div className="px-3 pb-3 pt-1 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Provider</label>
                    <select
                      value={aiConfig.provider}
                      onChange={(e) => handleProviderChange(e.target.value as AiCalibrationProvider)}
                      className="w-full px-2.5 py-1.5 rounded-md bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-none focus:border-cyan-500"
                    >
                      {(Object.keys(AI_PROVIDER_DEFAULTS) as AiCalibrationProvider[]).map((p) => (
                        <option key={p} value={p}>
                          {AI_PROVIDER_DEFAULTS[p].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Model</label>
                    <input
                      type="text"
                      value={aiConfig.model}
                      onChange={(e) => updateConfig({ model: e.target.value })}
                      placeholder={AI_PROVIDER_DEFAULTS[aiConfig.provider].defaultModel}
                      className="w-full px-2.5 py-1.5 rounded-md bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-none focus:border-cyan-500"
                    />
                    {AI_PROVIDER_DEFAULTS[aiConfig.provider].recommendedModels && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {AI_PROVIDER_DEFAULTS[aiConfig.provider].recommendedModels!.map((m) => {
                          const isCur = aiConfig.model.trim() === m;
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => updateConfig({ model: m })}
                              className={`px-1.5 py-0.5 rounded border text-[10px] transition-colors cursor-pointer ${
                                isCur
                                  ? "bg-cyan-500/20 border-cyan-400/70 text-cyan-200 font-semibold"
                                  : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                              }`}
                            >
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">API Key</label>
                    <div className="relative">
                      <input
                        type={showApiKey ? "text" : "password"}
                        value={aiConfig.apiKey}
                        onChange={(e) => updateConfig({ apiKey: e.target.value })}
                        placeholder={AI_PROVIDER_DEFAULTS[aiConfig.provider].placeholderKey}
                        className="w-full pr-8 px-2.5 py-1.5 rounded-md bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-none focus:border-cyan-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                        title={showApiKey ? "Hide key" : "Show key"}
                      >
                        {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  {aiConfig.provider === "custom" && (
                    <div className="md:col-span-3">
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Custom Endpoint URL (OpenAI-compatible, e.g. Ollama)
                      </label>
                      <input
                        type="text"
                        value={aiConfig.customUrl}
                        onChange={(e) => updateConfig({ customUrl: e.target.value })}
                        placeholder="http://localhost:11434/v1/chat/completions"
                        className="w-full px-2.5 py-1.5 rounded-md bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  )}
                  <div className="md:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-800/60">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Batch Interval (Anti-Spike Pacing)
                      </label>
                      <select
                        value={aiConfig.batchDelayMs}
                        onChange={(e) => updateConfig({ batchDelayMs: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded-md bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-none focus:border-cyan-500"
                      >
                        <option value={0}>No delay (0s — Fastest)</option>
                        <option value={1000}>1.0s between batches</option>
                        <option value={1500}>1.5s between batches (Recommended)</option>
                        <option value={3000}>3.0s between batches (Safe)</option>
                        <option value={5000}>5.0s between batches (Ultra-Safe)</option>
                        <option value={8000}>8.0s between batches (Strict Rate Limit)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Auto-Retry on 503 / 429 (+ Gemini Fallback)
                      </label>
                      <select
                        value={aiConfig.maxRetries}
                        onChange={(e) => updateConfig({ maxRetries: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded-md bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-none focus:border-cyan-500"
                      >
                        <option value={0}>Off (0 retries)</option>
                        <option value={2}>2 retries (2s → 4s + Fallback)</option>
                        <option value={3}>3 retries (2s → 4s → 8s + Fallback · Recommended)</option>
                        <option value={5}>5 retries (Extended Backoff + Fallback)</option>
                      </select>
                    </div>
                  </div>
                  <div className="md:col-span-3 text-[11px] text-slate-400">
                    AI is only called when you click Run AI Comparison, sending sender/subject/snippet metadata only. Turn AI Calibration OFF above once trained to run 100% locally (Zero-AI).
                  </div>
                </div>
              )}
            </div>

            {/* Batch & Queue Controls (Supports 3,000+ emails smoothly) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-[11px] text-slate-400">Queue:</label>
                <select
                  value={samplingMode}
                  onChange={(e) => {
                    setSamplingMode(e.target.value as SamplingMode);
                    setPinnedBatchIds(null);
                    setPageIndex(0);
                    setAiPredictions(new Map());
                    setSelectedIds(new Set());
                  }}
                  disabled={running}
                  className="px-2 py-1 rounded-md bg-slate-950 border border-slate-700 text-xs text-slate-200"
                >
                  <option value="unique-senders">
                    Unique Senders (1/sender · {coverage.unreviewedSenders} left)
                  </option>
                  <option value="unreviewed">
                    Unreviewed Queue ({coverage.remaining.toLocaleString()} left)
                  </option>
                  <option value="paged">
                    All Emails (Paged · {coverage.total.toLocaleString()})
                  </option>
                </select>

                <label className="text-[11px] text-slate-400">Batch:</label>
                <select
                  value={batchSize}
                  onChange={(e) => {
                    setBatchSize(Number(e.target.value));
                    setPinnedBatchIds(null);
                    setPageIndex(0);
                  }}
                  disabled={running}
                  className="px-2 py-1 rounded-md bg-slate-950 border border-slate-700 text-xs text-slate-200"
                >
                  <option value={20}>20</option>
                  <option value={30}>30</option>
                  <option value={50}>50</option>
                  <option value={100}>100 (5 chunks)</option>
                  <option value={200}>200 (10 chunks)</option>
                </select>

                {samplingMode === "paged" && (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={running || safePageIndex <= 0}
                      onClick={() => {
                        setPinnedBatchIds(null);
                        setPageIndex((p) => Math.max(0, p - 1));
                      }}
                      className="p-1 rounded border border-slate-700 bg-slate-950 hover:bg-slate-800 disabled:opacity-35 text-slate-200"
                      title="Previous page"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] text-slate-300 px-1">
                      Page {safePageIndex + 1} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={running || safePageIndex >= totalPages - 1}
                      onClick={() => {
                        setPinnedBatchIds(null);
                        setPageIndex((p) => Math.min(totalPages - 1, p + 1));
                      }}
                      className="p-1 rounded border border-slate-700 bg-slate-950 hover:bg-slate-800 disabled:opacity-35 text-slate-200"
                      title="Next page"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {!running ? (
                  <button
                    type="button"
                    onClick={handleRunAiComparison}
                    disabled={!aiConfig.enabled || batchMessages.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 disabled:cursor-not-allowed text-white transition-colors"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Run AI ({batchMessages.length})</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleStopAi}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-colors"
                    >
                      <Square className="w-3 h-3" />
                      <span>
                        Stop ({progress ? `${progress.done}/${progress.total}` : "..."})
                      </span>
                    </button>
                    {aiStatusMsg && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-cyan-300">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>{aiStatusMsg}</span>
                      </span>
                    )}
                  </div>
                )}

                {pinnedBatchIds && !running && (
                  <button
                    type="button"
                    onClick={handleLoadNextBatch}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300"
                    title="Advance to the next unreviewed batch"
                  >
                    <span>Next Batch</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Filter Pills */}
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: "all", label: `All (${batchMessages.length})` },
                    { id: "pending", label: `Pending (${stats.pendingInBatch})` },
                    { id: "mismatches", label: `Mismatches (${stats.mismatches})` },
                    { id: "updated", label: `Updated (${stats.updatedInBatch})` },
                  ] as Array<{ id: RowFilterMode; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRowFilter(tab.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      rowFilter === tab.id
                        ? "bg-indigo-600 border-indigo-400 text-white"
                        : "bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Progress Bar & Quick Agreement Actions */}
            {(running || stats.compared > 0 || lastTrainSummary) && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {running && progress && (
                    <div className="flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                      <div className="w-36 h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-cyan-500 transition-all"
                          style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }}
                        />
                      </div>
                      <span className="text-[11px] text-slate-300">
                        {progress.done} / {progress.total}
                      </span>
                    </div>
                  )}
                  {stats.compared > 0 && (
                    <>
                      <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-200">
                        Agreement: <strong className="text-cyan-300">{stats.agreementPct}%</strong> ({stats.agreed}/{stats.compared})
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-300">
                        Mismatches: <strong>{stats.mismatches}</strong>
                      </span>
                    </>
                  )}
                  {lastTrainSummary && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-medium">
                      ✓ {lastTrainSummary}
                    </span>
                  )}
                </div>

                {stats.mismatches > 0 && !running && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSelectMismatches}
                      className="px-2 py-1 rounded-md text-xs border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200"
                    >
                      Select Mismatches
                    </button>
                    <button
                      type="button"
                      onClick={handleAcceptAllAiMismatches}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-600/25 border border-emerald-500/50 hover:bg-emerald-600/40 text-emerald-200"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Accept All AI Mismatches ({stats.mismatches})</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="px-3 py-2 rounded-md border border-rose-500/50 bg-rose-500/15 text-rose-200 text-xs">
                {errorMsg}
              </div>
            )}

            {/* Comparison Table (flex-fills resized window height) */}
            <div className="flex-1 min-h-0 rounded-lg border border-slate-800 overflow-hidden flex flex-col">
              <div className="flex-1 min-h-0 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-900 border-b border-slate-800 text-[11px] text-slate-400">
                    <tr>
                      <th className="py-2 px-2.5 w-8">
                        <input
                          type="checkbox"
                          checked={visibleRows.length > 0 && visibleRows.every((m) => selectedIds.has(m.id))}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(new Set(visibleRows.map((m) => m.id)));
                            } else {
                              setSelectedIds(new Set());
                            }
                          }}
                          className="rounded border-slate-600 bg-slate-800 text-cyan-500"
                        />
                      </th>
                      <th className="py-2 px-2">Email (Subject & Sender)</th>
                      <th className="py-2 px-2 w-26 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDateSortDir((d) => (d === "desc" ? "asc" : "desc"))}
                          className="inline-flex items-center gap-1 hover:text-cyan-300 transition-colors cursor-pointer select-none"
                          title={
                            dateSortDir === "desc"
                              ? "Sorted Newest First — Click to sort Oldest First"
                              : "Sorted Oldest First — Click to sort Newest First"
                          }
                        >
                          <span>Date / Time</span>
                          {dateSortDir === "desc" ? (
                            <ArrowDown className="w-3 h-3 text-cyan-400" />
                          ) : (
                            <ArrowUp className="w-3 h-3 text-cyan-400" />
                          )}
                        </button>
                      </th>
                      <th className="py-2 px-2 w-40">Local Classifier</th>
                      <th className="py-2 px-2 w-44">AI Suggestion</th>
                      <th className="py-2 px-2 w-44">Train As (Human Final)</th>
                      <th className="py-2 px-2 w-18 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {visibleRows.map((m) => {
                      const loc = localPredictions.get(m.id);
                      const ai = aiPredictions.get(m.id);
                      const rev = reviewedMap[m.id];
                      const isMismatch = Boolean(ai && loc && ai.bucket !== loc.bucket);
                      const chosen = finalChoices[m.id] || ai?.bucket || loc?.bucket || "updates";
                      const isChecked = selectedIds.has(m.id);
                      const isFocused = focusedRowId === m.id;
                      return (
                        <tr
                          key={m.id}
                          ref={(el) => {
                            rowRefs.current[m.id] = el;
                          }}
                          onClick={(e) => handleRowClick(m.id, e)}
                          onDoubleClick={(e) => {
                            if ((e.target as HTMLElement).closest("button, input, select")) return;
                            onOpenMessageWindow?.(m);
                          }}
                          title="Double-click to open email in a separate viewer window"
                          className={`transition-colors cursor-pointer select-none ${
                            isFocused
                              ? "bg-cyan-500/15 ring-1 ring-inset ring-cyan-400/75"
                              : isChecked
                                ? "bg-indigo-500/15 hover:bg-indigo-500/20"
                                : rev?.changed
                                  ? "bg-emerald-500/10 hover:bg-emerald-500/15"
                                  : isMismatch
                                    ? "bg-amber-500/10 hover:bg-amber-500/15"
                                    : "bg-slate-950/80 hover:bg-slate-900"
                          }`}
                        >
                          <td className="py-2 px-2.5 align-top">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleRowSelect(m.id, e.shiftKey);
                              }}
                              onChange={() => {}}
                              className="mt-0.5 rounded border-slate-600 bg-slate-800 text-cyan-500 cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-2 align-top max-w-80">
                            <div className="font-medium text-slate-100 truncate" title={m.subject}>
                              {m.subject || "(No Subject)"}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {m.senderName ? `${m.senderName} <${m.senderAddress}>` : m.senderAddress}
                            </div>
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              {rev?.changed && rev.prevBucket ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-semibold text-emerald-300">
                                  Done · Updated: {BUCKET_META[rev.prevBucket].label} → {BUCKET_META[rev.bucket].label}
                                </span>
                              ) : rev ? (
                                <span className="px-1.5 py-0.2 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-medium text-cyan-300">
                                  Done · Verified
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.2 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-400">
                                  Pending
                                </span>
                              )}
                              {m.hasListUnsubscribe && (
                                <span className="px-1.5 py-0.2 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300">
                                  List-Unsub
                                </span>
                              )}
                              {m.isAutoSubmitted && (
                                <span className="px-1.5 py-0.2 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300">
                                  Auto-Submitted
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-2 align-top whitespace-nowrap tabular-nums">
                            {(() => {
                              const dt = formatRowDateTime(m.receivedAt);
                              return (
                                <div title={dt.full}>
                                  <div className="text-[11px] font-medium text-slate-200">{dt.date}</div>
                                  {dt.time && (
                                    <div className="text-[10px] text-slate-400">{dt.time}</div>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-2 px-2 align-top">
                            {loc && (
                              <div className="space-y-0.5">
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-medium ${BUCKET_META[loc.bucket].badgeCls}`}
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${BUCKET_META[loc.bucket].dot}`} />
                                  {BUCKET_META[loc.bucket].label}
                                </span>
                                <div className="text-[10px] text-slate-400 truncate max-w-37.5" title={loc.reason}>
                                  {loc.reason}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-2 align-top">
                            {ai ? (
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1">
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-medium ${BUCKET_META[ai.bucket].badgeCls}`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${BUCKET_META[ai.bucket].dot}`} />
                                    {BUCKET_META[ai.bucket].label}
                                  </span>
                                  {!isMismatch && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate max-w-42.5" title={ai.reason}>
                                  {ai.reason}
                                </div>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-2 px-2 align-top">
                            <div className="inline-flex items-center gap-1">
                              {(["reply", "updates", "promo", "spam"] as SmartTriageBucket[]).map((b) => {
                                const active = chosen === b;
                                return (
                                  <button
                                    key={b}
                                    type="button"
                                    onClick={() => setRowChoice(m.id, b)}
                                    className={`px-1.5 py-0.5 rounded border text-[11px] transition-colors ${
                                      active
                                        ? BUCKET_META[b].activeCls + " font-semibold"
                                        : "border-slate-700/80 bg-slate-900 text-slate-400 hover:text-slate-200"
                                    }`}
                                  >
                                    {BUCKET_META[b].label}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="py-2 px-2 align-top text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                disabled={actionBusy || running || !moveTargetFolderId}
                                onClick={() => void handleMoveIdsToFolder([m.id], moveTargetFolderId)}
                                title={`Move to ${resolveMoveTargetLabel(moveTargetFolderId)}`}
                                className="p-1 rounded border border-slate-700 bg-slate-900 hover:bg-indigo-600/30 hover:border-indigo-500/50 text-slate-300 hover:text-indigo-200 disabled:opacity-35 transition-colors cursor-pointer"
                              >
                                <FolderInput className="w-3.5 h-3.5" />
                              </button>
                              {currentFolderId !== "spam" && (
                                <button
                                  type="button"
                                  disabled={actionBusy || running}
                                  onClick={() => void handleMoveIdsToFolder([m.id], "spam")}
                                  title="Mark as Spam (Move to Spam)"
                                  className="p-1 rounded border border-slate-700 bg-slate-900 hover:bg-orange-600/30 hover:border-orange-500/50 text-slate-400 hover:text-orange-300 disabled:opacity-35 transition-colors cursor-pointer"
                                >
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={actionBusy || running}
                                onClick={() => void handleMoveIdsToFolder([m.id], "trash")}
                                title="Delete (Move to Trash)"
                                className="p-1 rounded border border-slate-700 bg-slate-900 hover:bg-rose-600/30 hover:border-rose-500/50 text-slate-400 hover:text-rose-300 disabled:opacity-35 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {visibleRows.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500 text-xs">
                          {rowFilter === "pending"
                            ? "All emails in this batch are already done! Click 'Next Batch' to load new unreviewed emails."
                            : rowFilter === "mismatches"
                              ? "No mismatches! Local classifier and AI predictions agree."
                              : rowFilter === "updated"
                                ? "No updated emails in this batch yet."
                                : "All emails in this queue have been reviewed! Switch Queue to 'All Emails (Paged)' or clear review history to re-scan."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bottom Action Bar: Bulk Move / Delete / Mark Read + Train Local Model */}
            <div className="space-y-2 pt-1 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Left: Quick Select + Bulk Move / Delete / Read */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={running || rowFilteredBatch.length === 0}
                    onClick={() => handleSelectByBucket("reply")}
                    onDoubleClick={() => handleSelectAndFilterByBucket("reply")}
                    className={`px-2 py-1 rounded-md text-[11px] border transition-colors disabled:opacity-40 cursor-pointer ${
                      bucketFilter === "reply"
                        ? "border-rose-400 bg-rose-500/25 text-rose-100 font-semibold ring-1 ring-rose-400/70"
                        : "border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300"
                    }`}
                    title="Click: Select all Reply · Double-click: Filter & Select Reply"
                  >
                    {bucketFilter === "reply" ? "Reply Only ×" : "Select Reply"}
                  </button>
                  <button
                    type="button"
                    disabled={running || rowFilteredBatch.length === 0}
                    onClick={() => handleSelectByBucket("updates")}
                    onDoubleClick={() => handleSelectAndFilterByBucket("updates")}
                    className={`px-2 py-1 rounded-md text-[11px] border transition-colors disabled:opacity-40 cursor-pointer ${
                      bucketFilter === "updates"
                        ? "border-amber-400 bg-amber-500/25 text-amber-100 font-semibold ring-1 ring-amber-400/70"
                        : "border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300"
                    }`}
                    title="Click: Select all Info · Double-click: Filter & Select Info"
                  >
                    {bucketFilter === "updates" ? "Info Only ×" : "Select Info"}
                  </button>
                  <button
                    type="button"
                    disabled={running || rowFilteredBatch.length === 0}
                    onClick={() => handleSelectByBucket("promo")}
                    onDoubleClick={() => handleSelectAndFilterByBucket("promo")}
                    className={`px-2 py-1 rounded-md text-[11px] border transition-colors disabled:opacity-40 cursor-pointer ${
                      bucketFilter === "promo"
                        ? "border-slate-400 bg-slate-600 text-white font-semibold ring-1 ring-slate-400/70"
                        : "border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300"
                    }`}
                    title="Click: Select all Promo · Double-click: Filter & Select Promo"
                  >
                    {bucketFilter === "promo" ? "Promo Only ×" : "Select Promo"}
                  </button>
                  <button
                    type="button"
                    disabled={running || rowFilteredBatch.length === 0}
                    onClick={() => handleSelectByBucket("spam")}
                    onDoubleClick={() => handleSelectAndFilterByBucket("spam")}
                    className={`px-2 py-1 rounded-md text-[11px] border transition-colors disabled:opacity-40 cursor-pointer ${
                      bucketFilter === "spam"
                        ? "border-orange-400 bg-orange-500/25 text-orange-100 font-semibold ring-1 ring-orange-400/70"
                        : "border-orange-500/40 bg-orange-500/10 hover:bg-orange-500/20 text-orange-300"
                    }`}
                    title="Click: Select all Spam · Double-click: Filter & Select Spam"
                  >
                    {bucketFilter === "spam" ? "Spam Only ×" : "Select Spam"}
                  </button>
                  {bucketFilter && (
                    <button
                      type="button"
                      onClick={() => setBucketFilter(null)}
                      className="px-2 py-1 rounded-md text-[11px] border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 cursor-pointer"
                      title="Clear category filter and show all rows"
                    >
                      Show All
                    </button>
                  )}

                  <span className="h-4 w-px bg-slate-800 mx-0.5" />

                  <select
                    value={moveTargetFolderId}
                    onChange={(e) => setMoveTargetFolderId(e.target.value)}
                    disabled={actionBusy || running}
                    className="px-2 py-1 rounded-md bg-slate-950 border border-slate-700 text-xs text-slate-200 max-w-48"
                    title="Target folder for Move action"
                  >
                    {customFolders.length > 0 && (
                      <optgroup label="My Folders">
                        {customFolders.map((cf) => (
                          <option key={cf.id} value={cf.id}>
                            {folderPathLabels.get(cf.id) || cf.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="System Folders">
                      {currentFolderId !== "archive" && <option value="archive">Archive</option>}
                      {currentFolderId !== "saved" && <option value="saved">Saved</option>}
                      {currentFolderId !== "spam" && <option value="spam">Spam</option>}
                      {currentFolderId !== "inbox" && <option value="inbox">Inbox</option>}
                      {currentFolderId !== "trash" && <option value="trash">Trash</option>}
                    </optgroup>
                  </select>

                  <button
                    type="button"
                    disabled={selectedIds.size === 0 || actionBusy || running || !moveTargetFolderId}
                    onClick={() => void handleMoveIdsToFolder(Array.from(selectedIds), moveTargetFolderId)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors cursor-pointer"
                    title="Move selected emails to chosen folder"
                  >
                    <FolderInput className="w-3.5 h-3.5" />
                    <span>Move ({selectedIds.size})</span>
                  </button>

                  {onMarkRead && (
                    <button
                      type="button"
                      disabled={selectedIds.size === 0 || actionBusy || running}
                      onClick={() => void handleMarkSelectedRead()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 transition-colors cursor-pointer"
                      title="Mark selected emails as Read"
                    >
                      <MailOpen className="w-3.5 h-3.5" />
                      <span>Read</span>
                    </button>
                  )}

                  {currentFolderId !== "spam" && (
                    <button
                      type="button"
                      disabled={selectedIds.size === 0 || actionBusy || running}
                      onClick={() => void handleMoveIdsToFolder(Array.from(selectedIds), "spam")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-orange-600 hover:bg-orange-500 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors cursor-pointer"
                      title="Mark selected emails as Spam (Move to Spam / Outlook Junk)"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Spam ({selectedIds.size})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={selectedIds.size === 0 || actionBusy || running}
                    onClick={() => void handleMoveIdsToFolder(Array.from(selectedIds), "trash")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors cursor-pointer"
                    title="Delete selected emails (Move to Trash)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete ({selectedIds.size})</span>
                  </button>
                </div>

                {/* Right: Train Local Model */}
                <button
                  type="button"
                  onClick={handleTrainSelected}
                  disabled={selectedIds.size === 0 || running || actionBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Train Local Model ({selectedIds.size})</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={alsoSaveSenderOverride}
                    onChange={(e) => setAlsoSaveSenderOverride(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-800 text-cyan-500"
                  />
                  <span>Also save exact sender overrides (recommended for Unique Senders)</span>
                </label>
                <span className="text-[10px] text-slate-500">
                  Keys: ↑/↓ Move · Space Select · Shift+↑/↓ Range · 1/2/3/4 Reply/Info/Promo/Spam · DblClick Open · Del Trash
                </span>
              </div>
            </div>
          </>
        ) : (
          /* Tab 2: Human-Readable Criteria (Default vs User-Learned) & Backup/Reset */
          <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-0.5">
            {/* Classification Priority Pipeline */}
            <div className="px-3 py-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-xs flex flex-wrap items-center gap-2">
              <span className="font-semibold text-cyan-300">Decision Order:</span>
              <span className="px-2 py-0.5 rounded bg-slate-900/80 border border-slate-700 text-slate-200">
                1. Exact User Sender Overrides ({senderOverrideCount})
              </span>
              <ArrowRight className="w-3 h-3 text-slate-500" />
              <span className="px-2 py-0.5 rounded bg-slate-900/80 border border-slate-700 text-slate-200">
                2. User-Learned Model ({model.totalTrained} samples, ≥64% conf.)
              </span>
              <ArrowRight className="w-3 h-3 text-slate-500" />
              <span className="px-2 py-0.5 rounded bg-slate-900/80 border border-slate-700 text-slate-200">
                3. Built-in Default Criteria
              </span>
            </div>

            {/* Summary Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-slate-400">Total Trained</div>
                <div className="text-base font-bold text-cyan-300 mt-0.5">{model.totalTrained}</div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-rose-300">Reply Samples</div>
                <div className="text-base font-bold text-slate-100 mt-0.5">{model.classDocCounts.reply}</div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-amber-300">Info Samples</div>
                <div className="text-base font-bold text-slate-100 mt-0.5">{model.classDocCounts.updates}</div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-slate-300">Promo Samples</div>
                <div className="text-base font-bold text-slate-100 mt-0.5">{model.classDocCounts.promo}</div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-emerald-300">AI Updated</div>
                <div className="text-base font-bold text-slate-100 mt-0.5">{coverage.updated}</div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/60">
                <div className="text-[11px] text-slate-400">Signals / Senders</div>
                <div className="text-base font-bold text-slate-100 mt-0.5">
                  {vocabCount} / {senderOverrideCount}
                </div>
              </div>
            </div>

            {/* Section 1: User-Learned Additions & Modifications */}
            <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-100">
                    User-Learned Criteria (Added & Modified from Your Data)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Signals automatically discovered from your corrections and AI calibration.
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: "all", label: "All Learned" },
                      { id: "added", label: "Added Only" },
                      { id: "modified", label: "Modified from Default" },
                    ] as Array<{ id: "all" | "added" | "modified"; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLearnedFilterKind(opt.id)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                        learnedFilterKind === opt.id
                          ? "bg-indigo-600 border-indigo-400 text-white"
                          : "bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {(["reply", "updates", "promo", "spam"] as SmartTriageBucket[]).map((b) => {
                  const items = topFeaturesByBucket[b].filter((f) =>
                    learnedFilterKind === "all" ? true : f.changeKind === learnedFilterKind
                  );
                  return (
                    <div key={b} className="p-2.5 rounded-lg border border-slate-800 bg-slate-950/60 space-y-2">
                      <div className="flex items-center justify-between gap-1.5 text-xs font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full ${BUCKET_META[b].dot}`} />
                          <span>Learned for {BUCKET_META[b].label}</span>
                        </span>
                        <span className="text-[10px] text-slate-400">{items.length} signals</span>
                      </div>
                      <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
                        {items.length > 0 ? (
                          items.map((f) => (
                            <div
                              key={f.feature}
                              className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-slate-900 border border-slate-800 text-[11px]"
                              title={`Raw key: ${f.feature} · Seen weight: ${f.count} · Purity: ${f.purityPct}%${
                                f.defaultBucket ? ` · Default rule: ${BUCKET_META[f.defaultBucket].label}` : ""
                              }`}
                            >
                              <div className="min-w-0 flex items-center gap-1.5">
                                <span className="shrink-0 text-[9px] uppercase tracking-wide px-1 py-0.2 rounded bg-slate-800 text-slate-400">
                                  {f.category}
                                </span>
                                <span className="truncate font-medium text-slate-100">{f.label}</span>
                              </div>
                              <div className="shrink-0 flex items-center gap-1">
                                {f.changeKind === "modified" && f.defaultBucket ? (
                                  <span className="px-1 py-0.2 rounded bg-amber-500/20 border border-amber-500/40 text-[9px] font-semibold text-amber-300">
                                    Changed (was {BUCKET_META[f.defaultBucket].label})
                                  </span>
                                ) : f.changeKind === "added" ? (
                                  <span className="px-1 py-0.2 rounded bg-emerald-500/15 border border-emerald-500/35 text-[9px] font-semibold text-emerald-300">
                                    Added
                                  </span>
                                ) : (
                                  <span className="px-1 py-0.2 rounded bg-slate-800 border border-slate-700 text-[9px] text-slate-400">
                                    Default+
                                  </span>
                                )}
                                <span className="text-[10px] text-slate-400 tabular-nums">
                                  {f.purityPct}%
                                </span>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="text-[11px] text-slate-500 py-2">
                            {model.totalTrained === 0
                              ? "No user training yet (using Default Criteria)."
                              : "No matching signals for this filter."}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Exact Sender Overrides */}
              {senderOverrideCount > 0 && (
                <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-200">
                    Exact Sender Overrides ({senderOverrideCount}) — Highest Priority
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {Object.entries(overrides.senderOverrides).map(([email, bucket]) => {
                      const defBucket = inferDefaultBucketForSender(email);
                      const isChanged = Boolean(defBucket && defBucket !== bucket);
                      return (
                        <span
                          key={email}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-950 border border-slate-700 text-[11px]"
                        >
                          <span className="text-slate-200">{email}</span>
                          <span className="text-slate-500">→</span>
                          <span className={`font-semibold px-1 rounded border text-[10px] ${BUCKET_META[bucket].badgeCls}`}>
                            {BUCKET_META[bucket].label}
                          </span>
                          {isChanged && defBucket && (
                            <span className="text-[9px] text-amber-300">
                              (was {BUCKET_META[defBucket].label})
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveSenderOverride(email)}
                            className="text-slate-500 hover:text-rose-400 cursor-pointer"
                            title={`Remove override for ${email}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Section 1.5: Custom & AI-Generated Multilingual Keyword Criteria */}
            <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-100">
                    Custom Multilingual Keyword Criteria (Manual & AI-Assisted)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Add custom keywords for any language or domain (e.g. Japanese, Chinese, German, French). Once added, they run 100% locally with Zero-AI.
                  </div>
                </div>
              </div>

              {/* AI Keyword Generator Bar */}
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-800 bg-slate-950/70 p-2">
                <select
                  value={
                    [
                      "Japanese (日本語) business & everyday emails",
                      "Chinese Simplified (简体中文) business & everyday emails",
                      "Chinese Traditional (繁體中文) business & everyday emails",
                      "German (Deutsch) business & everyday emails",
                      "French (Français) business & everyday emails",
                      "Spanish (Español) business & everyday emails",
                    ].includes(aiKwTopic)
                      ? aiKwTopic
                      : "__custom__"
                  }
                  onChange={(e) => {
                    if (e.target.value !== "__custom__") setAiKwTopic(e.target.value);
                  }}
                  className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-slate-200"
                >
                  <option value="Japanese (日本語) business & everyday emails">Japanese (日本語)</option>
                  <option value="Chinese Simplified (简体中文) business & everyday emails">Chinese Simplified (简体中文)</option>
                  <option value="Chinese Traditional (繁體中文) business & everyday emails">Chinese Traditional (繁體中文)</option>
                  <option value="German (Deutsch) business & everyday emails">German (Deutsch)</option>
                  <option value="French (Français) business & everyday emails">French (Français)</option>
                  <option value="Spanish (Español) business & everyday emails">Spanish (Español)</option>
                  <option value="__custom__">Custom Language / Topic</option>
                </select>
                <input
                  type="text"
                  value={aiKwTopic}
                  onChange={(e) => setAiKwTopic(e.target.value)}
                  placeholder="e.g. Japanese B2B sales, Chinese e-commerce, German HR..."
                  className="flex-1 min-w-48 px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                />
                <button
                  type="button"
                  disabled={aiKwLoading || !aiConfig.enabled}
                  onClick={() => void handleSuggestKeywordsWithAi()}
                  title={
                    aiConfig.enabled
                      ? "Generate high-precision keyword suggestions using configured AI"
                      : "Enable AI Calibration in Tab 1 first"
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed text-white cursor-pointer"
                >
                  {aiKwLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Suggest Keywords with AI</span>
                </button>
              </div>

              {aiKwError && (
                <div className="px-2.5 py-1.5 rounded border border-rose-500/40 bg-rose-500/15 text-rose-200 text-xs">
                  {aiKwError}
                </div>
              )}

              {/* AI Suggested Keywords Review Panel */}
              {aiKwSuggestions && (
                <div className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-cyan-200">
                      AI Suggested Keywords — Click to toggle, then add to your local criteria:
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAiKwSuggestions(null)}
                        className="px-2 py-1 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyAiSuggestedKeywords}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        <span>
                          Add Selected (
                          {aiKwSelected.reply.size + aiKwSelected.updates.size + aiKwSelected.promo.size + aiKwSelected.spam.size})
                        </span>
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
                    {(["reply", "updates", "promo", "spam"] as SmartTriageBucket[]).map((b) => (
                      <div key={b} className="p-2 rounded bg-slate-950/70 border border-slate-800 space-y-1.5">
                        <div className="text-[11px] font-semibold flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full ${BUCKET_META[b].dot}`} />
                          <span>{BUCKET_META[b].label}</span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {aiKwSuggestions[b].map((kw) => {
                            const checked = aiKwSelected[b].has(kw);
                            return (
                              <button
                                key={kw}
                                type="button"
                                onClick={() => {
                                  setAiKwSelected((prev) => {
                                    const nextSet = new Set(prev[b]);
                                    if (nextSet.has(kw)) nextSet.delete(kw);
                                    else nextSet.add(kw);
                                    return { ...prev, [b]: nextSet };
                                  });
                                }}
                                className={`px-1.5 py-0.5 rounded border text-[11px] transition cursor-pointer ${
                                  checked
                                    ? BUCKET_META[b].activeCls + " font-semibold"
                                    : "bg-slate-900 border-slate-700 text-slate-500 line-through"
                                }`}
                              >
                                {kw}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Active Custom Keywords + Manual Add per Bucket */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {(["reply", "updates", "promo", "spam"] as SmartTriageBucket[]).map((b) => {
                  const list = customKeywords?.[b] || [];
                  return (
                    <div key={b} className="p-2.5 rounded-lg border border-slate-800 bg-slate-950/60 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full ${BUCKET_META[b].dot}`} />
                          <span>Custom {BUCKET_META[b].label} (+3)</span>
                        </span>
                        <span className="text-[10px] text-slate-400">{list.length}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={manualKwDraft[b]}
                          onChange={(e) =>
                            setManualKwDraft((prev) => ({ ...prev, [b]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddManualKeyword(b);
                            }
                          }}
                          placeholder="Add keyword (comma-separated)..."
                          className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-100 focus:outline-none focus:border-cyan-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddManualKeyword(b)}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                          title="Add keyword"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                        {list.length > 0 ? (
                          list.map((kw) => (
                            <span
                              key={kw}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                            >
                              <span>{kw}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveCustomKeyword(b, kw)}
                                className="text-slate-500 hover:text-rose-400 cursor-pointer"
                                title={`Remove "${kw}"`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] text-slate-500">No custom keywords added yet.</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Section 2: Built-in Default Criteria (Baseline) */}
            <div className="rounded-lg border border-slate-800 bg-slate-900/40">
              <button
                type="button"
                onClick={() => setShowDefaultCriteria((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold text-slate-200 hover:text-cyan-300 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  {showDefaultCriteria ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <span>Built-in Default Criteria (Initial Baseline Rules)</span>
                </span>
                <span className="text-[11px] font-normal text-slate-400">
                  Used before training or after Reset Model
                </span>
              </button>

              {showDefaultCriteria && (
                <div className="px-3 pb-3 pt-1 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(["reply", "updates", "promo", "spam"] as SmartTriageBucket[]).map((b) => (
                    <div key={b} className="p-2.5 rounded-lg border border-slate-800 bg-slate-950/60 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <span className={`w-2 h-2 rounded-full ${BUCKET_META[b].dot}`} />
                        <span>Default {BUCKET_META[b].label} Rules</span>
                      </div>
                      <ul className="space-y-1.5">
                        {DEFAULT_TRIAGE_CRITERIA[b].map((rule) => (
                          <li
                            key={rule.label}
                            className="text-[11px] rounded bg-slate-900/80 border border-slate-800/90 px-2 py-1.5"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-semibold text-slate-200">{rule.label}</span>
                              <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-cyan-300">
                                {rule.weight}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                              {rule.detail}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Section 3: Backup & Reset (with mandatory confirmation) */}
            {confirmResetOpen && (
              <div className="p-3 rounded-lg border border-rose-500/60 bg-rose-500/15 space-y-2">
                <div className="flex items-start gap-2 text-xs text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-bold">Confirm Reset to Default Criteria</div>
                    <div className="text-[11px] leading-relaxed">
                      This will erase <strong>{model.totalTrained}</strong> trained samples and{" "}
                      <strong>{vocabCount}</strong> learned signals
                      {resetOverridesToo
                        ? ` plus ${senderOverrideCount} exact sender overrides`
                        : " (your exact sender overrides will be kept)"}
                      , returning Smart Triage to its initial Default Criteria. This cannot be undone.
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className="px-3 py-1 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmResetModel}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Yes, Reset to Default</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Model JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Model JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearReviewedHistory}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                  title="Allows re-scanning previously reviewed emails without erasing the trained model"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear Review Progress</span>
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>

              <div className="flex items-center gap-2.5">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={resetOverridesToo}
                    onChange={(e) => setResetOverridesToo(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-800 text-rose-500"
                  />
                  <span>Clear sender overrides too</span>
                </label>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Model...</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Window Resize Handles (Inline floating mode only; standalone uses native OS resize) */}
      {!standalone && !isMaximized && (
        <>
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              resizeRef.current = {
                dir: "e",
                startX: e.clientX,
                startY: e.clientY,
                origW: size.width,
                origH: size.height,
              };
            }}
            className="absolute top-3 right-0 bottom-3 w-1.5 cursor-ew-resize hover:bg-cyan-500/30 transition-colors"
            title="Drag to resize width"
          />
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              resizeRef.current = {
                dir: "s",
                startX: e.clientX,
                startY: e.clientY,
                origW: size.width,
                origH: size.height,
              };
            }}
            className="absolute left-3 right-3 bottom-0 h-1.5 cursor-ns-resize hover:bg-cyan-500/30 transition-colors"
            title="Drag to resize height"
          />
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              resizeRef.current = {
                dir: "se",
                startX: e.clientX,
                startY: e.clientY,
                origW: size.width,
                origH: size.height,
              };
            }}
            className="absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5 text-slate-500 hover:text-cyan-400"
            title="Drag to resize"
          >
            <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="currentColor">
              <circle cx="8" cy="8" r="1.2" />
              <circle cx="8" cy="4.5" r="1.2" />
              <circle cx="4.5" cy="8" r="1.2" />
            </svg>
          </div>
        </>
      )}
    </div>
  );

  return standalone ? windowContent : createPortal(windowContent, document.body);
};
