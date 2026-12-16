import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Award,
  Bell,
  Book,
  Bookmark,
  BookmarkCheck,
  Brain,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Cloud,
  Code2,
  Copy,
  Cpu,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FileDown,
  FilePlus2,
  FileText,
  Flag,
  Flame,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Forward,
  GitBranch,
  Globe,
  GraduationCap,
  Heart,
  Home,
  Maximize2,
  Minimize2,
  Inbox,
  Link2,
  Lock,
  Mail,
  MailOpen,
  Music,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Pencil,
  Plane,
  Play,
  Plus,
  RefreshCw,
  Reply,
  ReplyAll,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Star,
  StickyNote,
  Tag,
  Trash2,
  Truck,
  UserPlus,
  Users,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { useHubStore } from "../core/useHubStore";
import {
  getTagStyle,
  loadEmailPreferences,
  type EmailPreferences,
} from "../core/emailPreferences";
import { getPlatformAdapter } from "../adapters";
import { ProviderBadge } from "./ProviderBadge";
import { TagShapeGlyph } from "./TagShapeGlyph";
import {
  AdvancedSearchPanel,
  countActiveAdvancedFilters,
  createDefaultAdvancedSearch,
  getActiveFilterChips,
  serializeSearchQuery,
  type AdvancedSearchState,
} from "./AdvancedSearchPanel";
import { EmailBodyViewer, type EmailBodyViewerHandle } from "./EmailBodyViewer";
import { EmailPostItOverlay } from "./EmailPostItOverlay";
import {
  buildMarkdownExportFilename,
  formatMessageToMarkdown,
} from "../core/mailMarkdownExport";
import { ExtractContactsModal } from "./ExtractContactsModal";
import { MailComposeModal, type ComposeMode } from "./MailComposeModal";
import { MailRulesModal } from "./MailRulesModal";
import { MailThreadFlowModal } from "./MailThreadFlowModal";
import { SmartTriageCalibrationModal } from "./SmartTriageCalibrationModal";
import {
  executeMailRules,
  loadMailRuleConfig,
  ruleHasAction,
} from "../core/mailRules";
import {
  classifyEmailSmartTriage,
  loadSmartTriageCustomKeywords,
  loadSmartTriageModel,
  loadSmartTriageOverrides,
  loadSmartTriageReviewed,
  recordSmartTriageReviews,
  setSenderTriageOverride,
  trainSmartTriageModel,
  type SmartTriageBucket,
  type SmartTriageCustomKeywords,
  type SmartTriageFilter,
  type SmartTriageModel,
  type SmartTriageOverrides,
  type SmartTriageResult,
  type SmartTriageReviewedMap,
} from "../core/smartTriage";
import type {
  EmailMemoRecord,
  IntakeResult,
  MailFolder,
  ProviderType,
  TriageFolder,
  UnifiedMessage,
} from "../core/models";
import {
  detectEmailLanguage,
  resolveAreaFontZoom,
  resolveEmailFontStack,
  useAppGeneralPreferences,
} from "../core/generalPreferences";

const FOLDER_ICON_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "folder", label: "Folder" },
  { id: "star", label: "Star" },
  { id: "briefcase", label: "Work" },
  { id: "building", label: "Company" },
  { id: "tag", label: "Tag" },
  { id: "bookmark", label: "Bookmark" },
  { id: "flag", label: "Flag" },
  { id: "archive", label: "Archive" },
  { id: "file-text", label: "Docs" },
  { id: "users", label: "Team" },
  { id: "globe", label: "Global" },
  { id: "shield", label: "Security" },
  { id: "code", label: "Dev / Code" },
  { id: "cpu", label: "Hardware / Tech" },
  { id: "database", label: "Database" },
  { id: "mail", label: "Mail" },
  { id: "heart", label: "Personal" },
  { id: "bell", label: "Alerts" },
  { id: "calendar", label: "Schedule" },
  { id: "clock", label: "Pending" },
  { id: "credit-card", label: "Finance" },
  { id: "shopping-bag", label: "Shopping" },
  { id: "truck", label: "Delivery" },
  { id: "plane", label: "Travel" },
  { id: "home", label: "Home" },
  { id: "graduation-cap", label: "Study" },
  { id: "book", label: "Reading" },
  { id: "music", label: "Media" },
  { id: "camera", label: "Photos" },
  { id: "wrench", label: "Tools / Ops" },
  { id: "zap", label: "Priority" },
  { id: "flame", label: "Hot / Urgent" },
  { id: "award", label: "VIP" },
  { id: "lock", label: "Private" },
  { id: "cloud", label: "Cloud" },
  { id: "alert", label: "Warning" },
];

function renderFolderIcon(iconId: string | null | undefined, className = "w-3.5 h-3.5 shrink-0") {
  switch (iconId) {
    case "star":
      return <Star className={className} />;
    case "briefcase":
      return <Briefcase className={className} />;
    case "building":
      return <Building2 className={className} />;
    case "tag":
      return <Tag className={className} />;
    case "bookmark":
      return <Bookmark className={className} />;
    case "flag":
      return <Flag className={className} />;
    case "archive":
      return <Archive className={className} />;
    case "file-text":
      return <FileText className={className} />;
    case "users":
      return <Users className={className} />;
    case "globe":
      return <Globe className={className} />;
    case "shield":
      return <Shield className={className} />;
    case "code":
      return <Code2 className={className} />;
    case "cpu":
      return <Cpu className={className} />;
    case "database":
      return <Database className={className} />;
    case "mail":
      return <Mail className={className} />;
    case "heart":
      return <Heart className={className} />;
    case "bell":
      return <Bell className={className} />;
    case "calendar":
      return <Calendar className={className} />;
    case "clock":
      return <Clock className={className} />;
    case "credit-card":
      return <CreditCard className={className} />;
    case "shopping-bag":
      return <ShoppingBag className={className} />;
    case "truck":
      return <Truck className={className} />;
    case "plane":
      return <Plane className={className} />;
    case "home":
      return <Home className={className} />;
    case "graduation-cap":
      return <GraduationCap className={className} />;
    case "book":
      return <Book className={className} />;
    case "music":
      return <Music className={className} />;
    case "camera":
      return <Camera className={className} />;
    case "wrench":
      return <Wrench className={className} />;
    case "zap":
      return <Zap className={className} />;
    case "flame":
      return <Flame className={className} />;
    case "award":
      return <Award className={className} />;
    case "lock":
      return <Lock className={className} />;
    case "cloud":
      return <Cloud className={className} />;
    case "alert":
      return <AlertTriangle className={className} />;
    default:
      return <Folder className={className} />;
  }
}

type ContextMenuState =
  | { kind: "folder"; x: number; y: number; folder: MailFolder; canMoveUp: boolean; canMoveDown: boolean }
  | { kind: "mail-item"; x: number; y: number; message: UnifiedMessage; targetIds: string[] }
  | {
    kind: "mail-view";
    x: number;
    y: number;
    message: UnifiedMessage;
    linkUrl?: string | null;
    selectedText?: string | null;
  };

const CHANNEL_FILTERS: Array<{ id: string; label: string }> = [
  { id: "all", label: "All" },
  { id: "outlook-local", label: "Outlook" },
  { id: "ms-graph", label: "MS" },
  { id: "google", label: "Gmail" },
  { id: "naver-personal", label: "Naver" },
  { id: "yandex", label: "Yandex" },
  { id: "daum", label: "Daum" },
  { id: "custom-mail", label: "Other" },
];

function buildCleanPreview(snippet: string, bodyText: string): string {
  const clean = (s: string) =>
    s
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const cSnip = clean(snippet || "");
  if (cSnip.length >= 45) return cSnip;
  const cBody = clean(bodyText || "");
  return cBody.length > cSnip.length ? cBody.slice(0, 180) : cSnip || "(No preview text)";
}

