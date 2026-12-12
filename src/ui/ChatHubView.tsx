import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  Code2,
  Database,
  Download,
  ExternalLink,
  FileText,
  FolderInput,
  Link2,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Paperclip,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import {
  RichHtmlEditor,
  RICH_HTML_PROSE_CLASS,
  plainTextToRichHtml,
} from "./RichHtmlEditor";
import type {
  ChatHourlyStats,
  ChatMessageRecord,
  ChatParticipant,
  ChatRetentionPreview,
  ChatRoomRecord,
  ContactRecord,
  UnifiedMessage,
} from "../core/models";
import { useHubStore } from "../core/useHubStore";

const CHAT_SELECTED_ACCOUNT_KEY = "marhhub_chat_selected_account_id_v1";
const CHAT_ZOOM_KEY = "marhhub_chat_zoom_v1";
const CHAT_COMPOSER_HEIGHT_KEY = "marhhub_chat_composer_height_v1";
const CHAT_SIDEBAR_WIDTH_KEY = "marhhub_chat_sidebar_width_v1";
const CHAT_VIEW_MODE_KEY = "marhhub_chat_view_mode_v1";
const CHAT_ACCOUNT_DRAFTS_KEY = "marhhub_chat_account_drafts_v1";
const CHAT_RETENTION_DAYS_KEY = "marhhub_chat_retention_days_v1";
const DEFAULT_COMPOSER_HEIGHT = 150;
const DEFAULT_SIDEBAR_WIDTH = 288;

function loadSavedRetentionDays(): number {
  try {
    const raw = parseInt(localStorage.getItem(CHAT_RETENTION_DAYS_KEY) || "", 10);
    if ([0, 30, 90, 180].includes(raw)) return raw;
  } catch {
    // ignore
  }
  return 90;
}

function loadSavedSidebarWidth(): number {
  try {
    const raw = parseInt(localStorage.getItem(CHAT_SIDEBAR_WIDTH_KEY) || "", 10);
    if (!Number.isNaN(raw) && raw >= 180 && raw <= 520) {
      return raw;
    }
  } catch {
    // ignore
  }
  return DEFAULT_SIDEBAR_WIDTH;
}

interface ChatComposerDraft {
  mode: "text" | "html";
  text: string;
  html: string;
  attachedFilePaths: string[];
}

function loadAllAccountDrafts(): Record<string, ChatComposerDraft> {
  try {
    const raw = localStorage.getItem(CHAT_ACCOUNT_DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, ChatComposerDraft>;
    }
  } catch {
    // ignore
  }
  return {};
}

function loadAccountDraft(accountId: string): ChatComposerDraft {
  const all = loadAllAccountDrafts();
  const d = all[accountId];
  if (!d) {
    return { mode: "text", text: "", html: "", attachedFilePaths: [] };
  }
  return {
    mode: d.mode === "html" ? "html" : "text",
    text: typeof d.text === "string" ? d.text : "",
    html: typeof d.html === "string" ? d.html : "",
    attachedFilePaths: Array.isArray(d.attachedFilePaths)
      ? d.attachedFilePaths.filter((x): x is string => typeof x === "string")
      : [],
  };
}

function saveAccountDraft(accountId: string, draft: ChatComposerDraft) {
  if (!accountId) return;
  try {
    const all = loadAllAccountDrafts();
    const isEmpty =
      !draft.text.trim() &&
      !draft.html.trim() &&
      draft.attachedFilePaths.length === 0 &&
      draft.mode === "text";
    if (isEmpty) {
      delete all[accountId];
    } else {
      all[accountId] = draft;
    }
    localStorage.setItem(CHAT_ACCOUNT_DRAFTS_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

function loadSavedChatViewMode(): "html" | "text" {
  try {
    const raw = localStorage.getItem(CHAT_VIEW_MODE_KEY);
    if (raw === "text" || raw === "html") return raw;
  } catch {
    // ignore
  }
  return "html";
}

function loadSavedChatAccountId(): string {
  try {
    return localStorage.getItem(CHAT_SELECTED_ACCOUNT_KEY) || "";
  } catch {
    return "";
  }
}

function loadSavedChatZoom(): number {
  try {
    const raw = parseFloat(localStorage.getItem(CHAT_ZOOM_KEY) || "");
    if (!Number.isNaN(raw) && raw >= 0.7 && raw <= 2.0) {
      return Math.round(raw * 100) / 100;
    }
  } catch {
    // ignore
  }
  return 1.0;
}

function loadSavedComposerHeight(): number {
  try {
    const raw = parseInt(localStorage.getItem(CHAT_COMPOSER_HEIGHT_KEY) || "", 10);
    if (!Number.isNaN(raw) && raw >= 80 && raw <= 600) {
      return raw;
    }
  } catch {
    // ignore
  }
  return DEFAULT_COMPOSER_HEIGHT;
}

function formatShortTime(iso: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace("T", " ");
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    const pad = (n: number) => String(n).padStart(2, "0");
    if (sameDay) {
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

export const ChatHubView: React.FC<{ isActive?: boolean }> = ({
  isActive = true,
}) => {
  const adapter = getPlatformAdapter();
  const {
    accounts,
    projectSpaces,
    selectedProjectSpaceId,
    setSelectedProjectSpaceId,
    runIntakeWorkflow,
    syncAllAccounts,
    showToast,
    busy,
  } = useHubStore();

  const [rooms, setRooms] = useState<ChatRoomRecord[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessageRecord[]>([]);
  const [hourlyStats, setHourlyStats] = useState<ChatHourlyStats>({
    sentLastHour: 0,
    receivedLastHour: 0,
    totalLastHour: 0,
  });
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [roomSearch, setRoomSearch] = useState("");
  const [composerText, setComposerText] = useState("");
  const [composerMode, setComposerMode] = useState<"text" | "html">("text");
  const [composerHtml, setComposerHtml] = useState("");
  const [attachedFilePaths, setAttachedFilePaths] = useState<string[]>([]);
  const [chatViewMode, setChatViewMode] = useState<"html" | "text">(() =>
    loadSavedChatViewMode()
  );
  const [bubbleModeOverrides, setBubbleModeOverrides] = useState<
    Record<string, "html" | "text">
  >({});
  const htmlEditorRef = useRef<HTMLDivElement>(null);
  const loadedDraftAccountIdRef = useRef<string>("");

  const handleSetChatViewMode = useCallback((mode: "html" | "text") => {
    setChatViewMode(mode);
    setBubbleModeOverrides({});
    try {
      localStorage.setItem(CHAT_VIEW_MODE_KEY, mode);
    } catch {
      // ignore
    }
  }, []);
  const [selectedAccountId, setSelectedAccountId] = useState<string>(() =>
    loadSavedChatAccountId()
  );
  const [idleStatus, setIdleStatus] = useState<
    "idle" | "connected" | "reconnecting" | "stopped"
  >("idle");
  const [chatZoom, setChatZoom] = useState<number>(() => loadSavedChatZoom());
  const [composerHeight, setComposerHeight] = useState<number>(() =>
    loadSavedComposerHeight()
  );
  const [sidebarWidth, setSidebarWidth] = useState<number>(() =>
    loadSavedSidebarWidth()
  );
  const [isResizingComposer, setIsResizingComposer] = useState(false);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [isChatFullMode, setIsChatFullMode] = useState(false);

  const handleStartSidebarResize = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = sidebarWidth;
      setIsResizingSidebar(true);
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      let latestWidth = startWidth;
      const onMouseMove = (ev: MouseEvent) => {
        const next = Math.min(520, Math.max(180, startWidth + (ev.clientX - startX)));
        latestWidth = next;
        setSidebarWidth(next);
      };
      const onMouseUp = () => {
        setIsResizingSidebar(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        try {
          localStorage.setItem(CHAT_SIDEBAR_WIDTH_KEY, String(latestWidth));
        } catch {
          // ignore
        }
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [sidebarWidth]
  );

  // Alt+F: Toggle Full Mode for Chat window (hides left chat room sidebar)
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.repeat &&
        (e.code === "KeyF" || e.key === "f" || e.key === "F")
      ) {
        e.preventDefault();
        setIsChatFullMode((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive]);
  const chatMainAreaRef = useRef<HTMLDivElement>(null);
  const selectedRoomIdRef = useRef<string | null>(null);
  useEffect(() => {
    selectedRoomIdRef.current = selectedRoomId;
  }, [selectedRoomId]);

  const updateChatZoom = useCallback((nextZoom: number) => {
    const clamped = Math.round(Math.min(2.0, Math.max(0.7, nextZoom)) * 100) / 100;
    setChatZoom(clamped);
    try {
      localStorage.setItem(CHAT_ZOOM_KEY, String(clamped));
    } catch {
      // ignore
    }
  }, []);

  // Ctrl + Mouse Wheel zoom for Chat timeline & message composer
  useEffect(() => {
    const el = chatMainAreaRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setChatZoom((prev) => {
        const next = Math.round(Math.min(2.0, Math.max(0.7, prev + delta)) * 100) / 100;
        try {
          localStorage.setItem(CHAT_ZOOM_KEY, String(next));
        } catch {
          // ignore
        }
        return next;
      });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "0") {
        e.preventDefault();
        updateChatZoom(1.0);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("keydown", onKeyDown);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("keydown", onKeyDown);
    };
  }, [updateChatZoom]);

  const handleStartComposerResize = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startY = e.clientY;
      const startHeight = composerHeight;
      setIsResizingComposer(true);
      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = "row-resize";
      document.body.style.userSelect = "none";

      let latestHeight = startHeight;
      const onMouseMove = (ev: MouseEvent) => {
        const containerH = chatMainAreaRef.current?.clientHeight || 720;
        const maxH = Math.max(240, Math.floor(containerH * 0.65));
        const next = Math.min(maxH, Math.max(80, startHeight + (startY - ev.clientY)));
        latestHeight = next;
        setComposerHeight(next);
      };
      const onMouseUp = () => {
        setIsResizingComposer(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        try {
          localStorage.setItem(CHAT_COMPOSER_HEIGHT_KEY, String(latestHeight));
        } catch {
          // ignore
        }
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [composerHeight]
  );

  const handleSelectAccount = useCallback((nextAccountId: string) => {
    setSelectedAccountId(nextAccountId);
    try {
      localStorage.setItem(CHAT_SELECTED_ACCOUNT_KEY, nextAccountId);
    } catch {
      // ignore
    }
  }, []);

  // New Chat modal state
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [contactSearch, setContactSearch] = useState("");
  const [manualEmail, setManualEmail] = useState("");
  const [pickedParticipants, setPickedParticipants] = useState<ChatParticipant[]>([]);
  const [newRoomTitle, setNewRoomTitle] = useState("");

  // Intake target memo for saving chat attachments to MarhNote/MHZipy
  const [intakeMemo, setIntakeMemo] = useState("");
  const [intakingMsgId, setIntakingMsgId] = useState<string | null>(null);

  // Phase 3: Range Pinning ("Start -> End" conversation flow) + Pinned Filter
  const [pinRangeMode, setPinRangeMode] = useState(false);
  const [pinRangeStartId, setPinRangeStartId] = useState<string | null>(null);
  const [pinRangeEndId, setPinRangeEndId] = useState<string | null>(null);
  const [showPinnedOnly, setShowPinnedOnly] = useState(false);
  const lastPinnedAnchorIdRef = useRef<string | null>(null);

  // Phase 3: Chat Export modal state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<"md" | "html" | "json">("md");
  const [exportScope, setExportScope] = useState<"all" | "pinned" | "range">("all");

  // Phase 3: Retention & Cleanup modal state
  const [retentionModalOpen, setRetentionModalOpen] = useState(false);
  const [retentionDays, setRetentionDays] = useState<number>(() =>
    loadSavedRetentionDays()
  );
  const [retentionAlsoCleanServer, setRetentionAlsoCleanServer] = useState(true);
  const [retentionPreview, setRetentionPreview] =
    useState<ChatRetentionPreview | null>(null);
  const [retentionLoading, setRetentionLoading] = useState(false);
  const [retentionRunning, setRetentionRunning] = useState(false);

  const timelineEndRef = useRef<HTMLDivElement>(null);

  const activeAccount = useMemo(() => {
    if (selectedAccountId) {
      const found = accounts.find((a) => a.id === selectedAccountId);
      if (found) return found;
    }
    return accounts[0] || null;
  }, [accounts, selectedAccountId]);

  // Restore composer draft whenever activeAccount changes
  useEffect(() => {
    const nextAccId = activeAccount?.id || "";
    if (!nextAccId) return;
    if (loadedDraftAccountIdRef.current === nextAccId) return;

    // Flush current live HTML editor content into previous account draft before switching
    const prevAccId = loadedDraftAccountIdRef.current;
    if (prevAccId) {
      const liveHtml =
        composerMode === "html" && htmlEditorRef.current
          ? htmlEditorRef.current.innerHTML
          : composerHtml;
      const liveText =
        composerMode === "html" && htmlEditorRef.current
          ? htmlEditorRef.current.innerText || ""
          : composerText;
      saveAccountDraft(prevAccId, {
        mode: composerMode,
        text: liveText,
        html: liveHtml,
        attachedFilePaths,
      });
    }

    const restored = loadAccountDraft(nextAccId);
    loadedDraftAccountIdRef.current = nextAccId;
    setComposerMode(restored.mode);
    setComposerText(restored.text);
    setComposerHtml(restored.html);
    setAttachedFilePaths(restored.attachedFilePaths);
    if (htmlEditorRef.current) {
      htmlEditorRef.current.innerHTML = restored.html;
    }
  }, [activeAccount?.id]);

  // Persist composer draft per active account whenever content/mode/attachments change
  useEffect(() => {
    const accId = activeAccount?.id || "";
    if (!accId || loadedDraftAccountIdRef.current !== accId) return;
    saveAccountDraft(accId, {
      mode: composerMode,
      text: composerText,
      html: composerHtml,
      attachedFilePaths,
    });
  }, [activeAccount?.id, composerMode, composerText, composerHtml, attachedFilePaths]);

  // Only show rooms belonging to the selected active account (legacy rooms without accountId are also visible)
  const accountScopedRooms = useMemo(() => {
    if (!activeAccount) return rooms;
    return rooms.filter(
      (r) => !r.accountId || r.accountId === activeAccount.id
    );
  }, [rooms, activeAccount]);

  const activeRoom = useMemo(
    () => accountScopedRooms.find((r) => r.id === selectedRoomId) || null,
    [accountScopedRooms, selectedRoomId]
  );

  // When switching accounts, keep selectedRoomId valid for that account
  useEffect(() => {
    if (accountScopedRooms.length === 0) {
      if (selectedRoomId !== null) setSelectedRoomId(null);
      return;
    }
    if (!selectedRoomId || !accountScopedRooms.some((r) => r.id === selectedRoomId)) {
      setSelectedRoomId(accountScopedRooms[0].id);
    }
  }, [accountScopedRooms, selectedRoomId]);

  const selectedSpace =
    projectSpaces.find((s) => s.id === selectedProjectSpaceId) ||
    projectSpaces[0] ||
    null;

  const refreshRoomsAndStats = useCallback(async () => {
    try {
      const [roomList, stats] = await Promise.all([
        adapter.listChatRooms(),
        adapter.getChatHourlyStats(),
      ]);
      setRooms(roomList);
      setHourlyStats(stats);
    } catch (err: unknown) {
      showToast(
        `Failed to load chat rooms: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setLoadingRooms(false);
    }
  }, [adapter, showToast]);

  const loadRoomMessages = useCallback(
    async (roomId: string | null) => {
      if (!roomId) {
        setChatMessages([]);
        return;
      }
      setLoadingMsgs(true);
      try {
        const list = await adapter.listChatMessages(roomId, 120);
        setChatMessages(list);
        await adapter.markChatRoomRead(roomId);
        setRooms((prev) =>
          prev.map((r) => (r.id === roomId ? { ...r, unreadCount: 0 } : r))
        );
      } catch (err: unknown) {
        showToast(
          `Failed to load messages: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        setLoadingMsgs(false);
      }
    },
    [adapter, showToast]
  );

  useEffect(() => {
    void refreshRoomsAndStats();
  }, [refreshRoomsAndStats]);

  useEffect(() => {
    void loadRoomMessages(selectedRoomId);
  }, [selectedRoomId, loadRoomMessages]);

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chatMessages.length, selectedRoomId]);

  // Phase 2: Start background IMAP IDLE real-time push listener for active account
  useEffect(() => {
    if (!activeAccount) {
      setIdleStatus("stopped");
      void adapter.stopChatIdle().catch(() => {});
      return;
    }
    let cancelled = false;
    setIdleStatus("reconnecting");
    void adapter
      .startChatIdle(activeAccount.id, activeAccount.email, activeAccount.provider)
      .catch(() => {
        if (!cancelled) setIdleStatus("stopped");
      });

    return () => {
      cancelled = true;
      void adapter.stopChatIdle().catch(() => {});
    };
  }, [adapter, activeAccount?.id, activeAccount?.email, activeAccount?.provider]);

  // Phase 2: Subscribe to backend IMAP IDLE status & live chat-updated push events
  useEffect(() => {
    let unlistenStatus: (() => void) | null = null;
    let unlistenUpdated: (() => void) | null = null;
    let mounted = true;

    void adapter
      .onChatIdleStatusEvent((payload) => {
        if (!mounted) return;
        if (activeAccount && payload.accountId && payload.accountId !== activeAccount.id) {
          return;
        }
        const st = payload.status;
        if (st === "connected" || st === "reconnecting" || st === "stopped") {
          setIdleStatus(st);
        }
      })
      .then((fn) => {
        if (mounted) unlistenStatus = fn;
        else fn();
      })
      .catch(() => {});

    void adapter
      .onChatUpdatedEvent((payload) => {
        if (!mounted) return;
        if (activeAccount && payload.accountId && payload.accountId !== activeAccount.id) {
          return;
        }
        void refreshRoomsAndStats();
        if (selectedRoomIdRef.current) {
          void loadRoomMessages(selectedRoomIdRef.current);
        }
      })
      .then((fn) => {
        if (mounted) unlistenUpdated = fn;
        else fn();
      })
      .catch(() => {});

    return () => {
      mounted = false;
      if (unlistenStatus) unlistenStatus();
      if (unlistenUpdated) unlistenUpdated();
    };
  }, [adapter, activeAccount?.id, refreshRoomsAndStats, loadRoomMessages]);

  const handleSyncChat = async () => {
    if (!activeAccount) {
      showToast("Please select an email account first.");
      return;
    }
    await syncAllAccounts(false, activeAccount.id);
    await refreshRoomsAndStats();
    if (selectedRoomId) {
      await loadRoomMessages(selectedRoomId);
    }
  };

  const handleOpenNewChat = async () => {
    setNewChatOpen(true);
    setContactSearch("");
    setManualEmail("");
    setPickedParticipants([]);
    setNewRoomTitle("");
    try {
      const list = await adapter.listContacts();
      setContacts(list);
    } catch {
      setContacts([]);
    }
  };

  const addParticipant = (p: ChatParticipant) => {
    const lower = p.email.trim().toLowerCase();
    if (!lower.includes("@")) return;
    setPickedParticipants((prev) => {
      if (prev.some((x) => x.email.toLowerCase() === lower)) return prev;
      return [...prev, { name: p.name.trim() || lower.split("@")[0], email: lower }];
    });
  };

  const handleCreateRoom = async () => {
    const finalParticipants = [...pickedParticipants];
    const extraEmail = manualEmail.trim().toLowerCase();
    if (extraEmail.includes("@")) {
      if (!finalParticipants.some((p) => p.email.toLowerCase() === extraEmail)) {
        finalParticipants.push({
          name: extraEmail.split("@")[0],
          email: extraEmail,
        });
      }
    }
    if (finalParticipants.length === 0) {
      showToast("Select a contact or enter an email address.");
      return;
    }
    try {
      const created = await adapter.createChatRoom(
        newRoomTitle.trim(),
        finalParticipants,
        activeAccount?.id || ""
      );
      setNewChatOpen(false);
      await refreshRoomsAndStats();
      setSelectedRoomId(created.id);
      showToast(`Opened chat with ${created.title}.`);
    } catch (err: unknown) {
      showToast(
        `Failed creating chat room: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleDeleteRoom = async (room: ChatRoomRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await adapter.deleteChatRoom(room.id);
      setRooms((prev) => prev.filter((r) => r.id !== room.id));
      if (selectedRoomId === room.id) {
        setSelectedRoomId(null);
        setChatMessages([]);
      }
      const stats = await adapter.getChatHourlyStats();
      setHourlyStats(stats);
      showToast(`Deleted chat room "${room.title}".`);
    } catch (err: unknown) {
      showToast(
        `Failed deleting chat room: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleAttachFiles = async () => {
    try {
      const picked = await adapter.pickMultipleFiles();
      if (picked.length === 0) return;
      setAttachedFilePaths((prev) =>
        Array.from(new Set([...prev, ...picked]))
      );
    } catch (err: unknown) {
      showToast(
        `Failed selecting files: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleSendMessage = async () => {
    if (!activeRoom || sending) return;
    const isHtml = composerMode === "html";
    const rawHtml = isHtml ? (htmlEditorRef.current?.innerHTML || composerHtml).trim() : "";
    const text = (
      isHtml
        ? htmlEditorRef.current?.innerText || composerText
        : composerText
    ).trim();
    if (!text && !rawHtml && attachedFilePaths.length === 0) return;
    if (!activeAccount) {
      showToast("Connect an email account first in Preferences > Account.");
      return;
    }
    const toEmails = activeRoom.participants.map((p) => p.email).filter(Boolean);
    if (toEmails.length === 0) {
      showToast("This chat room has no valid recipient email.");
      return;
    }

    setSending(true);
    try {
      const saved = await adapter.sendChatMessage({
        roomId: activeRoom.id,
        accountId: activeAccount.id,
        fromEmail: activeAccount.email,
        senderName: activeAccount.displayName || activeAccount.email,
        toEmails,
        roomTitle: activeRoom.title,
        bodyText: text,
        bodyHtml: isHtml && rawHtml ? rawHtml : null,
        attachmentPaths: attachedFilePaths,
      });
      setComposerText("");
      setComposerHtml("");
      if (htmlEditorRef.current) {
        htmlEditorRef.current.innerHTML = "";
      }
      setAttachedFilePaths([]);
      saveAccountDraft(activeAccount.id, {
        mode: composerMode,
        text: "",
        html: "",
        attachedFilePaths: [],
      });
      setChatMessages((prev) => [...prev, saved]);
      await refreshRoomsAndStats();
      showToast(
        attachedFilePaths.length > 0
          ? `Sent with ${attachedFilePaths.length} attachment(s) via ${activeAccount.email} (SMTP OK)`
          : `Sent via ${activeAccount.email} → ${toEmails.join(", ")} (SMTP OK)`
      );
    } catch (err: unknown) {
      showToast(
        `Send failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setSending(false);
    }
  };

  // Reset range selection when switching rooms
  useEffect(() => {
    setPinRangeStartId(null);
    setPinRangeEndId(null);
    setPinRangeMode(false);
    setShowPinnedOnly(false);
    lastPinnedAnchorIdRef.current = null;
  }, [selectedRoomId]);

  const selectedRangeIds = useMemo<string[]>(() => {
    if (!pinRangeStartId) return [];
    const idxA = chatMessages.findIndex((m) => m.id === pinRangeStartId);
    if (idxA < 0) return [];
    if (!pinRangeEndId) return [pinRangeStartId];
    const idxB = chatMessages.findIndex((m) => m.id === pinRangeEndId);
    if (idxB < 0) return [pinRangeStartId];
    const [lo, hi] = idxA <= idxB ? [idxA, idxB] : [idxB, idxA];
    return chatMessages.slice(lo, hi + 1).map((m) => m.id);
  }, [chatMessages, pinRangeStartId, pinRangeEndId]);

  const selectedRangeIdSet = useMemo(() => new Set(selectedRangeIds), [selectedRangeIds]);

  const pinnedMessageCount = useMemo(
    () => chatMessages.filter((m) => m.isPinned || m.intakeCount > 0).length,
    [chatMessages]
  );

  const visibleChatMessages = useMemo(
    () =>
      showPinnedOnly
        ? chatMessages.filter((m) => m.isPinned || m.intakeCount > 0)
        : chatMessages,
    [chatMessages, showPinnedOnly]
  );

  const handleTogglePin = async (
    msg: ChatMessageRecord,
    shiftKey = false
  ) => {
    const nextPinned = !msg.isPinned;

    // Shift+Click on Pin icon: pin/unpin entire conversation flow from last anchor to clicked message
    if (shiftKey && lastPinnedAnchorIdRef.current) {
      const idxA = chatMessages.findIndex(
        (m) => m.id === lastPinnedAnchorIdRef.current
      );
      const idxB = chatMessages.findIndex((m) => m.id === msg.id);
      if (idxA >= 0 && idxB >= 0) {
        const [lo, hi] = idxA <= idxB ? [idxA, idxB] : [idxB, idxA];
        const rangeIds = chatMessages.slice(lo, hi + 1).map((m) => m.id);
        const idSet = new Set(rangeIds);
        setChatMessages((prev) =>
          prev.map((m) => (idSet.has(m.id) ? { ...m, isPinned: nextPinned } : m))
        );
        try {
          await adapter.batchSetChatMessagesPin(rangeIds, nextPinned);
          lastPinnedAnchorIdRef.current = msg.id;
          showToast(
            nextPinned
              ? `Pinned ${rangeIds.length} messages in conversation flow (protected from cleanup).`
              : `Unpinned ${rangeIds.length} messages.`
          );
        } catch (err: unknown) {
          showToast(
            `Range pin failed: ${err instanceof Error ? err.message : String(err)}`
          );
          void loadRoomMessages(selectedRoomId);
        }
        return;
      }
    }

    lastPinnedAnchorIdRef.current = msg.id;
    setChatMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, isPinned: nextPinned } : m))
    );
    try {
      await adapter.toggleChatMessagePin(msg.id, nextPinned);
      showToast(
        nextPinned
          ? "Pinned message (Tip: Shift+Click another Pin or use Pin Range to pin a whole flow)."
          : "Unpinned message."
      );
    } catch {
      setChatMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, isPinned: msg.isPinned } : m))
      );
    }
  };

  const handlePickRangeBoundary = (msgId: string) => {
    if (!pinRangeMode) return;
    if (!pinRangeStartId || (pinRangeStartId && pinRangeEndId)) {
      setPinRangeStartId(msgId);
      setPinRangeEndId(null);
    } else {
      setPinRangeEndId(msgId);
    }
  };

  const handleApplyRangePin = async (pinned: boolean) => {
    if (selectedRangeIds.length === 0) return;
    const idSet = new Set(selectedRangeIds);
    setChatMessages((prev) =>
      prev.map((m) => (idSet.has(m.id) ? { ...m, isPinned: pinned } : m))
    );
    try {
      await adapter.batchSetChatMessagesPin(selectedRangeIds, pinned);
      showToast(
        pinned
          ? `Pinned ${selectedRangeIds.length} messages (protected from retention cleanup).`
          : `Unpinned ${selectedRangeIds.length} messages.`
      );
      setPinRangeMode(false);
      setPinRangeStartId(null);
      setPinRangeEndId(null);
    } catch (err: unknown) {
      showToast(
        `Failed updating range pin: ${err instanceof Error ? err.message : String(err)}`
      );
      void loadRoomMessages(selectedRoomId);
    }
  };

  const handleExecuteExport = async () => {
    if (!activeRoom) return;
    const targetMsgs =
      exportScope === "pinned"
        ? chatMessages.filter((m) => m.isPinned || m.intakeCount > 0)
        : exportScope === "range" && selectedRangeIds.length > 0
          ? chatMessages.filter((m) => selectedRangeIdSet.has(m.id))
          : chatMessages;

    if (targetMsgs.length === 0) {
      showToast("No messages match the selected export scope.");
      return;
    }

    const safeTitle = activeRoom.title
      .replace(/[\\/:*?"<>|]+/g, "_")
      .trim()
      .slice(0, 48) || "chat";
    const dateStamp = new Date().toISOString().slice(0, 10);
    const defaultName = `MarhHub_Chat_${safeTitle}_${dateStamp}.${exportFormat}`;

    let content = "";
    if (exportFormat === "md") {
      const lines: string[] = [
        `# ${activeRoom.title}`,
        "",
        `- **Participants**: ${activeRoom.participants.map((p) => `${p.name} <${p.email}>`).join(", ")}`,
        `- **Exported**: ${new Date().toISOString()}`,
        `- **Messages**: ${targetMsgs.length}`,
        "",
        "---",
        "",
      ];
      for (const m of targetMsgs) {
        const who = m.direction === "outgoing" ? `Me (${m.senderAddress})` : `${m.senderName} (${m.senderAddress})`;
        const badges = [
          m.isPinned ? "📌 Pinned" : "",
          m.intakeCount > 0 ? `🔗 MarhNote(${m.intakeCount})` : "",
        ]
          .filter(Boolean)
          .join(" ");
        lines.push(`### ${who} — ${m.sentAt.slice(0, 19).replace("T", " ")} ${badges}`.trim());
        lines.push("");
        lines.push(m.bodyText || "(No text)");
        if (m.attachments.length > 0) {
          lines.push("");
          lines.push(
            `> Attachments: ${m.attachments.map((a) => a.fileName).join(", ")}`
          );
        }
        lines.push("");
      }
      content = lines.join("\n");
    } else if (exportFormat === "html") {
      const esc = (s: string) =>
        s
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      const itemsHtml = targetMsgs
        .map((m) => {
          const isOut = m.direction === "outgoing";
          const bodyPart =
            m.bodyHtml && m.bodyHtml.trim().length > 0
              ? `<div class="html-body">${m.bodyHtml}</div>`
              : `<div class="text-body">${esc(m.bodyText).replace(/\n/g, "<br>")}</div>`;
          const attPart =
            m.attachments.length > 0
              ? `<div class="atts">📎 ${m.attachments.map((a) => esc(a.fileName)).join(", ")}</div>`
              : "";
          return `<div class="msg ${isOut ? "out" : "in"}">
            <div class="meta"><strong>${esc(isOut ? "Me" : m.senderName)}</strong> · ${esc(
              m.sentAt.slice(0, 19).replace("T", " ")
            )} ${m.isPinned ? "📌" : ""}</div>
            <div class="bubble">${bodyPart}${attPart}</div>
          </div>`;
        })
        .join("\n");
      content = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<title>${esc(activeRoom.title)} — MarhHub Chat Export</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif; background: #f8fafc; color: #0f172a; max-width: 860px; margin: 24px auto; padding: 0 16px; }
  h1 { font-size: 20px; margin-bottom: 4px; }
  .sub { font-size: 12px; color: #64748b; margin-bottom: 20px; border-bottom: 1px solid #e2e8f0; padding-bottom: 12px; }
  .msg { display: flex; flex-direction: column; margin-bottom: 14px; }
  .msg.out { align-items: flex-end; }
  .msg.in { align-items: flex-start; }
  .meta { font-size: 11px; color: #64748b; margin-bottom: 4px; }
  .bubble { max-width: 80%; border-radius: 12px; padding: 10px 14px; font-size: 13.5px; line-height: 1.6; border: 1px solid #cbd5e1; background: #ffffff; }
  .msg.out .bubble { background: #eef2ff; border-color: #a5b4fc; }
  .html-body { background: #ffffff; padding: 6px; border-radius: 6px; }
  .atts { margin-top: 8px; padding-top: 6px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #475569; }
</style>
</head>
<body>
  <h1>${esc(activeRoom.title)}</h1>
  <div class="sub">Participants: ${esc(
    activeRoom.participants.map((p) => `${p.name} <${p.email}>`).join(", ")
  )} · Exported: ${esc(new Date().toISOString())} · ${targetMsgs.length} messages</div>
  ${itemsHtml}
</body>
</html>`;
    } else {
      content = JSON.stringify(
        {
          room: activeRoom,
          exportedAt: new Date().toISOString(),
          scope: exportScope,
          messageCount: targetMsgs.length,
          messages: targetMsgs,
        },
        null,
        2
      );
    }

    try {
      const filterName =
        exportFormat === "md"
          ? "Markdown (*.md)"
          : exportFormat === "json"
            ? "JSON (*.json)"
            : "Text (*.txt)";
      const savedPath = await adapter.exportTextFile(
        defaultName,
        filterName,
        exportFormat,
        content
      );
      if (savedPath) {
        setExportModalOpen(false);
        showToast(`Exported ${targetMsgs.length} messages → ${savedPath}`);
      }
    } catch (err: unknown) {
      showToast(
        `Export failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const refreshRetentionPreview = useCallback(
    async (days: number) => {
      if (days <= 0) {
        setRetentionPreview(null);
        return;
      }
      setRetentionLoading(true);
      try {
        const preview = await adapter.previewChatRetention(
          activeAccount?.id || null,
          days
        );
        setRetentionPreview(preview);
      } catch {
        setRetentionPreview(null);
      } finally {
        setRetentionLoading(false);
      }
    },
    [adapter, activeAccount?.id]
  );

  const handleOpenRetentionModal = () => {
    setRetentionModalOpen(true);
    void refreshRetentionPreview(retentionDays);
  };

  const handleChangeRetentionDays = (nextDays: number) => {
    setRetentionDays(nextDays);
    try {
      localStorage.setItem(CHAT_RETENTION_DAYS_KEY, String(nextDays));
    } catch {
      // ignore
    }
    void refreshRetentionPreview(nextDays);
  };

  const handleRunRetentionCleanup = async () => {
    if (retentionDays <= 0 || retentionRunning) return;
    setRetentionRunning(true);
    try {
      const res = await adapter.executeChatRetention(
        activeAccount?.id || null,
        activeAccount?.email || null,
        retentionDays,
        retentionAlsoCleanServer
      );
      await refreshRoomsAndStats();
      if (selectedRoomId) {
        await loadRoomMessages(selectedRoomId);
      }
      await refreshRetentionPreview(retentionDays);
      showToast(
        `Cleanup done: removed ${res.deletedLocalCount} local${
          res.deletedServerCount > 0 ? ` & ${res.deletedServerCount} server` : ""
        } message(s). Pinned & MarhNote-linked messages preserved.`
      );
    } catch (err: unknown) {
      showToast(
        `Retention cleanup failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setRetentionRunning(false);
    }
  };

  const handleSaveAttachmentsToProject = async (msg: ChatMessageRecord) => {
    if (!selectedSpace || msg.attachments.length === 0) return;
    setIntakingMsgId(msg.id);
    try {
      const syntheticMsg: UnifiedMessage = {
        id: msg.id,
        provider: activeAccount?.provider || "custom-mail",
        accountId: msg.accountId || activeAccount?.id || "",
        externalId: msg.externalUid || msg.id,
        kind: "email",
        senderName: msg.senderName,
        senderAddress: msg.senderAddress,
        senderOrg: msg.senderAddress.split("@")[1] || "Chat",
        subject: `[MarhHub Chat] ${activeRoom?.title || msg.senderName}`,
        snippet: msg.bodyText.slice(0, 140),
        bodyText: msg.bodyText,
        receivedAt: msg.sentAt,
        isUnread: false,
        deepLinkUrl: msg.marhnoteDeepLink || `marhhub://chat/room/${msg.roomId}/msg/${msg.id}`,
        attachments: msg.attachments,
        intakeCount: msg.intakeCount,
      };
      const res = await runIntakeWorkflow(
        syntheticMsg,
        msg.attachments.map((a) => a.id),
        intakeMemo
      );
      if (res) {
        setIntakeMemo("");
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id
              ? { ...m, intakeCount: m.intakeCount + 1, isPinned: true }
              : m
          )
        );
      }
    } finally {
      setIntakingMsgId(null);
    }
  };

  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    if (!q) return accountScopedRooms;
    return accountScopedRooms.filter((r) =>
      `${r.title} ${r.participants.map((p) => `${p.name} ${p.email}`).join(" ")} ${r.lastMessagePreview}`
        .toLowerCase()
        .includes(q)
    );
  }, [accountScopedRooms, roomSearch]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return contacts.slice(0, 40);
    return contacts
      .filter((c) =>
        `${c.name} ${c.email} ${c.company} ${c.domain}`.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [contacts, contactSearch]);

  const isRateWarning = hourlyStats.sentLastHour >= 20;

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-slate-950 text-slate-100">
      {/* Left Sidebar: Chat Rooms (Dedicated chat.db) */}
      {!isChatFullMode && (
      <>
      <aside
        style={{ width: sidebarWidth }}
        className="shrink-0 bg-slate-900/70 flex flex-col min-h-0"
      >
        <div className="p-3 border-b border-slate-800 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                <span>Email Chat</span>
                <span
                  className="inline-flex items-center gap-0.5 rounded bg-slate-800 border border-slate-700 px-1.5 py-0.2 text-[9px] font-mono text-emerald-300 normal-case"
                  title="Stored in dedicated chat.db — completely isolated from Mail collab.db"
                >
                  <Database className="w-2.5 h-2.5" />
                  chat.db
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleOpenNewChat()}
              className="inline-flex items-center gap-1 rounded-md bg-indigo-600 hover:bg-indigo-500 px-2 py-1 text-[11px] font-semibold text-white transition cursor-pointer shrink-0"
              title="Start a new 1:1 or Group Email Chat"
            >
              <Plus className="w-3 h-3" />
              <span>New Chat</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2 pointer-events-none" />
            <input
              type="text"
              value={roomSearch}
              onChange={(e) => setRoomSearch(e.target.value)}
              placeholder="Search chats or participants..."
              className="w-full rounded-md bg-slate-950 border border-slate-800 pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-800/70">
          {loadingRooms ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Loading chat.db...
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 space-y-2.5">
              <MessageSquare className="w-7 h-7 text-slate-700 mx-auto" />
              <div>No chat rooms yet.</div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Start a zero-server Email Chat with any contact from People &amp; Contacts.
                All chat history is isolated in <code className="text-emerald-300">chat.db</code>.
              </p>
              <button
                type="button"
                onClick={() => void handleOpenNewChat()}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Start New Chat
              </button>
            </div>
          ) : (
            filteredRooms.map((room) => {
              const active = room.id === selectedRoomId;
              return (
                <div
                  key={room.id}
                  onClick={() => setSelectedRoomId(room.id)}
                  className={`group px-3 py-2.5 transition cursor-pointer select-none ${
                    active
                      ? "bg-indigo-600/20 border-l-2 border-l-indigo-400"
                      : "hover:bg-slate-800/45 border-l-2 border-l-transparent"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {room.isGroup && (
                        <Users className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {room.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {room.lastMessageAt && (
                        <span className="text-[10px] font-mono text-slate-500">
                          {formatShortTime(room.lastMessageAt)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => void handleDeleteRoom(room, e)}
                        title="Delete chat room"
                        className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-slate-500 hover:text-rose-300 hover:bg-slate-800 transition cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span className="text-[11px] text-slate-400 truncate">
                      {room.lastMessagePreview ||
                        room.participants.map((p) => p.email).join(", ")}
                    </span>
                    {room.unreadCount > 0 && (
                      <span className="rounded-full bg-indigo-600 px-1.5 py-0.2 text-[10px] font-bold text-white shrink-0">
                        {room.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Drag Resize Handle between Email Chat List & Chat Window */}
      <div
        onMouseDown={handleStartSidebarResize}
        onDoubleClick={() => {
          setSidebarWidth(DEFAULT_SIDEBAR_WIDTH);
          try {
            localStorage.setItem(
              CHAT_SIDEBAR_WIDTH_KEY,
              String(DEFAULT_SIDEBAR_WIDTH)
            );
          } catch {
            // ignore
          }
        }}
        title="Drag left/right to resize Email Chat list (Double-click to reset)"
        className={`w-1.5 shrink-0 cursor-col-resize transition-colors border-r border-slate-800/80 select-none ${
          isResizingSidebar
            ? "bg-indigo-500/70"
            : "bg-slate-800/70 hover:bg-indigo-500/60"
        }`}
      />
      </>
      )}

      {/* Main Chat Area */}
      <div
        ref={chatMainAreaRef}
        className="flex-1 flex flex-col min-w-0 min-h-0"
      >
        {/* Top Bar with Hourly Exchange Counter + Sync */}
        <div className="px-4 py-2.5 border-b border-slate-800 bg-slate-900/80 flex items-center justify-between gap-3 shrink-0">
          {activeRoom ? (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-100 truncate">
                  {activeRoom.title}
                </h2>
                <span className="text-[10px] font-mono text-slate-500 shrink-0">
                  {activeRoom.isGroup
                    ? `${activeRoom.participants.length} participants`
                    : activeRoom.participants[0]?.email || ""}
                </span>
              </div>
              {activeRoom.isGroup && (
                <div className="text-[10px] text-slate-400 truncate">
                  {activeRoom.participants.map((p) => p.email).join(", ")}
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-400">
              Zero-Server Email Chat (Isolated in chat.db)
            </div>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {activeRoom && (
              <>
                {/* Pin Range Mode Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    setPinRangeMode((prev) => {
                      const next = !prev;
                      if (!next) {
                        setPinRangeStartId(null);
                        setPinRangeEndId(null);
                      }
                      return next;
                    });
                  }}
                  title="Pin a conversation range (Click Start message → Click End message, or Shift+Click Pin icons)"
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold transition cursor-pointer ${
                    pinRangeMode
                      ? "bg-amber-500/20 border-amber-400/70 text-amber-200"
                      : "bg-slate-950 border-slate-700 text-slate-300 hover:text-amber-200 hover:border-amber-500/40"
                  }`}
                >
                  <Pin className="w-3 h-3" />
                  <span>Pin Range</span>
                </button>

                {/* Pinned-Only Filter */}
                {pinnedMessageCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPinnedOnly((v) => !v)}
                    title="Show only Pinned / MarhNote-protected messages in this room"
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold transition cursor-pointer ${
                      showPinnedOnly
                        ? "bg-emerald-600/25 border-emerald-500/60 text-emerald-200"
                        : "bg-slate-950 border-slate-700 text-slate-300 hover:text-emerald-200"
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>{pinnedMessageCount}</span>
                  </button>
                )}

                {/* Export Chat */}
                <button
                  type="button"
                  onClick={() => {
                    setExportScope(
                      selectedRangeIds.length > 0 ? "range" : showPinnedOnly ? "pinned" : "all"
                    );
                    setExportModalOpen(true);
                  }}
                  title="Export conversation (Markdown / HTML / JSON)"
                  className="inline-flex items-center gap-1 rounded-md bg-slate-950 hover:bg-slate-800 border border-slate-700 px-2 py-1 text-[10px] font-medium text-slate-300 hover:text-white transition cursor-pointer"
                >
                  <Download className="w-3 h-3 text-sky-400" />
                  <span>Export</span>
                </button>
              </>
            )}

            {/* Retention Policy & Cleanup */}
            <button
              type="button"
              onClick={handleOpenRetentionModal}
              title="Retention Policy & Cleanup (30/90/180 days; Pinned & MarhNote messages are always protected)"
              className="inline-flex items-center gap-1 rounded-md bg-slate-950 hover:bg-slate-800 border border-slate-700 px-2 py-1 text-[10px] font-medium text-slate-300 hover:text-white transition cursor-pointer"
            >
              <Clock className="w-3 h-3 text-amber-400" />
              <span>{retentionDays > 0 ? `${retentionDays}d` : "Keep"}</span>
            </button>

            {/* Chat Timeline Display Mode Toggle: HTML / Text */}
            <div
              className="inline-flex items-center rounded-md bg-slate-950 border border-slate-700 p-0.5 text-[10px]"
              title="Switch chat window display between rich HTML and Plain Text"
            >
              <button
                type="button"
                onClick={() => handleSetChatViewMode("html")}
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold transition cursor-pointer ${
                  chatViewMode === "html"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Code2 className="w-2.5 h-2.5" />
                <span>HTML</span>
              </button>
              <button
                type="button"
                onClick={() => handleSetChatViewMode("text")}
                className={`rounded px-2 py-0.5 font-semibold transition cursor-pointer ${
                  chatViewMode === "text"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Text
              </button>
            </div>

            {chatZoom !== 1 && (
              <button
                type="button"
                onClick={() => updateChatZoom(1.0)}
                title="Chat zoom level (Ctrl+Wheel to zoom · Click or Ctrl+0 to reset to 100%)"
                className="inline-flex items-center rounded-md bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 px-2 py-1 text-[10px] font-mono font-semibold text-indigo-200 transition cursor-pointer"
              >
                {Math.round(chatZoom * 100)}%
              </button>
            )}

            {/* Hourly Exchange Rate Indicator */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-mono ${
                isRateWarning
                  ? "bg-amber-500/15 border-amber-500/50 text-amber-200"
                  : "bg-slate-950/90 border-slate-700 text-slate-300"
              }`}
              title="Messages exchanged in the last 60 minutes (helps stay well within SMTP rate limits)"
            >
              <Activity
                className={`w-3.5 h-3.5 ${
                  isRateWarning ? "text-amber-400" : "text-emerald-400"
                }`}
              />
              <span>
                1h: Sent <strong>{hourlyStats.sentLastHour}</strong> · Recv{" "}
                <strong>{hourlyStats.receivedLastHour}</strong> ({hourlyStats.totalLastHour}/hr)
              </span>
            </div>

            {accounts.length > 0 && (
              <select
                value={activeAccount?.id || ""}
                onChange={(e) => handleSelectAccount(e.target.value)}
                className="rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500 max-w-44"
                title="Active email account for Chat (persisted per account)"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.email}
                  </option>
                ))}
              </select>
            )}

            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-semibold select-none ${
                idleStatus === "connected"
                  ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300"
                  : idleStatus === "reconnecting"
                    ? "bg-amber-500/10 border-amber-500/40 text-amber-300"
                    : "bg-slate-900 border-slate-700 text-slate-500"
              }`}
              title={
                idleStatus === "connected"
                  ? `IMAP IDLE real-time push active for ${activeAccount?.email || ""} (auto-isolating chat mail to MarhHub-Chats)`
                  : idleStatus === "reconnecting"
                    ? `Connecting IMAP IDLE for ${activeAccount?.email || ""}...`
                    : "IMAP IDLE inactive"
              }
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  idleStatus === "connected"
                    ? "bg-emerald-400 animate-pulse"
                    : idleStatus === "reconnecting"
                      ? "bg-amber-400 animate-pulse"
                      : "bg-slate-600"
                }`}
              />
              <span>
                {idleStatus === "connected"
                  ? "IDLE Live"
                  : idleStatus === "reconnecting"
                    ? "IDLE..."
                    : "IDLE Off"}
              </span>
            </span>

            <button
              type="button"
              disabled={busy || !activeAccount}
              onClick={() => void handleSyncChat()}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition cursor-pointer disabled:opacity-50"
              title={
                activeAccount
                  ? `Sync only ${activeAccount.email} for new chat messages`
                  : "Select an email account to sync"
              }
            >
              <RefreshCw className={`w-3 h-3 ${busy ? "animate-spin" : ""}`} />
              <span>Sync Chat</span>
            </button>

            <button
              type="button"
              onClick={() => setIsChatFullMode((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition cursor-pointer shrink-0 ${
                isChatFullMode
                  ? "bg-indigo-600/25 border-indigo-500/60 text-indigo-200 hover:bg-indigo-600/35"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300 hover:text-white"
              }`}
              title={
                isChatFullMode
                  ? "Exit Chat Full Mode (Alt+F)"
                  : "Chat Full Mode (Alt+F)"
              }
            >
              {isChatFullMode ? (
                <Minimize2 className="w-3.5 h-3.5 text-indigo-300" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>
          </div>
        </div>

        {!activeRoom ? (
          <div className="flex-1 flex flex-col items-center justify-center text-xs text-slate-500 gap-2 p-6">
            <MessageSquare className="w-9 h-9 text-slate-700" />
            <div>Select a chat room or click &quot;New Chat&quot; to start a conversation.</div>
          </div>
        ) : (
          <>
            {/* Range Pin Selection Banner */}
            {pinRangeMode && (
              <div className="px-4 py-2 border-b border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                <div className="flex items-center gap-2 text-amber-200">
                  <Pin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  {!pinRangeStartId ? (
                    <span>
                      <strong>Range Mode:</strong> Click the <strong>Start</strong> message of the conversation flow.
                    </span>
                  ) : !pinRangeEndId ? (
                    <span>
                      <strong>Start selected:</strong> Now click the <strong>End</strong> message to complete the range.
                    </span>
                  ) : (
                    <span>
                      <strong>{selectedRangeIds.length} message(s)</strong> selected in conversation flow.
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {selectedRangeIds.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleApplyRangePin(true)}
                        className="inline-flex items-center gap-1 rounded bg-amber-500 hover:bg-amber-400 px-2.5 py-1 text-[11px] font-semibold text-slate-950 cursor-pointer"
                      >
                        <Pin className="w-3 h-3" />
                        <span>Pin Range ({selectedRangeIds.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleApplyRangePin(false)}
                        className="rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2.5 py-1 text-[11px] font-medium text-slate-200 cursor-pointer"
                      >
                        Unpin Range
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExportScope("range");
                          setExportModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>Export Range</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPinRangeMode(false);
                      setPinRangeStartId(null);
                      setPinRangeEndId(null);
                    }}
                    className="rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 px-2 py-1 text-[11px] text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Message Bubbles Timeline */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4">
              <div
                className="space-y-3"
                style={{ zoom: chatZoom } as React.CSSProperties}
              >
              {loadingMsgs ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Loading messages...
                </div>
              ) : visibleChatMessages.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 space-y-1">
                  <div>
                    {showPinnedOnly
                      ? "No pinned or MarhNote-linked messages in this room."
                      : "No messages in this conversation yet."}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {showPinnedOnly ? (
                      <button
                        type="button"
                        onClick={() => setShowPinnedOnly(false)}
                        className="text-indigo-400 hover:underline cursor-pointer"
                      >
                        Show all messages
                      </button>
                    ) : (
                      <>
                        Type below and press <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">Ctrl+Enter</kbd> to send.
                      </>
                    )}
                  </div>
                </div>
              ) : (
                visibleChatMessages.map((msg) => {
                  const isOut = msg.direction === "outgoing";
                  const isProtected = msg.isPinned || msg.intakeCount > 0;
                  const hasHtml = Boolean(msg.bodyHtml && msg.bodyHtml.trim().length > 0);
                  const effectiveMode = bubbleModeOverrides[msg.id] || chatViewMode;
                  const showHtml = hasHtml && effectiveMode === "html";
                  const inRange = selectedRangeIdSet.has(msg.id);
                  const isRangeStart = pinRangeStartId === msg.id;
                  const isRangeEnd = pinRangeEndId === msg.id;
                  return (
                    <div
                      key={msg.id}
                      onClick={() => {
                        if (pinRangeMode) handlePickRangeBoundary(msg.id);
                      }}
                      className={`flex flex-col rounded-xl transition ${
                        isOut ? "items-end" : "items-start"
                      } ${
                        pinRangeMode ? "cursor-pointer p-1 -m-1 hover:bg-amber-500/5" : ""
                      } ${
                        inRange ? "bg-amber-500/10 ring-1 ring-amber-400/60 p-1.5 -m-1.5" : ""
                      }`}
                    >
                      <div className="flex items-center gap-1.5 mb-0.5 px-1 text-[10px] text-slate-400">
                        {isRangeStart && (
                          <span className="rounded bg-amber-500 px-1.5 py-0.2 text-[9px] font-bold text-slate-950">
                            START
                          </span>
                        )}
                        {isRangeEnd && (
                          <span className="rounded bg-amber-400 px-1.5 py-0.2 text-[9px] font-bold text-slate-950">
                            END
                          </span>
                        )}
                        <span className="font-semibold text-slate-300">
                          {isOut ? "Me" : msg.senderName}
                        </span>
                        <span className="font-mono text-slate-500">
                          {formatShortTime(msg.sentAt)}
                        </span>
                        {isOut && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-emerald-400"
                            title={
                              msg.rfcMessageId
                                ? `SMTP Accepted (${msg.senderAddress})\nMessage-ID: ${msg.rfcMessageId}`
                                : `Sent via ${msg.senderAddress}`
                            }
                          >
                            ✓ Sent
                          </span>
                        )}
                        {isProtected && (
                          <span
                            className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 px-1 py-0.2 text-[9px] text-emerald-300"
                            title="Pinned or linked to MarhNote — permanently protected from cleanup"
                          >
                            <ShieldCheck className="w-2.5 h-2.5" />
                            {msg.intakeCount > 0 ? `MarhNote (${msg.intakeCount})` : "Pinned"}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleTogglePin(msg, e.shiftKey);
                          }}
                          title={
                            msg.isPinned
                              ? "Unpin message (Shift+Click to unpin a range)"
                              : "Pin message (Shift+Click another Pin to pin the entire flow)"
                          }
                          className={`rounded p-0.5 transition cursor-pointer ${
                            msg.isPinned
                              ? "text-amber-400"
                              : "text-slate-600 hover:text-slate-300"
                          }`}
                        >
                          <Pin className="w-2.5 h-2.5" />
                        </button>
                        {hasHtml && (
                          <button
                            type="button"
                            onClick={() => {
                              setBubbleModeOverrides((prev) => ({
                                ...prev,
                                [msg.id]: showHtml ? "text" : "html",
                              }));
                            }}
                            title={
                              showHtml
                                ? "Switch this message to Plain Text"
                                : "Display this message as rich HTML"
                            }
                            className={`rounded px-1.5 py-0.2 text-[9px] font-mono cursor-pointer transition ${
                              showHtml
                                ? "bg-indigo-600/30 text-indigo-200 border border-indigo-500/40 hover:bg-indigo-600/50"
                                : "bg-slate-800 text-sky-300 hover:bg-slate-700"
                            }`}
                          >
                            {showHtml ? "HTML" : "Text"}
                          </button>
                        )}
                      </div>

                      <div
                        className={`max-w-[78%] rounded-xl px-3.5 py-2.5 text-xs wrap-break-word leading-relaxed select-text border ${
                          isOut
                            ? "bg-indigo-600/25 border-indigo-500/45 text-slate-100"
                            : "bg-slate-900 border-slate-800 text-slate-200"
                        }`}
                      >
                        {showHtml ? (
                          <div
                            onClick={(e) => {
                              const anchor = (e.target as HTMLElement | null)?.closest("a");
                              if (anchor && anchor.href) {
                                e.preventDefault();
                                void adapter.openExternalUrl(anchor.href);
                              }
                            }}
                            className={`rounded-md bg-white text-slate-900 px-3 py-2 text-xs leading-relaxed overflow-x-auto ${RICH_HTML_PROSE_CLASS}`}
                            dangerouslySetInnerHTML={{ __html: msg.bodyHtml || "" }}
                          />
                        ) : (
                          <div className="whitespace-pre-wrap">{msg.bodyText}</div>
                        )}

                        {/* Attachments inside chat bubble + Open + 1-Click Save to Project (MarhNote/MHZipy) */}
                        {msg.attachments.length > 0 && (
                          <div className="mt-2.5 pt-2 border-t border-slate-700/60 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                              <span className="inline-flex items-center gap-1">
                                <Paperclip className="w-3 h-3 text-indigo-400" />
                                {msg.attachments.length} attachment(s)
                              </span>
                              {selectedSpace && (
                                <button
                                  type="button"
                                  disabled={intakingMsgId === msg.id || busy}
                                  onClick={() => void handleSaveAttachmentsToProject(msg)}
                                  className="inline-flex items-center gap-1 rounded bg-emerald-600/80 hover:bg-emerald-500 disabled:opacity-40 px-2 py-0.5 text-[10px] font-semibold text-white transition cursor-pointer"
                                  title={`Save files to [${selectedSpace.code}] ${selectedSpace.name} & pin MarhNote link`}
                                >
                                  <FolderInput className="w-2.5 h-2.5" />
                                  <span>
                                    {intakingMsgId === msg.id
                                      ? "Saving..."
                                      : `Save to [${selectedSpace.code}]`}
                                  </span>
                                </button>
                              )}
                            </div>
                            <div className="space-y-1">
                              {msg.attachments.map((att) => (
                                <button
                                  key={att.id}
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      const res = await adapter.openAttachment(att);
                                      showToast(res);
                                    } catch (err: unknown) {
                                      showToast(
                                        `Failed opening attachment: ${err instanceof Error ? err.message : String(err)}`
                                      );
                                    }
                                  }}
                                  title={`Open "${att.fileName}"`}
                                  className="w-full flex items-center gap-2 rounded bg-slate-950/70 hover:bg-slate-800/90 border border-slate-800 px-2 py-1 text-[11px] text-left transition cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                                  <span className="truncate flex-1 text-slate-200">
                                    {att.fileName}
                                  </span>
                                  <span className="text-[10px] text-slate-500 shrink-0">
                                    {(att.sizeBytes / 1024).toFixed(1)} KB
                                  </span>
                                  <ExternalLink className="w-3 h-3 text-slate-500 shrink-0" />
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {msg.intakeCount > 0 && msg.marhnoteDeepLink && (
                          <div className="mt-1.5 pt-1 border-t border-emerald-500/25 flex items-center gap-1 text-[10px] text-emerald-300/90 font-mono truncate">
                            <Link2 className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{msg.marhnoteDeepLink}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={timelineEndRef} />
              </div>
            </div>

            {/* Draggable Horizontal Splitter between Chat Timeline & Message Composer */}
            <div
              onMouseDown={handleStartComposerResize}
              onDoubleClick={() => {
                setComposerHeight(DEFAULT_COMPOSER_HEIGHT);
                try {
                  localStorage.setItem(
                    CHAT_COMPOSER_HEIGHT_KEY,
                    String(DEFAULT_COMPOSER_HEIGHT)
                  );
                } catch {
                  // ignore
                }
              }}
              title="Drag up/down to resize message input area (Double-click to reset)"
              className={`h-2 shrink-0 cursor-row-resize flex items-center justify-center transition-colors border-t border-slate-800 select-none ${
                isResizingComposer
                  ? "bg-indigo-500/45"
                  : "bg-slate-900/90 hover:bg-indigo-500/30"
              }`}
            >
              <div
                className={`w-12 h-0.5 rounded-full transition-colors ${
                  isResizingComposer ? "bg-indigo-300" : "bg-slate-600"
                }`}
              />
            </div>

            {/* Project Intake Context Bar (compact, when projects exist) */}
            {projectSpaces.length > 0 && (
              <div className="px-4 py-1.5 border-t border-slate-800/80 bg-slate-900/50 flex items-center gap-2 text-[11px] shrink-0">
                <span className="text-slate-500 shrink-0">Project Intake:</span>
                <select
                  value={selectedProjectSpaceId}
                  onChange={(e) => setSelectedProjectSpaceId(e.target.value)}
                  className="rounded bg-slate-950 border border-slate-800 px-2 py-0.5 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  {projectSpaces.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      [{sp.code}] {sp.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={intakeMemo}
                  onChange={(e) => setIntakeMemo(e.target.value)}
                  placeholder="Optional MarhNote capture memo..."
                  className="flex-1 min-w-0 rounded bg-slate-950 border border-slate-800 px-2 py-0.5 text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            {/* Safe Composer: File Attach + Plain/HTML Mode + Enter = Newline, Ctrl+Enter / Button = Send */}
            <div className="p-3 border-t border-slate-800 bg-slate-900/90 space-y-2 shrink-0">
              {/* Composer Toolbar: Attach Files + Plain/HTML Toggle + HTML Formatting */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleAttachFiles()}
                    className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-[11px] font-medium text-sky-300 transition cursor-pointer"
                    title="Attach one or more files to send with this chat message"
                  >
                    <Paperclip className="w-3 h-3" />
                    <span>Attach File</span>
                  </button>

                  <div className="inline-flex items-center rounded-md bg-slate-950 border border-slate-800 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => {
                        if (composerMode === "html" && htmlEditorRef.current) {
                          setComposerText(htmlEditorRef.current.innerText || "");
                        }
                        setComposerMode("text");
                      }}
                      className={`rounded px-2 py-0.5 font-semibold transition cursor-pointer ${
                        composerMode === "text"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Plain
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (composerMode === "text" && composerText.trim()) {
                          setComposerHtml(plainTextToRichHtml(composerText));
                        }
                        setComposerMode("html");
                      }}
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold transition cursor-pointer ${
                        composerMode === "html"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <Code2 className="w-2.5 h-2.5" />
                      <span>HTML</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {attachedFilePaths.length > 0 && (
                    <span className="text-[10px] text-emerald-300 font-medium">
                      {attachedFilePaths.length} file(s) attached
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={
                      !composerText.trim() &&
                      !composerHtml.trim() &&
                      attachedFilePaths.length === 0
                    }
                    onClick={() => {
                      setComposerText("");
                      setComposerHtml("");
                      if (htmlEditorRef.current) {
                        htmlEditorRef.current.innerHTML = "";
                      }
                      setAttachedFilePaths([]);
                      if (activeAccount?.id) {
                        saveAccountDraft(activeAccount.id, {
                          mode: composerMode,
                          text: "",
                          html: "",
                          attachedFilePaths: [],
                        });
                      }
                    }}
                    title="Clear all composer text, HTML, and attachments"
                    className="inline-flex items-center gap-1 rounded-md bg-slate-800/80 hover:bg-rose-600/20 border border-slate-700 hover:border-rose-500/50 px-2 py-1 text-[11px] font-medium text-slate-400 hover:text-rose-300 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      sending ||
                      (!composerText.trim() &&
                        !composerHtml.trim() &&
                        attachedFilePaths.length === 0) ||
                      !activeAccount
                    }
                    onClick={() => void handleSendMessage()}
                    title="Send chat message via SMTP (Ctrl+Enter)"
                    className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed px-3 py-1 text-[11px] font-semibold text-white transition cursor-pointer shrink-0"
                  >
                    {sending ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Send className="w-3 h-3" />
                    )}
                    <span>{sending ? "Sending..." : "Send"}</span>
                    <span className="text-[9px] font-mono text-indigo-200/90 hidden sm:inline">
                      Ctrl+Enter
                    </span>
                  </button>
                </div>
              </div>

              {/* Pending Attachment Chips */}
              {attachedFilePaths.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {attachedFilePaths.map((fp) => {
                    const name = fp.split(/[\\/]/).pop() || fp;
                    return (
                      <span
                        key={fp}
                        title={fp}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-800 border border-slate-700 px-2 py-0.5 text-[11px] text-slate-200 max-w-60"
                      >
                        <FileText className="w-3 h-3 text-indigo-400 shrink-0" />
                        <span className="truncate">{name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setAttachedFilePaths((prev) => prev.filter((x) => x !== fp))
                          }
                          className="text-slate-400 hover:text-rose-300 cursor-pointer shrink-0"
                          title="Remove attachment"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="flex w-full">
                {composerMode === "html" ? (
                  <RichHtmlEditor
                    editorRef={htmlEditorRef}
                    initialHtml={composerHtml}
                    syncKey={activeAccount?.id || "default"}
                    containerHeight={composerHeight}
                    zoomPercent={Math.round(chatZoom * 100)}
                    popoverPlacement="up"
                    compactToolbar
                    onChange={(html, text) => {
                      setComposerHtml(html);
                      setComposerText(text);
                    }}
                    onSendShortcut={() => void handleSendMessage()}
                    onZoomDelta={(d) => updateChatZoom(chatZoom + d / 100)}
                    onZoomReset={() => updateChatZoom(1.0)}
                  />
                ) : (
                  <textarea
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                        e.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    style={{
                      height: composerHeight,
                      fontSize: `${Math.round(13 * chatZoom)}px`,
                    }}
                    placeholder="Write a message... (Enter: new line · Ctrl+Enter: Send)"
                    className="w-full min-w-0 rounded-lg bg-slate-950 border border-slate-700 focus:border-indigo-500 px-3 py-2 text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none leading-relaxed overflow-y-auto"
                  />
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* New Chat Modal (Pick from People & Contacts or enter Email) */}
      {newChatOpen && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setNewChatOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg max-h-[82vh] rounded-xl bg-slate-900 border border-slate-700 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-bold text-slate-100">
                  Start New Email Chat
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                className="rounded p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 flex-1 min-h-0 flex flex-col">
              {/* Selected Participants Chips */}
              {pickedParticipants.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {pickedParticipants.map((p) => (
                    <span
                      key={p.email}
                      className="inline-flex items-center gap-1 rounded-full bg-indigo-600/25 border border-indigo-500/45 px-2.5 py-0.5 text-[11px] text-indigo-100"
                    >
                      <span>{p.name}</span>
                      <span className="text-indigo-300/80 font-mono text-[10px]">
                        ({p.email})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPickedParticipants((prev) =>
                            prev.filter((x) => x.email !== p.email)
                          )
                        }
                        className="text-indigo-200 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {pickedParticipants.length > 1 && (
                <input
                  type="text"
                  value={newRoomTitle}
                  onChange={(e) => setNewRoomTitle(e.target.value)}
                  placeholder="Optional group chat name..."
                  className="w-full rounded-md bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              )}

              {/* Direct Email Entry */}
              <div className="flex items-center gap-1.5">
                <input
                  type="email"
                  value={manualEmail}
                  onChange={(e) => setManualEmail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && manualEmail.trim().includes("@")) {
                      e.preventDefault();
                      addParticipant({
                        name: manualEmail.trim().split("@")[0],
                        email: manualEmail.trim(),
                      });
                      setManualEmail("");
                    }
                  }}
                  placeholder="Type email address directly and press Enter..."
                  className="flex-1 rounded-md bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  disabled={!manualEmail.trim().includes("@")}
                  onClick={() => {
                    addParticipant({
                      name: manualEmail.trim().split("@")[0],
                      email: manualEmail.trim(),
                    });
                    setManualEmail("");
                  }}
                  className="rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-2.5 py-1.5 text-xs font-medium text-indigo-300 cursor-pointer"
                >
                  Add
                </button>
              </div>

              {/* Search People & Contacts */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2 pointer-events-none" />
                <input
                  type="text"
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
                  placeholder="Or pick from People & Contacts..."
                  className="w-full rounded-md bg-slate-950 border border-slate-800 pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex-1 min-h-36 max-h-56 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/60 divide-y divide-slate-800/70">
                {filteredContacts.length === 0 ? (
                  <div className="p-4 text-center text-[11px] text-slate-500">
                    No matching contacts found.
                  </div>
                ) : (
                  filteredContacts.map((c) => {
                    const picked = pickedParticipants.some(
                      (p) => p.email.toLowerCase() === c.email.toLowerCase()
                    );
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          if (picked) {
                            setPickedParticipants((prev) =>
                              prev.filter(
                                (p) => p.email.toLowerCase() !== c.email.toLowerCase()
                              )
                            );
                          } else {
                            addParticipant({ name: c.name, email: c.email });
                          }
                        }}
                        className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                          picked ? "bg-indigo-600/20" : "hover:bg-slate-800/60"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {c.name}
                          </div>
                          <div className="text-[11px] font-mono text-sky-300/90 truncate">
                            {c.email}
                          </div>
                        </div>
                        {picked && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-800 bg-slate-900 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                className="rounded-md bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  pickedParticipants.length === 0 && !manualEmail.trim().includes("@")
                }
                onClick={() => void handleCreateRoom()}
                className="rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                Open Chat
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Phase 3: Chat Export Modal (Markdown / HTML / JSON) */}
      {exportModalOpen && activeRoom && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setExportModalOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-sky-400" />
                <span className="text-sm font-bold text-slate-100">
                  Export Chat Conversation
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-slate-300">
                <div className="font-semibold text-slate-100 truncate">
                  {activeRoom.title}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Total {chatMessages.length} messages · {pinnedMessageCount} pinned/protected
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Export Format
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "md", label: "Markdown (.md)" },
                      { id: "html", label: "HTML (.html)" },
                      { id: "json", label: "JSON (.json)" },
                    ] as const
                  ).map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setExportFormat(fmt.id)}
                      className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition cursor-pointer ${
                        exportFormat === fmt.id
                          ? "bg-indigo-600/25 border-indigo-400 text-indigo-100"
                          : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {fmt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Message Scope
                </label>
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 cursor-pointer">
                    <input
                      type="radio"
                      name="chat-export-scope"
                      checked={exportScope === "all"}
                      onChange={() => setExportScope("all")}
                    />
                    <span className="text-slate-200">
                      All messages in this room ({chatMessages.length})
                    </span>
                  </label>
                  <label className="flex items-center gap-2 rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 cursor-pointer">
                    <input
                      type="radio"
                      name="chat-export-scope"
                      checked={exportScope === "pinned"}
                      onChange={() => setExportScope("pinned")}
                    />
                    <span className="text-slate-200">
                      Pinned &amp; MarhNote-linked messages only ({pinnedMessageCount})
                    </span>
                  </label>
                  {selectedRangeIds.length > 0 && (
                    <label className="flex items-center gap-2 rounded-lg bg-amber-500/10 border border-amber-500/40 px-3 py-2 cursor-pointer">
                      <input
                        type="radio"
                        name="chat-export-scope"
                        checked={exportScope === "range"}
                        onChange={() => setExportScope("range")}
                      />
                      <span className="text-amber-200">
                        Selected conversation flow ({selectedRangeIds.length})
                      </span>
                    </label>
                  )}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-800 bg-slate-900 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="rounded-md bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleExecuteExport()}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save File...</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Phase 3: Retention Policy & Cleanup Modal */}
      {retentionModalOpen && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setRetentionModalOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-bold text-slate-100">
                  Chat Retention &amp; Cleanup
                </span>
              </div>
              <button
                type="button"
                onClick={() => setRetentionModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Clean up old unprotected chat messages for{" "}
                <strong className="text-slate-200">
                  {activeAccount?.email || "all accounts"}
                </strong>
                . Messages marked with <strong className="text-amber-300">Pin (📌)</strong>{" "}
                or linked to <strong className="text-emerald-300">MarhNote</strong> are
                permanently protected and never deleted.
              </p>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Retention Window
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { days: 0, label: "Keep All" },
                    { days: 30, label: "30 Days" },
                    { days: 90, label: "90 Days" },
                    { days: 180, label: "180 Days" },
                  ].map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => handleChangeRetentionDays(opt.days)}
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                        retentionDays === opt.days
                          ? "bg-amber-500/20 border-amber-400 text-amber-200"
                          : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {retentionDays > 0 && (
                <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 space-y-2">
                  {retentionLoading ? (
                    <div className="flex items-center gap-2 text-slate-400 text-[11px]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Scanning chat.db...</span>
                    </div>
                  ) : retentionPreview ? (
                    <>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">
                          Older than {retentionDays} days (eligible to delete):
                        </span>
                        <span className="font-mono font-bold text-rose-300">
                          {retentionPreview.eligibleCount}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">
                          Protected by Pin (📌):
                        </span>
                        <span className="font-mono font-semibold text-amber-300">
                          {retentionPreview.protectedPinnedCount}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">
                          Protected by MarhNote Intake:
                        </span>
                        <span className="font-mono font-semibold text-emerald-300">
                          {retentionPreview.protectedIntakeCount}
                        </span>
                      </div>
                    </>
                  ) : null}
                </div>
              )}

              {retentionDays > 0 && (
                <label className="flex items-start gap-2 rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={retentionAlsoCleanServer}
                    onChange={(e) => setRetentionAlsoCleanServer(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="text-[11px] text-slate-300 leading-relaxed">
                    Also remove pruned messages from IMAP{" "}
                    <code className="text-emerald-300">MarhHub-Chats</code> server
                    folder
                  </span>
                </label>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-800 bg-slate-900 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRetentionModalOpen(false)}
                className="rounded-md bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Close
              </button>
              {retentionDays > 0 && (
                <button
                  type="button"
                  disabled={
                    retentionRunning ||
                    !retentionPreview ||
                    retentionPreview.eligibleCount === 0
                  }
                  onClick={() => void handleRunRetentionCleanup()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  {retentionRunning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {retentionRunning
                      ? "Cleaning..."
                      : `Run Cleanup (${retentionPreview?.eligibleCount ?? 0})`}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