export const InboxIntakeView: React.FC<{ isActive?: boolean }> = ({
  isActive = true,
}) => {
  const generalPrefs = useAppGeneralPreferences();
  const emailFolderZoom = resolveAreaFontZoom(generalPrefs, "emailFolder");
  const emailListZoom = resolveAreaFontZoom(generalPrefs, "emailList");
  const {
    messages,
    selectedMessageId,
    selectedMessageDetail,
    loadingMessageId,
    listLoading,
    setSelectedMessageId,
    prefetchMessages,
    setCheckedMessageCount,
    folderFilter,
    folderCounts,
    mailFolders,
    setFolderFilter,
    createMailFolder,
    renameMailFolder,
    updateMailFolderIcon,
    reorderMailFolder,
    moveMailFolder,
    deleteMailFolder,
    autoOrganizeInbox,
    resetAutoOrganized,
    refreshMailWorkspace,
    setMessagesRead,
    setMessagesStarred,
    setMessageTags,
    moveMessagesToFolder,
    permanentlyDeleteMessages,
    emptyTrash,
    providerFilter,
    setProviderFilter,
    searchQuery,
    setSearchQuery,
    projectSpaces,
    selectedProjectSpaceId,
    setSelectedProjectSpaceId,
    setProjectModalOpen,
    accounts,
    runIntakeWorkflow,
    createLocalFileDropMessage,
    busy,
    showToast,
  } = useHubStore();

  const adapter = getPlatformAdapter();
  const messageByIdMap = useMemo(() => {
    const map = new Map<string, UnifiedMessage>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const selectedMessage = useMemo(() => {
    if (!selectedMessageId) return null;
    if (selectedMessageDetail && selectedMessageDetail.id === selectedMessageId) {
      return selectedMessageDetail;
    }
    return messageByIdMap.get(selectedMessageId) || null;
  }, [messageByIdMap, selectedMessageId, selectedMessageDetail]);

  const selectedMessageRef = useRef<UnifiedMessage | null>(selectedMessage);
  selectedMessageRef.current = selectedMessage;

  const emailFontByLang = useMemo(
    () => ({
      latin: resolveEmailFontStack(generalPrefs, "latin"),
      ko: resolveEmailFontStack(generalPrefs, "ko"),
      ja: resolveEmailFontStack(generalPrefs, "ja"),
      zh: resolveEmailFontStack(generalPrefs, "zh"),
    }),
    [generalPrefs]
  );

  const selectedMessageFontStack = useMemo(() => {
    if (!selectedMessage) return undefined;
    const bodySample =
      selectedMessage.bodyText && selectedMessage.bodyText.trim().length > 0
        ? selectedMessage.bodyText
        : (selectedMessage.bodyHtml || "").replace(/<[^>]+>/g, " ");
    const sample = `${selectedMessage.subject || ""} ${selectedMessage.senderName || ""} ${bodySample}`.trim();
    const lang = detectEmailLanguage(sample);
    return resolveEmailFontStack(generalPrefs, lang);
  }, [selectedMessage, generalPrefs]);

  const handleFocusViewer = useCallback(() => {
    setFocusedPane("viewer");
  }, []);

  const handleTabFromIframe = useCallback((reverse: boolean) => {
    setFocusedPane(reverse ? "messages" : "folders");
  }, []);

  const handleViewerContextMenu = useCallback(
    ({ x, y, linkUrl, selectedText }: { x: number; y: number; linkUrl?: string | null; selectedText?: string | null }) => {
      const cur = selectedMessageRef.current;
      if (!cur) return;
      setFocusedPane("viewer");
      setContextMenu({
        kind: "mail-view",
        x,
        y,
        message: cur,
        linkUrl,
        selectedText,
      });
    },
    []
  );

  const selectedSpace = useMemo(
    () =>
      projectSpaces.find((s) => s.id === selectedProjectSpaceId) ||
      projectSpaces[0] ||
      null,
    [projectSpaces, selectedProjectSpaceId]
  );

  const [checkedMsgIds, setCheckedMsgIds] = useState<string[]>([]);
  const checkedMsgIdSet = useMemo(() => new Set(checkedMsgIds), [checkedMsgIds]);
  const [searchDraft, setSearchDraft] = useState(searchQuery);
  const [showOnlySelected, setShowOnlySelected] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "unread" | "starred">("all");
  // Keep the currently opened message pinned in Unread/Important filtered list until another message is selected
  const [pinnedFilterMsgId, setPinnedFilterMsgId] = useState<string | null>(null);
  const [emailPrefs, setEmailPrefs] = useState<EmailPreferences>(() => loadEmailPreferences());

  useEffect(() => {
    const onPrefsUpdated = () => setEmailPrefs(loadEmailPreferences());
    window.addEventListener("marhhub:prefs-updated", onPrefsUpdated);
    return () => window.removeEventListener("marhhub:prefs-updated", onPrefsUpdated);
  }, []);

  const [isDefaultFoldersCollapsed, setIsDefaultFoldersCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("marhhub_default_folders_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const toggleDefaultFolders = () => {
    setIsDefaultFoldersCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("marhhub_default_folders_collapsed", next ? "1" : "0");
      } catch { }
      return next;
    });
  };

  const formatFolderBadge = (total: number, unread: number): string => {
    if (emailPrefs.folderBadgeMode === "unread") return String(unread);
    if (emailPrefs.folderBadgeMode === "unread_total") return `${unread}/${total}`;
    return String(total);
  };

  const toggleMessageTag = (msg: UnifiedMessage, tag: string) => {
    const current = msg.tags || [];
    const exists = current.some((t) => t.toLowerCase() === tag.toLowerCase());
    const next = exists
      ? current.filter((t) => t.toLowerCase() !== tag.toLowerCase())
      : [...current, tag];
    setMessageTags(msg.id, next);
  };
  const [focusedPane, setFocusedPane] = useState<"folders" | "messages" | "viewer">("messages");
  const focusPane = (pane: "folders" | "messages" | "viewer", e?: React.MouseEvent) => {
    setFocusedPane(pane);
    const target = (e?.target as HTMLElement | null) || null;
    const isTextControl =
      target &&
      ((target.tagName === "INPUT" &&
        !["checkbox", "radio", "button", "submit"].includes(
          ((target as HTMLInputElement).type || "").toLowerCase()
        )) ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable);
    if (!isTextControl) {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body && typeof active.blur === "function") {
        active.blur();
      }
      window.focus();
    }
  };
  const [pendingDeleteFolder, setPendingDeleteFolder] = useState<MailFolder | null>(null);
  const [deleteFolderMoveTo, setDeleteFolderMoveTo] = useState<"trash" | "archive" | "inbox">(
    "trash"
  );
  const [mailDrag, setMailDrag] = useState<{
    ids: string[];
    label: string;
    x: number;
    y: number;
    overFolderId: string | null;
  } | null>(null);
  const mailDragPendingRef = useRef<{
    ids: string[];
    label: string;
    startX: number;
    startY: number;
    fromChecked: boolean;
    active: boolean;
    overFolderId: string | null;
  } | null>(null);
  const justFinishedMailDragRef = useRef(false);
  const copiedDraftIdsRef = useRef<string[]>([]);

  const duplicateDraftIds = async (draftIds: string[]) => {
    if (draftIds.length === 0) return;
    const loadedDrafts = await Promise.all(
      draftIds.map((id) => adapter.getMessageById(id).catch(() => null))
    );
    const createdMsgs: UnifiedMessage[] = [];
    for (const full of loadedDrafts) {
      if (!full) continue;
      try {
        const rawTo = (full.senderName || "").replace(/^To:\s*/i, "").trim();
        const toList =
          rawTo && rawTo !== "(No Recipient)"
            ? rawTo
                .split(/[;,]/)
                .map((s) => s.trim())
                .filter(Boolean)
            : [];
        const rawCc = (full.senderOrg || "").startsWith("Cc:")
          ? full.senderOrg.replace(/^Cc:\s*/i, "").trim()
          : "";
        const ccList = rawCc
          ? rawCc
              .split(/[;,]/)
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
        const matchedAcc =
          accounts.find((a) => a.id === full.accountId) || accounts[0];
        const baseSubj =
          !full.subject || full.subject === "(No Subject)" ? "" : full.subject;
        const newId = await adapter.saveDraft({
          draftId: null,
          accountId: full.accountId || matchedAcc?.id || "local-draft",
          fromEmail: matchedAcc?.email || full.senderAddress || "",
          to: toList,
          cc: ccList,
          subject: baseSubj,
          bodyText: full.bodyText || "",
          bodyHtml:
            full.bodyHtml && full.bodyHtml.trim().length > 0
              ? full.bodyHtml
              : null,
        });
        if (newId) {
          createdMsgs.push({
            ...full,
            id: newId,
            externalId: newId,
            receivedAt: new Date().toISOString(),
            triageFolder: "draft",
          });
        }
      } catch {
        // continue duplicating remaining drafts
      }
    }
    if (createdMsgs.length > 0) {
      const latest = createdMsgs[createdMsgs.length - 1];
      const existingState = useHubStore.getState();
      const createdIds = new Set(createdMsgs.map((m) => m.id));
      const nextMessages =
        existingState.folderFilter === "draft"
          ? [
              ...createdMsgs.slice().reverse(),
              ...existingState.messages.filter((m) => !createdIds.has(m.id)),
            ]
          : existingState.messages;
      useHubStore.setState({
        messages: nextMessages,
        selectedMessageId: latest.id,
        selectedMessageDetail: latest,
        folderCounts: {
          ...existingState.folderCounts,
          draft: existingState.folderCounts.draft + createdMsgs.length,
        },
        mailFolders: existingState.mailFolders.map((f) =>
          f.id === "draft" ? { ...f, count: f.count + createdMsgs.length } : f
        ),
      });
      showToast(
        createdMsgs.length === 1
          ? "Duplicated draft in Draft folder."
          : `Duplicated ${createdMsgs.length} drafts in Draft folder.`
      );
    }
  };

  useEffect(() => {
    if (pendingDeleteFolder) {
      setDeleteFolderMoveTo("trash");
    }
  }, [pendingDeleteFolder]);
  const [exportResultModal, setExportResultModal] = useState<{
    format: "PDF" | "EML" | "FILE";
    fileName: string;
    folderPath: string;
    fullPath: string;
  } | null>(null);
  const selectionAnchorIdRef = useRef<string | null>(null);
  const lastSelectedListIndexRef = useRef<number>(-1);
  const folderListRef = useRef<HTMLDivElement>(null);
  const mailListRef = useRef<HTMLDivElement>(null);
  const bodyViewerRef = useRef<EmailBodyViewerHandle>(null);

  // Smooth progress indicator for large folders (only appears if load exceeds 90ms to avoid flicker)
  const [listLoadDisplay, setListLoadDisplay] = useState<{
    percent: number;
    elapsedSec: string;
  } | null>(null);

  useEffect(() => {
    if (!listLoading) {
      setListLoadDisplay(null);
      return;
    }
    const expectedMs = Math.max(400, Math.min(4000, Math.round(listLoading.expectedCount * 0.25)));
    let tickTimer: number | null = null;
    const showTimer = window.setTimeout(() => {
      const update = () => {
        const elapsed = Date.now() - listLoading.startedAt;
        // Asymptotic easing up to 94% until actual completion snaps to 100%
        const pct = Math.min(94, Math.max(12, Math.round((1 - Math.exp(-elapsed / expectedMs)) * 95)));
        setListLoadDisplay({
          percent: pct,
          elapsedSec: (elapsed / 1000).toFixed(1),
        });
      };
      update();
      tickTimer = window.setInterval(update, 80);
    }, 90);

    return () => {
      window.clearTimeout(showTimer);
      if (tickTimer !== null) window.clearInterval(tickTimer);
    };
  }, [listLoading]);

  // Virtualized Mail List viewport metrics (handles 10,000+ emails at 60fps)
  const MAIL_ROW_HEIGHT = 82;
  const MAIL_OVERSCAN = 8;
  const [listScrollTop, setListScrollTop] = useState(0);
  const [listViewportHeight, setListViewportHeight] = useState(640);

  useEffect(() => {
    const el = mailListRef.current;
    if (!el) return;
    setListViewportHeight(el.clientHeight || 640);
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.height > 0) {
          setListViewportHeight(entry.contentRect.height);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Outlook-style Advanced Search state
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);
  const [advancedSearch, setAdvancedSearch] = useState<AdvancedSearchState>(() =>
    createDefaultAdvancedSearch()
  );
  const activeAdvFilterCount = useMemo(
    () => countActiveAdvancedFilters(advancedSearch),
    [advancedSearch]
  );
  const searchFolderOptions = useMemo(() => {
    const sys = [
      { id: "inbox", label: "Inbox", isSystem: true },
      { id: "draft", label: "Draft", isSystem: true },
      { id: "sent", label: "Sent", isSystem: true },
      { id: "archive", label: "Archive", isSystem: true },
      { id: "saved", label: "Saved", isSystem: true },
      { id: "spam", label: "Spam", isSystem: true },
      { id: "trash", label: "Trash", isSystem: true },
    ];
    const custom = mailFolders
      .filter((f) => !f.isSystem)
      .map((f) => ({
        id: f.id,
        label: f.name,
        isSystem: false,
      }));
    return [...sys, ...custom];
  }, [mailFolders]);

  const searchFolderLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of searchFolderOptions) {
      map.set(opt.id, opt.label);
    }
    return map;
  }, [searchFolderOptions]);

  const activeAdvChips = useMemo(
    () => getActiveFilterChips(advancedSearch, searchFolderLabelMap),
    [advancedSearch, searchFolderLabelMap]
  );

  // Explicit search execution on Search button click or Enter key
  const handleRunSearch = (overrideAdv?: AdvancedSearchState) => {
    sameEmailFilterRef.current = null;
    lastAltSRef.current = null;
    const advToUse = overrideAdv ?? advancedSearch;
    setSearchQuery(serializeSearchQuery(searchDraft, advToUse));
  };

  const handleClearSearch = () => {
    sameEmailFilterRef.current = null;
    lastAltSRef.current = null;
    setSearchDraft("");
    const fresh = createDefaultAdvancedSearch();
    setAdvancedSearch(fresh);
    setSearchQuery("");
  };

  const handleResetAdvancedSearch = () => {
    sameEmailFilterRef.current = null;
    lastAltSRef.current = null;
    const fresh = createDefaultAdvancedSearch();
    setAdvancedSearch(fresh);
    setSearchQuery(searchDraft.trim());
  };

  const lastAltSRef = useRef<{ time: number; message: UnifiedMessage } | null>(
    null
  );
  const sameEmailFilterRef = useRef<{
    email: string;
    scope: "current" | "all";
  } | null>(null);

  useEffect(() => {
    if (!searchQuery) {
      sameEmailFilterRef.current = null;
      setAdvancedSearch((prev) =>
        prev.scope === "all" ? createDefaultAdvancedSearch() : prev
      );
    }
  }, [searchQuery]);

  const handleFilterBySameEmail = (
    msg: UnifiedMessage,
    scope: "current" | "all"
  ) => {
    const email = (msg.senderAddress || "").trim();
    if (!email) {
      showToast("No sender email address available to filter.");
      return;
    }
    const nextAdv: AdvancedSearchState = {
      ...createDefaultAdvancedSearch(),
      scope,
      rules: [
        {
          id: `rule-same-email-${Date.now()}`,
          field: "from",
          operator: "contains",
          value: email,
        },
      ],
    };
    sameEmailFilterRef.current = { email, scope };
    setSearchDraft("");
    setStatusFilter("all");
    setShowOnlySelected(false);
    setShowAdvancedSearch(false);
    setAdvancedSearch(nextAdv);
    setSearchQuery(serializeSearchQuery("", nextAdv));
    showToast(
      scope === "all"
        ? `Filtering all folders by "${email}"`
        : `Filtering current folder by "${email}"`
    );
  };

  const handleSaveSenderToContacts = async (msg: UnifiedMessage) => {
    const email = (msg.senderAddress || "").trim();
    if (!email || !email.includes("@")) {
      showToast("No valid sender email address to save.");
      return;
    }
    const domain = email.split("@")[1]?.toLowerCase() || "";
    try {
      const saved = await adapter.upsertContact({
        id: "",
        name: (msg.senderName || "").trim() || email.split("@")[0] || email,
        email,
        domain,
        company: (msg.senderOrg || "").trim(),
        department: "",
        jobTitle: "",
        phone: "",
        mobile: "",
        address: "",
        website: "",
        groupName: "",
        tags: [],
        notes: "",
        isFavorite: false,
        sourceMessageId: msg.id,
        emailCount: 1,
        lastContactedAt: msg.receivedAt,
        updatedAt: new Date().toISOString(),
      });
      showToast(`Saved "${saved.name}" (${saved.domain}) to People & Contacts.`);
    } catch (err: unknown) {
      showToast(
        `Failed to save contact: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const scrollMailIndexIntoView = (index: number) => {
    const el = mailListRef.current;
    if (!el || index < 0) return;
    const itemTop = index * MAIL_ROW_HEIGHT;
    const itemBottom = itemTop + MAIL_ROW_HEIGHT;
    if (itemTop < el.scrollTop) {
      el.scrollTop = itemTop;
    } else if (itemBottom > el.scrollTop + el.clientHeight) {
      el.scrollTop = Math.max(0, itemBottom - el.clientHeight);
    }
  };
  const [dateSortOrder, setDateSortOrder] = useState<"desc" | "asc">("desc");
  const [showHeaderDetails, setShowHeaderDetails] = useState(false);
  const [viewerOpenMenuOpen, setViewerOpenMenuOpen] = useState(false);
  const [extractContactsTargetMsgs, setExtractContactsTargetMsgs] = useState<
    UnifiedMessage[] | null
  >(null);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [rulesSeedMessage, setRulesSeedMessage] = useState<UnifiedMessage | null>(null);
  const [runningManualRules, setRunningManualRules] = useState(false);

  // Smart Triage (Mode A: Inbox Smart Tabs + 1-click Sender Learning)
  const [knownContactEmails, setKnownContactEmails] = useState<Set<string>>(
    () => new Set()
  );
  const [triageOverrides, setTriageOverrides] = useState<SmartTriageOverrides>(() =>
    loadSmartTriageOverrides()
  );
  const [triageModel, setTriageModel] = useState<SmartTriageModel>(() =>
    loadSmartTriageModel()
  );
  const [triageReviewed, setTriageReviewed] = useState<SmartTriageReviewedMap>(() =>
    loadSmartTriageReviewed()
  );
  const [triageCustomKeywords, setTriageCustomKeywords] = useState<SmartTriageCustomKeywords>(() =>
    loadSmartTriageCustomKeywords()
  );
  const [triageLabOpen, setTriageLabOpen] = useState(false);
  const [smartTriageFilter, setSmartTriageFilter] = useState<SmartTriageFilter>("all");
  const [selectedTagFilters, setSelectedTagFilters] = useState<string[]>([]);
  const [tagComboOpen, setTagComboOpen] = useState(false);
  const tagComboRef = useRef<HTMLDivElement | null>(null);
  const [accountFilter, setAccountFilter] = useState<string>("all");

  useEffect(() => {
    if (!tagComboOpen) return;
    const onDown = (e: MouseEvent) => {
      if (tagComboRef.current && !tagComboRef.current.contains(e.target as Node)) {
        setTagComboOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTagComboOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [tagComboOpen]);

  // Keep local triage model/overrides/reviewed/keywords live-synced when standalone Triage Lab window updates them
  useEffect(() => {
    const reloadTriageState = () => {
      setTriageModel(loadSmartTriageModel());
      setTriageOverrides(loadSmartTriageOverrides());
      setTriageReviewed(loadSmartTriageReviewed());
      setTriageCustomKeywords(loadSmartTriageCustomKeywords());
    };
    let unlisten: (() => void) | null = null;
    adapter
      .onTriageLabUpdatedEvent(reloadTriageState)
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    window.addEventListener("storage", reloadTriageState);
    return () => {
      unlisten?.();
      window.removeEventListener("storage", reloadTriageState);
    };
  }, [adapter]);

  const handleOpenTriageLab = useCallback(async () => {
    const label =
      folderFilter === "inbox"
        ? "Inbox"
        : mailFolders.find((f) => f.id === folderFilter)?.name || folderFilter;
    if (adapter.env === "tauri-windows") {
      try {
        const opened = await adapter.openTriageLabWindow(folderFilter, label);
        if (opened) return;
      } catch {
        // fallback to inline modal
      }
    }
    setTriageLabOpen((prev) => !prev);
  }, [adapter, folderFilter, mailFolders]);

  useEffect(() => {
    let mounted = true;
    const loadKnown = () => {
      adapter
        .listContacts()
        .then((list) => {
          if (!mounted) return;
          setKnownContactEmails(
            new Set(
              list
                .map((c) => (c.email || "").trim().toLowerCase())
                .filter((e) => e.includes("@"))
            )
          );
        })
        .catch(() => {});
    };
    loadKnown();
    window.addEventListener("marhhub:contacts-updated", loadKnown);
    return () => {
      mounted = false;
      window.removeEventListener("marhhub:contacts-updated", loadKnown);
    };
  }, [adapter]);

  const isSmartTriageFolder =
    folderFilter === "inbox" ||
    !["draft", "sent", "archive", "saved", "spam", "trash"].includes(folderFilter);

  useEffect(() => {
    setSmartTriageFilter("all");
  }, [folderFilter]);

  const handleLearnSenderTriage = useCallback(
    (senderAddress: string, bucket: SmartTriageBucket | null, msg?: UnifiedMessage) => {
      const clean = (senderAddress || "").trim().toLowerCase();
      if (!clean) return;
      const next = setSenderTriageOverride(clean, bucket);
      setTriageOverrides(next);
      if (bucket !== null && msg) {
        const prevBucket = classifyEmailSmartTriage(msg, {
          knownContactEmails,
          overrides: triageOverrides,
          model: triageModel,
        }).bucket;
        setTriageModel((prev) =>
          trainSmartTriageModel([{ msg, bucket }], knownContactEmails, prev)
        );
        setTriageReviewed((prev) =>
          recordSmartTriageReviews(
            [{ msgId: msg.id, bucket, prevBucket, source: "human" }],
            prev
          )
        );
      }
      const label =
        bucket === "reply"
          ? "Reply Needed"
          : bucket === "updates"
            ? "Updates"
            : bucket === "promo"
              ? "Promo / News"
              : bucket === "spam"
                ? "Spam"
                : "Auto (Default)";
      showToast(`Smart Triage learned: ${clean} → ${label}`);
    },
    [showToast, knownContactEmails, triageOverrides, triageModel]
  );

  // Pointer-based Drag & Drop for My Folders (Reorder before/after + Nest inside + Drop to root)
  const [folderDrag, setFolderDrag] = useState<{
    folder: MailFolder;
    x: number;
    y: number;
    overFolderId: string | null;
    overPosition: "before" | "inside" | "after" | "root" | null;
  } | null>(null);
  const folderJustDraggedRef = useRef(false);

  const isDescendantMailFolder = useCallback(
    (ancestorId: string, candidateId: string): boolean => {
      let cur: string | null | undefined = candidateId;
      for (let i = 0; i < 64 && cur; i++) {
        if (cur === ancestorId) return true;
        const node = mailFolders.find((f) => f.id === cur);
        cur = node?.parentId;
      }
      return false;
    },
    [mailFolders]
  );

  const handleMyFolderMouseDown = (
    e: React.MouseEvent<HTMLDivElement>,
    cf: MailFolder
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input")) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    let latestOverId: string | null = null;
    let latestOverPos: "before" | "inside" | "after" | "root" | null = null;

    const onMouseMove = (ev: MouseEvent) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
        dragging = true;
        folderJustDraggedRef.current = true;
        document.body.style.userSelect = "none";
      }

      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const folderEl = el?.closest("[data-my-folder-id]") as HTMLElement | null;
      const rootEl = el?.closest("[data-my-folder-root='true']") as HTMLElement | null;

      let overId: string | null = null;
      let overPos: "before" | "inside" | "after" | "root" | null = null;

      if (folderEl) {
        const fid = folderEl.getAttribute("data-my-folder-id");
        if (fid && fid !== cf.id && !isDescendantMailFolder(cf.id, fid)) {
          const rect = folderEl.getBoundingClientRect();
          const ratio = (ev.clientY - rect.top) / Math.max(1, rect.height);
          overId = fid;
          if (ratio < 0.28) overPos = "before";
          else if (ratio > 0.72) overPos = "after";
          else overPos = "inside";
        }
      } else if (rootEl) {
        overId = null;
        overPos = "root";
      }

      latestOverId = overId;
      latestOverPos = overPos;
      setFolderDrag({
        folder: cf,
        x: ev.clientX,
        y: ev.clientY,
        overFolderId: overId,
        overPosition: overPos,
      });
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      if (dragging) {
        document.body.style.userSelect = "";
        setFolderDrag(null);
        window.setTimeout(() => {
          folderJustDraggedRef.current = false;
        }, 60);

        const overId = latestOverId;
        const overPos = latestOverPos;
        if (overPos === "root") {
          void moveMailFolder(cf.id, null, null);
        } else if (overId && overPos === "inside") {
          setCollapsedFolderIds((prev) => {
            const next = new Set(prev);
            next.delete(overId);
            return next;
          });
          void moveMailFolder(cf.id, overId, null);
        } else if (overId && (overPos === "before" || overPos === "after")) {
          const targetFolder = customFolders.find((f) => f.id === overId);
          if (targetFolder) {
            const customIdSet = new Set(customFolders.map((f) => f.id));
            const targetParentId =
              targetFolder.parentId && customIdSet.has(targetFolder.parentId)
                ? targetFolder.parentId
                : null;
            const siblingsWithoutDragged = customFolders.filter(
              (f) =>
                f.id !== cf.id &&
                (targetParentId === null
                  ? !f.parentId || !customIdSet.has(f.parentId)
                  : f.parentId === targetParentId)
            );
            const targetIdx = siblingsWithoutDragged.findIndex((f) => f.id === overId);
            const insertIdx =
              targetIdx < 0
                ? siblingsWithoutDragged.length
                : overPos === "before"
                  ? targetIdx
                  : targetIdx + 1;
            void moveMailFolder(cf.id, targetParentId, insertIdx);
          }
        }
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const handleOpenMailRules = useCallback(
    async (seedMsg: UnifiedMessage | null = null) => {
      if (adapter.env === "tauri-windows") {
        try {
          const opened = await adapter.openMailRulesWindow(
            folderFilter,
            seedMsg?.id ?? null
          );
          if (opened) return;
        } catch {
          // fallback to inline modal
        }
      }
      setRulesSeedMessage(seedMsg);
      setRulesModalOpen(true);
    },
    [adapter, folderFilter]
  );

  const handleQuickRunRulesOnInbox = async () => {
    if (runningManualRules) return;
    const cfg = loadMailRuleConfig();
    const active = cfg.rules.filter((r) => r.enabled && ruleHasAction(r));
    if (active.length === 0) {
      void handleOpenMailRules(null);
      return;
    }
    setRunningManualRules(true);
    try {
      const inboxMsgs = await adapter.listMessages("inbox");
      const summary = await executeMailRules(cfg.rules, inboxMsgs, adapter);
      await refreshMailWorkspace();
      showToast(
        summary.matchedCount > 0
          ? `Applied ${active.length} rule(s): matched ${summary.matchedCount} mail(s), moved ${summary.movedCount}.`
          : `Applied ${active.length} rule(s): 0 matching emails in Inbox.`
      );
    } catch (err: unknown) {
      showToast(
        `Rules execution failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setRunningManualRules(false);
    }
  };

  const openExtractContactsDialog = (
    targetIds: string[],
    fallbackMsg?: UnifiedMessage
  ) => {
    const idSet = new Set(targetIds);
    const matched = messages.filter((m) => idSet.has(m.id));
    const list =
      matched.length > 0 ? matched : fallbackMsg ? [fallbackMsg] : [];
    if (list.length === 0) {
      showToast("Please select one or more emails first.");
      return;
    }
    setExtractContactsTargetMsgs(list);
  };
  const viewerOpenMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!viewerOpenMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (
        viewerOpenMenuRef.current &&
        !viewerOpenMenuRef.current.contains(e.target as Node)
      ) {
        setViewerOpenMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [viewerOpenMenuOpen]);
  const [checkedAttIds, setCheckedAttIds] = useState<string[]>([]);
  const [reviewMemo, setReviewMemo] = useState("");
  const [lastResult, setLastResult] = useState<IntakeResult | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importPath, setImportPath] = useState("");
  const [importProvider, setImportProvider] = useState<ProviderType>("naver-personal");
  const [importOrg, setImportOrg] = useState("Partner Co.");
  const [importSubject, setImportSubject] = useState("Updated Deliverable Attachment");

  // Custom Folder CRUD & Hierarchy Tree UI state
  const [addingUnderParentId, setAddingUnderParentId] = useState<string | null | undefined>(
    undefined
  );
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderIcon, setNewFolderIcon] = useState("folder");
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<Set<string>>(new Set());

  // Custom Context Menu & Compose Modal state
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [threadFlowSeedMessage, setThreadFlowSeedMessage] =
    useState<UnifiedMessage | null>(null);

  // Email Post-it Memos state (auto-timestamped draggable Post-it notes in Mail Viewer)
  const [selectedMessageMemos, setSelectedMessageMemos] = useState<EmailMemoRecord[]>([]);
  const [postItsVisible, setPostItsVisible] = useState(true);
  const [postItCreateTrigger, setPostItCreateTrigger] = useState(0);

  const loadSelectedMessageMemos = useCallback(
    async (msgId?: string | null) => {
      if (!msgId) {
        setSelectedMessageMemos([]);
        return;
      }
      try {
        const list = await adapter.listEmailMemos(msgId);
        setSelectedMessageMemos(list);
      } catch {
        setSelectedMessageMemos([]);
      }
    },
    [adapter]
  );

  useEffect(() => {
    void loadSelectedMessageMemos(selectedMessage?.id);
  }, [selectedMessage?.id, loadSelectedMessageMemos]);

  useEffect(() => {
    const onChanged = () => {
      void loadSelectedMessageMemos(selectedMessageRef.current?.id);
    };
    window.addEventListener("marhhub:email-memos-changed", onChanged);
    return () => window.removeEventListener("marhhub:email-memos-changed", onChanged);
  }, [loadSelectedMessageMemos]);

  const handleSpawnPostItMemo = useCallback((switchMsgId?: string) => {
    setPostItsVisible(true);
    if (switchMsgId && switchMsgId !== selectedMessageRef.current?.id) {
      setSelectedMessageId(switchMsgId);
      window.setTimeout(() => setPostItCreateTrigger((c) => c + 1), 50);
    } else {
      setPostItCreateTrigger((c) => c + 1);
    }
  }, []);

  const openThreadFlow = useCallback(
    async (msg: UnifiedMessage) => {
      setContextMenu(null);
      if (adapter.env === "tauri-windows") {
        try {
          const opened = await adapter.openThreadFlowWindow(msg.id, msg.subject);
          if (opened) return;
        } catch (err) {
          showToast(
            `Failed to open Thread Flow window: ${
              err instanceof Error ? err.message : String(err)
            }`
          );
        }
      }
      setThreadFlowSeedMessage(msg);
    },
    [adapter, showToast]
  );

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    adapter
      .onThreadFlowSelectMessageEvent(({ messageId, folderId }) => {
        const targetFolder = folderId || "inbox";
        if (targetFolder !== folderFilter) {
          void setFolderFilter(targetFolder);
        }
        setSelectedMessageId(messageId);
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, [adapter, folderFilter, setFolderFilter, setSelectedMessageId]);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const exportSubmenuRef = useRef<HTMLDivElement>(null);
  const [exportSubmenu, setExportSubmenu] = useState<{
    left: number;
    top: number;
    targetIds: string[];
    fallbackMessage: UnifiedMessage;
  } | null>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!contextMenu) {
      setExportSubmenu(null);
      return;
    }
    setExportSubmenu(null);
    const el = contextMenuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    setMenuPos({
      left: Math.max(8, Math.min(contextMenu.x, maxLeft)),
      top: Math.max(8, Math.min(contextMenu.y, maxTop)),
    });
  }, [contextMenu]);

  const handleOpenExportSubmenu = useCallback(
    (
      triggerEl: HTMLElement,
      targetIds: string[],
      fallbackMessage: UnifiedMessage
    ) => {
      const rect = triggerEl.getBoundingClientRect();
      const subWidth = 176;
      const subHeight = 92;
      const fitsRight = rect.right + 4 + subWidth <= window.innerWidth - 8;
      const left = fitsRight
        ? rect.right + 4
        : Math.max(8, rect.left - subWidth - 4);
      const top = Math.max(
        8,
        Math.min(rect.top - 4, window.innerHeight - subHeight - 8)
      );
      setExportSubmenu({ left, top, targetIds, fallbackMessage });
    },
    []
  );

  const resolveFullMessage = useCallback(
    async (id: string, fallback?: UnifiedMessage): Promise<UnifiedMessage | null> => {
      const cached =
        (selectedMessageDetail?.id === id ? selectedMessageDetail : null) ||
        messageByIdMap.get(id) ||
        (fallback?.id === id ? fallback : null);
      if (
        cached &&
        ((cached.bodyHtml && cached.bodyHtml.trim()) ||
          (cached.bodyText && cached.bodyText.trim()))
      ) {
        return cached;
      }
      try {
        const full = await adapter.getMessageById(id);
        return full || cached || null;
      } catch {
        return cached || null;
      }
    },
    [adapter, messageByIdMap, selectedMessageDetail]
  );

  const handleExportMessages = useCallback(
    async (
      targetIds: string[],
      format: "eml" | "pdf",
      fallbackMessage?: UnifiedMessage
    ) => {
      setContextMenu(null);
      setExportSubmenu(null);

      const uniqueIds = Array.from(new Set(targetIds));
      const resolvedMessages: UnifiedMessage[] = [];

      try {
        if (uniqueIds.length <= 1) {
          const id = uniqueIds[0] || fallbackMessage?.id;
          if (!id) return;
          if (format === "pdf") showToast("Generating PDF...");
          const fullMsg = await resolveFullMessage(id, fallbackMessage);
          if (!fullMsg) {
            showToast("Failed to load message for export.");
            return;
          }
          const savedPath =
            format === "pdf"
              ? await adapter.exportMessagePdf(fullMsg)
              : await adapter.exportMessageEml(fullMsg);
          if (savedPath) {
            const parts = savedPath.split(/[\\/]/);
            const fileName = parts.pop() || savedPath;
            const folderPath = parts.join("\\") || savedPath;
            setExportResultModal({
              format: format === "pdf" ? "PDF" : "EML",
              fileName,
              folderPath,
              fullPath: savedPath,
            });
          }
          return;
        }

        showToast(`Preparing ${uniqueIds.length} emails for ${format.toUpperCase()} export...`);
        for (const id of uniqueIds) {
          const fullMsg = await resolveFullMessage(id, fallbackMessage);
          if (fullMsg) resolvedMessages.push(fullMsg);
        }
        if (resolvedMessages.length === 0) {
          showToast("No messages could be loaded for export.");
          return;
        }

        showToast(`Exporting ${resolvedMessages.length} emails to ${format.toUpperCase()}...`);
        const batchRes = await adapter.exportMessagesBatch(resolvedMessages, format);
        if (!batchRes) return;

        if (batchRes.savedCount > 0) {
          const summaryName =
            batchRes.failedCount > 0
              ? `${batchRes.savedCount} files exported (${batchRes.failedCount} failed)`
              : `${batchRes.savedCount} files exported`;
          setExportResultModal({
            format: format === "pdf" ? "PDF" : "EML",
            fileName: summaryName,
            folderPath: batchRes.dirPath,
            fullPath: batchRes.firstSavedPath || batchRes.dirPath,
          });
        } else {
          showToast(`Failed to export emails to ${format.toUpperCase()}.`);
        }
      } catch (err: unknown) {
        showToast(
          `Failed to export ${format.toUpperCase()}: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      }
    },
    [adapter, messageByIdMap, selectedMessageDetail, showToast]
  );
  const [composeState, setComposeState] = useState<{
    open: boolean;
    mode: ComposeMode;
    message: UnifiedMessage | null;
  }>({ open: false, mode: "reply", message: null });

  const openCompose = async (mode: ComposeMode, msg: UnifiedMessage | null = null) => {
    setContextMenu(null);
    if (adapter.env === "tauri-windows") {
      try {
        const opened = await adapter.openComposeWindow(mode, msg?.id || null);
        if (opened) return;
      } catch {
        // fallback to large modal below
      }
    }
    setComposeState({ open: true, mode, message: msg });
  };

  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inMain = contextMenuRef.current?.contains(target);
      const inSub = exportSubmenuRef.current?.contains(target);
      if (!inMain && !inSub) {
        setContextMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setContextMenu(null);
    };
    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("marhhub:close-context-menu", closeMenu);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("marhhub:close-context-menu", closeMenu);
    };
  }, [contextMenu]);

  const computeMenuPosition = (x: number, y: number, estWidth = 230, estHeight = 290) => {
    const maxX = Math.max(8, window.innerWidth - estWidth - 8);
    const maxY = Math.max(8, window.innerHeight - estHeight - 8);
    return {
      left: Math.min(x, maxX),
      top: Math.min(y, maxY),
    };
  };

  // Resizable & Collapsible Mail List state
  const [mailListWidth, setMailListWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("marhhub_mail_list_width"));
      if (saved >= 260 && saved <= 680) return saved;
    } catch { }
    return 410;
  });
  const [isMailListCollapsed, setIsMailListCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("marhhub_mail_list_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [isViewerFullMode, setIsViewerFullMode] = useState<boolean>(false);

  // Capture F11 when Mail Viewer pane is focused so it expands the Email Viewer itself
  // instead of toggling fullscreen on the main app shell
  useEffect(() => {
    if (!isActive) return;
    const onCaptureF11 = (e: KeyboardEvent) => {
      if (e.key !== "F11" || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (focusedPane === "viewer" || isViewerFullMode) {
        e.preventDefault();
        e.stopPropagation();
        setIsViewerFullMode((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onCaptureF11, true);
    return () => window.removeEventListener("keydown", onCaptureF11, true);
  }, [isActive, focusedPane, isViewerFullMode]);
  const isMailListResizingRef = useRef(false);

  const toggleMailList = () => {
    setIsMailListCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("marhhub_mail_list_collapsed", next ? "1" : "0");
      } catch { }
      return next;
    });
  };

  const handleStartMailListResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isMailListResizingRef.current = true;
    const startX = e.clientX;
    const startW = mailListWidth;
    document.body.style.cursor = "col-resize";

    const onMouseMove = (ev: MouseEvent) => {
      if (!isMailListResizingRef.current) return;
      const nextW = Math.min(680, Math.max(260, startW + (ev.clientX - startX)));
      setMailListWidth(nextW);
    };

    const onMouseUp = (ev: MouseEvent) => {
      if (!isMailListResizingRef.current) return;
      isMailListResizingRef.current = false;
      document.body.style.cursor = "";
      const finalW = Math.min(680, Math.max(260, startW + (ev.clientX - startX)));
      try {
        localStorage.setItem("marhhub_mail_list_width", String(finalW));
      } catch { }
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  // Resizable & Collapsible Mail Folder Sidebar state
  const [folderSidebarWidth, setFolderSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("marhhub_mail_folder_width"));
      if (saved >= 150 && saved <= 360) return saved;
    } catch { }
    return 216;
  });
  const [isFolderCollapsed, setIsFolderCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("marhhub_mail_folder_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const isResizingRef = useRef(false);

  const toggleFolderSidebar = () => {
    setIsFolderCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("marhhub_mail_folder_collapsed", next ? "1" : "0");
      } catch { }
      return next;
    });
  };

  const handleStartFolderResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    const startX = e.clientX;
    const startW = folderSidebarWidth;
    document.body.style.cursor = "col-resize";

    const onMouseMove = (ev: MouseEvent) => {
      if (!isResizingRef.current) return;
      const nextW = Math.min(360, Math.max(150, startW + (ev.clientX - startX)));
      setFolderSidebarWidth(nextW);
    };

    const onMouseUp = (ev: MouseEvent) => {
      if (!isResizingRef.current) return;
      isResizingRef.current = false;
      document.body.style.cursor = "";
      const finalW = Math.min(360, Math.max(150, startW + (ev.clientX - startX)));
      try {
        localStorage.setItem("marhhub_mail_folder_width", String(finalW));
      } catch { }
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const customFolders = useMemo(
    () => mailFolders.filter((f) => !f.isSystem),
    [mailFolders]
  );

  const hasAutoClassifiedFolders = useMemo(
    () => customFolders.some((f) => f.id.startsWith("fld_auto_")),
    [customFolders]
  );

  // Visual flat order of visible folders for Up/Down arrow keyboard navigation
  const visibleNavFolderIds = useMemo(() => {
    const ids: string[] = ["inbox", "draft", "sent", "archive", "saved", "spam", "trash"];
    const customIdSet = new Set(customFolders.map((f) => f.id));
    const walk = (parentId: string | null) => {
      const children = customFolders.filter((f) =>
        parentId === null
          ? !f.parentId || !customIdSet.has(f.parentId)
          : f.parentId === parentId
      );
      for (const cf of children) {
        ids.push(cf.id);
        if (!isFolderCollapsed && !collapsedFolderIds.has(cf.id)) {
          walk(cf.id);
        }
      }
    };
    if (isFolderCollapsed) {
      for (const cf of customFolders) ids.push(cf.id);
    } else {
      walk(null);
    }
    return ids;
  }, [customFolders, collapsedFolderIds, isFolderCollapsed]);

  const countDescendantFolders = (folderId: string): number => {
    const visited = new Set<string>([folderId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const cf of customFolders) {
        if (cf.parentId && visited.has(cf.parentId) && !visited.has(cf.id)) {
          visited.add(cf.id);
          grew = true;
        }
      }
    }
    return visited.size - 1;
  };

  // Compute full hierarchical path label (e.g., "Clients / Hanbit / Quotes")
  const folderPathLabels = useMemo(() => {
    const byId = new Map(mailFolders.map((f) => [f.id, f]));
    const labels = new Map<string, string>();
    for (const f of mailFolders) {
      if (f.isSystem) {
        labels.set(f.id, f.name);
        continue;
      }
      const parts: string[] = [f.name];
      let curParent = f.parentId || null;
      let guard = 0;
      while (curParent && guard < 12) {
        const p = byId.get(curParent);
        if (!p) break;
        parts.unshift(p.name);
        curParent = p.parentId || null;
        guard++;
      }
      labels.set(f.id, parts.join(" / "));
    }
    return labels;
  }, [mailFolders]);

  const activeFolderLabel = useMemo(() => {
    return folderPathLabels.get(folderFilter) || "Inbox";
  }, [folderPathLabels, folderFilter]);

  const toggleTreeFolderExpand = (folderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const handleCreateFolderSubmit = async () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    const parent = addingUnderParentId ?? null;
    await createMailFolder(clean, parent, newFolderIcon);
    if (parent) {
      setCollapsedFolderIds((prev) => {
        const next = new Set(prev);
        next.delete(parent);
        return next;
      });
    }
    setNewFolderName("");
    setNewFolderIcon("folder");
    setAddingUnderParentId(undefined);
  };

  const handleRenameFolderSubmit = async () => {
    if (!renamingFolderId || !renameDraft.trim()) {
      setRenamingFolderId(null);
      return;
    }
    await renameMailFolder(renamingFolderId, renameDraft.trim());
    setRenamingFolderId(null);
    setRenameDraft("");
  };

  useEffect(() => {
    setCheckedMsgIds([]);
    setShowOnlySelected(false);
    selectionAnchorIdRef.current = null;
    setListScrollTop(0);
    if (mailListRef.current) {
      mailListRef.current.scrollTop = 0;
    }
  }, [folderFilter, providerFilter]);

  useEffect(() => {
    setCheckedMessageCount(checkedMsgIds.length);
    if (checkedMsgIds.length === 0 && showOnlySelected) {
      setShowOnlySelected(false);
    }
  }, [checkedMsgIds.length, showOnlySelected, setCheckedMessageCount]);

  useEffect(() => {
    if (selectedMessage) {
      setCheckedAttIds(selectedMessage.attachments.map((a) => a.id));
      setLastResult(null);
      setShowHeaderDetails(false);
    } else {
      setCheckedAttIds([]);
      setShowHeaderDetails(false);
    }
  }, [selectedMessage?.id]);

  // Sorted messages by receivedAt (Newest first or Oldest first)
  const sortedMessages = useMemo(() => {
    const copy = [...messages];
    copy.sort((a, b) => {
      const ta = Date.parse(a.receivedAt) || 0;
      const tb = Date.parse(b.receivedAt) || 0;
      return dateSortOrder === "desc" ? tb - ta : ta - tb;
    });
    return copy;
  }, [messages, dateSortOrder]);

  // Smart Triage classification map & bucket counts (active in Inbox and all My Folders)
  const { triageByMsgId, triageCounts } = useMemo(() => {
    const map = new Map<string, SmartTriageResult>();
    const counts = { all: sortedMessages.length, reply: 0, updates: 0, promo: 0, spam: 0, replyUnread: 0 };
    if (!isSmartTriageFolder) {
      return { triageByMsgId: map, triageCounts: counts };
    }
    const ctx = {
      knownContactEmails,
      overrides: triageOverrides,
      model: triageModel,
      customKeywords: triageCustomKeywords,
    };
    for (const m of sortedMessages) {
      const res = classifyEmailSmartTriage(m, ctx);
      map.set(m.id, res);
      if (res.bucket === "reply") {
        counts.reply += 1;
        if (m.isUnread) counts.replyUnread += 1;
      } else if (res.bucket === "updates") {
        counts.updates += 1;
      } else if (res.bucket === "spam") {
        counts.spam += 1;
      } else {
        counts.promo += 1;
      }
    }
    return { triageByMsgId: map, triageCounts: counts };
  }, [
    sortedMessages,
    isSmartTriageFolder,
    knownContactEmails,
    triageOverrides,
    triageModel,
    triageCustomKeywords,
  ]);

  // Tag & Account filter options with live counts for current folder
  const { tagFilterOptions, accountFilterOptions, starredCount, unreadCount } = useMemo(() => {
    const tagCounts = new Map<string, { label: string; count: number }>();
    // Seed configured custom tags first so they always appear in the combo
    for (const ct of emailPrefs.customTags || []) {
      const name = (ct.name || "").trim();
      if (name) tagCounts.set(name.toLowerCase(), { label: name, count: 0 });
    }
    const accCounts = new Map<string, number>();
    let starred = 0;
    let unread = 0;

    for (const m of sortedMessages) {
      if (m.isStarred) starred += 1;
      if (m.isUnread) unread += 1;
      if (m.accountId) {
        accCounts.set(m.accountId, (accCounts.get(m.accountId) || 0) + 1);
      }
      for (const rawTag of m.tags || []) {
        const clean = rawTag.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        const prev = tagCounts.get(key);
        if (prev) prev.count += 1;
        else tagCounts.set(key, { label: clean, count: 1 });
      }
    }

    const tags = Array.from(tagCounts.values());
    const accs = accounts.map((a) => ({
      id: a.id,
      label: a.email || a.displayName || a.id,
      provider: a.provider,
      count: accCounts.get(a.id) || 0,
    }));
    // Include any message accountId not in configured accounts
    for (const [aid, cnt] of accCounts.entries()) {
      if (!accs.some((a) => a.id === aid)) {
        accs.push({ id: aid, label: aid, provider: "custom-mail", count: cnt });
      }
    }

    return {
      tagFilterOptions: tags,
      accountFilterOptions: accs,
      starredCount: starred,
      unreadCount: unread,
    };
  }, [sortedMessages, emailPrefs.customTags, accounts]);

  // Visible messages in the list (multi-attribute AND filter: Triage + Tag + Account + Status + Selected)
  const displayedMessages = useMemo(() => {
    let list = sortedMessages;
    if (isSmartTriageFolder && smartTriageFilter !== "all") {
      list = list.filter(
        (m) =>
          triageByMsgId.get(m.id)?.bucket === smartTriageFilter ||
          m.id === pinnedFilterMsgId
      );
    }
    if (selectedTagFilters.length > 0) {
      const wantStarred = selectedTagFilters.includes("__starred__");
      const wantTagsLower = selectedTagFilters
        .filter((t) => t !== "__starred__")
        .map((t) => t.toLowerCase());
      list = list.filter((m) => {
        if (m.id === pinnedFilterMsgId) return true;
        if (wantStarred && Boolean(m.isStarred)) return true;
        if (
          wantTagsLower.length > 0 &&
          (m.tags || []).some((t) => wantTagsLower.includes(t.trim().toLowerCase()))
        ) {
          return true;
        }
        return false;
      });
    }
    if (accountFilter !== "all") {
      list = list.filter(
        (m) => m.accountId === accountFilter || m.id === pinnedFilterMsgId
      );
    }
    if (showOnlySelected) {
      list = list.filter((m) => checkedMsgIdSet.has(m.id));
    }
    if (statusFilter === "unread") {
      list = list.filter((m) => m.isUnread || m.id === pinnedFilterMsgId);
    } else if (statusFilter === "starred") {
      list = list.filter((m) => Boolean(m.isStarred) || m.id === pinnedFilterMsgId);
    }
    return list;
  }, [
    sortedMessages,
    isSmartTriageFolder,
    smartTriageFilter,
    triageByMsgId,
    selectedTagFilters,
    accountFilter,
    showOnlySelected,
    checkedMsgIdSet,
    statusFilter,
    pinnedFilterMsgId,
  ]);

  // Pin newly selected message while inside Unread/Important filter so it stays visible until user moves on
  const prevStatusFilterRef = useRef(statusFilter);
  useEffect(() => {
    if (prevStatusFilterRef.current !== statusFilter) {
      prevStatusFilterRef.current = statusFilter;
      setPinnedFilterMsgId(null);
      return;
    }
    if (statusFilter !== "all" && selectedMessageId) {
      setPinnedFilterMsgId(selectedMessageId);
    } else if (!selectedMessageId) {
      setPinnedFilterMsgId(null);
    }
  }, [selectedMessageId, statusFilter]);

  // Keep lastSelectedListIndexRef synced whenever the selected message is visible in displayedMessages
  useEffect(() => {
    if (!selectedMessageId) {
      lastSelectedListIndexRef.current = -1;
      return;
    }
    const idx = displayedMessages.findIndex((m) => m.id === selectedMessageId);
    if (idx >= 0) {
      lastSelectedListIndexRef.current = idx;
    }
  }, [selectedMessageId, displayedMessages]);

  useEffect(() => {
    lastSelectedListIndexRef.current = -1;
  }, [folderFilter]);

  // Silently prefetch adjacent emails (next & previous) in background for 0ms ↑/↓ browsing
  useEffect(() => {
    if (!selectedMessageId || displayedMessages.length < 2) return;
    const timer = window.setTimeout(() => {
      const idx = displayedMessages.findIndex((m) => m.id === selectedMessageId);
      if (idx < 0) return;
      const toPrefetch: string[] = [];
      if (idx + 1 < displayedMessages.length) toPrefetch.push(displayedMessages[idx + 1].id);
      if (idx - 1 >= 0) toPrefetch.push(displayedMessages[idx - 1].id);
      if (idx + 2 < displayedMessages.length) toPrefetch.push(displayedMessages[idx + 2].id);
      if (toPrefetch.length > 0) {
        prefetchMessages(toPrefetch);
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [selectedMessageId, displayedMessages, prefetchMessages]);

  // Virtualized slice (only ~20-25 DOM rows mounted even with 10,000+ emails!)
  const virtualRange = useMemo(() => {
    const total = displayedMessages.length;
    const startIdx = Math.max(0, Math.floor(listScrollTop / MAIL_ROW_HEIGHT) - MAIL_OVERSCAN);
    const visibleCount = Math.ceil(listViewportHeight / MAIL_ROW_HEIGHT) + MAIL_OVERSCAN * 2;
    const endIdx = Math.min(total, startIdx + visibleCount);
    return {
      startIdx,
      endIdx,
      totalHeight: total * MAIL_ROW_HEIGHT,
      offsetY: startIdx * MAIL_ROW_HEIGHT,
      items: displayedMessages.slice(startIdx, endIdx),
    };
  }, [displayedMessages, listScrollTop, listViewportHeight]);

  // Compute neighbor folder to select after deleting a folder (and its descendants):
  // prefer the visible folder right below; if none below, pick the one right above.
  const computeVisualNextFolderId = (deletedFolderId: string): TriageFolder => {
    const deletedSet = new Set<string>([deletedFolderId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const cf of customFolders) {
        if (cf.parentId && deletedSet.has(cf.parentId) && !deletedSet.has(cf.id)) {
          deletedSet.add(cf.id);
          grew = true;
        }
      }
    }
    if (!deletedSet.has(folderFilter)) {
      return folderFilter;
    }
    const anchorIdx = visibleNavFolderIds.indexOf(folderFilter);
    const startIdx =
      anchorIdx >= 0 ? anchorIdx : visibleNavFolderIds.indexOf(deletedFolderId);
    if (startIdx >= 0) {
      for (let i = startIdx + 1; i < visibleNavFolderIds.length; i++) {
        if (!deletedSet.has(visibleNavFolderIds[i])) return visibleNavFolderIds[i];
      }
      for (let i = startIdx - 1; i >= 0; i--) {
        if (!deletedSet.has(visibleNavFolderIds[i])) return visibleNavFolderIds[i];
      }
    }
    return "inbox";
  };

  const confirmDeletePendingFolder = async () => {
    if (!pendingDeleteFolder) return;
    const targetId = pendingDeleteFolder.id;
    const dest = deleteFolderMoveTo;
    const nextFolderId = computeVisualNextFolderId(targetId);
    setPendingDeleteFolder(null);
    await deleteMailFolder(targetId, dest, nextFolderId);
    requestAnimationFrame(() => {
      const el = folderListRef.current?.querySelector(
        `[data-folder-id="${CSS.escape(nextFolderId)}"]`
      );
      el?.scrollIntoView({ block: "nearest" });
    });
  };

  // Compute the visual neighbor message in the CURRENTLY FILTERED list (displayedMessages):
  // prefer the message right below (which shifts up); if none below, pick the one right above.
  const computeVisualNextId = (removedIds: string[]): string | null => {
    const removedSet = new Set(removedIds);
    const orderedIds = displayedMessages.map((m) => m.id);
    if (selectedMessage && !removedSet.has(selectedMessage.id) && orderedIds.includes(selectedMessage.id)) {
      return selectedMessage.id;
    }
    const anchorId =
      selectedMessage && orderedIds.includes(selectedMessage.id)
        ? selectedMessage.id
        : removedIds.find((id) => orderedIds.includes(id)) || null;
    const anchorIdx = anchorId ? orderedIds.indexOf(anchorId) : -1;
    if (anchorIdx >= 0) {
      for (let i = anchorIdx + 1; i < orderedIds.length; i++) {
        if (!removedSet.has(orderedIds[i])) return orderedIds[i];
      }
      for (let i = anchorIdx - 1; i >= 0; i--) {
        if (!removedSet.has(orderedIds[i])) return orderedIds[i];
      }
    }
    return orderedIds.find((id) => !removedSet.has(id)) || null;
  };

  const handleSetReadWithFilterNext = async (messageIds: string[], isUnread: boolean) => {
    if (messageIds.length === 0) return;
    const shouldAdvance =
      statusFilter === "unread" &&
      !isUnread &&
      selectedMessage &&
      messageIds.includes(selectedMessage.id);
    const nextId = shouldAdvance ? computeVisualNextId(messageIds) : undefined;
    await setMessagesRead(messageIds, isUnread);
    if (shouldAdvance) {
      setPinnedFilterMsgId(nextId ?? null);
      selectionAnchorIdRef.current = nextId ?? null;
      setSelectedMessageId(nextId ?? null);
    }
  };

  const handleSetStarredWithFilterNext = async (messageIds: string[], isStarred: boolean) => {
    if (messageIds.length === 0) return;
    const shouldAdvance =
      statusFilter === "starred" &&
      !isStarred &&
      selectedMessage &&
      messageIds.includes(selectedMessage.id);
    const nextId = shouldAdvance ? computeVisualNextId(messageIds) : undefined;
    await setMessagesStarred(messageIds, isStarred);
    if (shouldAdvance) {
      setPinnedFilterMsgId(nextId ?? null);
      selectionAnchorIdRef.current = nextId ?? null;
      setSelectedMessageId(nextId ?? null);
    }
  };

  const moveWithNeighbor = async (messageIds: string[], targetFolder: TriageFolder) => {
    if (messageIds.length === 0) return;
    const nextId = computeVisualNextId(messageIds);
    selectionAnchorIdRef.current = nextId;
    await moveMessagesToFolder(messageIds, targetFolder, nextId);
  };

  const purgeWithNeighbor = async (messageIds: string[]) => {
    if (messageIds.length === 0) return;
    const nextId = computeVisualNextId(messageIds);
    selectionAnchorIdRef.current = nextId;
    await permanentlyDeleteMessages(messageIds, nextId);
  };

  // Keyboard navigation: Tab switches Folder <-> Mail list, ArrowUp/Down navigates, Shift+ArrowUp/Down multi-selects
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // Handle Enter & Escape inside delete folder dialog
      if (pendingDeleteFolder) {
        if (e.key === "Escape") {
          e.preventDefault();
          setPendingDeleteFolder(null);
        } else if (e.key === "Enter") {
          e.preventDefault();
          confirmDeletePendingFolder();
        }
        return;
      }

      if (exportResultModal) {
        if (e.key === "Escape") {
          e.preventDefault();
          setExportResultModal(null);
        }
        return;
      }

      if (composeState.open || showImportModal || renamingFolderId || addingUnderParentId !== undefined) {
        return;
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const isTextInput =
        activeEl &&
        ((activeEl.tagName === "INPUT" &&
          !["checkbox", "radio", "button", "submit"].includes(
            ((activeEl as HTMLInputElement).type || "").toLowerCase()
          )) ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT" ||
          activeEl.isContentEditable);
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.repeat &&
        (e.code === "KeyF" || e.key === "f" || e.key === "F")
      ) {
        e.preventDefault();
        setIsViewerFullMode((prev) => !prev);
        return;
      }

      if (isTextInput) {
        if (e.key === "Escape" && typeof activeEl?.blur === "function") {
          activeEl.blur();
          window.focus();
        }
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === "1") {
        e.preventDefault();
        toggleFolderSidebar();
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === "2") {
        e.preventDefault();
        toggleMailList();
        return;
      }

      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.repeat &&
        (e.code === "KeyL" || e.key === "l" || e.key === "L")
      ) {
        e.preventDefault();
        void handleOpenTriageLab();
        return;
      }

      // Alt+S: Filter by same sender email in current folder (or toggle off if already active)
      // Alt+S+S (double tap S while holding Alt, or quick S right after Alt+S): Find all from same sender across all folders
      const isSKey =
        e.code === "KeyS" || e.key === "s" || e.key === "S";
      if (isSKey && !e.ctrlKey && !e.metaKey && !e.repeat) {
        const now = Date.now();
        const prev = lastAltSRef.current;
        if (e.altKey) {
          e.preventDefault();
          if (prev && now - prev.time <= 800) {
            lastAltSRef.current = null;
            handleFilterBySameEmail(prev.message, "all");
            return;
          }
          if (sameEmailFilterRef.current) {
            handleClearSearch();
            showToast("Cleared sender email filter.");
            return;
          }
          const curMsg = selectedMessageRef.current;
          if (curMsg && curMsg.senderAddress?.trim()) {
            lastAltSRef.current = { time: now, message: curMsg };
            handleFilterBySameEmail(curMsg, "current");
          } else {
            showToast("Select an email first to filter by sender address.");
          }
          return;
        }
        if (!e.shiftKey && prev && now - prev.time <= 650) {
          e.preventDefault();
          lastAltSRef.current = null;
          handleFilterBySameEmail(prev.message, "all");
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === "f" || e.key === "F")) {
        if (selectedMessage) {
          e.preventDefault();
          setFocusedPane("viewer");
          bodyViewerRef.current?.openFind();
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        openCompose("new", null);
        return;
      }

      // Draft folder: Ctrl+C copies selected draft(s), Ctrl+V duplicates them into Draft
      if (
        folderFilter === "draft" &&
        focusedPane === "messages" &&
        (e.ctrlKey || e.metaKey) &&
        !e.altKey
      ) {
        const hasTextSelection = Boolean(window.getSelection()?.toString());
        if (!hasTextSelection && (e.key === "c" || e.key === "C")) {
          const targetIds =
            checkedMsgIds.length > 0
              ? [...checkedMsgIds]
              : selectedMessage
                ? [selectedMessage.id]
                : [];
          if (targetIds.length > 0) {
            e.preventDefault();
            copiedDraftIdsRef.current = targetIds;
            showToast(
              targetIds.length === 1
                ? "Copied 1 draft — press Ctrl+V to duplicate."
                : `Copied ${targetIds.length} drafts — press Ctrl+V to duplicate.`
            );
            return;
          }
        }
        if (!hasTextSelection && (e.key === "v" || e.key === "V")) {
          if (copiedDraftIdsRef.current.length > 0) {
            e.preventDefault();
            void duplicateDraftIds(copiedDraftIdsRef.current);
            return;
          }
        }
      }

      if (e.key === "Tab") {
        e.preventDefault();
        setContextMenu(null);
        if (activeEl && typeof activeEl.blur === "function") {
          activeEl.blur();
        }
        const order: Array<"folders" | "messages" | "viewer"> = [
          "folders",
          "messages",
          "viewer",
        ];
        setFocusedPane((prev) => {
          const idx = order.indexOf(prev);
          const nextIdx = e.shiftKey
            ? (idx - 1 + order.length) % order.length
            : (idx + 1) % order.length;
          return order[nextIdx];
        });
        return;
      }

      if (focusedPane === "viewer") {
        if (e.ctrlKey && (e.key === "=" || e.key === "+")) {
          e.preventDefault();
          bodyViewerRef.current?.adjustZoom(10);
          return;
        }
        if (e.ctrlKey && e.key === "-") {
          e.preventDefault();
          bodyViewerRef.current?.adjustZoom(-10);
          return;
        }
        if (e.ctrlKey && e.key === "0") {
          e.preventDefault();
          bodyViewerRef.current?.resetZoom();
          return;
        }
        if (e.key === "ArrowDown") {
          e.preventDefault();
          bodyViewerRef.current?.scrollByLine(1);
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          bodyViewerRef.current?.scrollByLine(-1);
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          bodyViewerRef.current?.scrollByHorizontalPage(1);
          return;
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          bodyViewerRef.current?.scrollByHorizontalPage(-1);
          return;
        }
        if (e.key === "PageDown" || (e.key === " " && !e.shiftKey)) {
          e.preventDefault();
          bodyViewerRef.current?.scrollByPage(1);
          return;
        }
        if (e.key === "PageUp" || (e.key === " " && e.shiftKey)) {
          e.preventDefault();
          bodyViewerRef.current?.scrollByPage(-1);
          return;
        }
        if (e.key === "Home") {
          e.preventDefault();
          bodyViewerRef.current?.scrollToEdge("top");
          return;
        }
        if (e.key === "End") {
          e.preventDefault();
          bodyViewerRef.current?.scrollToEdge("bottom");
          return;
        }
        return;
      }

      if (focusedPane === "folders") {
        if (e.key === "F2" && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const targetCustom = customFolders.find((cf) => cf.id === folderFilter);
          if (targetCustom) {
            e.preventDefault();
            setContextMenu(null);
            setRenamingFolderId(targetCustom.id);
            setRenameDraft(targetCustom.name);
            return;
          }
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          if (visibleNavFolderIds.length === 0) return;
          e.preventDefault();
          const curIdx = visibleNavFolderIds.indexOf(folderFilter);
          const delta = e.key === "ArrowDown" ? 1 : -1;
          const nextIdx =
            curIdx < 0
              ? 0
              : Math.min(visibleNavFolderIds.length - 1, Math.max(0, curIdx + delta));
          const nextId = visibleNavFolderIds[nextIdx];
          if (nextId && nextId !== folderFilter) {
            setFolderFilter(nextId);
          }
          requestAnimationFrame(() => {
            const el = folderListRef.current?.querySelector(
              `[data-folder-id="${CSS.escape(nextId)}"]`
            );
            el?.scrollIntoView({ block: "nearest" });
          });
          return;
        }

        if (e.key === "ArrowRight") {
          const hasChildren = customFolders.some((f) => f.parentId === folderFilter);
          if (hasChildren && collapsedFolderIds.has(folderFilter)) {
            e.preventDefault();
            setCollapsedFolderIds((prev) => {
              const next = new Set(prev);
              next.delete(folderFilter);
              return next;
            });
          }
          return;
        }

        if (e.key === "ArrowLeft") {
          const hasChildren = customFolders.some((f) => f.parentId === folderFilter);
          if (hasChildren && !collapsedFolderIds.has(folderFilter)) {
            e.preventDefault();
            setCollapsedFolderIds((prev) => {
              const next = new Set(prev);
              next.add(folderFilter);
              return next;
            });
          } else {
            const cur = customFolders.find((f) => f.id === folderFilter);
            if (cur?.parentId) {
              e.preventDefault();
              setFolderFilter(cur.parentId);
            }
          }
          return;
        }

        if (e.key === "Delete") {
          const cur = customFolders.find((f) => f.id === folderFilter);
          if (cur) {
            e.preventDefault();
            setPendingDeleteFolder(cur);
          }
          return;
        }
        return;
      }

      // focusedPane === "messages"
      if (e.key === "Escape") {
        if (checkedMsgIds.length > 0 || selectedMessageId !== null) {
          e.preventDefault();
          setCheckedMsgIds([]);
          setShowOnlySelected(false);
          selectionAnchorIdRef.current = null;
          setSelectedMessageId(null);
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === "a" || e.key === "A")) {
        if (displayedMessages.length === 0) return;
        e.preventDefault();
        const visibleIds = displayedMessages.map((m) => m.id);
        const allVisibleChecked = visibleIds.every((id) => checkedMsgIds.includes(id));
        if (allVisibleChecked) {
          setCheckedMsgIds([]);
        } else {
          setCheckedMsgIds(visibleIds);
        }
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (displayedMessages.length === 0) return;
        e.preventDefault();
        if (!selectedMessage) {
          const targetIdx =
            e.key === "ArrowUp" ? displayedMessages.length - 1 : 0;
          const firstMsg = displayedMessages[targetIdx];
          selectionAnchorIdRef.current = firstMsg.id;
          setSelectedMessageId(firstMsg.id);
          scrollMailIndexIntoView(targetIdx);
          return;
        }
        const curId = selectedMessage.id;
        const curIdx = displayedMessages.findIndex((m) => m.id === curId);
        const delta = e.key === "ArrowDown" ? 1 : -1;
        let nextIdx: number;
        if (curIdx >= 0) {
          nextIdx = Math.min(displayedMessages.length - 1, Math.max(0, curIdx + delta));
        } else {
          // Selected message disappeared from filtered list (e.g. became Read under Unread filter):
          // items below shifted up into lastIdx, so Down selects lastIdx (clamped to last item above if at bottom)
          // and Up selects lastIdx - 1!
          const lastIdx = lastSelectedListIndexRef.current;
          const fallbackIdx =
            lastIdx < 0
              ? e.key === "ArrowUp"
                ? displayedMessages.length - 1
                : 0
              : e.key === "ArrowDown"
                ? lastIdx
                : lastIdx - 1;
          nextIdx = Math.min(displayedMessages.length - 1, Math.max(0, fallbackIdx));
        }
        const nextMsg = displayedMessages[nextIdx];
        if (!nextMsg) return;
        lastSelectedListIndexRef.current = nextIdx;

        if (e.shiftKey) {
          const anchorId = selectionAnchorIdRef.current || curId;
          selectionAnchorIdRef.current = anchorId;
          const anchorIdx = displayedMessages.findIndex((m) => m.id === anchorId);
          const safeAnchorIdx = anchorIdx >= 0 ? anchorIdx : curIdx >= 0 ? curIdx : 0;
          const lo = Math.min(safeAnchorIdx, nextIdx);
          const hi = Math.max(safeAnchorIdx, nextIdx);
          const rangeIds = displayedMessages.slice(lo, hi + 1).map((m) => m.id);
          setCheckedMsgIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
          setSelectedMessageId(nextMsg.id);
        } else {
          // Keep existing Space/checkbox selections intact while moving cursor
          selectionAnchorIdRef.current = nextMsg.id;
          setSelectedMessageId(nextMsg.id);
        }

        scrollMailIndexIntoView(nextIdx);
        return;
      }

      if (e.key === "PageDown" || e.key === "PageUp") {
        if (displayedMessages.length === 0) return;
        e.preventDefault();
        const pageStep = Math.max(1, Math.floor(listViewportHeight / MAIL_ROW_HEIGHT) - 1);
        const curIdx = selectedMessage
          ? displayedMessages.findIndex((m) => m.id === selectedMessage.id)
          : -1;
        const baseIdx = curIdx >= 0 ? curIdx : Math.max(0, lastSelectedListIndexRef.current);
        const delta = e.key === "PageDown" ? pageStep : -pageStep;
        const nextIdx = Math.min(displayedMessages.length - 1, Math.max(0, baseIdx + delta));
        const nextMsg = displayedMessages[nextIdx];
        if (nextMsg) {
          lastSelectedListIndexRef.current = nextIdx;
          selectionAnchorIdRef.current = nextMsg.id;
          setSelectedMessageId(nextMsg.id);
          scrollMailIndexIntoView(nextIdx);
        }
        return;
      }

      if (e.key === "Home" || e.key === "End") {
        if (displayedMessages.length === 0) return;
        e.preventDefault();
        const nextIdx = e.key === "Home" ? 0 : displayedMessages.length - 1;
        const nextMsg = displayedMessages[nextIdx];
        if (nextMsg) {
          selectionAnchorIdRef.current = nextMsg.id;
          setSelectedMessageId(nextMsg.id);
          scrollMailIndexIntoView(nextIdx);
        }
        return;
      }

      if (e.key === " " && selectedMessage) {
        e.preventDefault();
        selectionAnchorIdRef.current = selectedMessage.id;
        setCheckedMsgIds((prev) =>
          prev.includes(selectedMessage.id)
            ? prev.filter((id) => id !== selectedMessage.id)
            : [...prev, selectedMessage.id]
        );
        return;
      }

      if (e.key === "Delete") {
        const targets =
          checkedMsgIds.length > 0
            ? checkedMsgIds
            : selectedMessage
              ? [selectedMessage.id]
              : [];
        if (targets.length === 0) return;
        e.preventDefault();
        if (folderFilter === "trash") {
          purgeWithNeighbor(targets);
        } else {
          moveWithNeighbor(targets, "trash");
        }
        setCheckedMsgIds([]);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isActive,
    pendingDeleteFolder,
    deleteFolderMoveTo,
    exportResultModal,
    composeState.open,
    showImportModal,
    renamingFolderId,
    addingUnderParentId,
    focusedPane,
    visibleNavFolderIds,
    folderFilter,
    customFolders,
    collapsedFolderIds,
    displayedMessages,
    listViewportHeight,
    selectedMessage,
    checkedMsgIds,
    setFolderFilter,
    setSelectedMessageId,
    moveMessagesToFolder,
    permanentlyDeleteMessages,
  ]);

  // Only show provider filter pills for providers the user actually has (accounts or messages)
  const activeChannelFilters = useMemo(() => {
    const used = new Set<string>();
    for (const acc of accounts) used.add(acc.provider);
    for (const msg of messages) used.add(msg.provider);
    if (providerFilter && providerFilter !== "all") used.add(providerFilter);
    return CHANNEL_FILTERS.filter((f) => f.id === "all" || used.has(f.id));
  }, [accounts, messages, providerFilter]);

  const hasChecked = checkedMsgIds.length > 0;
  const allChecked = messages.length > 0 && checkedMsgIds.length === messages.length;

  const toggleSelectAll = () => {
    if (allChecked) {
      setCheckedMsgIds([]);
    } else {
      setCheckedMsgIds(messages.map((m) => m.id));
    }
  };

  // All folders managed by user (system + custom) excluding current folder
  const movableFolders = useMemo(
    () => mailFolders.filter((f) => f.id !== folderFilter),
    [mailFolders, folderFilter]
  );

  const previewSubfolder = useMemo(() => {
    if (!selectedSpace || !selectedMessage) return "";
    const d = selectedMessage.receivedAt.slice(0, 10);
    const org = (selectedMessage.senderOrg || selectedMessage.senderName)
      .replace(/[<>:"/\\|?*]/g, "_")
      .slice(0, 32);
    if (selectedSpace.folderNamingRule === "sender_date") {
      return `${selectedSpace.mhzipyRootFolder}\\${org}\\${d}`;
    }
    if (selectedSpace.folderNamingRule === "flat") {
      return selectedSpace.mhzipyRootFolder;
    }
    return `${selectedSpace.mhzipyRootFolder}\\${d}_${org}`;
  }, [selectedSpace, selectedMessage]);

  const toggleAttachment = (id: string) => {
    setCheckedAttIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleMessageCheck = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCheckedMsgIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkMove = async (target: TriageFolder) => {
    if (checkedMsgIds.length === 0) return;
    await moveWithNeighbor(checkedMsgIds, target);
    setCheckedMsgIds([]);
  };

  const handleBulkDeleteForever = async () => {
    if (checkedMsgIds.length === 0) return;
    await purgeWithNeighbor(checkedMsgIds);
    setCheckedMsgIds([]);
  };

  const handleIntake = async () => {
    if (!selectedMessage) return;
    const res = await runIntakeWorkflow(selectedMessage, checkedAttIds, reviewMemo);
    if (res) {
      setLastResult(res);
      setReviewMemo("");
    }
  };

  const handlePickLocalAttachment = async () => {
    const picked = await adapter.pickFile();
    if (picked) {
      setImportPath(picked);
      const fname = picked.split(/[\\/]/).pop() || "File";
      setImportSubject(`[Attachment] ${fname} for Project Review`);
      setShowImportModal(true);
    }
  };

  const handleConfirmLocalImport = async () => {
    if (!importPath.trim()) return;
    await createLocalFileDropMessage(
      importPath.trim(),
      importProvider,
      importOrg.trim() || "External Partner",
      importSubject.trim() || "Imported Attachment"
    );
    setShowImportModal(false);
  };

  const folderItems: Array<{
    id: TriageFolder;
    label: string;
    count: number;
    unread: number;
    icon: React.ReactNode;
    accent: string;
  }> = [
      {
        id: "inbox",
        label: "Inbox",
        count: folderCounts.inbox,
        unread: folderCounts.unreadInbox ?? 0,
        icon: <Inbox className="w-4 h-4" />,
        accent: "text-indigo-400",
      },
      {
        id: "draft",
        label: "Draft",
        count: folderCounts.draft,
        unread: folderCounts.unreadDraft ?? 0,
        icon: <SquarePen className="w-4 h-4" />,
        accent: "text-amber-300",
      },
      {
        id: "sent",
        label: "Sent",
        count: folderCounts.sent,
        unread: folderCounts.unreadSent ?? 0,
        icon: <Send className="w-4 h-4" />,
        accent: "text-sky-400",
      },
      {
        id: "archive",
        label: "Archive",
        count: folderCounts.archive,
        unread: folderCounts.unreadArchive ?? 0,
        icon: <Archive className="w-4 h-4" />,
        accent: "text-teal-400",
      },
      {
        id: "saved",
        label: "Saved",
        count: folderCounts.saved,
        unread: folderCounts.unreadSaved ?? 0,
        icon: <BookmarkCheck className="w-4 h-4" />,
        accent: "text-emerald-400",
      },
      {
        id: "spam",
        label: "Spam",
        count: folderCounts.spam,
        unread: folderCounts.unreadSpam ?? 0,
        icon: <ShieldAlert className="w-4 h-4" />,
        accent: "text-amber-400",
      },
      {
        id: "trash",
        label: "Trash",
        count: folderCounts.trash,
        unread: folderCounts.unreadTrash ?? 0,
        icon: <Trash2 className="w-4 h-4" />,
        accent: "text-rose-400",
      },
    ];

  const handleMailRowMouseDown = (
    e: React.MouseEvent<HTMLDivElement>,
    msg: UnifiedMessage
  ) => {
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input, select, a")) return;
    const isMulti = checkedMsgIdSet.has(msg.id) && checkedMsgIds.length > 1;
    const ids = isMulti ? [...checkedMsgIds] : [msg.id];
    const label = isMulti
      ? `${ids.length} emails`
      : (msg.subject || "(No subject)").slice(0, 34);
    mailDragPendingRef.current = {
      ids,
      label,
      startX: e.clientX,
      startY: e.clientY,
      fromChecked: isMulti,
      active: false,
      overFolderId: null,
    };
  };

  useEffect(() => {
    const resolveDropFolderId = (clientX: number, clientY: number): string | null => {
      const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      const folderEl = el?.closest("[data-folder-id]") as HTMLElement | null;
      const fid = folderEl?.getAttribute("data-folder-id") || null;
      if (!fid || fid === "draft" || fid === "sent" || fid === folderFilter) {
        return null;
      }
      return fid;
    };

    const onMouseMove = (e: MouseEvent) => {
      const pending = mailDragPendingRef.current;
      if (!pending) return;
      if (!pending.active) {
        const dx = Math.abs(e.clientX - pending.startX);
        const dy = Math.abs(e.clientY - pending.startY);
        if (dx < 6 && dy < 6) return;
        pending.active = true;
      }
      const overId = resolveDropFolderId(e.clientX, e.clientY);
      pending.overFolderId = overId;
      setMailDrag({
        ids: pending.ids,
        label: pending.label,
        x: e.clientX,
        y: e.clientY,
        overFolderId: overId,
      });
    };

    const onMouseUp = (e: MouseEvent) => {
      const pending = mailDragPendingRef.current;
      if (!pending) return;
      mailDragPendingRef.current = null;
      if (pending.active) {
        const overId = resolveDropFolderId(e.clientX, e.clientY) ?? pending.overFolderId;
        justFinishedMailDragRef.current = true;
        window.setTimeout(() => {
          justFinishedMailDragRef.current = false;
        }, 0);
        setMailDrag(null);
        if (overId && pending.ids.length > 0) {
          moveWithNeighbor(pending.ids, overId);
          if (pending.fromChecked) {
            setCheckedMsgIds([]);
          }
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && mailDragPendingRef.current) {
        mailDragPendingRef.current = null;
        setMailDrag(null);
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [folderFilter, moveWithNeighbor]);

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden">
      {!isViewerFullMode && (
        <>
      {/* Column 1: Resizable & Collapsible Mail Triage Folder Rail */}
      {isFolderCollapsed ? (
        <aside
          ref={folderListRef as React.RefObject<HTMLDivElement>}
          onMouseDown={(e) => focusPane("folders", e)}
          className="relative w-12 shrink-0 border-r border-slate-800 bg-slate-900/90 py-2.5 px-1.5 flex flex-col items-center justify-between"
        >
          {focusedPane === "folders" && (
            <div className="pointer-events-none absolute inset-0 z-20 border-2 border-indigo-400/90" />
          )}
          <div className="flex flex-col items-center gap-1.5 w-full">
            <button
              type="button"
              onClick={toggleFolderSidebar}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer mb-1"
              title="Expand Mail Folders (Alt+1)"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => openCompose("new", null)}
              className="w-8 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-500 flex items-center justify-center text-white shadow-sm transition cursor-pointer mb-1"
              title="New Mail (Ctrl+N)"
            >
              <SquarePen className="w-4 h-4" />
            </button>

            {folderItems.map((f) => {
              const active = folderFilter === f.id;
              const badgeCount =
                emailPrefs.folderBadgeMode === "total" ? f.count : f.unread;
              return (
                <button
                  key={f.id}
                  data-folder-id={f.id}
                  onClick={() => {
                    setFocusedPane("folders");
                    setFolderFilter(f.id);
                  }}
                  title={`${f.label} (${f.unread} unread / ${f.count} total)`}
                  className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                    mailDrag?.overFolderId === f.id
                      ? "bg-emerald-500/25 border border-emerald-400 text-emerald-100 ring-2 ring-emerald-400/70 scale-105"
                      : active
                        ? "bg-indigo-600/25 border border-indigo-500/50 text-white"
                        : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 border border-transparent"
                    }`}
                >
                  <span className={active ? f.accent : ""}>{f.icon}</span>
                  {badgeCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-indigo-600 text-[9px] font-bold text-white flex items-center justify-center">
                      {badgeCount > 99 ? "99+" : badgeCount}
                    </span>
                  )}
                </button>
              );
            })}

            {customFolders.length > 0 && (
              <div className="w-6 border-t border-slate-800 my-1" />
            )}

            {customFolders.map((cf) => {
              const active = folderFilter === cf.id;
              const unreadCount = cf.unreadCount ?? 0;
              const badgeCount =
                emailPrefs.folderBadgeMode === "total" ? cf.count : unreadCount;
              return (
                <button
                  key={cf.id}
                  data-folder-id={cf.id}
                  onClick={() => {
                    setFocusedPane("folders");
                    setFolderFilter(cf.id);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const siblings = customFolders.filter(
                      (s) => (s.parentId || null) === (cf.parentId || null)
                    );
                    const sIdx = siblings.findIndex((s) => s.id === cf.id);
                    setContextMenu({
                      kind: "folder",
                      x: e.clientX,
                      y: e.clientY,
                      folder: cf,
                      canMoveUp: sIdx > 0,
                      canMoveDown: sIdx >= 0 && sIdx < siblings.length - 1,
                    });
                  }}
                  title={`${folderPathLabels.get(cf.id) || cf.name} (${unreadCount} unread / ${cf.count} total)`}
                  className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                    mailDrag?.overFolderId === cf.id
                      ? "bg-emerald-500/25 border border-emerald-400 text-emerald-100 ring-2 ring-emerald-400/70 scale-105"
                      : active
                        ? "bg-indigo-600/25 border border-indigo-500/50 text-sky-300"
                        : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 border border-transparent"
                    }`}
                >
                  {renderFolderIcon(cf.icon, "w-4 h-4")}
                  {badgeCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-slate-700 text-[9px] font-bold text-slate-100 flex items-center justify-center">
                      {badgeCount > 99 ? "99+" : badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            onClick={handlePickLocalAttachment}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-indigo-300 transition cursor-pointer"
            title="Import Local File"
          >
            <FilePlus2 className="w-4 h-4" />
          </button>
        </aside>
      ) : (
        <div
          ref={folderListRef}
          onMouseDown={(e) => focusPane("folders", e)}
          className="relative flex shrink-0 h-full min-h-0 overflow-hidden"
        >
          <aside
            style={{
              width: `${Math.round(folderSidebarWidth / emailFolderZoom)}px`,
              ...(emailFolderZoom !== 1 ? { zoom: emailFolderZoom } : {}),
            }}
            className="relative shrink-0 h-full min-h-0 bg-slate-900/90 flex flex-col overflow-hidden"
          >
            {focusedPane === "folders" && (
              <div className="pointer-events-none absolute inset-0 z-20 border-2 border-indigo-400/90" />
            )}
            {/* Fixed Top: Mail Folders Header, New Mail, Collapsible Default Folders & My Folders Header */}
            <div className="shrink-0 p-3 pb-2 space-y-3">
              <div className="space-y-1">
                <div className="px-2 pb-1 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                      Folders
                    </span>
                    <button
                      type="button"
                      onClick={toggleDefaultFolders}
                      className="rounded p-0.5 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
                      title={
                        isDefaultFoldersCollapsed
                          ? "Expand default folders"
                          : "Collapse default folders"
                      }
                    >
                      {isDefaultFoldersCollapsed ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronUp className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleOpenMailRules(null)}
                      className="rounded p-1 text-indigo-300 hover:text-indigo-200 hover:bg-slate-800 transition cursor-pointer"
                      title="Mail Rules — Manage auto-classify rules"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || runningManualRules || folderCounts.inbox === 0}
                      onClick={() => void handleQuickRunRulesOnInbox()}
                      className="rounded p-1 text-emerald-300 hover:text-emerald-200 hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                      title="Run enabled Mail Rules manually on Inbox now"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || folderCounts.inbox === 0}
                      onClick={() => autoOrganizeInbox()}
                      className="rounded p-1 text-amber-300 hover:text-amber-200 hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                      title="Auto-classify Inbox emails into temporary folders by subject & sender"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                    </button>
                    {hasAutoClassifiedFolders && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => resetAutoOrganized()}
                        className="rounded p-1 text-emerald-300 hover:text-emerald-200 hover:bg-slate-800 disabled:opacity-35 transition cursor-pointer"
                        title="Return all auto-classified emails back to Inbox & remove temporary folders"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openCompose("new", null)}
                      className="rounded bg-indigo-600 hover:bg-indigo-500 p-1 text-white shadow-sm transition cursor-pointer"
                      title="New Mail (Ctrl+N)"
                    >
                      <SquarePen className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={toggleFolderSidebar}
                      className="rounded p-1 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                      title="Collapse Folders (Alt+1)"
                    >
                      <PanelLeftClose className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {!isDefaultFoldersCollapsed &&
                  folderItems.map((f) => {
                    const active = folderFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        data-folder-id={f.id}
                        onClick={() => {
                          setFocusedPane("folders");
                          setFolderFilter(f.id);
                        }}
                        className={`w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition cursor-pointer ${
                          mailDrag?.overFolderId === f.id
                            ? "bg-emerald-500/25 text-emerald-100 border border-emerald-400 ring-1 ring-emerald-400/70"
                            : active
                              ? "bg-indigo-600/20 text-white border border-indigo-500/40"
                              : "text-slate-300 hover:bg-slate-800/70 border border-transparent"
                          }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className={active ? f.accent : "text-slate-400"}>{f.icon}</span>
                          <span className="truncate">{f.label}</span>
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${active ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-400"
                            }`}
                          title={`${f.unread} unread / ${f.count} total`}
                        >
                          {formatFolderBadge(f.count, f.unread)}
                        </span>
                      </button>
                    );
                  })}
              </div>

              {/* Custom User Folders Header (Fixed above scroll container; also acts as Root Drop Target) */}
              <div
                data-my-folder-root="true"
                className={`pt-2 border-t border-slate-800 px-2 flex items-center justify-between gap-1 rounded transition ${
                  folderDrag?.overPosition === "root"
                    ? "bg-emerald-500/20 ring-1 ring-emerald-400/70"
                    : ""
                }`}
              >
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                  My Folders
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAddingUnderParentId(null);
                      setNewFolderName("");
                      setNewFolderIcon("folder");
                    }}
                    className="rounded p-1 text-slate-400 hover:text-indigo-300 hover:bg-slate-800 transition cursor-pointer"
                    title="Create new top-level custom folder"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Scrollable Area: My Folders Tree Only */}
            <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-2 space-y-1">

                  {addingUnderParentId === null && (
                    <div className="px-1 space-y-1.5 pb-1">
                      <div className="flex items-center gap-1">
                        <input
                          autoFocus
                          type="text"
                          value={newFolderName}
                          onChange={(e) => setNewFolderName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleCreateFolderSubmit();
                            if (e.key === "Escape") setAddingUnderParentId(undefined);
                          }}
                          placeholder="Folder name..."
                          className="w-full min-w-0 rounded bg-slate-950 border border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleCreateFolderSubmit}
                          className="rounded bg-indigo-600 hover:bg-indigo-500 p-1 text-white cursor-pointer"
                          title="Create"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingUnderParentId(undefined)}
                          className="rounded bg-slate-800 hover:bg-slate-700 p-1 text-slate-300 cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="grid grid-cols-9 gap-0.5 rounded bg-slate-950/80 border border-slate-800 p-1">
                        {FOLDER_ICON_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setNewFolderIcon(opt.id)}
                            title={opt.label}
                            className={`rounded p-0.5 flex items-center justify-center transition cursor-pointer ${newFolderIcon === opt.id
                              ? "bg-indigo-600 text-white"
                              : "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                              }`}
                          >
                            {renderFolderIcon(opt.id, "w-3 h-3")}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {customFolders.length === 0 && addingUnderParentId === undefined ? (
                    <div className="px-2 py-1.5 text-[11px] text-slate-500">
                      Click + to add folders & nested subfolders.
                    </div>
                  ) : (
                    (() => {
                      const customIdSet = new Set(customFolders.map((f) => f.id));
                      const renderBranch = (
                        parentId: string | null,
                        depth: number
                      ): React.ReactNode => {
                        const children = customFolders.filter((f) =>
                          parentId === null
                            ? !f.parentId || !customIdSet.has(f.parentId)
                            : f.parentId === parentId
                        );
                        return children.map((cf, childIdx) => {
                          const active = folderFilter === cf.id;
                          const isRenaming = renamingFolderId === cf.id;
                          const hasChildren = customFolders.some(
                            (child) => child.parentId === cf.id
                          );
                          const isExpanded = !collapsedFolderIds.has(cf.id);
                          const canMoveUp = childIdx > 0;
                          const canMoveDown = childIdx < children.length - 1;
                          // Top-level custom folders align flush (10px = px-2.5) with system folders; only subfolders indent.
                          const paddingLeftPx = depth === 0 ? 10 : 10 + depth * 16;

                          return (
                            <div key={cf.id}>
                              {isRenaming ? (
                                <div
                                  style={{ paddingLeft: `${paddingLeftPx}px` }}
                                  className="pr-1 py-0.5 flex items-center gap-1"
                                >
                                  <input
                                    autoFocus
                                    type="text"
                                    value={renameDraft}
                                    onChange={(e) => setRenameDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") handleRenameFolderSubmit();
                                      if (e.key === "Escape") setRenamingFolderId(null);
                                    }}
                                    className="w-full min-w-0 rounded bg-slate-950 border border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={handleRenameFolderSubmit}
                                    className="rounded bg-indigo-600 hover:bg-indigo-500 p-1 text-white cursor-pointer"
                                    title="Save name"
                                  >
                                    <Check className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <div
                                  data-folder-id={cf.id}
                                  data-my-folder-id={cf.id}
                                  onMouseDown={(e) => handleMyFolderMouseDown(e, cf)}
                                  onClick={() => {
                                    if (folderJustDraggedRef.current) return;
                                    setFocusedPane("folders");
                                    setFolderFilter(cf.id);
                                  }}
                                  onContextMenu={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setFocusedPane("folders");
                                    setContextMenu({
                                      kind: "folder",
                                      x: e.clientX,
                                      y: e.clientY,
                                      folder: cf,
                                      canMoveUp,
                                      canMoveDown,
                                    });
                                  }}
                                  style={{ paddingLeft: `${paddingLeftPx}px` }}
                                  title={`${cf.name} (Drag to reorder or nest · Right-click for menu · F2 to rename)`}
                                  className={`relative group w-full flex items-center justify-between rounded-lg pr-2 py-1.5 text-xs font-medium transition cursor-pointer select-none ${
                                    folderDrag?.folder.id === cf.id
                                      ? "opacity-45 border border-dashed border-indigo-400/60"
                                      : folderDrag?.overFolderId === cf.id &&
                                          folderDrag.overPosition === "inside"
                                        ? "bg-emerald-500/25 text-emerald-100 border border-emerald-400 ring-1 ring-emerald-400/70"
                                        : mailDrag?.overFolderId === cf.id
                                          ? "bg-emerald-500/25 text-emerald-100 border border-emerald-400 ring-1 ring-emerald-400/70"
                                          : active
                                            ? "bg-indigo-600/20 text-white border border-indigo-500/40"
                                            : "text-slate-300 hover:bg-slate-800/70 border border-transparent"
                                    }`}
                                >
                                  {folderDrag?.overFolderId === cf.id &&
                                    folderDrag.overPosition === "before" && (
                                      <div
                                        style={{ left: `${Math.max(4, paddingLeftPx - 4)}px` }}
                                        className="pointer-events-none absolute -top-0.5 right-1 z-30 flex items-center"
                                      >
                                        <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.95)] shrink-0 -ml-1" />
                                        <span className="h-0.5 flex-1 bg-sky-400 rounded-full shadow-[0_0_6px_rgba(56,189,248,0.95)]" />
                                      </div>
                                    )}
                                  {folderDrag?.overFolderId === cf.id &&
                                    folderDrag.overPosition === "after" && (
                                      <div
                                        style={{ left: `${Math.max(4, paddingLeftPx - 4)}px` }}
                                        className="pointer-events-none absolute -bottom-0.5 right-1 z-30 flex items-center"
                                      >
                                        <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.95)] shrink-0 -ml-1" />
                                        <span className="h-0.5 flex-1 bg-sky-400 rounded-full shadow-[0_0_6px_rgba(56,189,248,0.95)]" />
                                      </div>
                                    )}
                                  <span className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={
                                        active ? "text-sky-400" : "text-slate-400"
                                      }
                                    >
                                      {renderFolderIcon(cf.icon, "w-4 h-4 shrink-0")}
                                    </span>
                                    <span className="truncate">{cf.name}</span>
                                    {hasChildren && (
                                      <button
                                        type="button"
                                        onClick={(e) => toggleTreeFolderExpand(cf.id, e)}
                                        className="p-0.5 rounded text-slate-400 hover:text-white cursor-pointer shrink-0"
                                        title={isExpanded ? "Collapse subfolders" : "Expand subfolders"}
                                      >
                                        {isExpanded ? (
                                          <ChevronDown className="w-3 h-3" />
                                        ) : (
                                          <ChevronRight className="w-3 h-3" />
                                        )}
                                      </button>
                                    )}
                                  </span>

                                  <span
                                    className={`ml-1 shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${active
                                      ? "bg-indigo-600 text-white"
                                      : "bg-slate-800 text-slate-400"
                                      }`}
                                    title={`${cf.unreadCount ?? 0} unread / ${cf.count} total`}
                                  >
                                    {formatFolderBadge(cf.count, cf.unreadCount ?? 0)}
                                  </span>
                                </div>
                              )}

                              {/* Inline Subfolder Input right beneath parent */}
                              {addingUnderParentId === cf.id && (
                                <div
                                  style={{ paddingLeft: `${(depth + 1) * 16 + 10}px` }}
                                  className="pr-1 py-1 space-y-1.5"
                                >
                                  <div className="flex items-center gap-1">
                                    <input
                                      autoFocus
                                      type="text"
                                      value={newFolderName}
                                      onChange={(e) => setNewFolderName(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") handleCreateFolderSubmit();
                                        if (e.key === "Escape")
                                          setAddingUnderParentId(undefined);
                                      }}
                                      placeholder="Subfolder name..."
                                      className="w-full min-w-0 rounded bg-slate-950 border border-emerald-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={handleCreateFolderSubmit}
                                      className="rounded bg-emerald-600 hover:bg-emerald-500 p-1 text-white cursor-pointer"
                                      title="Create subfolder"
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setAddingUnderParentId(undefined)}
                                      className="rounded bg-slate-800 hover:bg-slate-700 p-1 text-slate-300 cursor-pointer"
                                      title="Cancel"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                  <div className="grid grid-cols-9 gap-0.5 rounded bg-slate-950/80 border border-slate-800 p-1">
                                    {FOLDER_ICON_OPTIONS.map((opt) => (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => setNewFolderIcon(opt.id)}
                                        title={opt.label}
                                        className={`rounded p-0.5 flex items-center justify-center transition cursor-pointer ${newFolderIcon === opt.id
                                          ? "bg-emerald-600 text-white"
                                          : "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                                          }`}
                                      >
                                        {renderFolderIcon(opt.id, "w-3 h-3")}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {hasChildren && isExpanded && renderBranch(cf.id, depth + 1)}
                            </div>
                          );
                        });
                      };
                      return renderBranch(null, 0);
                    })()
                  )}
            </div>

            {/* Fixed Bottom: Import Local File */}
            <div className="shrink-0 p-3 pt-2 border-t border-slate-800">
              <button
                onClick={handlePickLocalAttachment}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-2 text-xs font-medium text-indigo-300 transition cursor-pointer"
                title="Pick any real file from Downloads/PC to test the Project Intake workflow"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Import Local File
              </button>
            </div>
          </aside>

          {/* Drag Resize Handle */}
          <div
            onMouseDown={handleStartFolderResize}
            onDoubleClick={() => {
              setFolderSidebarWidth(216);
              try {
                localStorage.setItem("marhhub_mail_folder_width", "216");
              } catch { }
            }}
            title="Drag to resize Mail Folders panel (Double-click to reset width)"
            className="w-1.5 shrink-0 cursor-col-resize bg-slate-800/80 hover:bg-indigo-500/70 active:bg-indigo-500 transition-colors"
          />
        </div>
      )}

      {/* Column 2: Resizable & Collapsible Message Stream + Top Bulk Action Bar + Sortable Date Column */}
      {isMailListCollapsed ? (
        <div
          onMouseDown={(e) => focusPane("messages", e)}
          className="relative w-9 shrink-0 border-r border-slate-800 bg-slate-900/60 py-2.5 px-1 flex flex-col items-center gap-2 select-none"
        >
          {focusedPane === "messages" && (
            <div className="pointer-events-none absolute inset-0 z-20 border-2 border-indigo-400/90" />
          )}
          <button
            type="button"
            onClick={toggleMailList}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Show Mail List (Alt+2)"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
          <span
            className="rounded-full bg-indigo-600/25 border border-indigo-500/40 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300"
            title={`${displayedMessages.length} message(s)`}
          >
            {displayedMessages.length}
          </span>
        </div>
      ) : (
        <div className="relative flex shrink-0 h-full min-h-0 overflow-hidden">
          <div
            style={{
              width: `${Math.round(mailListWidth / emailListZoom)}px`,
              ...(emailListZoom !== 1 ? { zoom: emailListZoom } : {}),
            }}
            onMouseDown={(e) => focusPane("messages", e)}
            className="relative shrink-0 h-full min-h-0 bg-slate-900/50 flex flex-col overflow-hidden"
          >
            {focusedPane === "messages" && (
              <div className="pointer-events-none absolute inset-0 z-20 border-2 border-indigo-400/90" />
            )}
            {(() => {
              // Recalculate button text threshold based on how many action buttons are visible
              const requiredExpandedWidth = folderFilter === "inbox" ? 505 : 575;
              const compactMailBar = mailListWidth < requiredExpandedWidth;
              const compactSearchBtn = mailListWidth < 390;
              const checkedIdSet = hasChecked ? new Set(checkedMsgIds) : null;
              const checkedHasUnread =
                Boolean(checkedIdSet) &&
                messages.some((m) => checkedIdSet!.has(m.id) && m.isUnread);
              return (
                <div className="px-3 pt-3 pb-2.5 border-b border-slate-800 space-y-2">
                  {/* Top Row: Flat Bulk Action Bar aligned on the same line as MAIL FOLDERS */}
                  <div className="pb-1 flex items-center gap-1.5 min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0">
                      <label
                        className="inline-flex items-center gap-1.5 cursor-pointer"
                        title="Select all visible messages"
                      >
                        <input
                          type="checkbox"
                          checked={allChecked}
                          disabled={messages.length === 0}
                          onChange={toggleSelectAll}
                          className="rounded border-slate-600 text-indigo-500 cursor-pointer disabled:opacity-40"
                        />
                        {!hasChecked && !compactMailBar && <span>All</span>}
                      </label>
                      {hasChecked && (
                        <div
                          className={`inline-flex items-center rounded-md border overflow-hidden transition ${
                            showOnlySelected
                              ? "bg-emerald-600 border-emerald-500 text-white"
                              : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setShowOnlySelected((prev) => !prev)}
                            title={
                              showOnlySelected
                                ? "Showing only selected messages (click to show all)"
                                : "Click to show only selected messages"
                            }
                            className={`px-1.5 py-0.5 text-[10.5px] font-semibold transition cursor-pointer ${
                              showOnlySelected
                                ? "hover:bg-emerald-500"
                                : "hover:bg-emerald-500/25"
                            }`}
                          >
                            {compactMailBar
                              ? `${checkedMsgIds.length}`
                              : `Selected (${checkedMsgIds.length})`}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCheckedMsgIds([]);
                              setShowOnlySelected(false);
                            }}
                            title="Clear selection"
                            className={`px-1 py-0.5 border-l transition cursor-pointer ${
                              showOnlySelected
                                ? "border-emerald-400/50 hover:bg-emerald-700 text-emerald-100"
                                : "border-emerald-500/30 hover:bg-emerald-500/30 text-emerald-300 hover:text-white"
                            }`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex items-center justify-end gap-1 overflow-hidden">
                      <select
                        value=""
                        disabled={!hasChecked || movableFolders.length === 0}
                        onChange={(e) => {
                          if (e.target.value) {
                            handleBulkMove(e.target.value);
                          }
                        }}
                        className={`${compactMailBar ? "w-14 shrink-0" : "min-w-0 flex-1 max-w-28"
                          } rounded bg-slate-900 border border-slate-700 px-1 py-0.5 text-[11px] text-sky-300 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed`}
                        title="Move selected messages to any folder"
                      >
                        <option value="">{compactMailBar ? "Move" : "Move to..."}</option>
                        {movableFolders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {folderPathLabels.get(f.id) || f.name}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={!hasChecked}
                        onClick={() => {
                          handleSetReadWithFilterNext(
                            checkedMsgIds,
                            !checkedHasUnread
                          );
                        }}
                        title={
                          checkedHasUnread || !hasChecked
                            ? "Mark selected messages as Read"
                            : "Mark selected messages as Unread"
                        }
                        className="shrink-0 inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed px-1.5 py-0.5 text-[11px] text-sky-300 cursor-pointer"
                      >
                        {checkedHasUnread || !hasChecked ? (
                          <MailOpen className="w-3 h-3 shrink-0" />
                        ) : (
                          <Mail className="w-3 h-3 shrink-0" />
                        )}
                        {!compactMailBar && (
                          <span>
                            {checkedHasUnread || !hasChecked ? "Read" : "Unread"}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={!hasChecked}
                        onClick={() => openExtractContactsDialog(checkedMsgIds)}
                        title="Extract email addresses from selected messages & register to People & Contacts"
                        className="shrink-0 inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-emerald-700/70 disabled:opacity-35 disabled:cursor-not-allowed px-1.5 py-0.5 text-[11px] text-emerald-300 cursor-pointer"
                      >
                        <UserPlus className="w-3 h-3 shrink-0" />
                        {!compactMailBar && <span>Contacts</span>}
                      </button>

                      {folderFilter !== "inbox" && (
                        <button
                          disabled={!hasChecked}
                          onClick={() => handleBulkMove("inbox")}
                          title="Restore selected messages to Inbox"
                          className="shrink-0 inline-flex items-center gap-1 rounded bg-emerald-600/80 hover:bg-emerald-500 disabled:opacity-35 disabled:cursor-not-allowed px-1.5 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3 shrink-0" />
                          {!compactMailBar && <span>Restore</span>}
                        </button>
                      )}
                      {folderFilter !== "saved" && folderFilter !== "trash" && (
                        <button
                          disabled={!hasChecked}
                          onClick={() => handleBulkMove("saved")}
                          title="Save (Archive) selected messages"
                          className="shrink-0 inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed px-1.5 py-0.5 text-[11px] text-emerald-300 cursor-pointer"
                        >
                          <BookmarkCheck className="w-3 h-3 shrink-0" />
                          {!compactMailBar && <span>Save</span>}
                        </button>
                      )}
                      {folderFilter !== "spam" && folderFilter !== "trash" && (
                        <button
                          disabled={!hasChecked}
                          onClick={() => handleBulkMove("spam")}
                          title="Mark selected messages as Spam"
                          className="shrink-0 inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed px-1.5 py-0.5 text-[11px] text-amber-300 cursor-pointer"
                        >
                          <ShieldAlert className="w-3 h-3 shrink-0" />
                          {!compactMailBar && <span>Spam</span>}
                        </button>
                      )}
                      {folderFilter !== "trash" ? (
                        <button
                          disabled={!hasChecked}
                          onClick={() => handleBulkMove("trash")}
                          title="Delete selected messages"
                          className="shrink-0 inline-flex items-center gap-1 rounded bg-rose-600/80 hover:bg-rose-500 disabled:opacity-35 disabled:cursor-not-allowed px-1.5 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3 shrink-0" />
                          {!compactMailBar && <span>Delete</span>}
                        </button>
                      ) : (
                        <>
                          <button
                            disabled={!hasChecked}
                            onClick={handleBulkDeleteForever}
                            title="Permanently delete selected messages"
                            className="shrink-0 inline-flex items-center gap-1 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-35 disabled:cursor-not-allowed px-1.5 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3 shrink-0" />
                            {!compactMailBar && <span>Purge</span>}
                          </button>
                          <button
                            disabled={messages.length === 0}
                            onClick={() => emptyTrash()}
                            className="shrink-0 inline-flex items-center gap-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/45 disabled:opacity-35 disabled:cursor-not-allowed px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 cursor-pointer"
                            title="Empty all Trash"
                          >
                            <X className="w-3 h-3 shrink-0" />
                            {!compactMailBar && <span>Empty</span>}
                          </button>
                        </>
                      )}
                    </div>

                    <div className="shrink-0 flex items-center gap-1 pl-1 border-l border-slate-800">
                      {isSmartTriageFolder && (
                        <button
                          type="button"
                          onClick={() => void handleOpenTriageLab()}
                          title={`Smart Triage Calibration Lab (Alt+L) — AI comparison & local self-learning model (Trained: ${triageModel.totalTrained})`}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20 transition cursor-pointer"
                        >
                          <Brain className="w-3 h-3 shrink-0" />
                          {!compactMailBar && <span>Lab</span>}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={toggleMailList}
                        className="inline-flex items-center justify-center rounded p-1 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                        title="Hide Mail List (Alt+2)"
                      >
                        <PanelLeftClose className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchDraft}
                        onChange={(e) => setSearchDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleRunSearch();
                          }
                        }}
                        placeholder="Search sender, subject, or file..."
                        className="w-full rounded-md bg-slate-950 border border-slate-800 pl-8 pr-7 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                      />
                      {(searchDraft || searchQuery || activeAdvFilterCount > 0) && (
                        <button
                          type="button"
                          onClick={handleClearSearch}
                          title="Clear search & filters"
                          className="absolute right-1.5 top-1 rounded p-0.5 text-slate-500 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAdvancedSearch((v) => !v)}
                      title="Advanced Search (Headers, AND/OR, Attachments, Date)"
                      className={`relative shrink-0 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition cursor-pointer ${
                        showAdvancedSearch || activeAdvFilterCount > 0
                          ? "bg-indigo-600/25 border-indigo-500/60 text-indigo-200 hover:bg-indigo-600/35"
                          : "bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      {activeAdvFilterCount > 0 && (
                        <span className="rounded-full bg-indigo-500 px-1 text-[9px] font-bold text-white leading-tight">
                          {activeAdvFilterCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRunSearch()}
                      title="Search messages (Enter)"
                      className="inline-flex items-center gap-1 shrink-0 rounded-md bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1 text-xs font-semibold text-white transition cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5 shrink-0" />
                      {!compactSearchBtn && <span>Search</span>}
                    </button>
                  </div>

                  {showAdvancedSearch && (
                    <AdvancedSearchPanel
                      value={advancedSearch}
                      folderOptions={searchFolderOptions.map((opt) => ({
                        ...opt,
                        label: opt.isSystem
                          ? opt.label
                          : folderPathLabels.get(opt.id) || opt.label,
                      }))}
                      currentFolderId={folderFilter}
                      onChange={setAdvancedSearch}
                      onSearch={() => handleRunSearch()}
                      onReset={handleResetAdvancedSearch}
                      onClose={() => setShowAdvancedSearch(false)}
                    />
                  )}

                  {!showAdvancedSearch && activeAdvChips.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {activeAdvChips.map((chip, i) => (
                        <button
                          key={`${chip}-${i}`}
                          type="button"
                          onClick={() => setShowAdvancedSearch(true)}
                          title="Click to edit advanced search filters"
                          className="inline-flex items-center rounded bg-indigo-600/20 border border-indigo-500/40 px-1.5 py-0.5 text-[10px] font-medium text-indigo-200 hover:bg-indigo-600/30 transition cursor-pointer max-w-full truncate"
                        >
                          <span className="truncate">{chip}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={handleResetAdvancedSearch}
                        className="text-[10px] text-slate-400 hover:text-rose-300 underline cursor-pointer ml-0.5"
                      >
                        Reset
                      </button>
                    </div>
                  )}

                  {/* Multi-Attribute Combo Box Filter Bar (Account + Triage + Multi-Select Tag + Unread Toggle) */}
                  <div className="space-y-1 pt-0.5">
                    <div className="flex items-center gap-1">
                      <div
                        className={`grid gap-1 flex-1 min-w-0 ${
                          isSmartTriageFolder ? "grid-cols-3" : "grid-cols-2"
                        }`}
                      >
                        {/* 1. Account Combo */}
                        <select
                          value={accountFilter}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAccountFilter(val);
                            if (val !== "all" && providerFilter !== "all") {
                              setProviderFilter("all");
                            }
                          }}
                          title="Filter by configured Email Account"
                          className={`w-full min-w-0 rounded-md border px-1.5 py-1 text-[11px] font-medium focus:outline-none cursor-pointer truncate ${
                            accountFilter !== "all"
                              ? "bg-cyan-500/20 border-cyan-500/60 text-cyan-200"
                              : "bg-slate-950 border-slate-800 text-slate-300"
                          }`}
                        >
                          <option value="all">Account: All</option>
                          {accountFilterOptions.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {acc.label} ({acc.count})
                            </option>
                          ))}
                        </select>

                        {/* 2. Triage Combo */}
                        {isSmartTriageFolder && (
                          <select
                            value={smartTriageFilter}
                            onChange={(e) =>
                              setSmartTriageFilter(e.target.value as SmartTriageFilter)
                            }
                            title="Filter by Smart Triage category (Reply / Info / Promo / Spam)"
                            className={`w-full min-w-0 rounded-md border px-1.5 py-1 text-[11px] font-medium focus:outline-none cursor-pointer truncate ${
                              smartTriageFilter === "reply"
                                ? "bg-rose-500/15 border-rose-500/50 text-rose-200"
                                : smartTriageFilter === "updates"
                                  ? "bg-amber-500/15 border-amber-500/50 text-amber-200"
                                  : smartTriageFilter === "spam"
                                    ? "bg-orange-500/15 border-orange-500/50 text-orange-200"
                                    : smartTriageFilter === "promo"
                                      ? "bg-slate-800 border-slate-500 text-slate-100"
                                      : "bg-slate-950 border-slate-800 text-slate-300"
                            }`}
                          >
                            <option value="all">Triage: All ({triageCounts.all})</option>
                            <option value="reply">Reply ({triageCounts.reply})</option>
                            <option value="updates">Info ({triageCounts.updates})</option>
                            <option value="promo">Promo ({triageCounts.promo})</option>
                            <option value="spam">Spam ({triageCounts.spam})</option>
                          </select>
                        )}

                        {/* 3. Multi-Select Tag Combo Box */}
                        <div ref={tagComboRef} className="relative min-w-0">
                          <button
                            type="button"
                            onClick={() => setTagComboOpen((v) => !v)}
                            title={
                              selectedTagFilters.length === 0
                                ? "Filter by Tags / Starred (multi-select)"
                                : `Selected tags: ${selectedTagFilters
                                    .map((t) => (t === "__starred__" ? "★ Starred" : t))
                                    .join(", ")}`
                            }
                            className={`w-full min-w-0 flex items-center justify-between gap-1 rounded-md border px-1.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                              selectedTagFilters.length > 0
                                ? "bg-indigo-500/20 border-indigo-500/60 text-indigo-200"
                                : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700"
                            }`}
                          >
                            <span className="truncate">
                              {selectedTagFilters.length === 0
                                ? "Tag: All"
                                : selectedTagFilters.length === 1
                                  ? selectedTagFilters[0] === "__starred__"
                                    ? "★ Starred"
                                    : `Tag: ${selectedTagFilters[0]}`
                                  : `Tags (${selectedTagFilters.length})`}
                            </span>
                            <ChevronDown className="w-3 h-3 shrink-0 opacity-75" />
                          </button>

                          {tagComboOpen && (
                            <div className="absolute right-0 top-full mt-1 z-50 w-52 max-h-64 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950 shadow-2xl p-1.5 space-y-0.5">
                              <div className="flex items-center justify-between px-1.5 pb-1 mb-1 border-b border-slate-800 text-[10px] text-slate-400">
                                <span className="font-semibold uppercase tracking-wider">
                                  Tags (Multi-select)
                                </span>
                                {selectedTagFilters.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedTagFilters([])}
                                    className="text-rose-300 hover:text-rose-200 cursor-pointer"
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>
                              <label className="flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-slate-800/80 text-xs cursor-pointer select-none">
                                <span className="inline-flex items-center gap-1.5 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={selectedTagFilters.includes("__starred__")}
                                    onChange={() =>
                                      setSelectedTagFilters((prev) =>
                                        prev.includes("__starred__")
                                          ? prev.filter((x) => x !== "__starred__")
                                          : [...prev, "__starred__"]
                                      )
                                    }
                                    className="rounded border-slate-600 bg-slate-800 text-amber-500"
                                  />
                                  <Star className="w-3 h-3 text-amber-400 shrink-0" />
                                  <span className="truncate text-slate-200">Starred / Important</span>
                                </span>
                                <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                                  {starredCount}
                                </span>
                              </label>
                              {tagFilterOptions.map((t) => {
                                const checked = selectedTagFilters.includes(t.label);
                                return (
                                  <label
                                    key={t.label}
                                    className="flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-slate-800/80 text-xs cursor-pointer select-none"
                                  >
                                    <span className="inline-flex items-center gap-1.5 min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() =>
                                          setSelectedTagFilters((prev) =>
                                            prev.includes(t.label)
                                              ? prev.filter((x) => x !== t.label)
                                              : [...prev, t.label]
                                          )
                                        }
                                        className="rounded border-slate-600 bg-slate-800 text-indigo-500"
                                      />
                                      <span className="truncate text-slate-200">{t.label}</span>
                                    </span>
                                    <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                                      {t.count}
                                    </span>
                                  </label>
                                );
                              })}
                              {tagFilterOptions.length === 0 && (
                                <div className="px-1.5 py-1 text-[11px] text-slate-500">
                                  No custom tags yet.
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 4. Unread Toggle Switch */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={statusFilter === "unread"}
                        onClick={() =>
                          setStatusFilter((prev) => (prev === "unread" ? "all" : "unread"))
                        }
                        title={`Toggle unread-only filter (${unreadCount} unread)`}
                        className={`shrink-0 inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition cursor-pointer select-none ${
                          statusFilter === "unread"
                            ? "bg-sky-500/20 border-sky-400/70 text-sky-200"
                            : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                        }`}
                      >
                        <span
                          className={`relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-full transition-colors ${
                            statusFilter === "unread" ? "bg-sky-500" : "bg-slate-700"
                          }`}
                        >
                          <span
                            className={`inline-block h-2.5 w-2.5 rounded-full bg-white shadow-sm transition-transform ${
                              statusFilter === "unread" ? "translate-x-3" : "translate-x-0.5"
                            }`}
                          />
                        </span>
                        <span>Unread</span>
                      </button>
                    </div>

                    {/* Conditional Compact Row: only visible when multi-selected tag chips exist */}
                    {selectedTagFilters.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {selectedTagFilters.map((tf) => (
                          <span
                            key={tf}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium bg-indigo-500/20 border border-indigo-500/40 text-indigo-200"
                          >
                            <span>{tf === "__starred__" ? "★ Starred" : tf}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedTagFilters((prev) => prev.filter((x) => x !== tf))
                              }
                              className="hover:text-rose-300 cursor-pointer"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Dedicated Column Header Row with Clickable Date Sort */}
            <div className="px-3 py-1.5 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400 select-none">
              <span>Message ({displayedMessages.length})</span>
              <button
                type="button"
                onClick={() =>
                  setDateSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))
                }
                className="inline-flex items-center justify-end gap-1 text-slate-300 hover:text-indigo-300 transition cursor-pointer"
                title={
                  dateSortOrder === "desc"
                    ? "Sorted by newest first (click for oldest first)"
                    : "Sorted by oldest first (click for newest first)"
                }
              >
                <span>Date</span>
                {dateSortOrder === "desc" ? (
                  <ArrowDown className="w-3 h-3 text-indigo-400" />
                ) : (
                  <ArrowUp className="w-3 h-3 text-indigo-400" />
                )}
              </button>
            </div>

            <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
              {listLoading && listLoadDisplay && (
                <div className="shrink-0 px-3 py-2 bg-indigo-950/75 border-b border-indigo-500/40 space-y-1.5 z-10">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-indigo-200 font-medium truncate">
                      <RefreshCw className="w-3 h-3 animate-spin text-indigo-400 shrink-0" />
                      <span className="truncate">
                        Loading {listLoading.label}
                        {listLoading.expectedCount > 0
                          ? ` (${listLoading.expectedCount.toLocaleString()} mails)`
                          : ""}
                        ...
                      </span>
                    </span>
                    <span className="font-mono text-[10px] text-indigo-300 shrink-0">
                      {listLoadDisplay.percent}% · {listLoadDisplay.elapsedSec}s
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                    <div
                      style={{ width: `${listLoadDisplay.percent}%` }}
                      className="h-full rounded-full bg-linear-to-r from-indigo-500 via-sky-400 to-indigo-400 transition-[width] duration-100 ease-out"
                    />
                  </div>
                </div>
              )}

              <div
                ref={mailListRef}
                onScroll={(e) => setListScrollTop(e.currentTarget.scrollTop)}
                className="flex-1 min-h-0 overflow-y-auto"
              >
                {displayedMessages.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    {showOnlySelected ? (
                      "No selected messages."
                    ) : (
                      <>
                        No messages in{" "}
                        <strong className="text-slate-400">{activeFolderLabel}</strong>.
                      </>
                    )}
                  </div>
                ) : (
                  <div style={{ height: `${virtualRange.totalHeight}px`, position: "relative" }}>
                    <div
                      style={{
                        transform: `translateY(${virtualRange.offsetY}px)`,
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                      }}
                      className="divide-y divide-slate-800/70"
                    >
                      {virtualRange.items.map((msg, localIdx) => {
                        const msgIdx = virtualRange.startIdx + localIdx;
                        const isSelected = selectedMessage?.id === msg.id;
                        const isChecked = checkedMsgIdSet.has(msg.id);
                        const dateOnly = msg.receivedAt.slice(5, 10);
                        const timeOnly = msg.receivedAt.slice(11, 16);
                        return (
                          <div
                            key={msg.id}
                            data-msg-id={msg.id}
                            style={{ height: `${MAIL_ROW_HEIGHT}px` }}
                            onMouseDown={(e) => handleMailRowMouseDown(e, msg)}
                            onClick={(e) => {
                              if (justFinishedMailDragRef.current) return;
                              setFocusedPane("messages");
                              lastSelectedListIndexRef.current = msgIdx;
                              if (e.shiftKey) {
                                e.preventDefault();
                                const anchorId =
                                  selectionAnchorIdRef.current || selectedMessage?.id || msg.id;
                                selectionAnchorIdRef.current = anchorId;
                                const anchorIdx = displayedMessages.findIndex((m) => m.id === anchorId);
                                const safeAnchor = anchorIdx >= 0 ? anchorIdx : msgIdx;
                                const lo = Math.min(safeAnchor, msgIdx);
                                const hi = Math.max(safeAnchor, msgIdx);
                                const rangeIds = displayedMessages.slice(lo, hi + 1).map((m) => m.id);
                                setCheckedMsgIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
                                setSelectedMessageId(msg.id);
                              } else if (e.ctrlKey || e.metaKey) {
                                selectionAnchorIdRef.current = msg.id;
                                setCheckedMsgIds((prev) =>
                                  prev.includes(msg.id)
                                    ? prev.filter((id) => id !== msg.id)
                                    : [...prev, msg.id]
                                );
                                setSelectedMessageId(msg.id);
                              } else {
                                selectionAnchorIdRef.current = msg.id;
                                setSelectedMessageId(msg.id);
                              }
                            }}
                            onDoubleClick={(e) => {
                              if ((e.target as HTMLElement).closest("button, input")) return;
                              if (folderFilter === "draft") {
                                openCompose("draft", msg);
                              } else {
                                void adapter
                                  .openViewerWindow(msg.id, msg.subject)
                                  .catch((err: unknown) => {
                                    showToast(
                                      `Failed to open Email Viewer: ${
                                        err instanceof Error ? err.message : String(err)
                                      }`
                                    );
                                  });
                              }
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setFocusedPane("messages");
                              setSelectedMessageId(msg.id);
                              const targetIds =
                                checkedMsgIdSet.has(msg.id) && checkedMsgIds.length > 1
                                  ? checkedMsgIds
                                  : [msg.id];
                              setContextMenu({
                                kind: "mail-item",
                                x: e.clientX,
                                y: e.clientY,
                                message: msg,
                                targetIds,
                              });
                            }}
                            className={`w-full text-left px-3 py-2 transition cursor-pointer flex items-start gap-2 select-none overflow-hidden ${
                              isSelected && isChecked
                                ? "bg-emerald-500/20 border-l-4 border-l-indigo-400 ring-1 ring-inset ring-emerald-400/70"
                                : isSelected
                                  ? "bg-indigo-600/25 border-l-4 border-l-indigo-400 ring-1 ring-inset ring-indigo-400/50 shadow-[inset_0_0_24px_rgba(99,102,241,0.18)]"
                                  : isChecked
                                    ? "bg-emerald-500/15 border-l-4 border-l-emerald-400/90 hover:bg-emerald-500/20"
                                    : "border-l-4 border-l-transparent hover:bg-slate-800/50"
                            }`}
                          >
                            <div className="pt-0.5 shrink-0" onClick={(e) => toggleMessageCheck(msg.id, e)}>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => { }}
                                className="rounded border-slate-600 text-indigo-500 cursor-pointer"
                              />
                            </div>

                            {/* Message Column */}
                            <div
                              className="min-w-0 flex-1"
                              style={{
                                fontFamily:
                                  emailFontByLang[
                                    detectEmailLanguage(
                                      `${msg.subject || ""} ${msg.senderName || ""} ${msg.snippet || ""}`
                                    )
                                  ],
                              }}
                            >
                              <div className="flex items-center gap-1.5 mb-0.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSetReadWithFilterNext([msg.id], !msg.isUnread);
                                  }}
                                  title={msg.isUnread ? "Unread (Click to mark Read)" : "Read (Click to mark Unread)"}
                                  className="shrink-0 p-0.5 rounded-full hover:bg-slate-700/70 transition cursor-pointer"
                                >
                                  <span
                                    className={`block w-2 h-2 rounded-full ${
                                      msg.isUnread
                                        ? "bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)]"
                                        : "border border-slate-600 bg-transparent"
                                    }`}
                                  />
                                </button>
                                <ProviderBadge
                                  provider={msg.provider}
                                  kind={msg.kind}
                                  accountId={msg.accountId}
                                />
                                <span
                                  className={`text-xs truncate ${
                                    isSelected
                                      ? "font-bold text-white"
                                      : msg.isUnread
                                        ? "font-bold text-white"
                                        : "font-medium text-slate-300"
                                  }`}
                                >
                                  {msg.senderName}
                                </span>
                                {isSmartTriageFolder &&
                                  (() => {
                                    const tr = triageByMsgId.get(msg.id);
                                    if (!tr) return null;
                                    const rev = triageReviewed[msg.id];
                                    const bucketLabel = (b: SmartTriageBucket) =>
                                      b === "reply"
                                        ? "Reply"
                                        : b === "updates"
                                          ? "Info"
                                          : b === "spam"
                                            ? "Spam"
                                            : "Promo";
                                    const badgeCls =
                                      tr.bucket === "reply"
                                        ? "bg-rose-500/15 border-rose-500/40 text-rose-300"
                                        : tr.bucket === "updates"
                                          ? "bg-amber-500/15 border-amber-500/35 text-amber-300"
                                          : tr.bucket === "spam"
                                            ? "bg-orange-500/15 border-orange-500/40 text-orange-300"
                                            : "bg-slate-800 border-slate-700 text-slate-400";
                                    const label = bucketLabel(tr.bucket);
                                    const isUpdated = Boolean(rev?.changed);
                                    const updatedTooltip =
                                      isUpdated && rev?.prevBucket
                                        ? ` · Updated by ${rev.source === "ai" ? "AI Lab" : "User"}: ${bucketLabel(rev.prevBucket)} → ${bucketLabel(rev.bucket)}`
                                        : rev
                                          ? ` · Verified by ${rev.source === "ai" ? "AI Lab" : "User"}`
                                          : "";
                                    return (
                                      <span
                                        title={`Smart Triage: ${label} (${tr.reason})${updatedTooltip} — Right-click to change`}
                                        className={`shrink-0 inline-flex items-center gap-0.5 rounded border px-1 py-0.2 text-[9px] font-semibold ${badgeCls} ${
                                          isUpdated ? "ring-1 ring-emerald-400/70" : ""
                                        }`}
                                      >
                                        <span>{label}</span>
                                        {isUpdated && (
                                          <span
                                            className="text-emerald-300 font-bold"
                                            aria-label="Updated by Smart Triage"
                                          >
                                            ↻
                                          </span>
                                        )}
                                      </span>
                                    );
                                  })()}
                                {isSelected && (
                                  <span className="ml-auto shrink-0 inline-flex items-center gap-0.5 rounded bg-indigo-500/35 border border-indigo-400/60 px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider text-indigo-100">
                                    <Eye className="w-2.5 h-2.5 text-indigo-200" />
                                    Viewing
                                  </span>
                                )}
                              </div>
                              <div
                                className={`text-xs line-clamp-1 ${
                                  msg.isUnread
                                    ? "font-bold text-slate-50"
                                    : "font-normal text-slate-300"
                                }`}
                              >
                                {msg.subject}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1 leading-snug">
                                {buildCleanPreview(msg.snippet, msg.bodyText)}
                              </div>
                              {(msg.intakeCount > 0 || (msg.tags && msg.tags.length > 0)) && (
                                <div className="flex items-center gap-1.5 mt-1 overflow-hidden">
                                  {msg.intakeCount > 0 && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-300 shrink-0">
                                      <CheckCircle2 className="w-2.5 h-2.5" />
                                      Saved ({msg.intakeCount})
                                    </span>
                                  )}
                                  {(msg.tags || []).slice(0, 3).map((t) => {
                                    const ts = getTagStyle(t, emailPrefs.customTags);
                                    return (
                                      <span
                                        key={t}
                                        title={
                                          ts.isOrphaned
                                            ? `${t} (Archived tag — removed from Preferences)`
                                            : t
                                        }
                                        className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.2 text-[9px] font-semibold truncate max-w-22 ${ts.pill}`}
                                      >
                                        <TagShapeGlyph
                                          shape={ts.shape}
                                          className={`w-2.5 h-2.5 shrink-0 ${ts.text}`}
                                        />
                                        <span className="truncate">{t}</span>
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {/* Dedicated Date/Time + Attachment + Star Column */}
                            <div
                              className="w-20 shrink-0 text-right pt-0.5 font-mono leading-tight flex flex-col items-end"
                              title={msg.receivedAt.slice(0, 19).replace("T", " ")}
                            >
                              <div className="flex items-center justify-end gap-1 text-[11px] font-medium text-slate-300">
                                {msg.attachments.length > 0 && (
                                  <span
                                    className="inline-flex items-center gap-0.5 text-[10px] text-indigo-300 shrink-0"
                                    title={`${msg.attachments.length} attachment(s)`}
                                  >
                                    <Paperclip className="w-2.5 h-2.5 text-indigo-400" />
                                    {msg.attachments.length}
                                  </span>
                                )}
                                <span>{dateOnly}</span>
                              </div>
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {timeOnly}
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSetStarredWithFilterNext([msg.id], !msg.isStarred);
                                }}
                                title={msg.isStarred ? "Remove Important" : "Mark as Important"}
                                className={`mt-1 p-0.5 rounded transition cursor-pointer ${
                                  msg.isStarred
                                    ? "text-amber-400 hover:text-amber-300"
                                    : "text-slate-600 hover:text-amber-300"
                                }`}
                              >
                                <Star
                                  className="w-3.5 h-3.5"
                                  fill={msg.isStarred ? "currentColor" : "none"}
                                />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Drag Resize Handle between Mail List & Mail Viewer */}
          <div
            onMouseDown={handleStartMailListResize}
            onDoubleClick={() => {
              setMailListWidth(410);
              try {
                localStorage.setItem("marhhub_mail_list_width", "410");
              } catch { }
            }}
            title="Drag to resize Mail List panel (Double-click to reset width)"
            className="w-1.5 shrink-0 cursor-col-resize bg-slate-800/80 hover:bg-indigo-500/70 active:bg-indigo-500 transition-colors"
          />
        </div>
      )}
        </>
      )}

      {/* Column 3: Maximized-Height Message Viewer + Same-Line Title/Actions + Compact Intake Dock */}
      <div
        onMouseDown={(e) => focusPane("viewer", e)}
        onContextMenu={(e) => {
          if (!selectedMessage) return;
          const target = e.target as HTMLElement | null;
          if (
            target &&
            (target.tagName === "INPUT" ||
              target.tagName === "TEXTAREA" ||
              target.isContentEditable)
          ) {
            return;
          }
          e.preventDefault();
          setContextMenu({
            kind: "mail-view",
            x: e.clientX,
            y: e.clientY,
            message: selectedMessage,
          });
        }}
        className="@container relative flex-1 flex flex-col min-w-0 min-h-0 bg-slate-950"
      >
        {focusedPane === "viewer" && (
          <div className="pointer-events-none absolute inset-0 z-20 border-2 border-indigo-400/90" />
        )}
        {!selectedMessage ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-sm text-slate-500">
            <div>Select a message to view, classify, or save its attachments to a project.</div>
            {isViewerFullMode && (
              <button
                type="button"
                onClick={() => setIsViewerFullMode(false)}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Exit Full Mode (Alt+F)</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Compact Header: Title & Action Buttons on the EXACT SAME LINE */}
            <div
              style={{ fontFamily: selectedMessageFontStack }}
              className="shrink-0 px-4 py-2.5 border-b border-slate-800 bg-slate-900/40 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  className="text-base font-bold text-slate-100 truncate min-w-0"
                  title={selectedMessage.subject}
                >
                  {selectedMessage.subject}
                </h2>

                {/* Single-Message Triage & Reply Action Bar (Auto-collapses labels to icons on narrow widths) */}
                <div className="flex items-center gap-1 shrink-0">
                  <div className="flex items-center gap-0.5 pr-1 mr-0.5 border-r border-slate-800">
                    {folderFilter === "draft" ? (
                      <button
                        type="button"
                        onClick={() => openCompose("draft", selectedMessage)}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-600 hover:bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white transition cursor-pointer"
                        title="Continue editing this draft"
                      >
                        <SquarePen className="w-3.5 h-3.5 shrink-0" />
                        <span>Edit Draft</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openCompose("reply", selectedMessage)}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-indigo-600/30 border border-slate-700 hover:border-indigo-500/50 px-2 py-1 text-xs font-medium text-slate-200 transition cursor-pointer"
                          title="Reply to Sender"
                        >
                          <Reply className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span className="hidden @[700px]:inline">Reply</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openCompose("reply-all", selectedMessage)}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-indigo-600/30 border border-slate-700 hover:border-indigo-500/50 px-2 py-1 text-xs font-medium text-slate-200 transition cursor-pointer"
                          title="Reply All"
                        >
                          <ReplyAll className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openCompose("forward", selectedMessage)}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-indigo-600/30 border border-slate-700 hover:border-indigo-500/50 px-2 py-1 text-xs font-medium text-slate-200 transition cursor-pointer"
                          title="Forward"
                        >
                          <Forward className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        </button>
                      </>
                    )}
                  </div>

                  {movableFolders.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          moveWithNeighbor([selectedMessage.id], e.target.value);
                        }
                      }}
                      className="w-16 @[700px]:w-auto @[700px]:max-w-40 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-1.5 @[700px]:px-2 py-1 text-xs text-sky-300 cursor-pointer"
                      title="Move message to any folder"
                    >
                      <option value="">Move...</option>
                      {movableFolders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {folderPathLabels.get(f.id) || f.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {folderFilter === "trash" ? (
                    <>
                      <button
                        onClick={() =>
                          moveWithNeighbor([selectedMessage.id], "inbox")
                        }
                        title="Restore to Inbox"
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-500 px-2 py-1 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden @[700px]:inline">Restore</span>
                      </button>
                      <button
                        onClick={() =>
                          purgeWithNeighbor([selectedMessage.id])
                        }
                        title="Delete Forever"
                        className="inline-flex items-center gap-1 rounded-md bg-rose-600/90 hover:bg-rose-500 px-2 py-1 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden @[700px]:inline">Delete Forever</span>
                      </button>
                    </>
                  ) : folderFilter === "spam" ? (
                    <>
                      <button
                        onClick={() =>
                          moveWithNeighbor([selectedMessage.id], "inbox")
                        }
                        title="Not Spam (Restore to Inbox)"
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-500 px-2 py-1 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden @[700px]:inline">Not Spam</span>
                      </button>
                      <button
                        onClick={() =>
                          moveWithNeighbor([selectedMessage.id], "trash")
                        }
                        title="Move to Trash"
                        className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-rose-900/60 border border-slate-700 hover:border-rose-500/40 px-2 py-1 text-xs font-medium text-rose-300 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden @[700px]:inline">Delete</span>
                      </button>
                    </>
                  ) : (
                    <>
                      {folderFilter !== "saved" && (
                        <button
                          onClick={() =>
                            moveWithNeighbor([selectedMessage.id], "saved")
                          }
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 px-2 py-1 text-xs font-semibold text-emerald-300 transition cursor-pointer"
                          title="Move to Saved folder"
                        >
                          <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden @[700px]:inline">Save</span>
                        </button>
                      )}

                      <button
                        onClick={() =>
                          moveWithNeighbor([selectedMessage.id], "spam")
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-amber-950/60 border border-slate-700 hover:border-amber-500/40 px-2 py-1 text-xs font-medium text-amber-300 transition cursor-pointer"
                        title="Mark as Spam"
                      >
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden @[700px]:inline">Spam</span>
                      </button>

                      <button
                        onClick={() =>
                          moveWithNeighbor([selectedMessage.id], "trash")
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 px-2 py-1 text-xs font-medium text-rose-300 transition cursor-pointer"
                        title="Move to Trash (recoverable)"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden @[700px]:inline">Delete</span>
                      </button>
                    </>
                  )}

                  {/* Email Post-it Memo Button (click to create or toggle Post-its) */}
                  <div className="inline-flex items-stretch shrink-0 h-7">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedMessageMemos.length === 0) {
                          handleSpawnPostItMemo();
                        } else {
                          setPostItsVisible((v) => !v);
                        }
                      }}
                      className={`inline-flex items-center gap-1 border px-2 py-1 text-xs font-medium transition cursor-pointer shrink-0 ${
                        selectedMessageMemos.length > 0 ? "rounded-l-md" : "rounded-md"
                      } ${
                        selectedMessageMemos.length > 0 && postItsVisible
                          ? "bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-200"
                          : selectedMessageMemos.length > 0
                            ? "bg-amber-500/10 hover:bg-amber-500/20 border-amber-400/35 text-amber-300"
                            : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
                      }`}
                      title={
                        selectedMessageMemos.length === 0
                          ? "Add a Post-it memo on this email"
                          : postItsVisible
                            ? "Hide Post-it memos"
                            : "Show Post-it memos"
                      }
                    >
                      <StickyNote className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="hidden @[720px]:inline">Memo</span>
                      {selectedMessageMemos.length > 0 && (
                        <span className="px-1 rounded bg-amber-500/25 text-[10px] font-bold">
                          {selectedMessageMemos.length}
                        </span>
                      )}
                    </button>
                    {selectedMessageMemos.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSpawnPostItMemo()}
                        className="inline-flex items-center justify-center rounded-r-md border border-l-0 border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/30 px-1.5 text-amber-200 transition cursor-pointer"
                        title="Add new Post-it memo"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {/* Split Open Button: Default opens Standalone Email Viewer; Chevron chooses Viewer or Original Web */}
                  <div
                    ref={viewerOpenMenuRef}
                    className="relative inline-flex items-stretch shrink-0 h-7"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setViewerOpenMenuOpen(false);
                        adapter
                          .openViewerWindow(selectedMessage.id, selectedMessage.subject)
                          .catch((err) =>
                            showToast(
                              `Failed to open viewer: ${err instanceof Error ? err.message : String(err)}`
                            )
                          );
                      }}
                      className="h-full inline-flex items-center gap-1 rounded-l-md bg-slate-900 hover:bg-slate-800 border border-slate-700 px-2 text-xs font-medium text-slate-200 transition cursor-pointer"
                      title="Open in Standalone Viewer Window"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span className="hidden @[760px]:inline">Viewer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewerOpenMenuOpen((v) => !v)}
                      className="h-full inline-flex items-center justify-center rounded-r-md bg-slate-900 hover:bg-slate-800 border-y border-r border-slate-700 px-1.5 text-slate-400 hover:text-white transition cursor-pointer"
                      title="Choose Viewer Window or Open Original Web"
                    >
                      <ChevronDown
                        className={`w-3 h-3 transition-transform ${viewerOpenMenuOpen ? "rotate-180" : ""}`}
                      />
                    </button>

                    {viewerOpenMenuOpen && (
                      <div
                        onMouseDown={(e) => e.stopPropagation()}
                        className="absolute right-0 top-full mt-1 w-48 rounded-lg bg-slate-900 border border-slate-700 shadow-2xl p-1 z-50 space-y-0.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setViewerOpenMenuOpen(false);
                            adapter
                              .openViewerWindow(
                                selectedMessage.id,
                                selectedMessage.subject
                              )
                              .catch((err) =>
                                showToast(
                                  `Failed to open viewer: ${err instanceof Error ? err.message : String(err)}`
                                )
                              );
                          }}
                          className="w-full rounded-md px-2.5 py-1.5 flex items-center justify-between gap-2 text-slate-100 hover:bg-slate-800 transition cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Eye className="w-3.5 h-3.5 text-indigo-400" />
                            <span>Open in Viewer</span>
                          </span>
                          <span className="rounded bg-indigo-600/25 px-1 text-[9px] font-semibold text-indigo-300">
                            Default
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={!selectedMessage.deepLinkUrl}
                          onClick={() => {
                            if (!selectedMessage.deepLinkUrl) return;
                            setViewerOpenMenuOpen(false);
                            adapter.openExternalUrl(selectedMessage.deepLinkUrl);
                          }}
                          className="w-full rounded-md px-2.5 py-1.5 flex items-center gap-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                          title={
                            selectedMessage.deepLinkUrl
                              ? "Open original web thread in browser"
                              : "No original web URL available for this message"
                          }
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                          <span>Open Original Web</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Full Mode Toggle (Alt+F) */}
                  <button
                    type="button"
                    onClick={() => setIsViewerFullMode((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition cursor-pointer shrink-0 ${
                      isViewerFullMode
                        ? "bg-indigo-600/25 border-indigo-500/60 text-indigo-200 hover:bg-indigo-600/35"
                        : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300 hover:text-white"
                    }`}
                    title={
                      isViewerFullMode
                        ? "Exit Mail Viewer Full Mode (Alt+F)"
                        : "Mail Viewer Full Mode (Alt+F)"
                    }
                  >
                    {isViewerFullMode ? (
                      <Minimize2 className="w-3.5 h-3.5 text-indigo-300" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span className="hidden @[840px]:inline">
                      {isViewerFullMode ? "Exit Full" : "Full"}
                    </span>
                  </button>
                </div>
              </div>

              {/* Clickable 1-Line Sender & Timestamp Row -> Expands Full Header Details */}
              <div
                onClick={() => setShowHeaderDetails((v) => !v)}
                className="flex flex-wrap items-center gap-2 text-xs text-slate-400 rounded-md px-1.5 py-1 -mx-1.5 hover:bg-slate-800/60 transition cursor-pointer select-none"
                title="Click to toggle full email header details"
              >
                <ProviderBadge
                  provider={selectedMessage.provider}
                  kind={selectedMessage.kind}
                  accountId={selectedMessage.accountId}
                />
                <span className="text-slate-200 font-medium">
                  {selectedMessage.senderName}
                </span>
                <span className="truncate">
                  &lt;{selectedMessage.senderAddress}&gt; · {selectedMessage.senderOrg}
                </span>
                {selectedMessage.senderAddress &&
                  selectedMessage.senderAddress.includes("@") && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleSaveSenderToContacts(selectedMessage);
                      }}
                      title="Save sender to People & Contacts (auto-grouped by domain)"
                      className="inline-flex items-center gap-1 rounded bg-slate-800/90 hover:bg-indigo-600/30 border border-slate-700 hover:border-indigo-500/50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300 transition cursor-pointer shrink-0"
                    >
                      <UserPlus className="w-3 h-3" />
                      <span>Save Contact</span>
                    </button>
                  )}
                <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0">
                  <span>{selectedMessage.receivedAt.slice(0, 19).replace("T", " ")}</span>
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

              {/* Compact To / Cc Recipient Line */}
              {(() => {
                const displayTo =
                  selectedMessage.toRecipients?.trim() ||
                  (selectedMessage.senderName?.startsWith("To: ")
                    ? selectedMessage.senderName.slice(4).trim()
                    : "") ||
                  accounts.find((a) => a.id === selectedMessage.accountId)?.email ||
                  "";
                const displayCc =
                  selectedMessage.ccRecipients?.trim() ||
                  (selectedMessage.senderOrg?.startsWith("Cc: ")
                    ? selectedMessage.senderOrg.slice(4).trim()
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

              {/* Expandable Full Email Header Inspector */}
              {showHeaderDetails && (
                <div className="mt-1.5 rounded-lg bg-slate-950/90 border border-slate-800 p-3 text-xs space-y-1.5 select-text">
                  <div className="flex items-center justify-between pb-1 border-b border-slate-800/80">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                      Message Header Details
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const headerTo =
                          selectedMessage.toRecipients?.trim() ||
                          (selectedMessage.senderName?.startsWith("To: ")
                            ? selectedMessage.senderName.slice(4).trim()
                            : "") ||
                          accounts.find((a) => a.id === selectedMessage.accountId)?.email ||
                          "";
                        const headerCc =
                          selectedMessage.ccRecipients?.trim() ||
                          (selectedMessage.senderOrg?.startsWith("Cc: ")
                            ? selectedMessage.senderOrg.slice(4).trim()
                            : "");
                        const headerDump = [
                          `Subject: ${selectedMessage.subject}`,
                          `From: ${selectedMessage.senderName} <${selectedMessage.senderAddress}> (${selectedMessage.senderOrg})`,
                          headerTo ? `To: ${headerTo}` : "",
                          headerCc ? `Cc: ${headerCc}` : "",
                          `Received: ${selectedMessage.receivedAt}`,
                          `Provider: ${selectedMessage.provider} (${selectedMessage.kind})`,
                          `Folder: ${activeFolderLabel}`,
                          `Account ID: ${selectedMessage.accountId}`,
                          `Message ID: ${selectedMessage.id}`,
                          `External UID: ${selectedMessage.externalId}`,
                          selectedMessage.deepLinkUrl
                            ? `Source URL: ${selectedMessage.deepLinkUrl}`
                            : "",
                        ]
                          .filter(Boolean)
                          .join("\n");
                        await adapter.copyToClipboard(headerDump);
                        showToast("Copied email header details to clipboard.");
                      }}
                      className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-0.5 text-[11px] text-slate-200 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      Copy Headers
                    </button>
                  </div>

                  <div className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 text-[11px]">
                    <span className="text-slate-500 font-medium">Subject</span>
                    <span className="text-slate-100 break-all">{selectedMessage.subject}</span>

                    <span className="text-slate-500 font-medium">From</span>
                    <span className="text-slate-200 break-all">
                      {selectedMessage.senderName} &lt;{selectedMessage.senderAddress}&gt; ({selectedMessage.senderOrg})
                    </span>

                    <span className="text-slate-500 font-medium">To</span>
                    <span className="text-slate-200 break-all">
                      {selectedMessage.toRecipients?.trim() ||
                        (selectedMessage.senderName?.startsWith("To: ")
                          ? selectedMessage.senderName.slice(4).trim()
                          : "") ||
                        accounts.find((a) => a.id === selectedMessage.accountId)?.email ||
                        "—"}
                    </span>

                    {(selectedMessage.ccRecipients?.trim() ||
                      selectedMessage.senderOrg?.startsWith("Cc: ")) && (
                      <>
                        <span className="text-slate-500 font-medium">Cc</span>
                        <span className="text-slate-200 break-all">
                          {selectedMessage.ccRecipients?.trim() ||
                            selectedMessage.senderOrg.slice(4).trim()}
                        </span>
                      </>
                    )}

                    <span className="text-slate-500 font-medium">Received</span>
                    <span className="text-slate-200 font-mono">{selectedMessage.receivedAt}</span>

                    <span className="text-slate-500 font-medium">Provider / Kind</span>
                    <span className="text-slate-200 font-mono">
                      {selectedMessage.provider} · {selectedMessage.kind}
                    </span>

                    <span className="text-slate-500 font-medium">Current Folder</span>
                    <span className="text-indigo-300">{activeFolderLabel}</span>

                    <span className="text-slate-500 font-medium">Account ID</span>
                    <span className="text-slate-300 font-mono break-all">{selectedMessage.accountId}</span>

                    <span className="text-slate-500 font-medium">External UID</span>
                    <span className="text-slate-300 font-mono break-all">{selectedMessage.externalId}</span>

                    <span className="text-slate-500 font-medium">Attachments</span>
                    <span className="text-slate-300">
                      {selectedMessage.attachments.length === 0
                        ? "None"
                        : selectedMessage.attachments.map((a) => a.fileName).join(", ")}
                    </span>

                    {selectedMessage.deepLinkUrl && (
                      <>
                        <span className="text-slate-500 font-medium">Source Link</span>
                        <span className="text-sky-400 break-all font-mono">
                          {selectedMessage.deepLinkUrl}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Flexible Body + Optional Attachments Area (Uses 100% of available vertical height!) */}
            <div className="flex-1 min-h-0 flex flex-col p-3 gap-2.5 overflow-hidden">
              <div className="relative flex-1 min-h-0 flex flex-col">
                <EmailBodyViewer
                  ref={bodyViewerRef}
                  messageId={selectedMessage.id}
                  bodyText={selectedMessage.bodyText}
                  bodyHtml={selectedMessage.bodyHtml}
                  isLoadingBody={
                    loadingMessageId === selectedMessage.id &&
                    !selectedMessage.bodyHtml &&
                    !selectedMessage.bodyText
                  }
                  onFocusViewer={handleFocusViewer}
                  onTabFromIframe={handleTabFromIframe}
                  onBodyContextMenu={handleViewerContextMenu}
                />
                <EmailPostItOverlay
                  messageId={selectedMessage.id}
                  memos={selectedMessageMemos}
                  visible={postItsVisible}
                  createTrigger={postItCreateTrigger}
                  onToggleVisible={setPostItsVisible}
                  onMemosChanged={() => loadSelectedMessageMemos(selectedMessage.id)}
                  onToast={showToast}
                />
              </div>

              {/* Compact Attachments Strip (only expands when attachments exist) */}
              {selectedMessage.attachments.length > 0 && (
                <div className="shrink-0 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Attachments ({selectedMessage.attachments.length})
                    </span>
                    <span className="text-[11px] text-slate-500">
                      SHA-256 fingerprinted for provenance tracking
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 max-h-24 overflow-y-auto">
                    {selectedMessage.attachments.map((att) => {
                      const checked = checkedAttIds.includes(att.id);
                      return (
                        <div
                          key={att.id}
                          className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition ${checked
                            ? "bg-indigo-950/35 border-indigo-500/50"
                            : "bg-slate-900/50 border-slate-800 hover:border-slate-700"
                            }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAttachment(att.id)}
                            title="Select for Project Intake"
                            className="rounded border-slate-600 text-indigo-500 cursor-pointer"
                          />
                          {att.isArchive || att.fileName.toLowerCase().endsWith(".zip") ? (
                            <Archive className="w-4 h-4 text-amber-400 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-indigo-400 shrink-0" />
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const msg = await adapter.openAttachment(att);
                                showToast(msg);
                              } catch (err: unknown) {
                                showToast(
                                  `Cannot open attachment: ${err instanceof Error ? err.message : String(err)
                                  }`
                                );
                              }
                            }}
                            title={`Click to preview/open "${att.fileName}" (MHZipy Viewer or Default App)`}
                            className="text-xs font-medium text-slate-100 hover:text-sky-300 max-w-52 truncate cursor-pointer text-left"
                          >
                            {att.fileName}
                          </button>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {att.sizeBytes > 0
                              ? `${(att.sizeBytes / 1024).toFixed(1)} KB`
                              : "Local"}
                          </span>

                          <div className="flex items-center gap-0.5 pl-1 border-l border-slate-700/70">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const msg = await adapter.openAttachment(att);
                                  showToast(msg);
                                } catch (err: unknown) {
                                  showToast(
                                    `Cannot open attachment: ${err instanceof Error ? err.message : String(err)
                                    }`
                                  );
                                }
                              }}
                              title="Preview / Open (MHZipy for Image, PDF, Video, ZIP, MD/TXT)"
                              className="rounded p-1 text-slate-400 hover:text-sky-300 hover:bg-slate-800 transition cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const savedPath = await adapter.downloadAttachment(att);
                                  if (savedPath) {
                                    const parts = savedPath.split(/[\\/]/);
                                    const fileName = parts.pop() || savedPath;
                                    const folderPath = parts.join("\\") || savedPath;
                                    setExportResultModal({
                                      format: "FILE",
                                      fileName,
                                      folderPath,
                                      fullPath: savedPath,
                                    });
                                  }
                                } catch (err: unknown) {
                                  showToast(
                                    `Download failed: ${err instanceof Error ? err.message : String(err)
                                    }`
                                  );
                                }
                              }}
                              title="Download / Save As..."
                              className="rounded p-1 text-slate-400 hover:text-emerald-300 hover:bg-slate-800 transition cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Post-Intake Action Banner */}
              {lastResult && (
                <div className="shrink-0 rounded-lg bg-emerald-950/35 border border-emerald-500/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Saved {lastResult.records.length} file(s) & logged to MarhNote!
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={async () => {
                        const firstFile =
                          lastResult.records[0]?.savedFilePath || lastResult.targetFolder;
                        const msg = await adapter.revealInMhzipyOrExplorer(firstFile);
                        showToast(msg);
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-white transition cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      MHZipy / Explorer
                    </button>
                    <button
                      onClick={async () => {
                        const wsFolder = selectedSpace?.marhnoteWsDbPath
                          ? selectedSpace.marhnoteWsDbPath.replace(/[\\/][^\\/]+$/, "")
                          : undefined;
                        const msg = await adapter.openMarhNoteLink(
                          lastResult.marhnoteDeepLink,
                          wsFolder
                        );
                        showToast(msg);
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1 text-xs font-semibold text-white transition cursor-pointer"
                    >
                      <NotebookPen className="w-3.5 h-3.5" />
                      MarhNote Log
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Compact Single-Row Bottom Intake Dock */}
            <div className="shrink-0 border-t border-slate-800 bg-slate-900/90 px-4 py-2.5 flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <select
                  value={selectedProjectSpaceId}
                  onChange={(e) => setSelectedProjectSpaceId(e.target.value)}
                  className="rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  title={previewSubfolder}
                >
                  {projectSpaces.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      [{sp.code}] {sp.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setProjectModalOpen(true)}
                  className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer px-1"
                  title="Manage Project Spaces"
                >
                  Edit
                </button>
              </div>

              <input
                type="text"
                value={reviewMemo}
                onChange={(e) => setReviewMemo(e.target.value)}
                placeholder="Review / Decision memo for MarhNote..."
                className="flex-1 min-w-44 rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />

              <button
                disabled={
                  busy ||
                  !selectedSpace ||
                  selectedMessage.attachments.length === 0 ||
                  checkedAttIds.length === 0
                }
                onClick={handleIntake}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer shrink-0"
              >
                <FolderInput className="w-3.5 h-3.5" />
                {busy
                  ? "Saving..."
                  : `Save Files to [${selectedSpace?.code || "Project"}]`}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Modal for Importing Any Local Attachment */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-100">
              Simulate Incoming Attachment from Local File
            </h3>
            <div className="text-xs text-slate-400 break-all">
              Selected File: <code className="text-indigo-300">{importPath}</code>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Source Channel</label>
                <select
                  value={importProvider}
                  onChange={(e) => setImportProvider(e.target.value as ProviderType)}
                  className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                >
                  <option value="naver-personal">Naver Mail</option>
                  <option value="outlook-local">Outlook Local (COM)</option>
                  <option value="ms-graph">MS Outlook / Teams</option>
                  <option value="google">Gmail</option>
                  <option value="naver-works">Naver Works</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Sender / Vendor Name</label>
                <input
                  type="text"
                  value={importOrg}
                  onChange={(e) => setImportOrg(e.target.value)}
                  className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Message Subject</label>
                <input
                  type="text"
                  value={importSubject}
                  onChange={(e) => setImportSubject(e.target.value)}
                  className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowImportModal(false)}
                className="rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmLocalImport}
                className="rounded-md bg-indigo-600 hover:bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                Add to Inbox
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Right-Click Context Menus (Mail Folder / Mail List / Mail Viewer) */}
      {contextMenu &&
        createPortal(
        <div
          ref={contextMenuRef}
          style={
            menuPos.left || menuPos.top
              ? menuPos
              : computeMenuPosition(contextMenu.x, contextMenu.y, 240, 440)
          }
          onContextMenu={(e) => e.preventDefault()}
          className="fixed z-60 w-60 max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-1.5 text-xs text-slate-200 select-none"
        >
          {contextMenu.kind === "folder" && (
            <div className="space-y-0.5">
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                {contextMenu.folder.name}
              </div>

              <button
                type="button"
                disabled={!contextMenu.canMoveUp}
                onClick={() => {
                  reorderMailFolder(contextMenu.folder.id, "up");
                  setContextMenu(null);
                }}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5 text-slate-400" />
                <span>Move Up</span>
              </button>

              <button
                type="button"
                disabled={!contextMenu.canMoveDown}
                onClick={() => {
                  reorderMailFolder(contextMenu.folder.id, "down");
                  setContextMenu(null);
                }}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5 text-slate-400" />
                <span>Move Down</span>
              </button>

              <div className="my-1 border-t border-slate-800" />

              <button
                type="button"
                onClick={() => {
                  const fid = contextMenu.folder.id;
                  setContextMenu(null);
                  setAddingUnderParentId(fid);
                  setNewFolderName("");
                  setNewFolderIcon("folder");
                  setCollapsedFolderIds((prev) => {
                    const next = new Set(prev);
                    next.delete(fid);
                    return next;
                  });
                }}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-emerald-400" />
                <span>Add Subfolder</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const cf = contextMenu.folder;
                  setContextMenu(null);
                  setRenamingFolderId(cf.id);
                  setRenameDraft(cf.name);
                }}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-slate-800 transition cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Pencil className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Rename Folder</span>
                </span>
                <span className="text-[10px] font-mono text-slate-500">F2</span>
              </button>

              <div className="px-2 pt-1.5 pb-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1 px-0.5">
                  Folder Icon
                </div>
                <div className="grid grid-cols-9 gap-0.5">
                  {FOLDER_ICON_OPTIONS.map((opt) => {
                    const activeIcon = (contextMenu.folder.icon || "folder") === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          updateMailFolderIcon(contextMenu.folder.id, opt.id);
                          setContextMenu(null);
                        }}
                        title={opt.label}
                        className={`rounded p-1 flex items-center justify-center transition cursor-pointer ${activeIcon
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-950/70 text-slate-400 hover:text-white hover:bg-slate-800"
                          }`}
                      >
                        {renderFolderIcon(opt.id, "w-3 h-3")}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="my-1 border-t border-slate-800" />

              <button
                type="button"
                onClick={() => {
                  const folderToDelete = contextMenu.folder;
                  setContextMenu(null);
                  setPendingDeleteFolder(folderToDelete);
                }}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-rose-300 hover:bg-rose-950/60 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span>Delete Folder</span>
              </button>
            </div>
          )}

          {contextMenu.kind === "mail-item" && (() => {
            const count = contextMenu.targetIds.length;
            const countSuffix = count > 1 ? ` (${count})` : "";
            return (
              <div className="space-y-0.5">
                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                  {count > 1
                    ? `${count} Messages Selected`
                    : contextMenu.message.subject || "Message Actions"}
                </div>

                {folderFilter === "draft" && count === 1 && (
                  <button
                    type="button"
                    onClick={() => openCompose("draft", contextMenu.message)}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-amber-300 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <SquarePen className="w-3.5 h-3.5 text-amber-400" />
                    <span>Edit Draft</span>
                  </button>
                )}

                {folderFilter === "draft" && (
                  <button
                    type="button"
                    onClick={() => {
                      const ids = [...contextMenu.targetIds];
                      setContextMenu(null);
                      void duplicateDraftIds(ids);
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-indigo-300 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Duplicate Draft{countSuffix}</span>
                  </button>
                )}

                {count === 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        void openThreadFlow(contextMenu.message);
                      }}
                      className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-indigo-200 hover:bg-indigo-500/20 transition cursor-pointer"
                    >
                      <GitBranch className="w-3.5 h-3.5 text-indigo-400" />
                      <span>View Thread Flow (Re / Fw)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = contextMenu.message.id;
                        setContextMenu(null);
                        handleSpawnPostItMemo(targetId);
                      }}
                      className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-amber-200 hover:bg-amber-500/15 transition cursor-pointer"
                    >
                      <StickyNote className="w-3.5 h-3.5 text-amber-400" />
                      <span>Add Post-it Memo</span>
                    </button>
                  </>
                )}

                {count > 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        handleSetReadWithFilterNext(contextMenu.targetIds, false);
                        setContextMenu(null);
                      }}
                      className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                    >
                      <MailOpen className="w-3.5 h-3.5 text-sky-400" />
                      <span>Mark as Read{countSuffix}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleSetReadWithFilterNext(contextMenu.targetIds, true);
                        setContextMenu(null);
                      }}
                      className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5 text-sky-400" />
                      <span>Mark as Unread{countSuffix}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      handleSetReadWithFilterNext(contextMenu.targetIds, !contextMenu.message.isUnread);
                      setContextMenu(null);
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-sky-400" />
                    <span>
                      {contextMenu.message.isUnread ? "Mark as Read" : "Mark as Unread"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    handleSetStarredWithFilterNext(contextMenu.targetIds, !contextMenu.message.isStarred);
                    setContextMenu(null);
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                >
                  <Star
                    className="w-3.5 h-3.5 text-amber-400"
                    fill={contextMenu.message.isStarred ? "currentColor" : "none"}
                  />
                  <span>
                    {contextMenu.message.isStarred ? "Remove Important" : "Mark as Important"}
                    {countSuffix}
                  </span>
                </button>

                {count === 1 && contextMenu.message.senderAddress?.trim() && (
                  <>
                    <div className="my-1 border-t border-slate-800" />
                    <button
                      type="button"
                      onClick={() => {
                        const msg = contextMenu.message;
                        setContextMenu(null);
                        handleFilterBySameEmail(msg, "current");
                      }}
                      title={`Show messages from ${contextMenu.message.senderAddress} in current folder`}
                      className="w-full rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-slate-800 transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Search className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="truncate">Filter by Same Email</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">Alt+S</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const msg = contextMenu.message;
                        setContextMenu(null);
                        handleFilterBySameEmail(msg, "all");
                      }}
                      title={`Show all messages from ${contextMenu.message.senderAddress} across all folders`}
                      className="w-full rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-slate-800 transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Search className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <span className="truncate">Find All from This Email</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">Alt+S+S</span>
                    </button>
                  </>
                )}

                <div className="my-1 border-t border-slate-800" />
                {count === 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const msg = contextMenu.message;
                        setContextMenu(null);
                        void handleOpenMailRules(msg);
                      }}
                      className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-indigo-300 hover:bg-slate-800 transition cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span>Create Rule from This Email...</span>
                    </button>
                    {contextMenu.message.senderAddress.includes("@") && (
                      <div className="px-2.5 py-1.5">
                        <div className="text-[10px] text-slate-500 mb-1">
                          Smart Triage (Learn Sender)
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {(
                            [
                              { id: "reply" as SmartTriageBucket, label: "Reply", cls: "text-rose-300 hover:bg-rose-600/30 border-rose-500/40" },
                              { id: "updates" as SmartTriageBucket, label: "Info", cls: "text-amber-300 hover:bg-amber-600/30 border-amber-500/40" },
                              { id: "promo" as SmartTriageBucket, label: "Promo", cls: "text-slate-300 hover:bg-slate-700 border-slate-600" },
                              { id: "spam" as SmartTriageBucket, label: "Spam", cls: "text-orange-300 hover:bg-orange-600/30 border-orange-500/40" },
                            ]
                          ).map((opt) => {
                            const cur =
                              triageOverrides.senderOverrides[
                                contextMenu.message.senderAddress.trim().toLowerCase()
                              ];
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  const msgObj = contextMenu.message;
                                  const addr = msgObj.senderAddress;
                                  setContextMenu(null);
                                  handleLearnSenderTriage(addr, opt.id, msgObj);
                                }}
                                className={`rounded border px-1 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                                  cur === opt.id
                                    ? "bg-indigo-600 border-indigo-400 text-white"
                                    : `bg-slate-950/80 ${opt.cls}`
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => {
                              const addr = contextMenu.message.senderAddress;
                              setContextMenu(null);
                              handleLearnSenderTriage(addr, null);
                            }}
                            title="Reset to automatic classification"
                            className="rounded border border-slate-700 bg-slate-950/80 px-1 py-0.5 text-[10px] text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                          >
                            Auto
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const ids = [...contextMenu.targetIds];
                    const fallback = contextMenu.message;
                    setContextMenu(null);
                    openExtractContactsDialog(ids, fallback);
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-emerald-300 hover:bg-slate-800 transition cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Extract Contacts to People{countSuffix}</span>
                </button>

                {count === 1 && (
                  <div className="px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-500 mb-1 flex items-center gap-1">
                      <Tag className="w-3 h-3" />
                      <span>Tags</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {emailPrefs.customTags.map((tagDef) => {
                        const active = (contextMenu.message.tags || []).some(
                          (t) => t.toLowerCase() === tagDef.name.toLowerCase()
                        );
                        const ts = getTagStyle(tagDef.name, emailPrefs.customTags);
                        return (
                          <button
                            key={tagDef.name}
                            type="button"
                            onClick={() => {
                              toggleMessageTag(contextMenu.message, tagDef.name);
                              setContextMenu(null);
                            }}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border transition cursor-pointer ${
                              active
                                ? ts.activeBtn
                                : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                            }`}
                          >
                            <TagShapeGlyph
                              shape={ts.shape}
                              className={`w-2.5 h-2.5 shrink-0 ${active ? "text-white" : ts.text}`}
                            />
                            {tagDef.name}
                          </button>
                        );
                      })}
                      {(contextMenu.message.tags || [])
                        .filter(
                          (t) =>
                            !emailPrefs.customTags.some(
                              (d) => d.name.toLowerCase() === t.toLowerCase()
                            )
                        )
                        .map((orphaned) => (
                          <button
                            key={orphaned}
                            type="button"
                            onClick={() => {
                              toggleMessageTag(contextMenu.message, orphaned);
                              setContextMenu(null);
                            }}
                            title="Archived tag (Click to remove from this email)"
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border bg-slate-700/70 border-slate-500 text-slate-200 hover:bg-rose-900/60 transition cursor-pointer"
                          >
                            <span>{orphaned}</span>
                            <X className="w-2.5 h-2.5" />
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                <div className="my-1 border-t border-slate-800" />

                {/* Export > EML / PDF Submenu Trigger */}
                <button
                  type="button"
                  onMouseEnter={(e) =>
                    handleOpenExportSubmenu(
                      e.currentTarget,
                      contextMenu.targetIds,
                      contextMenu.message
                    )
                  }
                  onClick={(e) =>
                    handleOpenExportSubmenu(
                      e.currentTarget,
                      contextMenu.targetIds,
                      contextMenu.message
                    )
                  }
                  className={`w-full rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 transition cursor-pointer ${
                    exportSubmenu
                      ? "bg-slate-800 text-white"
                      : "hover:bg-slate-800 text-slate-200"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-3.5 h-3.5 text-sky-400" />
                    <span>Export{countSuffix}</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </button>

                <div className="my-1 border-t border-slate-800" />

                {folderFilter !== "archive" && folderFilter !== "trash" && (
                  <button
                    type="button"
                    onClick={() => {
                      moveWithNeighbor(contextMenu.targetIds, "archive");
                      setCheckedMsgIds([]);
                      setContextMenu(null);
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5 text-teal-400" />
                    <span>Archive{countSuffix}</span>
                  </button>
                )}

                {folderFilter !== "inbox" && (
                  <button
                    type="button"
                    onClick={() => {
                      moveWithNeighbor(contextMenu.targetIds, "inbox");
                      setCheckedMsgIds([]);
                      setContextMenu(null);
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {folderFilter === "spam" ? "Not Spam (Restore)" : "Restore to Inbox"}
                      {countSuffix}
                    </span>
                  </button>
                )}

                {movableFolders.length > 0 && (
                  <>
                    <div className="my-1 border-t border-slate-800" />
                    <div className="px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Move to Folder{countSuffix}
                    </div>
                    <div className="max-h-36 overflow-y-auto space-y-0.5">
                      {movableFolders.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            moveWithNeighbor(contextMenu.targetIds, f.id);
                            setCheckedMsgIds([]);
                            setContextMenu(null);
                          }}
                          className="w-full rounded-lg px-2.5 py-1 flex items-center gap-2 text-left hover:bg-slate-800 transition cursor-pointer"
                        >
                          <FolderInput className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span className="truncate">{folderPathLabels.get(f.id) || f.name}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {folderFilter !== "spam" && folderFilter !== "trash" && (
                  <>
                    <div className="my-1 border-t border-slate-800" />
                    <button
                      type="button"
                      onClick={() => {
                        moveWithNeighbor(contextMenu.targetIds, "spam");
                        setCheckedMsgIds([]);
                        setContextMenu(null);
                      }}
                      className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-amber-300 hover:bg-amber-950/50 transition cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                      <span>Mark as Spam{countSuffix}</span>
                    </button>
                  </>
                )}

                <div className="my-1 border-t border-slate-800" />

                {folderFilter === "trash" ? (
                  <button
                    type="button"
                    onClick={() => {
                      purgeWithNeighbor(contextMenu.targetIds);
                      setCheckedMsgIds([]);
                      setContextMenu(null);
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-rose-300 hover:bg-rose-950/60 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                    <span>Delete Forever{countSuffix}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      moveWithNeighbor(contextMenu.targetIds, "trash");
                      setCheckedMsgIds([]);
                      setContextMenu(null);
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-rose-300 hover:bg-rose-950/60 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                    <span>Delete{countSuffix}</span>
                  </button>
                )}
              </div>
            );
          })()}

          {contextMenu.kind === "mail-view" && (
            <div className="space-y-0.5">
              {contextMenu.linkUrl && (
                <>
                  <div
                    className="px-2.5 py-1 text-[10px] font-mono text-sky-400 truncate"
                    title={contextMenu.linkUrl}
                  >
                    {contextMenu.linkUrl}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const url = contextMenu.linkUrl!;
                      setContextMenu(null);
                      adapter.openExternalUrl(url);
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                    <span>Open Link in Browser</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const url = contextMenu.linkUrl!;
                      setContextMenu(null);
                      await adapter.copyToClipboard(url);
                      showToast("Copied link address to clipboard.");
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Copy Link Address</span>
                  </button>
                  <div className="my-1 border-t border-slate-800" />
                </>
              )}

              {contextMenu.selectedText && (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      const txt = contextMenu.selectedText!;
                      setContextMenu(null);
                      await adapter.copyToClipboard(txt);
                      showToast("Copied selected text to clipboard.");
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-300" />
                    <span>Copy Selected Text</span>
                  </button>
                  <div className="my-1 border-t border-slate-800" />
                </>
              )}

              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Mail Actions
              </div>

              <button
                type="button"
                onClick={() => openCompose("reply", contextMenu.message)}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
              >
                <Reply className="w-3.5 h-3.5 text-indigo-400" />
                <span>Reply to Sender</span>
              </button>

              <button
                type="button"
                onClick={() => openCompose("reply-all", contextMenu.message)}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
              >
                <ReplyAll className="w-3.5 h-3.5 text-sky-400" />
                <span>Reply All</span>
              </button>

              <button
                type="button"
                onClick={() => openCompose("forward", contextMenu.message)}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
              >
                <Forward className="w-3.5 h-3.5 text-emerald-400" />
                <span>Forward</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void openThreadFlow(contextMenu.message);
                }}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-indigo-200 hover:bg-indigo-500/20 transition cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5 text-indigo-400" />
                <span>View Thread Flow (Re / Fw)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  handleSpawnPostItMemo();
                }}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-amber-200 hover:bg-amber-500/15 transition cursor-pointer"
              >
                <StickyNote className="w-3.5 h-3.5 text-amber-400" />
                <span>Add Post-it Memo</span>
              </button>

              <div className="my-1 border-t border-slate-800" />

              <button
                type="button"
                onClick={() => {
                  handleSetReadWithFilterNext([contextMenu.message.id], !contextMenu.message.isUnread);
                  setContextMenu(null);
                }}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
              >
                <Check className="w-3.5 h-3.5 text-sky-400" />
                <span>
                  {contextMenu.message.isUnread ? "Mark as Read" : "Mark as Unread"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  handleSetStarredWithFilterNext([contextMenu.message.id], !contextMenu.message.isStarred);
                  setContextMenu(null);
                }}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
              >
                <Star
                  className="w-3.5 h-3.5 text-amber-400"
                  fill={contextMenu.message.isStarred ? "currentColor" : "none"}
                />
                <span>
                  {contextMenu.message.isStarred ? "Remove Important" : "Mark as Important"}
                </span>
              </button>

              {contextMenu.message.senderAddress?.trim() && (
                <>
                  <div className="my-1 border-t border-slate-800" />
                  <button
                    type="button"
                    onClick={() => {
                      const msg = contextMenu.message;
                      setContextMenu(null);
                      handleFilterBySameEmail(msg, "current");
                    }}
                    title={`Show messages from ${contextMenu.message.senderAddress} in current folder`}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Search className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate">Filter by Same Email</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">Alt+S</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const msg = contextMenu.message;
                      setContextMenu(null);
                      handleFilterBySameEmail(msg, "all");
                    }}
                    title={`Show all messages from ${contextMenu.message.senderAddress} across all folders`}
                    className="w-full rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Search className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span className="truncate">Find All from This Email</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">Alt+S+S</span>
                  </button>
                </>
              )}

              <div className="my-1 border-t border-slate-800" />
              <button
                type="button"
                onClick={() => {
                  const msg = contextMenu.message;
                  setContextMenu(null);
                  void handleOpenMailRules(msg);
                }}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-indigo-300 hover:bg-slate-800 transition cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span>Create Rule from This Email...</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const msg = contextMenu.message;
                  setContextMenu(null);
                  openExtractContactsDialog([msg.id], msg);
                }}
                className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-emerald-300 hover:bg-slate-800 transition cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Extract Contacts to People</span>
              </button>

              <div className="px-2.5 py-1.5">
                <div className="text-[10px] text-slate-500 mb-1 flex items-center gap-1">
                  <Tag className="w-3 h-3" />
                  <span>Quick Tags</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {emailPrefs.customTags.map((tagDef) => {
                    const active = (contextMenu.message.tags || []).some(
                      (t) => t.toLowerCase() === tagDef.name.toLowerCase()
                    );
                    const ts = getTagStyle(tagDef.name, emailPrefs.customTags);
                    return (
                      <button
                        key={tagDef.name}
                        type="button"
                        onClick={() => {
                          toggleMessageTag(contextMenu.message, tagDef.name);
                          setContextMenu(null);
                        }}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border transition cursor-pointer ${
                          active
                            ? ts.activeBtn
                            : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                        }`}
                      >
                        <TagShapeGlyph
                          shape={ts.shape}
                          className={`w-2.5 h-2.5 shrink-0 ${active ? "text-white" : ts.text}`}
                        />
                        {tagDef.name}
                      </button>
                    );
                  })}
                  {(contextMenu.message.tags || [])
                    .filter(
                      (t) =>
                        !emailPrefs.customTags.some(
                          (d) => d.name.toLowerCase() === t.toLowerCase()
                        )
                    )
                    .map((orphaned) => (
                      <button
                        key={orphaned}
                        type="button"
                        onClick={() => {
                          toggleMessageTag(contextMenu.message, orphaned);
                          setContextMenu(null);
                        }}
                        title="Archived tag (Click to remove from this email)"
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border bg-slate-700/70 border-slate-500 text-slate-200 hover:bg-rose-900/60 transition cursor-pointer"
                      >
                        <span>{orphaned}</span>
                        <X className="w-2.5 h-2.5" />
                      </button>
                    ))}
                </div>
              </div>

              <div className="my-1 border-t border-slate-800" />

              {/* Export > EML / PDF Submenu Trigger */}
              <button
                type="button"
                onMouseEnter={(e) =>
                  handleOpenExportSubmenu(
                    e.currentTarget,
                    [contextMenu.message.id],
                    contextMenu.message
                  )
                }
                onClick={(e) =>
                  handleOpenExportSubmenu(
                    e.currentTarget,
                    [contextMenu.message.id],
                    contextMenu.message
                  )
                }
                className={`w-full rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 transition cursor-pointer ${
                  exportSubmenu
                    ? "bg-slate-800 text-white"
                    : "hover:bg-slate-800 text-slate-200"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Download className="w-3.5 h-3.5 text-sky-400" />
                  <span>Export</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <div className="my-1 border-t border-slate-800" />

              {folderFilter !== "archive" && folderFilter !== "trash" && (
                <button
                  type="button"
                  onClick={() => {
                    moveWithNeighbor([contextMenu.message.id], "archive");
                    setContextMenu(null);
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5 text-teal-400" />
                  <span>Archive</span>
                </button>
              )}

              {folderFilter === "trash" ? (
                <button
                  type="button"
                  onClick={() => {
                    purgeWithNeighbor([contextMenu.message.id]);
                    setContextMenu(null);
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-rose-300 hover:bg-rose-950/60 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                  <span>Delete Forever</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    moveWithNeighbor([contextMenu.message.id], "trash");
                    setContextMenu(null);
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-rose-300 hover:bg-rose-950/60 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          )}
        </div>,
        document.body
      )}

      {/* Export Submenu Flyout Portal (Export > EML / PDF) */}
      {contextMenu &&
        exportSubmenu &&
        createPortal(
          <div
            ref={exportSubmenuRef}
            style={{ left: exportSubmenu.left, top: exportSubmenu.top }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-65 w-44 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-1.5 text-xs text-slate-200 select-none space-y-0.5"
          >
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Export Format
              {exportSubmenu.targetIds.length > 1
                ? ` (${exportSubmenu.targetIds.length})`
                : ""}
            </div>
            <button
              type="button"
              onClick={() =>
                void handleExportMessages(
                  exportSubmenu.targetIds,
                  "eml",
                  exportSubmenu.fallbackMessage
                )
              }
              className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                EML (.eml)
                {exportSubmenu.targetIds.length > 1
                  ? ` (${exportSubmenu.targetIds.length})`
                  : ""}
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                void handleExportMessages(
                  exportSubmenu.targetIds,
                  "pdf",
                  exportSubmenu.fallbackMessage
                )
              }
              className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>
                PDF (.pdf)
                {exportSubmenu.targetIds.length > 1
                  ? ` (${exportSubmenu.targetIds.length})`
                  : ""}
              </span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const ids = exportSubmenu.targetIds;
                const fallback = exportSubmenu.fallbackMessage;
                setExportSubmenu(null);
                setContextMenu(null);
                try {
                  const uniqueIds = Array.from(new Set(ids));
                  const firstId = uniqueIds[0] || fallback?.id;
                  if (!firstId) return;
                  const loaded: UnifiedMessage[] = [];
                  for (const id of uniqueIds.length > 0 ? uniqueIds : [firstId]) {
                    const full = await resolveFullMessage(id, fallback);
                    if (full) loaded.push(full);
                  }
                  if (loaded.length === 0) {
                    showToast("Failed to load message for Markdown export.");
                    return;
                  }
                  const mdContent = loaded.map((m) => formatMessageToMarkdown(m)).join("\n\n---\n\n");
                  const fileName = buildMarkdownExportFilename(loaded[0]);
                  const saved = await adapter.exportMessageMarkdown(fileName, mdContent, true);
                  if (saved) {
                    showToast(`Saved Markdown & opened in MHZipy: ${saved}`);
                  }
                } catch (err: unknown) {
                  showToast(
                    `Markdown export failed: ${err instanceof Error ? err.message : String(err)}`
                  );
                }
              }}
              className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer text-emerald-300"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Markdown (MHZipy)</span>
            </button>
          </div>,
          document.body
        )}

      {/* Confirm Folder Deletion Modal (Does not close on outside click) */}
      {pendingDeleteFolder && (() => {
        const subCount = countDescendantFolders(pendingDeleteFolder.id);
        const fullPath = folderPathLabels.get(pendingDeleteFolder.id) || pendingDeleteFolder.name;
        return (
          <div className="fixed inset-0 z-60 bg-black/75 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-500/40 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-rose-400" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-bold text-slate-100">Delete Folder</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Are you sure you want to delete{" "}
                    <span className="font-semibold text-white">"{fullPath}"</span>
                    {subCount > 0 ? (
                      <>
                        {" "}
                        and its{" "}
                        <span className="font-semibold text-amber-300">
                          {subCount} subfolder{subCount > 1 ? "s" : ""}
                        </span>
                      </>
                    ) : null}
                    ?
                  </p>
                  <div className="pt-2 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-300">
                      Move messages inside this folder to:
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "trash", label: "Trash", icon: <Trash2 className="w-3.5 h-3.5 text-rose-400" /> },
                          { id: "archive", label: "Archive", icon: <Archive className="w-3.5 h-3.5 text-teal-400" /> },
                          { id: "inbox", label: "Inbox", icon: <Inbox className="w-3.5 h-3.5 text-indigo-400" /> },
                        ] as const
                      ).map((opt) => {
                        const active = deleteFolderMoveTo === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDeleteFolderMoveTo(opt.id)}
                            className={`rounded-lg px-2.5 py-2 flex items-center justify-center gap-1.5 text-xs font-semibold border transition cursor-pointer ${
                              active
                                ? "bg-indigo-600/25 border-indigo-400 text-white"
                                : "bg-slate-950/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                            }`}
                          >
                            {opt.icon}
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[10px] font-mono text-slate-500">
                  Enter: Delete · Esc: Cancel
                </span>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDeleteFolder(null)}
                    className="rounded-md bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    autoFocus
                    onClick={confirmDeletePendingFolder}
                    className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 hover:bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Folder
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Export Completion Dialog (PDF / EML) with Open Folder button */}
      {exportResultModal && (
        <div className="fixed inset-0 z-60 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-100">Export Complete</h3>
                  <span className="rounded bg-indigo-600/25 border border-indigo-500/40 px-1.5 py-0.2 text-[10px] font-bold text-indigo-300">
                    {exportResultModal.format}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  The email was exported successfully.
                </p>
              </div>
            </div>

            <div className="rounded-lg bg-slate-950/90 border border-slate-800 p-3 space-y-2 text-xs select-text">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  File Name
                </div>
                <div className="text-slate-100 font-medium break-all mt-0.5">
                  {exportResultModal.fileName}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Folder
                </div>
                <div className="text-sky-300 font-mono text-[11px] break-all mt-0.5">
                  {exportResultModal.folderPath}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  await adapter.copyToClipboard(exportResultModal.fullPath);
                  showToast("Copied file path to clipboard.");
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Path
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const msg = await adapter.revealInMhzipyOrExplorer(
                      exportResultModal.fullPath
                    );
                    showToast(msg);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Open Folder
                </button>
                <button
                  type="button"
                  onClick={() => setExportResultModal(null)}
                  className="rounded-md bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Drag-to-Folder Indicator Pill */}
      {mailDrag && (
        <div
          style={{
            left: `${mailDrag.x + 14}px`,
            top: `${mailDrag.y + 14}px`,
          }}
          className={`pointer-events-none fixed z-50 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold shadow-2xl select-none ${
            mailDrag.overFolderId
              ? "bg-emerald-950/95 border-emerald-400 text-emerald-100"
              : "bg-slate-900/95 border-indigo-400/70 text-slate-100"
          }`}
        >
          <FolderInput
            className={`w-3.5 h-3.5 shrink-0 ${
              mailDrag.overFolderId ? "text-emerald-300" : "text-indigo-300"
            }`}
          />
          <span className="max-w-44 truncate">Move {mailDrag.label}</span>
          {mailDrag.overFolderId && (
            <span className="text-emerald-300 shrink-0">
              → {searchFolderLabelMap.get(mailDrag.overFolderId) || folderPathLabels.get(mailDrag.overFolderId) || mailDrag.overFolderId}
            </span>
          )}
        </div>
      )}

      {/* Floating Drag Ghost for My Folder Reorder / Nest */}
      {folderDrag &&
        createPortal(
          <div
            style={{
              left: `${folderDrag.x + 14}px`,
              top: `${folderDrag.y + 12}px`,
            }}
            className="pointer-events-none fixed z-60 rounded-lg bg-slate-900/95 border border-indigo-400/80 shadow-2xl px-2.5 py-1.5 text-xs font-semibold text-slate-100 flex items-center gap-2"
          >
            <Folder className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="max-w-44 truncate">{folderDrag.folder.name}</span>
            {folderDrag.overPosition === "root" && (
              <span className="text-[10px] text-emerald-300 shrink-0">→ Top Level</span>
            )}
            {folderDrag.overFolderId && folderDrag.overPosition === "inside" && (
              <span className="text-[10px] text-emerald-300 shrink-0">
                → Inside {customFolders.find((f) => f.id === folderDrag.overFolderId)?.name}
              </span>
            )}
            {folderDrag.overFolderId &&
              (folderDrag.overPosition === "before" ||
                folderDrag.overPosition === "after") && (
                <span className="text-[10px] text-indigo-300 shrink-0">
                  {folderDrag.overPosition === "before" ? "↑ Before" : "↓ After"}{" "}
                  {customFolders.find((f) => f.id === folderDrag.overFolderId)?.name}
                </span>
              )}
          </div>,
          document.body
        )}

      {/* Extract & Register Contacts Confirmation Modal */}
      {extractContactsTargetMsgs && (
        <ExtractContactsModal
          messages={extractContactsTargetMsgs}
          onClose={() => setExtractContactsTargetMsgs(null)}
        />
      )}

      {/* Smart Triage AI Compare & Local Model Calibration Lab */}
      <SmartTriageCalibrationModal
        open={triageLabOpen}
        onClose={() => setTriageLabOpen(false)}
        messages={sortedMessages}
        folderLabel={
          folderFilter === "inbox"
            ? "Inbox"
            : folderPathLabels.get(folderFilter) || folderFilter
        }
        currentFolderId={folderFilter}
        mailFolders={mailFolders}
        folderPathLabels={folderPathLabels}
        knownContactEmails={knownContactEmails}
        model={triageModel}
        overrides={triageOverrides}
        reviewedMap={triageReviewed}
        customKeywords={triageCustomKeywords}
        onModelUpdated={(nextModel, nextOverrides, nextReviewed, nextCustomKeywords) => {
          setTriageModel(nextModel);
          setTriageOverrides(nextOverrides);
          setTriageReviewed(nextReviewed);
          setTriageCustomKeywords(nextCustomKeywords);
        }}
        onMoveMessages={async (ids, targetFolderId) => {
          await moveMessagesToFolder(ids, targetFolderId);
        }}
        onMarkRead={async (ids, isRead) => {
          await setMessagesRead(ids, isRead);
        }}
        onOpenMessageWindow={(m) => {
          void adapter
            .openViewerWindow(m.id, m.subject)
            .catch((err: unknown) => {
              showToast(
                `Failed to open Email Viewer: ${
                  err instanceof Error ? err.message : String(err)
                }`
              );
            });
        }}
        onToast={showToast}
      />

      {/* Outlook-Style Mail Rules Modal */}
      <MailRulesModal
        open={rulesModalOpen}
        onClose={() => {
          setRulesModalOpen(false);
          setRulesSeedMessage(null);
        }}
        seedMessage={rulesSeedMessage}
        mailFolders={mailFolders}
        folderPathLabels={folderPathLabels}
        accounts={accounts}
        currentFolderId={folderFilter}
      />

      {/* Compose / Reply / Reply All / Forward Modal (SMTPS SSL + mailto: fallback) */}
      <MailComposeModal
        open={composeState.open}
        mode={composeState.mode}
        originalMessage={composeState.message}
        onClose={() => setComposeState((s) => ({ ...s, open: false }))}
      />

      {/* Conversation / Thread Flow Dialog (Re / Fw) */}
      {threadFlowSeedMessage && (
        <MailThreadFlowModal
          seedMessage={threadFlowSeedMessage}
          accounts={accounts}
          mailFolders={mailFolders}
          onClose={() => setThreadFlowSeedMessage(null)}
          onJumpToMessage={(m) => {
            const targetFolder = m.triageFolder || "inbox";
            if (targetFolder !== folderFilter) {
              setFolderFilter(targetFolder);
            }
            setSelectedMessageId(m.id);
          }}
          onComposeAction={(mode, m) => {
            setThreadFlowSeedMessage(null);
            void openCompose(mode === "replyAll" ? "reply-all" : mode, m);
          }}
          onOpenViewerWindow={(m) => {
            void adapter
              .openViewerWindow(m.id, m.subject)
              .catch((err: unknown) => {
                showToast(
                  `Failed to open Email Viewer: ${
                    err instanceof Error ? err.message : String(err)
                  }`
                );
              });
          }}
        />
      )}
    </div>
  );
};
