import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  Award,
  Bookmark,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Flag,
  Folder,
  FolderInput,
  FolderPlus,
  Globe,
  Heart,
  ImagePlus,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Phone,
  Plus,
  Save,
  Search,
  Send,
  Shield,
  Smartphone,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  User,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import { parseVcfText } from "../core/contactExchange";
import type { ContactRecord, UnifiedMessage } from "../core/models";
import { useHubStore } from "../core/useHubStore";
import {
  resolveAreaFontZoom,
  useAppGeneralPreferences,
} from "../core/generalPreferences";
import { ExportContactsModal } from "./ExportContactsModal";
import { EmailBodyViewer } from "./EmailBodyViewer";
import {
  buildTopFolderDepthList,
  getTopFolderDescendantIds,
  loadPeopleTopFolders,
  type PeopleTopFolderItem,
} from "../core/peopleFolderPreferences";

const PERSONAL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "naver.com",
  "daum.net",
  "hanmail.net",
  "kakao.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.co.jp",
  "yahoo.co.kr",
  "icloud.com",
  "me.com",
  "yandex.com",
  "yandex.ru",
  "proton.me",
  "protonmail.com",
  "nate.com",
]);

function extractDomain(email: string): string {
  const parts = email.trim().split("@");
  return parts.length === 2 ? parts[1].trim().toLowerCase() : "";
}

function getInitials(name: string, email: string): string {
  const src = (name || email || "?").trim();
  const words = src.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

function getAvatarColorClass(seed: string): string {
  const palette = [
    "bg-indigo-600/30 text-indigo-200 border-indigo-500/40",
    "bg-emerald-600/30 text-emerald-200 border-emerald-500/40",
    "bg-sky-600/30 text-sky-200 border-sky-500/40",
    "bg-amber-600/30 text-amber-200 border-amber-500/40",
    "bg-rose-600/30 text-rose-200 border-rose-500/40",
    "bg-violet-600/30 text-violet-200 border-violet-500/40",
    "bg-cyan-600/30 text-cyan-200 border-cyan-500/40",
    "bg-fuchsia-600/30 text-fuchsia-200 border-fuchsia-500/40",
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

function createEmptyContact(): ContactRecord {
  return {
    id: "",
    name: "",
    email: "",
    domain: "",
    company: "",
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
    sourceMessageId: null,
    emailCount: 0,
    lastContactedAt: null,
    photoDataUrl: "",
    cardImageDataUrl: "",
    updatedAt: new Date().toISOString(),
  };
}

async function compressImageFileToDataUrl(
  file: Blob,
  maxDim: number,
  quality = 0.85
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.onload = () => {
      const rawUrl = String(reader.result || "");
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(rawUrl);
          return;
        }
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const tw = Math.max(1, Math.round(w * scale));
        const th = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement("canvas");
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, tw, th);
        try {
          resolve(canvas.toDataURL("image/jpeg", quality));
        } catch {
          resolve(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

interface ContactFolderNode {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder?: number;
}

const PEOPLE_FOLDER_ICONS_KEY = "marhhub_people_folder_icons_v1";

const PEOPLE_FOLDER_ICON_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "folder", label: "Folder" },
  { id: "briefcase", label: "Work / Business" },
  { id: "building", label: "Company" },
  { id: "users", label: "Team / Group" },
  { id: "star", label: "VIP / Star" },
  { id: "heart", label: "Personal / Family" },
  { id: "flag", label: "Important" },
  { id: "tag", label: "Category" },
  { id: "globe", label: "Global / External" },
  { id: "mail", label: "Mail Partner" },
  { id: "phone", label: "Direct / Phone" },
  { id: "shield", label: "Security / Admin" },
  { id: "award", label: "Client / Partner" },
  { id: "bookmark", label: "Reference" },
  { id: "calendar", label: "Event / Schedule" },
  { id: "layers", label: "Project" },
  { id: "sparkles", label: "Lead / Prospect" },
  { id: "compass", label: "Region / Travel" },
];

function renderPeopleFolderIcon(iconId: string, className = "w-3.5 h-3.5"): React.ReactNode {
  switch (iconId) {
    case "briefcase":
      return <Briefcase className={className} />;
    case "building":
      return <Building2 className={className} />;
    case "users":
      return <Users className={className} />;
    case "star":
      return <Star className={className} />;
    case "heart":
      return <Heart className={className} />;
    case "flag":
      return <Flag className={className} />;
    case "tag":
      return <Tag className={className} />;
    case "globe":
      return <Globe className={className} />;
    case "mail":
      return <Mail className={className} />;
    case "phone":
      return <Phone className={className} />;
    case "shield":
      return <Shield className={className} />;
    case "award":
      return <Award className={className} />;
    case "bookmark":
      return <Bookmark className={className} />;
    case "calendar":
      return <Calendar className={className} />;
    case "layers":
      return <Layers className={className} />;
    case "sparkles":
      return <Sparkles className={className} />;
    case "compass":
      return <Compass className={className} />;
    default:
      return <Folder className={className} />;
  }
}

function loadSavedPeopleFolderIcons(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PEOPLE_FOLDER_ICONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, string>;
    }
  } catch {
    // ignore
  }
  return {};
}

const CUSTOM_FOLDERS_STORAGE_KEY = "marhhub_contact_custom_folders_v1";

function loadSavedCustomFolders(): ContactFolderNode[] {
  try {
    const raw = localStorage.getItem(CUSTOM_FOLDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: ContactFolderNode[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item === "string" && item.trim()) {
        const clean = item.trim();
        if (!seen.has(clean)) {
          seen.add(clean);
          out.push({ id: clean, name: clean, parentId: null });
        }
      } else if (
        item &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        item.id.trim() &&
        item.name.trim()
      ) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          out.push({
            id: item.id,
            name: item.name.trim(),
            parentId: typeof item.parentId === "string" ? item.parentId : null,
          });
        }
      }
    }
    return out;
  } catch {
    // ignore
  }
  return [];
}

function getFolderDescendantIds(
  folders: ContactFolderNode[],
  rootId: string
): Set<string> {
  const result = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        changed = true;
      }
    }
  }
  return result;
}

const SCOPE_DOMAIN_PREFIX = "__scope_domain__:";
const COLLAPSED_FOLDERS_STORAGE_KEY = "marhhub_contacts_collapsed_folders_v1";

function makeScopedDomainKey(scope: string, domain: string): string {
  return `${SCOPE_DOMAIN_PREFIX}${scope}::${domain.toLowerCase()}`;
}

function parseScopedDomainKey(
  key: string
): { scope: string; domain: string } | null {
  if (!key.startsWith(SCOPE_DOMAIN_PREFIX)) return null;
  const rest = key.slice(SCOPE_DOMAIN_PREFIX.length);
  const sepIdx = rest.lastIndexOf("::");
  if (sepIdx < 0) return null;
  return {
    scope: rest.slice(0, sepIdx),
    domain: rest.slice(sepIdx + 2).toLowerCase(),
  };
}

function matchesScopedDomain(
  c: ContactRecord,
  scope: string,
  domain: string
): boolean {
  const d = (c.domain || extractDomain(c.email)).toLowerCase();
  if (d !== domain) return false;
  if (scope === "all") return true;
  if (scope === "__favorites__") return c.isFavorite;
  if (scope === "__personal__") {
    const g = (c.groupName || "").trim();
    return g === "Personal" || PERSONAL_DOMAINS.has(d);
  }
  if (scope.startsWith("__custom__:")) {
    const folderId = scope.slice("__custom__:".length);
    return (c.groupName || "").trim() === folderId;
  }
  return false;
}

function loadCollapsedFolderIds(): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_FOLDERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((x): x is string => typeof x === "string"));
      }
    }
  } catch {
    // ignore
  }
  return new Set(["__favorites__", "__personal__"]);
}

const CONTACT_ROW_HEIGHT = 72;

interface ContactListRowProps {
  contact: ContactRecord;
  isSelected: boolean;
  isChecked: boolean;
  onMouseDown: (e: React.MouseEvent<HTMLDivElement>, c: ContactRecord) => void;
  onClick: (c: ContactRecord, e: React.MouseEvent<HTMLDivElement>) => void;
  onContextMenu: (e: React.MouseEvent<HTMLDivElement>, c: ContactRecord) => void;
  onToggleCheck: (id: string, e: React.MouseEvent<HTMLInputElement>) => void;
  onCopyEmail: (email: string) => void;
  onToggleFavorite: (c: ContactRecord, e: React.MouseEvent) => void;
}

const ContactListRow = React.memo<ContactListRowProps>(
  ({
    contact: c,
    isSelected,
    isChecked,
    onMouseDown,
    onClick,
    onContextMenu,
    onToggleCheck,
    onCopyEmail,
    onToggleFavorite,
  }) => {
    return (
      <div
        data-contact-id={c.id}
        style={{ height: `${CONTACT_ROW_HEIGHT}px` }}
        onMouseDown={(e) => onMouseDown(e, c)}
        onClick={(e) => onClick(c, e)}
        onContextMenu={(e) => onContextMenu(e, c)}
        className={`group box-border border-b border-slate-800/70 px-3 py-2 flex items-start gap-2.5 cursor-pointer select-none overflow-hidden transition-colors ${
          isSelected && isChecked
            ? "bg-emerald-500/20 border-l-4 border-l-indigo-400 ring-1 ring-inset ring-emerald-400/70"
            : isSelected
              ? "bg-indigo-600/20 border-l-4 border-l-indigo-400"
              : isChecked
                ? "bg-emerald-500/15 border-l-4 border-l-emerald-400/90 hover:bg-emerald-500/20"
                : "hover:bg-slate-800/45 border-l-4 border-l-transparent"
        }`}
      >
        <input
          type="checkbox"
          checked={isChecked}
          onClick={(e) => {
            e.stopPropagation();
            onToggleCheck(c.id, e);
          }}
          onChange={() => {}}
          className="mt-1 rounded border-slate-600 text-emerald-500 cursor-pointer shrink-0"
        />

        {c.photoDataUrl ? (
          <img
            src={c.photoDataUrl}
            alt={c.name}
            loading="lazy"
            className="w-8 h-8 rounded-lg object-cover border border-slate-700 shrink-0"
          />
        ) : (
          <div
            className={`w-8 h-8 rounded-lg border flex items-center justify-center text-[11px] font-bold shrink-0 ${getAvatarColorClass(
              c.domain || c.email
            )}`}
          >
            {getInitials(c.name, c.email)}
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-semibold text-slate-100 truncate">
              {c.name}
            </span>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopyEmail(c.email);
                }}
                title={`Copy email (${c.email})`}
                className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-slate-400 hover:text-sky-300 hover:bg-slate-800 transition cursor-pointer"
              >
                <Copy className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => onToggleFavorite(c, e)}
                title={c.isFavorite ? "Remove favorite" : "Add favorite"}
                className={`rounded p-0.5 transition cursor-pointer ${
                  c.isFavorite
                    ? "text-amber-400"
                    : "text-slate-600 hover:text-amber-300"
                }`}
              >
                <Star
                  className="w-3.5 h-3.5"
                  fill={c.isFavorite ? "currentColor" : "none"}
                />
              </button>
            </div>
          </div>

          <div className="text-[11px] text-sky-300/90 font-mono truncate">
            {c.email}
          </div>

          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 truncate">
            {(c.company || c.jobTitle) && (
              <span className="truncate">
                {[c.company, c.jobTitle].filter(Boolean).join(" · ")}
              </span>
            )}
            {c.domain && (
              <span className="ml-auto shrink-0 rounded bg-slate-800/90 px-1.5 py-0.2 text-[9px] text-slate-400">
                {c.domain}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }
);

export const PeopleContactsView: React.FC<{ isActive?: boolean }> = ({
  isActive = true,
}) => {
  const generalPrefs = useAppGeneralPreferences();
  const peopleFolderZoom = resolveAreaFontZoom(generalPrefs, "peopleFolder");
  const peopleListZoom = resolveAreaFontZoom(generalPrefs, "peopleList");
  const adapter = getPlatformAdapter();
  const { showToast, pushUndoAction } = useHubStore();
  const notifyContactsUpdated = useCallback(() => {
    window.dispatchEvent(new CustomEvent("marhhub:contacts-updated"));
  }, []);

  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [domainFilter, setDomainFilter] = useState<string>("all");
  const [selectedDomains, setSelectedDomains] = useState<string[]>([]);
  const lastClickedDomainRef = useRef<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [draft, setDraft] = useState<ContactRecord>(createEmptyContact());
  const [isNewMode, setIsNewMode] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [copiedFlash, setCopiedFlash] = useState<string | null>(null);
  const [focusedPane, setFocusedPane] = useState<"folders" | "contacts" | "detail">("contacts");
  const [isViewerFullMode, setIsViewerFullMode] = useState<boolean>(false);

  // Related Emails Preview & Open Viewer state for the selected contact
  const [relatedEmails, setRelatedEmails] = useState<UnifiedMessage[]>([]);
  const [loadingRelatedEmails, setLoadingRelatedEmails] = useState(false);
  const [showRelatedEmailsPreview, setShowRelatedEmailsPreview] = useState(false);
  const [previewEmailId, setPreviewEmailId] = useState<string | null>(null);
  const [previewEmailFull, setPreviewEmailFull] = useState<UnifiedMessage | null>(null);
  const [loadingPreviewBody, setLoadingPreviewBody] = useState(false);
  // Resizable & Collapsible Folder Sidebar / Contact List state
  const [folderSidebarWidth, setFolderSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("marhhub_contacts_folder_width"));
      if (saved >= 160 && saved <= 420) return saved;
    } catch {
      // ignore
    }
    return 224;
  });
  const [contactListWidth, setContactListWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("marhhub_contacts_list_width"));
      if (saved >= 260 && saved <= 680) return saved;
    } catch {
      // ignore
    }
    return 384;
  });
  const isFolderResizingRef = useRef(false);
  const isContactListResizingRef = useRef(false);

  const handleStartFolderResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isFolderResizingRef.current = true;
    const startX = e.clientX;
    const startW = folderSidebarWidth;
    document.body.style.cursor = "col-resize";

    const onMouseMove = (ev: MouseEvent) => {
      if (!isFolderResizingRef.current) return;
      const nextW = Math.min(420, Math.max(160, startW + (ev.clientX - startX)));
      setFolderSidebarWidth(nextW);
    };

    const onMouseUp = (ev: MouseEvent) => {
      if (!isFolderResizingRef.current) return;
      isFolderResizingRef.current = false;
      document.body.style.cursor = "";
      const finalW = Math.min(420, Math.max(160, startW + (ev.clientX - startX)));
      try {
        localStorage.setItem("marhhub_contacts_folder_width", String(finalW));
      } catch {
        // ignore
      }
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const handleStartContactListResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isContactListResizingRef.current = true;
    const startX = e.clientX;
    const startW = contactListWidth;
    document.body.style.cursor = "col-resize";

    const onMouseMove = (ev: MouseEvent) => {
      if (!isContactListResizingRef.current) return;
      const nextW = Math.min(680, Math.max(260, startW + (ev.clientX - startX)));
      setContactListWidth(nextW);
    };

    const onMouseUp = (ev: MouseEvent) => {
      if (!isContactListResizingRef.current) return;
      isContactListResizingRef.current = false;
      document.body.style.cursor = "";
      const finalW = Math.min(680, Math.max(260, startW + (ev.clientX - startX)));
      try {
        localStorage.setItem("marhhub_contacts_list_width", String(finalW));
      } catch {
        // ignore
      }
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const [isFolderCollapsed, setIsFolderCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("marhhub_contacts_folder_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [isContactListCollapsed, setIsContactListCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("marhhub_contacts_list_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const toggleFolderSidebar = () => {
    setIsFolderCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("marhhub_contacts_folder_collapsed", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };
  const toggleContactList = () => {
    setIsContactListCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("marhhub_contacts_list_collapsed", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };
  const sidebarPaneRef = useRef<HTMLElement>(null);
  const contactListPaneRef = useRef<HTMLDivElement>(null);
  const contactListScrollRef = useRef<HTMLDivElement>(null);
  const [contactScrollTop, setContactScrollTop] = useState(0);
  const [contactViewportHeight, setContactViewportHeight] = useState(640);
  const detailPaneRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const cardImageInputRef = useRef<HTMLInputElement>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [isDraggingCardImage, setIsDraggingCardImage] = useState(false);
  const contactAnchorIdRef = useRef<string | null>(null);
  const shiftBaseCheckedRef = useRef<string[] | null>(null);
  const [contactContextMenu, setContactContextMenu] = useState<{
    x: number;
    y: number;
    contact: ContactRecord;
    targetContacts: ContactRecord[];
  } | null>(null);

  const fetchRelatedEmailsForAddress = useCallback(
    async (rawEmail: string): Promise<UnifiedMessage[]> => {
      const clean = rawEmail.trim().toLowerCase();
      if (!clean.includes("@")) return [];
      try {
        const list = await adapter.listMessages("all", undefined, clean);
        const filtered = list.filter(
          (m) =>
            m.senderAddress.toLowerCase().includes(clean) ||
            (m.toRecipients || "").toLowerCase().includes(clean) ||
            (m.ccRecipients || "").toLowerCase().includes(clean) ||
            (m.bodyText || "").toLowerCase().includes(clean) ||
            (m.snippet || "").toLowerCase().includes(clean) ||
            (m.subject || "").toLowerCase().includes(clean)
        );
        const result = filtered.length > 0 ? filtered : list;
        return result.sort((a, b) =>
          (b.receivedAt || "").localeCompare(a.receivedAt || "")
        );
      } catch {
        return [];
      }
    },
    [adapter]
  );

  // Auto-load related emails for the currently viewed contact
  const activeContactEmail = !isNewMode && selectedId ? draft.email : "";
  useEffect(() => {
    const clean = (activeContactEmail || "").trim().toLowerCase();
    setPreviewEmailId(null);
    setPreviewEmailFull(null);
    if (!clean.includes("@")) {
      setRelatedEmails([]);
      return;
    }
    let cancelled = false;
    setLoadingRelatedEmails(true);
    void fetchRelatedEmailsForAddress(clean).then((list) => {
      if (cancelled) return;
      setRelatedEmails(list);
      setLoadingRelatedEmails(false);
    });
    return () => {
      cancelled = true;
    };
  }, [activeContactEmail, fetchRelatedEmailsForAddress]);

  // Load full body when a related email is selected for inline preview
  useEffect(() => {
    if (!previewEmailId) {
      setPreviewEmailFull(null);
      return;
    }
    let cancelled = false;
    setLoadingPreviewBody(true);
    adapter
      .getMessageById(previewEmailId)
      .then((full) => {
        if (!cancelled) setPreviewEmailFull(full);
      })
      .catch(() => {
        if (!cancelled) setPreviewEmailFull(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPreviewBody(false);
      });
    return () => {
      cancelled = true;
    };
  }, [previewEmailId, adapter]);

  const handleOpenRelatedEmailViewer = useCallback(
    async (emailAddr: string, specificMsg?: UnifiedMessage | null) => {
      try {
        let target = specificMsg || null;
        if (!target) {
          const list = await fetchRelatedEmailsForAddress(emailAddr);
          target = list[0] || null;
        }
        if (!target) {
          showToast(`No related email found for ${emailAddr}.`);
          return;
        }
        await adapter.openViewerWindow(target.id, target.subject);
      } catch (err: unknown) {
        showToast(
          `Failed to open Email Viewer: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    },
    [adapter, fetchRelatedEmailsForAddress, showToast]
  );

  useEffect(() => {
    if (!contactContextMenu) return;
    const close = () => setContactContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [contactContextMenu]);

  const openNewContactScreen = useCallback(() => {
    setIsNewMode(true);
    setSelectedId(null);
    const fresh = createEmptyContact();
    if (domainFilter.startsWith("__custom__:")) {
      fresh.groupName = domainFilter.slice("__custom__:".length);
    } else {
      const parsed = parseScopedDomainKey(domainFilter);
      if (parsed && parsed.scope.startsWith("__custom__:")) {
        fresh.groupName = parsed.scope.slice("__custom__:".length);
      }
    }
    setDraft(fresh);
    setFocusedPane("detail");
    window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 30);
  }, [domainFilter]);

  const handleAttachPhotoFile = async (file: Blob) => {
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 256, 0.85);
      setDraft((prev) => ({ ...prev, photoDataUrl: dataUrl }));
      showToast("Profile photo attached — click Save Contact to keep.");
    } catch {
      showToast("Failed to process photo.");
    }
  };

  const handleAttachCardImageFile = async (file: Blob) => {
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1280, 0.85);
      setDraft((prev) => ({ ...prev, cardImageDataUrl: dataUrl }));
      showToast("Business card / photo attached — click Save Contact to keep.");
    } catch {
      showToast("Failed to process image.");
    }
  };
  const [viewerZoom, setViewerZoom] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("marhhub_contact_viewer_zoom"));
      if (saved >= 50 && saved <= 200) return saved;
    } catch {
      // ignore
    }
    return 100;
  });

  const adjustViewerZoom = useCallback((delta: number) => {
    setViewerZoom((prev) => {
      const next = Math.min(200, Math.max(50, Math.round((prev + delta) / 10) * 10));
      try {
        localStorage.setItem("marhhub_contact_viewer_zoom", String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const resetViewerZoom = useCallback(() => {
    setViewerZoom(100);
    try {
      localStorage.setItem("marhhub_contact_viewer_zoom", "100");
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const el = contactListScrollRef.current;
    if (!el) return;
    setContactViewportHeight(el.clientHeight || 640);
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.height > 0) {
          setContactViewportHeight(entry.contentRect.height);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isContactListCollapsed]);

  const scrollContactIndexIntoView = useCallback((index: number) => {
    const el = contactListScrollRef.current;
    if (!el || index < 0) return;
    const itemTop = index * CONTACT_ROW_HEIGHT;
    const itemBottom = itemTop + CONTACT_ROW_HEIGHT;
    if (itemTop < el.scrollTop) {
      el.scrollTop = itemTop;
    } else if (itemBottom > el.scrollTop + el.clientHeight) {
      el.scrollTop = Math.max(0, itemBottom - el.clientHeight);
    }
  }, []);

  useEffect(() => {
    const el = detailPaneRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      adjustViewerZoom(e.deltaY < 0 ? 10 : -10);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [adjustViewerZoom]);

  const focusPane = (pane: "folders" | "contacts" | "detail", e?: React.MouseEvent) => {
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

  // Hierarchical Custom Folders (nested folders in left sidebar)
  const [customFolders, setCustomFolders] = useState<ContactFolderNode[]>(() =>
    loadSavedCustomFolders()
  );
  const [peopleTopFolders, setPeopleTopFolders] = useState<PeopleTopFolderItem[]>(() =>
    loadPeopleTopFolders()
  );
  const [isDefaultFoldersCollapsed, setIsDefaultFoldersCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("marhhub_people_default_folders_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const toggleDefaultFolders = () => {
    setIsDefaultFoldersCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("marhhub_people_default_folders_collapsed", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };
  // undefined = closed, null = adding top-level folder, string = adding subfolder under parentId
  const [addingUnderParentId, setAddingUnderParentId] = useState<
    string | null | undefined
  >(undefined);
  const [newFolderDraft, setNewFolderDraft] = useState("");
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderDraft, setRenameFolderDraft] = useState("");
  const [folderIcons, setFolderIcons] = useState<Record<string, string>>(() =>
    loadSavedPeopleFolderIcons()
  );
  const [folderContextMenu, setFolderContextMenu] = useState<{
    x: number;
    y: number;
    folder: ContactFolderNode;
    canMoveUp: boolean;
    canMoveDown: boolean;
  } | null>(null);

  useEffect(() => {
    if (!folderContextMenu) return;
    const close = () => setFolderContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [folderContextMenu]);

  const handleUpdateFolderIcon = useCallback((folderId: string, iconId: string) => {
    setFolderIcons((prev) => {
      const next = { ...prev, [folderId]: iconId };
      try {
        localStorage.setItem(PEOPLE_FOLDER_ICONS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<Set<string>>(
    () => loadCollapsedFolderIds()
  );
  const updateCollapsedFolderIds = useCallback(
    (updater: (prev: Set<string>) => Set<string>) => {
      setCollapsedFolderIds((prev) => {
        const next = updater(prev);
        try {
          localStorage.setItem(
            COLLAPSED_FOLDERS_STORAGE_KEY,
            JSON.stringify(Array.from(next))
          );
        } catch {
          // ignore
        }
        return next;
      });
    },
    []
  );
  const [pendingDeleteFolder, setPendingDeleteFolder] =
    useState<ContactFolderNode | null>(null);
  const [deleteFolderContactAction, setDeleteFolderContactAction] = useState<
    "keep" | "delete"
  >("keep");

  // Extract from Emails Preview & Selection Modal state
  const [extractModalOpen, setExtractModalOpen] = useState(false);
  const [extractLoading, setExtractLoading] = useState(false);
  const [extractImporting, setExtractImporting] = useState(false);
  const [extractSkipNoreply, setExtractSkipNoreply] = useState(true);
  const [extractSearch, setExtractSearch] = useState("");
  const [extractTargetFolder, setExtractTargetFolder] = useState<string>("");
  const [extractCandidates, setExtractCandidates] = useState<ContactRecord[]>([]);
  const [extractSelectedEmails, setExtractSelectedEmails] = useState<Set<string>>(
    () => new Set()
  );
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const handleImportVcfFiles = async () => {
    try {
      const files = await adapter.pickAndReadVcfFiles();
      if (files.length === 0) return;

      const parsed: ContactRecord[] = [];
      for (const f of files) {
        parsed.push(...parseVcfText(f.content));
      }
      if (parsed.length === 0) {
        showToast("No valid vCard contacts with an email address were found.");
        return;
      }

      // Deduplicate by lowercase email
      const dedup = new Map<string, ContactRecord>();
      const activeCustomFolderId = domainFilter.startsWith("__custom__:")
        ? domainFilter.slice("__custom__:".length)
        : (() => {
            const p = parseScopedDomainKey(domainFilter);
            return p && p.scope.startsWith("__custom__:")
              ? p.scope.slice("__custom__:".length)
              : "";
          })();

      for (const rec of parsed) {
        const key = rec.email.trim().toLowerCase();
        const d = (rec.domain || extractDomain(rec.email)).toLowerCase();
        const groupName =
          rec.groupName.trim() ||
          activeCustomFolderId ||
          domainSummary.inferredDomainFolderMap.get(d) ||
          (PERSONAL_DOMAINS.has(d) ? "Personal" : d || "General");
        dedup.set(key, { ...rec, domain: d, groupName });
      }
      const toImport = Array.from(dedup.values());
      const prevIdSet = new Set(contacts.map((c) => c.id));
      const savedCount = await adapter.upsertContactsBatch(toImport);
      const afterList = await adapter.listContacts();
      const addedRecords = afterList.filter((c) => !prevIdSet.has(c.id));
      await loadContacts();
      showToast(
        `Imported ${savedCount} contact(s) from ${files.length} vCard file(s).`
      );
      if (addedRecords.length > 0) {
        const addedIds = addedRecords.map((c) => c.id);
        pushUndoAction({
          label: `Import ${addedRecords.length} vCard contact(s)`,
          undo: async () => {
            await adapter.deleteContacts(addedIds);
            notifyContactsUpdated();
          },
          redo: async () => {
            await adapter.upsertContactsBatch(addedRecords);
            notifyContactsUpdated();
          },
        });
      }
    } catch (err: unknown) {
      showToast(
        `vCard import failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  // Unified Pointer-based Drag & Drop (Contacts, Multi-Domains, or Custom Folders)
  const [contactDrag, setContactDrag] = useState<{
    kind: "contacts" | "domains" | "folder";
    ids: string[];
    label: string;
    x: number;
    y: number;
    overTarget: string | null;
    overLabel: string | null;
  } | null>(null);
  const contactDragPendingRef = useRef<{
    kind: "contacts" | "domains" | "folder";
    ids: string[];
    label: string;
    startX: number;
    startY: number;
    fromChecked: boolean;
    active: boolean;
    overTarget: string | null;
    overLabel: string | null;
  } | null>(null);
  const justFinishedDragRef = useRef(false);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    try {
      const [list, dbFolders] = await Promise.all([
        adapter.listContacts(),
        adapter.listContactFolders().catch(() => []),
      ]);

      // One-time seamless migration of any legacy localStorage folders into SQLite collab.db
      const legacyFolders = loadSavedCustomFolders();
      let mergedFolders: ContactFolderNode[] = dbFolders.map((f) => ({
        id: f.id,
        name: f.name,
        parentId: f.parentId ?? null,
        sortOrder: f.sortOrder ?? 0,
      }));
      if (legacyFolders.length > 0) {
        const dbIdSet = new Set(mergedFolders.map((f) => f.id));
        const toMigrate = legacyFolders.filter((lf) => !dbIdSet.has(lf.id));
        if (toMigrate.length > 0) {
          for (const lf of toMigrate) {
            try {
              const saved = await adapter.upsertContactFolder({
                id: lf.id,
                name: lf.name,
                parentId: lf.parentId,
                sortOrder: 0,
              });
              mergedFolders.push({
                id: saved.id,
                name: saved.name,
                parentId: saved.parentId ?? null,
              });
            } catch {
              // ignore individual migration error
            }
          }
        }
        try {
          localStorage.removeItem(CUSTOM_FOLDERS_STORAGE_KEY);
        } catch {
          // ignore
        }
      }

      setCustomFolders(mergedFolders);
      setContacts(list);
      setSelectedId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id || null;
      });
    } catch (err: unknown) {
      showToast(
        `Failed to load contacts: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setLoading(false);
    }
  }, [adapter, showToast]);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    const onContactsUpdated = () => {
      setPeopleTopFolders(loadPeopleTopFolders());
      void loadContacts();
    };
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === "marhhub_people_top_folders_v1") {
        setPeopleTopFolders(loadPeopleTopFolders());
      }
    };
    window.addEventListener("marhhub:contacts-updated", onContactsUpdated);
    window.addEventListener("marhhub:prefs-updated", onContactsUpdated);
    window.addEventListener("storage", onStorage);
    let unlistenPrefs: (() => void) | null = null;
    adapter
      .onPreferencesUpdatedEvent(onContactsUpdated)
      .then((fn) => {
        unlistenPrefs = fn;
      })
      .catch(() => {});
    return () => {
      window.removeEventListener("marhhub:contacts-updated", onContactsUpdated);
      window.removeEventListener("marhhub:prefs-updated", onContactsUpdated);
      window.removeEventListener("storage", onStorage);
      unlistenPrefs?.();
    };
  }, [loadContacts, adapter]);

  const selectedContact = useMemo(
    () => contacts.find((c) => c.id === selectedId) || null,
    [contacts, selectedId]
  );

  useEffect(() => {
    if (isNewMode) return;
    if (selectedContact) {
      setDraft({ ...selectedContact, tags: [...(selectedContact.tags || [])] });
    } else {
      setDraft(createEmptyContact());
    }
  }, [selectedContact, isNewMode]);

  // Domain & Hierarchical Custom Folder summary for left sidebar
  const domainSummary = useMemo(() => {
    let favorites = 0;
    let personal = 0;
    const domainCounts = new Map<string, number>();
    const favoriteDomainCounts = new Map<string, number>();
    const personalDomainCounts = new Map<string, number>();
    const folderDomainCounts = new Map<string, Map<string, number>>();
    const domainToFolderCounts = new Map<string, Map<string, number>>();

    // Merge saved hierarchical folders + any custom groupName discovered on contacts
    const allFolderNodes: ContactFolderNode[] = [...customFolders];
    const folderIdSet = new Set(allFolderNodes.map((f) => f.id));
    for (const c of contacts) {
      const g = (c.groupName || "").trim();
      const d = (c.domain || extractDomain(c.email)).toLowerCase();
      if (
        g &&
        g !== "Personal" &&
        g !== "General" &&
        g.toLowerCase() !== d &&
        !g.includes(".") &&
        !folderIdSet.has(g)
      ) {
        folderIdSet.add(g);
        allFolderNodes.push({ id: g, name: g, parentId: null });
      }
    }

    const folderById = new Map(allFolderNodes.map((f) => [f.id, f]));
    const folderPathMap = new Map<string, string>();
    for (const f of allFolderNodes) {
      const parts = [f.name];
      let pId = f.parentId;
      let guard = 0;
      while (pId && guard < 12) {
        const parent = folderById.get(pId);
        if (!parent) break;
        parts.unshift(parent.name);
        pId = parent.parentId;
        guard++;
      }
      folderPathMap.set(f.id, parts.join(" / "));
    }

    const directCustomCounts = new Map<string, number>();
    for (const f of allFolderNodes) {
      directCustomCounts.set(f.id, 0);
    }

    for (const c of contacts) {
      const d = (c.domain || extractDomain(c.email)).toLowerCase();
      const g = (c.groupName || "").trim();
      if (c.isFavorite) {
        favorites++;
        if (d) {
          favoriteDomainCounts.set(d, (favoriteDomainCounts.get(d) || 0) + 1);
        }
      }
      if (folderIdSet.has(g)) {
        directCustomCounts.set(g, (directCustomCounts.get(g) || 0) + 1);
        if (d) {
          let fMap = folderDomainCounts.get(g);
          if (!fMap) {
            fMap = new Map<string, number>();
            folderDomainCounts.set(g, fMap);
          }
          fMap.set(d, (fMap.get(d) || 0) + 1);

          if (!PERSONAL_DOMAINS.has(d)) {
            let dMap = domainToFolderCounts.get(d);
            if (!dMap) {
              dMap = new Map<string, number>();
              domainToFolderCounts.set(d, dMap);
            }
            dMap.set(g, (dMap.get(g) || 0) + 1);
          }
        }
      }
      if (g === "Personal" || (!folderIdSet.has(g) && PERSONAL_DOMAINS.has(d))) {
        personal++;
        if (d) {
          personalDomainCounts.set(d, (personalDomainCounts.get(d) || 0) + 1);
        }
      } else if (d && !PERSONAL_DOMAINS.has(d)) {
        domainCounts.set(d, (domainCounts.get(d) || 0) + 1);
      }
    }

    const sortDomains = (m: Map<string, number>) =>
      Array.from(m.entries())
        .map(([domain, count]) => ({ domain, count }))
        .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));

    const customList = allFolderNodes
      .map((f) => ({
        ...f,
        pathLabel: folderPathMap.get(f.id) || f.name,
        count: directCustomCounts.get(f.id) || 0,
      }))
      .sort((a, b) => a.pathLabel.localeCompare(b.pathLabel));

    const orgDomains = sortDomains(domainCounts);
    const favoriteDomains = sortDomains(favoriteDomainCounts);
    const personalDomains = sortDomains(personalDomainCounts);

    const folderDomainsMap = new Map<string, { domain: string; count: number }[]>();
    for (const [fId, dMap] of folderDomainCounts.entries()) {
      folderDomainsMap.set(fId, sortDomains(dMap));
    }

    // Smart auto-classification map: infer dominant Custom Folder for each org domain from existing contacts
    const inferredDomainFolderMap = new Map<string, string>();
    for (const [domain, fCounts] of domainToFolderCounts.entries()) {
      let bestFolderId = "";
      let bestCount = -1;
      for (const [fId, cnt] of fCounts.entries()) {
        if (
          cnt > bestCount ||
          (cnt === bestCount &&
            (folderPathMap.get(fId) || fId).localeCompare(
              folderPathMap.get(bestFolderId) || bestFolderId
            ) < 0)
        ) {
          bestCount = cnt;
          bestFolderId = fId;
        }
      }
      if (bestFolderId) {
        inferredDomainFolderMap.set(domain, bestFolderId);
      }
    }

    return {
      favorites,
      personal,
      allFolderNodes,
      folderPathMap,
      customList,
      orgDomains,
      favoriteDomains,
      personalDomains,
      folderDomainsMap,
      inferredDomainFolderMap,
    };
  }, [contacts, customFolders]);

  const [showOnlySelected, setShowOnlySelected] = useState(false);

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);

  useEffect(() => {
    if (checkedIds.length === 0 && showOnlySelected) {
      setShowOnlySelected(false);
    }
  }, [checkedIds.length, showOnlySelected]);

  // Filtered contacts by custom folder / scoped domain / group + multi-field search + Selected-only toggle
  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const parsedSelectedDomains = selectedDomains
      .map((k) => parseScopedDomainKey(k))
      .filter((x): x is { scope: string; domain: string } => x !== null);
    const parsedFilterDomain = parseScopedDomainKey(domainFilter);

    return contacts.filter((c) => {
      if (showOnlySelected && !checkedSet.has(c.id)) return false;
      const d = (c.domain || extractDomain(c.email)).toLowerCase();
      const g = (c.groupName || "").trim();
      if (domainFilter === "__favorites__" && !c.isFavorite) return false;
      if (domainFilter === "__personal__") {
        const personalDesc = getTopFolderDescendantIds(peopleTopFolders, "__personal__");
        const inPersonalSubtree = personalDesc.has(g);
        if (g !== "Personal" && !PERSONAL_DOMAINS.has(d) && !inPersonalSubtree) {
          return false;
        }
      }
      if (domainFilter.startsWith("__top__:")) {
        const targetTopId = domainFilter.slice("__top__:".length);
        const matchingIds = getTopFolderDescendantIds(peopleTopFolders, targetTopId);
        if (!matchingIds.has(g)) return false;
      } else if (domainFilter.startsWith("__custom__:")) {
        const targetFolderId = domainFilter.slice("__custom__:".length);
        const matchingIds = getFolderDescendantIds(
          domainSummary.allFolderNodes,
          targetFolderId
        );
        if (!matchingIds.has(g)) return false;
      } else if (parsedSelectedDomains.length > 1) {
        const matched = parsedSelectedDomains.some((sd) =>
          matchesScopedDomain(c, sd.scope, sd.domain)
        );
        if (!matched) return false;
      } else if (parsedFilterDomain) {
        if (!matchesScopedDomain(c, parsedFilterDomain.scope, parsedFilterDomain.domain)) {
          return false;
        }
      } else if (
        domainFilter !== "all" &&
        domainFilter !== "__favorites__" &&
        domainFilter !== "__personal__" &&
        d !== domainFilter.toLowerCase() &&
        g.toLowerCase() !== domainFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        c.name,
        c.email,
        c.domain,
        c.company,
        c.department,
        c.jobTitle,
        c.phone,
        c.mobile,
        c.address,
        c.website,
        c.groupName,
        domainSummary.folderPathMap.get(c.groupName) || "",
        ...(c.tags || []),
        c.notes,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [contacts, domainFilter, selectedDomains, searchQuery, domainSummary, showOnlySelected, checkedSet, peopleTopFolders]);

  const allFilteredChecked =
    filteredContacts.length > 0 &&
    filteredContacts.every((c) => checkedSet.has(c.id));

  const handleCopyText = async (label: string, text: string) => {
    if (!text.trim()) return;
    try {
      await adapter.copyToClipboard(text.trim());
      setCopiedFlash(label);
      showToast(`Copied ${label}: ${text.trim().slice(0, 60)}`);
      window.setTimeout(() => setCopiedFlash(null), 1400);
    } catch {
      showToast("Failed to copy to clipboard.");
    }
  };

  const loadExtractPreview = useCallback(
    async (skipNoreply: boolean) => {
      setExtractLoading(true);
      try {
        const list = await adapter.previewExtractContactsFromEmails(skipNoreply);
        setExtractCandidates(list);
        setExtractSelectedEmails(new Set(list.map((c) => c.email)));
      } catch (err: unknown) {
        showToast(
          `Failed to scan emails: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        setExtractLoading(false);
      }
    },
    [adapter, showToast]
  );

  const handleOpenExtractModal = () => {
    setExtractModalOpen(true);
    setExtractSearch("");
    setExtractTargetFolder("");
    void loadExtractPreview(extractSkipNoreply);
  };

  const handleConfirmExtractImport = async () => {
    let autoMatchedCount = 0;
    const chosen = extractCandidates
      .filter((c) => extractSelectedEmails.has(c.email))
      .map((c) => {
        if (extractTargetFolder === "__unassigned__") {
          return c;
        }
        if (extractTargetFolder) {
          return { ...c, groupName: extractTargetFolder };
        }
        const d = (c.domain || extractDomain(c.email)).toLowerCase();
        const inferredFolderId = domainSummary.inferredDomainFolderMap.get(d);
        if (inferredFolderId) {
          autoMatchedCount++;
          return { ...c, groupName: inferredFolderId };
        }
        return c;
      });
    if (chosen.length === 0) {
      showToast("Please select at least one contact to import.");
      return;
    }
    setExtractImporting(true);
    try {
      const prevIdSet = new Set(contacts.map((c) => c.id));
      const savedCount = await adapter.upsertContactsBatch(chosen);
      const afterList = await adapter.listContacts();
      const addedRecords = afterList.filter((c) => !prevIdSet.has(c.id));
      await loadContacts();
      setExtractModalOpen(false);
      showToast(
        autoMatchedCount > 0
          ? `Imported ${savedCount} new contact(s) (${autoMatchedCount} auto-classified into existing folders).`
          : `Imported ${savedCount} new contact(s) into People & Contacts.`
      );
      if (addedRecords.length > 0) {
        const addedIds = addedRecords.map((c) => c.id);
        pushUndoAction({
          label: `Import ${addedRecords.length} contact(s)`,
          undo: async () => {
            await adapter.deleteContacts(addedIds);
            notifyContactsUpdated();
          },
          redo: async () => {
            await adapter.upsertContactsBatch(addedRecords);
            notifyContactsUpdated();
          },
        });
      }
    } catch (err: unknown) {
      showToast(
        `Import failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setExtractImporting(false);
    }
  };

  const handleCreateCustomFolder = async () => {
    const clean = newFolderDraft.trim();
    const parentId = addingUnderParentId ?? null;
    if (!clean) {
      setAddingUnderParentId(undefined);
      return;
    }
    const existing = domainSummary.allFolderNodes.find(
      (f) =>
        (f.parentId || null) === parentId &&
        f.name.toLowerCase() === clean.toLowerCase()
    );
    if (existing) {
      setDomainFilter(`__custom__:${existing.id}`);
      setSelectedDomains([]);
      setNewFolderDraft("");
      setAddingUnderParentId(undefined);
      return;
    }
    const newId =
      parentId === null &&
      !domainSummary.allFolderNodes.some((f) => f.id === clean)
        ? clean
        : `cf-${Date.now().toString(36)}`;
    const newNode: ContactFolderNode = {
      id: newId,
      name: clean,
      parentId,
      sortOrder: domainSummary.allFolderNodes.length + 1,
    };
    const next: ContactFolderNode[] = [...domainSummary.allFolderNodes, newNode];
    setCustomFolders(next);
    if (parentId) {
      updateCollapsedFolderIds((prev) => {
        const copy = new Set(prev);
        copy.delete(parentId);
        return copy;
      });
    }
    setDomainFilter(`__custom__:${newId}`);
    setSelectedDomains([]);
    setNewFolderDraft("");
    setAddingUnderParentId(undefined);

    try {
      const folderPayload = {
        id: newNode.id,
        name: newNode.name,
        parentId: newNode.parentId,
        sortOrder: next.length,
      };
      await adapter.upsertContactFolder(folderPayload);
      showToast(`Created custom folder "${clean}".`);
      pushUndoAction({
        label: `Create contact folder "${clean}"`,
        undo: async () => {
          await adapter.deleteContactFolder(newNode.id, false);
          notifyContactsUpdated();
        },
        redo: async () => {
          await adapter.upsertContactFolder(folderPayload);
          notifyContactsUpdated();
        },
      });
    } catch (err: unknown) {
      showToast(
        `Failed saving folder: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleCommitRenameFolder = async () => {
    const targetId = renamingFolderId;
    const clean = renameFolderDraft.trim();
    setRenamingFolderId(null);
    setRenameFolderDraft("");
    if (!targetId || !clean) return;
    const target = domainSummary.allFolderNodes.find((f) => f.id === targetId);
    if (!target || target.name === clean) return;

    const prevName = target.name;
    const nextFolders = domainSummary.allFolderNodes.map((f) =>
      f.id === targetId ? { ...f, name: clean } : f
    );
    setCustomFolders(nextFolders);

    try {
      await adapter.upsertContactFolder({
        id: target.id,
        name: clean,
        parentId: target.parentId,
        sortOrder: target.sortOrder ?? 0,
      });
      showToast(`Renamed folder "${prevName}" → "${clean}".`);
    } catch (err: unknown) {
      showToast(
        `Failed renaming folder: ${err instanceof Error ? err.message : String(err)}`
      );
      void loadContacts();
    }
  };

  const handleReorderCustomFolder = async (
    folderId: string,
    direction: "up" | "down"
  ) => {
    const allNodes = domainSummary.allFolderNodes;
    const nodeIdSet = new Set(allNodes.map((n) => n.id));
    const target = allNodes.find((f) => f.id === folderId);
    if (!target) return;

    const parentKey =
      target.parentId && nodeIdSet.has(target.parentId) ? target.parentId : null;
    const siblings = allNodes
      .filter((f) =>
        parentKey === null
          ? !f.parentId || !nodeIdSet.has(f.parentId)
          : f.parentId === parentKey
      )
      .sort(
        (a, b) =>
          (a.sortOrder ?? 999999) - (b.sortOrder ?? 999999) ||
          a.name.localeCompare(b.name)
      );

    const idx = siblings.findIndex((s) => s.id === folderId);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;

    const reordered = [...siblings];
    [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];

    const orderMap = new Map<string, number>();
    reordered.forEach((item, i) => orderMap.set(item.id, i + 1));

    const nextFolders = allNodes.map((f) =>
      orderMap.has(f.id) ? { ...f, sortOrder: orderMap.get(f.id)! } : f
    );
    setCustomFolders(nextFolders);

    try {
      for (const item of reordered) {
        await adapter.upsertContactFolder({
          id: item.id,
          name: item.name,
          parentId: item.parentId,
          sortOrder: orderMap.get(item.id)!,
        });
      }
    } catch (err: unknown) {
      showToast(
        `Failed reordering folder: ${err instanceof Error ? err.message : String(err)}`
      );
      void loadContacts();
    }
  };

  const pendingDeleteStats = useMemo(() => {
    if (!pendingDeleteFolder) {
      return { descendantIds: new Set<string>(), subfolderCount: 0, affectedContacts: [] as ContactRecord[] };
    }
    const descendantIds = getFolderDescendantIds(
      domainSummary.allFolderNodes,
      pendingDeleteFolder.id
    );
    const subfolderCount = Math.max(0, descendantIds.size - 1);
    const affectedContacts = contacts.filter((c) =>
      descendantIds.has((c.groupName || "").trim())
    );
    return { descendantIds, subfolderCount, affectedContacts };
  }, [pendingDeleteFolder, domainSummary.allFolderNodes, contacts]);

  const handleConfirmDeleteCustomFolder = async () => {
    if (!pendingDeleteFolder) return;
    const folderToRemove = pendingDeleteFolder;
    const { descendantIds, affectedContacts } = pendingDeleteStats;
    const action = deleteFolderContactAction;
    setPendingDeleteFolder(null);

    const nextFolders = domainSummary.allFolderNodes.filter(
      (f) => !descendantIds.has(f.id)
    );
    setCustomFolders(nextFolders);

    if (
      (domainFilter.startsWith("__custom__:") &&
        descendantIds.has(domainFilter.slice("__custom__:".length))) ||
      (() => {
        const parsed = parseScopedDomainKey(domainFilter);
        return (
          parsed !== null &&
          parsed.scope.startsWith("__custom__:") &&
          descendantIds.has(parsed.scope.slice("__custom__:".length))
        );
      })()
    ) {
      setDomainFilter("all");
      setSelectedDomains([]);
    }

    if (affectedContacts.length > 0) {
      if (action === "delete") {
        const delIds = affectedContacts.map((c) => c.id);
        setCheckedIds((prev) => prev.filter((id) => !delIds.includes(id)));
        if (selectedId && delIds.includes(selectedId)) {
          setSelectedId(null);
        }
        setContacts((prev) => prev.filter((c) => !delIds.includes(c.id)));
      } else {
        const updated = affectedContacts.map((c) => ({
          ...c,
          groupName: PERSONAL_DOMAINS.has(c.domain)
            ? "Personal"
            : c.domain || "General",
        }));
        setContacts((prev) =>
          prev.map((c) => updated.find((u) => u.id === c.id) || c)
        );
      }
    }

    const deletedFolderNodes = domainSummary.allFolderNodes.filter((f) =>
      descendantIds.has(f.id)
    );
    const affectedContactsSnapshot = affectedContacts.map((c) => ({
      ...c,
      tags: [...(c.tags || [])],
    }));

    try {
      await adapter.deleteContactFolder(folderToRemove.id, action === "delete");
      showToast(
        affectedContacts.length > 0
          ? action === "delete"
            ? `Deleted folder "${folderToRemove.name}" and ${affectedContacts.length} contact(s).`
            : `Deleted folder "${folderToRemove.name}" (${affectedContacts.length} contact(s) returned to domain group).`
          : `Deleted folder "${folderToRemove.name}".`
      );

      // Order deleted folders top-down so parent folders are restored before children
      const orderedDeletedFolders: ContactFolderNode[] = [];
      const visited = new Set<string>();
      const pushTree = (parentId: string | null) => {
        for (const node of deletedFolderNodes) {
          if (visited.has(node.id)) continue;
          if (
            (parentId === null && node.id === folderToRemove.id) ||
            node.parentId === parentId
          ) {
            visited.add(node.id);
            orderedDeletedFolders.push(node);
            pushTree(node.id);
          }
        }
      };
      pushTree(null);
      for (const node of deletedFolderNodes) {
        if (!visited.has(node.id)) orderedDeletedFolders.push(node);
      }

      pushUndoAction({
        label: `Delete contact folder "${folderToRemove.name}"`,
        undo: async () => {
          for (let i = 0; i < orderedDeletedFolders.length; i++) {
            const fn = orderedDeletedFolders[i];
            await adapter.upsertContactFolder({
              id: fn.id,
              name: fn.name,
              parentId: fn.parentId,
              sortOrder: i,
            });
          }
          if (affectedContactsSnapshot.length > 0) {
            await adapter.upsertContactsBatch(affectedContactsSnapshot);
          }
          notifyContactsUpdated();
        },
        redo: async () => {
          await adapter.deleteContactFolder(folderToRemove.id, action === "delete");
          notifyContactsUpdated();
        },
      });
    } catch (err: unknown) {
      await loadContacts();
      showToast(
        `Failed deleting folder: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  // Enter / Escape inside Custom Folder Delete confirmation dialog
  useEffect(() => {
    if (!pendingDeleteFolder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setPendingDeleteFolder(null);
      } else if (e.key === "Enter") {
        e.preventDefault();
        void handleConfirmDeleteCustomFolder();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingDeleteFolder, deleteFolderContactAction, pendingDeleteStats]);

  const moveContactsToTarget = useCallback(
    async (ids: string[], targetKey: string, targetLabel: string) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const targets = contacts.filter((c) => idSet.has(c.id));
      if (targets.length === 0) return;

      const updated: ContactRecord[] = targets.map((c) => {
        if (targetKey === "all") {
          const d = (c.domain || extractDomain(c.email)).toLowerCase();
          return {
            ...c,
            groupName: PERSONAL_DOMAINS.has(d) ? "Personal" : d || "General",
          };
        }
        if (targetKey === "__favorites__") {
          return { ...c, isFavorite: true };
        }
        if (targetKey === "__personal__") {
          return { ...c, groupName: "Personal" };
        }
        if (targetKey.startsWith("__custom__:")) {
          const folderId = targetKey.slice("__custom__:".length);
          return { ...c, groupName: folderId };
        }
        if (targetKey.startsWith("__top__:")) {
          const folderId = targetKey.slice("__top__:".length);
          return { ...c, groupName: folderId };
        }
        return { ...c, groupName: targetKey };
      });

      setContacts((prev) =>
        prev.map((c) => updated.find((u) => u.id === c.id) || c)
      );
      if (selectedId && idSet.has(selectedId)) {
        const match = updated.find((u) => u.id === selectedId);
        if (match) setDraft(match);
      }

      const prevSnapshots = targets.map((c) => ({ ...c, tags: [...(c.tags || [])] }));
      const nextSnapshots = updated.map((c) => ({ ...c, tags: [...(c.tags || [])] }));
      try {
        await adapter.upsertContactsBatch(updated);
        showToast(
          targetKey === "__favorites__"
            ? `Added ${updated.length} contact(s) to Favorites.`
            : `Moved ${updated.length} contact(s) to "${targetLabel}".`
        );
        pushUndoAction({
          label:
            targetKey === "__favorites__"
              ? `Favorite ${updated.length} contact(s)`
              : `Move ${updated.length} contact(s) to "${targetLabel}"`,
          undo: async () => {
            await adapter.upsertContactsBatch(prevSnapshots);
            notifyContactsUpdated();
          },
          redo: async () => {
            await adapter.upsertContactsBatch(nextSnapshots);
            notifyContactsUpdated();
          },
        });
      } catch (err: unknown) {
        await loadContacts();
        showToast(
          `Move failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    },
    [adapter, contacts, loadContacts, selectedId, showToast]
  );

  const moveDomainsToTarget = useCallback(
    async (scopedKeys: string[], targetKey: string, targetLabel: string) => {
      const parsedEntries = scopedKeys.map((k) => {
        const p = parseScopedDomainKey(k);
        return p ?? { scope: "all", domain: k.toLowerCase() };
      });
      const matchingIds = contacts
        .filter((c) =>
          parsedEntries.some((entry) =>
            matchesScopedDomain(c, entry.scope, entry.domain)
          )
        )
        .map((c) => c.id);
      if (matchingIds.length === 0) return;
      await moveContactsToTarget(matchingIds, targetKey, targetLabel);
    },
    [contacts, moveContactsToTarget]
  );

  const moveCustomFolderToParent = useCallback(
    (sourceFolderId: string, targetKey: string, targetLabel: string) => {
      const nextParentId =
        targetKey === "__custom_root__"
          ? null
          : targetKey.startsWith("__custom__:")
            ? targetKey.slice("__custom__:".length)
            : undefined;
      if (nextParentId === undefined) return;
      if (nextParentId === sourceFolderId) return;

      // Cycle guard: cannot drop a parent folder inside its own descendant
      const descendants = getFolderDescendantIds(
        domainSummary.allFolderNodes,
        sourceFolderId
      );
      if (nextParentId && descendants.has(nextParentId)) {
        showToast("Cannot move a folder into its own subfolder.");
        return;
      }

      const movedNode = domainSummary.allFolderNodes.find(
        (f) => f.id === sourceFolderId
      );
      const nextFolders = domainSummary.allFolderNodes.map((f) =>
        f.id === sourceFolderId ? { ...f, parentId: nextParentId } : f
      );
      setCustomFolders(nextFolders);
      if (nextParentId) {
        updateCollapsedFolderIds((prev) => {
          const copy = new Set(prev);
          copy.delete(nextParentId);
          return copy;
        });
      }
      if (movedNode) {
        const prevParentId = movedNode.parentId ?? null;
        void adapter
          .upsertContactFolder({
            id: movedNode.id,
            name: movedNode.name,
            parentId: nextParentId,
            sortOrder: 0,
          })
          .catch(() => {});
        if (prevParentId !== nextParentId) {
          pushUndoAction({
            label: `Move contact folder "${movedNode.name}"`,
            undo: async () => {
              await adapter.upsertContactFolder({
                id: movedNode.id,
                name: movedNode.name,
                parentId: prevParentId,
                sortOrder: 0,
              });
              notifyContactsUpdated();
            },
            redo: async () => {
              await adapter.upsertContactFolder({
                id: movedNode.id,
                name: movedNode.name,
                parentId: nextParentId,
                sortOrder: 0,
              });
              notifyContactsUpdated();
            },
          });
        }
      }
      showToast(
        nextParentId
          ? `Moved folder into "${targetLabel}".`
          : "Moved folder to top level."
      );
    },
    [adapter, domainSummary.allFolderNodes, showToast]
  );

  const handleContactRowMouseDown = (
    e: React.MouseEvent<HTMLDivElement>,
    c: ContactRecord
  ) => {
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input, select, a")) return;
    const isMulti = checkedSet.has(c.id) && checkedIds.length > 1;
    const ids = isMulti ? [...checkedIds] : [c.id];
    const label = isMulti ? `${ids.length} contacts` : c.name || c.email;
    contactDragPendingRef.current = {
      kind: "contacts",
      ids,
      label,
      startX: e.clientX,
      startY: e.clientY,
      fromChecked: isMulti,
      active: false,
      overTarget: null,
      overLabel: null,
    };
  };

  const handleDomainRowMouseDown = (
    e: React.MouseEvent<HTMLElement>,
    scopedKey: string,
    domain: string
  ) => {
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, button[data-no-drag='true']")) return;
    const isMulti = selectedDomains.includes(scopedKey) && selectedDomains.length > 1;
    const keys = isMulti ? [...selectedDomains] : [scopedKey];
    const label = isMulti ? `${keys.length} domains` : domain;
    contactDragPendingRef.current = {
      kind: "domains",
      ids: keys,
      label,
      startX: e.clientX,
      startY: e.clientY,
      fromChecked: isMulti,
      active: false,
      overTarget: null,
      overLabel: null,
    };
  };

  const handleCustomFolderMouseDown = (
    e: React.MouseEvent<HTMLElement>,
    folder: ContactFolderNode
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input")) return;
    contactDragPendingRef.current = {
      kind: "folder",
      ids: [folder.id],
      label: `folder "${folder.name}"`,
      startX: e.clientX,
      startY: e.clientY,
      fromChecked: false,
      active: false,
      overTarget: null,
      overLabel: null,
    };
  };

  useEffect(() => {
    const resolveDropTarget = (
      kind: "contacts" | "domains" | "folder",
      sourceIds: string[],
      clientX: number,
      clientY: number
    ): { key: string; label: string } | null => {
      const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      const dropEl = el?.closest("[data-contact-drop-target]") as HTMLElement | null;
      const key = dropEl?.getAttribute("data-contact-drop-target") || null;
      const label = dropEl?.getAttribute("data-contact-drop-label") || key || "";
      if (!key) return null;

      if (kind === "folder") {
        const srcId = sourceIds[0];
        if (key === "__custom_root__") return { key, label: "Top Level" };
        if (!key.startsWith("__custom__:")) return null;
        const targetId = key.slice("__custom__:".length);
        if (targetId === srcId) return null;
        const descendants = getFolderDescendantIds(
          domainSummary.allFolderNodes,
          srcId
        );
        if (descendants.has(targetId)) return null;
        return { key, label };
      }

      if (kind === "domains") {
        if (
          key === "__custom_root__" ||
          sourceIds.includes(key) ||
          parseScopedDomainKey(key) !== null
        ) {
          return null;
        }
        // Prevent dropping a single domain onto its own parent folder
        if (sourceIds.length === 1) {
          const parsed = parseScopedDomainKey(sourceIds[0]);
          if (parsed && parsed.scope === key) return null;
        }
        return { key, label };
      }

      // kind === "contacts"
      if (
        key === "__custom_root__" ||
        key === domainFilter ||
        parseScopedDomainKey(key) !== null
      ) {
        return null;
      }
      return { key, label };
    };

    const onMouseMove = (e: MouseEvent) => {
      const pending = contactDragPendingRef.current;
      if (!pending) return;
      if (!pending.active) {
        if (
          Math.abs(e.clientX - pending.startX) < 6 &&
          Math.abs(e.clientY - pending.startY) < 6
        ) {
          return;
        }
        pending.active = true;
      }
      const hit = resolveDropTarget(pending.kind, pending.ids, e.clientX, e.clientY);
      pending.overTarget = hit?.key || null;
      pending.overLabel = hit?.label || null;
      setContactDrag({
        kind: pending.kind,
        ids: pending.ids,
        label: pending.label,
        x: e.clientX,
        y: e.clientY,
        overTarget: pending.overTarget,
        overLabel: pending.overLabel,
      });
    };

    const onMouseUp = (e: MouseEvent) => {
      const pending = contactDragPendingRef.current;
      if (!pending) return;
      contactDragPendingRef.current = null;
      if (pending.active) {
        const hit = resolveDropTarget(pending.kind, pending.ids, e.clientX, e.clientY);
        const finalKey = hit?.key ?? pending.overTarget;
        const finalLabel = hit?.label ?? pending.overLabel ?? "";
        justFinishedDragRef.current = true;
        window.setTimeout(() => {
          justFinishedDragRef.current = false;
        }, 0);
        setContactDrag(null);
        if (finalKey && pending.ids.length > 0) {
          if (pending.kind === "folder") {
            moveCustomFolderToParent(pending.ids[0], finalKey, finalLabel);
          } else if (pending.kind === "domains") {
            void moveDomainsToTarget(pending.ids, finalKey, finalLabel);
            if (pending.fromChecked) {
              setSelectedDomains([]);
            }
          } else {
            void moveContactsToTarget(pending.ids, finalKey, finalLabel);
            if (pending.fromChecked) {
              setCheckedIds([]);
            }
          }
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && contactDragPendingRef.current) {
        contactDragPendingRef.current = null;
        setContactDrag(null);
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
  }, [
    domainFilter,
    domainSummary.allFolderNodes,
    moveContactsToTarget,
    moveDomainsToTarget,
    moveCustomFolderToParent,
  ]);

  const filteredExtractCandidates = useMemo(() => {
    const q = extractSearch.trim().toLowerCase();
    if (!q) return extractCandidates;
    return extractCandidates.filter((c) =>
      `${c.name} ${c.email} ${c.domain} ${c.company}`.toLowerCase().includes(q)
    );
  }, [extractCandidates, extractSearch]);

  const handleComposeToEmails = async (emails: string[]) => {
    const clean = Array.from(
      new Set(emails.map((e) => e.trim()).filter((e) => e.includes("@")))
    );
    if (clean.length === 0) {
      showToast("No valid email addresses selected.");
      return;
    }
    const toStr = clean.join("; ");
    try {
      await adapter.openComposeWindow("new", null, toStr);
    } catch (err: unknown) {
      showToast(
        `Failed to open composer: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleSaveContact = async () => {
    if (!draft.email.trim() || !draft.email.includes("@")) {
      showToast("Please enter a valid email address.");
      return;
    }
    const wasNew = isNewMode || !draft.id;
    const prevContactSnapshot = !wasNew
      ? contacts.find((c) => c.id === draft.id) || null
      : null;
    setSaving(true);
    try {
      const saved = await adapter.upsertContact({
        ...draft,
        domain: draft.domain.trim() || extractDomain(draft.email),
      });
      setContacts((prev) => {
        const exists = prev.some((c) => c.id === saved.id);
        return exists
          ? prev.map((c) => (c.id === saved.id ? saved : c))
          : [saved, ...prev];
      });
      setIsNewMode(false);
      setSelectedId(saved.id);
      setDraft({ ...saved, tags: [...(saved.tags || [])] });
      showToast(`Saved contact "${saved.name}".`);
      const savedSnapshot: ContactRecord = {
        ...saved,
        tags: [...(saved.tags || [])],
      };
      if (wasNew || !prevContactSnapshot) {
        pushUndoAction({
          label: `Add contact "${saved.name || saved.email}"`,
          undo: async () => {
            await adapter.deleteContacts([savedSnapshot.id]);
            notifyContactsUpdated();
          },
          redo: async () => {
            await adapter.upsertContact(savedSnapshot);
            notifyContactsUpdated();
          },
        });
      } else {
        const prevCopy: ContactRecord = {
          ...prevContactSnapshot,
          tags: [...(prevContactSnapshot.tags || [])],
        };
        pushUndoAction({
          label: `Edit contact "${saved.name || saved.email}"`,
          undo: async () => {
            await adapter.upsertContact(prevCopy);
            notifyContactsUpdated();
          },
          redo: async () => {
            await adapter.upsertContact(savedSnapshot);
            notifyContactsUpdated();
          },
        });
      }
    } catch (err: unknown) {
      showToast(
        `Save failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFavorite = useCallback(
    async (contact: ContactRecord, e?: React.MouseEvent) => {
      e?.stopPropagation();
      try {
        const updated = await adapter.upsertContact({
          ...contact,
          isFavorite: !contact.isFavorite,
        });
        setContacts((prev) =>
          prev.map((c) => (c.id === updated.id ? updated : c))
        );
        setDraft((prev) => (prev.id === updated.id ? updated : prev));
      } catch {
        // ignore
      }
    },
    [adapter]
  );

  const handleDeleteContacts = async (
    ids: string[],
    preferredNextId?: string | null
  ) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const prevContacts = contacts;
    const prevChecked = checkedIds;
    const prevSelected = selectedId;

    const deletedSnapshots = prevContacts
      .filter((c) => idSet.has(c.id))
      .map((c) => ({ ...c, tags: [...(c.tags || [])] }));
    if (deletedSnapshots.length === 0) return;

    // Compute immediate neighbor selection before removing from state
    let nextSelected: string | null = prevSelected;
    if (preferredNextId && !idSet.has(preferredNextId)) {
      nextSelected = preferredNextId;
    } else if (prevSelected && idSet.has(prevSelected)) {
      const curIdx = filteredContacts.findIndex((c) => c.id === prevSelected);
      nextSelected = null;
      if (curIdx >= 0) {
        for (let i = curIdx + 1; i < filteredContacts.length; i++) {
          if (!idSet.has(filteredContacts[i].id)) {
            nextSelected = filteredContacts[i].id;
            break;
          }
        }
        if (!nextSelected) {
          for (let i = curIdx - 1; i >= 0; i--) {
            if (!idSet.has(filteredContacts[i].id)) {
              nextSelected = filteredContacts[i].id;
              break;
            }
          }
        }
      }
    }

    // Optimistic instant UI removal (0ms, no full DB reload or loading flash!)
    const nextContacts = prevContacts.filter((c) => !idSet.has(c.id));
    setContacts(nextContacts);
    setCheckedIds((prev) => prev.filter((id) => !idSet.has(id)));
    setSelectedId(nextSelected);
    if (nextSelected) {
      const nextRec = nextContacts.find((c) => c.id === nextSelected);
      if (nextRec) setDraft({ ...nextRec, tags: [...(nextRec.tags || [])] });
    } else {
      setDraft(createEmptyContact());
    }
    showToast(`Deleted ${deletedSnapshots.length} contact(s).`);

    try {
      await adapter.deleteContacts(ids);
      const deletedIds = deletedSnapshots.map((c) => c.id);
      pushUndoAction({
        label: `Delete ${deletedSnapshots.length} contact(s)`,
        undo: async () => {
          await adapter.upsertContactsBatch(deletedSnapshots);
          notifyContactsUpdated();
        },
        redo: async () => {
          await adapter.deleteContacts(deletedIds);
          notifyContactsUpdated();
        },
      });
    } catch (err: unknown) {
      // Roll back on DB failure
      setContacts(prevContacts);
      setCheckedIds(prevChecked);
      setSelectedId(prevSelected);
      showToast(
        `Delete failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleAddTag = () => {
    const clean = tagInput.trim();
    if (!clean) return;
    if (!draft.tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setDraft((prev) => ({ ...prev, tags: [...prev.tags, clean] }));
    }
    setTagInput("");
  };

  const checkedContacts = useMemo(
    () => contacts.filter((c) => checkedSet.has(c.id)),
    [contacts, checkedSet]
  );

  const handleSelectContactRow = useCallback(
    (c: ContactRecord, e: React.MouseEvent<HTMLDivElement>) => {
      if (justFinishedDragRef.current) return;
      setFocusedPane("contacts");
      setIsNewMode(false);

      if (e.shiftKey) {
        const anchorId = contactAnchorIdRef.current || selectedId || c.id;
        const idxA = filteredContacts.findIndex((x) => x.id === anchorId);
        const idxB = filteredContacts.findIndex((x) => x.id === c.id);
        if (idxA >= 0 && idxB >= 0) {
          const [start, end] = idxA <= idxB ? [idxA, idxB] : [idxB, idxA];
          const rangeIds = filteredContacts.slice(start, end + 1).map((x) => x.id);
          setCheckedIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
        } else {
          setCheckedIds((prev) => (prev.includes(c.id) ? prev : [...prev, c.id]));
        }
        setSelectedId(c.id);
        setDraft({ ...c, tags: [...(c.tags || [])] });
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        shiftBaseCheckedRef.current = null;
        contactAnchorIdRef.current = c.id;
        setCheckedIds((prev) =>
          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
        );
        setSelectedId(c.id);
        setDraft({ ...c, tags: [...(c.tags || [])] });
        return;
      }

      shiftBaseCheckedRef.current = null;
      contactAnchorIdRef.current = c.id;
      setSelectedId(c.id);
      setDraft({ ...c, tags: [...(c.tags || [])] });
    },
    [filteredContacts, selectedId]
  );

  const handleContactRowContextMenu = useCallback(
    (e: React.MouseEvent<HTMLDivElement>, c: ContactRecord) => {
      e.preventDefault();
      e.stopPropagation();
      setFocusedPane("contacts");
      setIsNewMode(false);
      setSelectedId(c.id);
      setDraft({ ...c, tags: [...(c.tags || [])] });
      const targetContacts =
        checkedSet.has(c.id) && checkedContacts.length > 1
          ? checkedContacts
          : [c];
      const menuW = 216;
      const menuH = 190;
      const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
      const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
      setContactContextMenu({ x, y, contact: c, targetContacts });
    },
    [checkedSet, checkedContacts]
  );

  const handleToggleContactCheck = useCallback(
    (id: string, e: React.MouseEvent<HTMLInputElement>) => {
      shiftBaseCheckedRef.current = null;
      if (e.shiftKey && contactAnchorIdRef.current) {
        const idxA = filteredContacts.findIndex((x) => x.id === contactAnchorIdRef.current);
        const idxB = filteredContacts.findIndex((x) => x.id === id);
        if (idxA >= 0 && idxB >= 0) {
          const [start, end] = idxA <= idxB ? [idxA, idxB] : [idxB, idxA];
          const rangeIds = filteredContacts.slice(start, end + 1).map((x) => x.id);
          setCheckedIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
          contactAnchorIdRef.current = id;
          return;
        }
      }
      contactAnchorIdRef.current = id;
      setCheckedIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    },
    [filteredContacts]
  );

  const handleCopyContactEmail = useCallback(
    (email: string) => {
      void handleCopyText("Email", email);
    },
    [adapter, showToast]
  );

  useEffect(() => {
    if (contactListScrollRef.current) {
      contactListScrollRef.current.scrollTop = 0;
    }
    setContactScrollTop(0);
  }, [domainFilter, searchQuery]);

  // Ordered list of all currently visible sidebar filter keys (for ArrowUp/Down navigation)
  const visibleSidebarKeys = useMemo(() => {
    const keys: string[] = [];
    const pushSystemWithDomains = (
      scopeId: string,
      domains: { domain: string; count: number }[]
    ) => {
      keys.push(scopeId);
      if (domains.length > 0 && !collapsedFolderIds.has(scopeId)) {
        for (const item of domains) {
          keys.push(makeScopedDomainKey(scopeId, item.domain));
        }
      }
    };

    pushSystemWithDomains("all", domainSummary.orgDomains);
    pushSystemWithDomains("__favorites__", domainSummary.favoriteDomains);
    pushSystemWithDomains("__personal__", domainSummary.personalDomains);

    const allNodes = domainSummary.allFolderNodes;
    const nodeIdSet = new Set(allNodes.map((n) => n.id));
    const walk = (parentId: string | null) => {
      const children = allNodes
        .filter((f) =>
          parentId === null
            ? !f.parentId || !nodeIdSet.has(f.parentId)
            : f.parentId === parentId
        )
        .sort((a, b) => a.name.localeCompare(b.name));
      for (const cf of children) {
        const scopeKey = `__custom__:${cf.id}`;
        keys.push(scopeKey);
        if (!collapsedFolderIds.has(cf.id)) {
          walk(cf.id);
          const cfDomains = domainSummary.folderDomainsMap.get(cf.id) || [];
          for (const item of cfDomains) {
            keys.push(makeScopedDomainKey(scopeKey, item.domain));
          }
        }
      }
    };
    walk(null);
    return keys;
  }, [domainSummary, collapsedFolderIds]);

  // Keyboard navigation matching Email tab: Tab switches Folders <-> Contacts, ArrowUp/Down navigates, Shift+Arrow multi-selects, Space toggles check, Delete removes
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        extractModalOpen ||
        pendingDeleteFolder ||
        addingUnderParentId !== undefined ||
        renamingFolderId !== null
      ) {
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

      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        openNewContactScreen();
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === "1") {
        e.preventDefault();
        toggleFolderSidebar();
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === "2") {
        e.preventDefault();
        toggleContactList();
        return;
      }

      if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setFocusedPane((prev) => (prev === "folders" ? "contacts" : "folders"));
        return;
      }

      if (focusedPane === "folders") {
        if (e.key === "F2" && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (domainFilter.startsWith("__custom__:")) {
            const targetId = domainFilter.slice("__custom__:".length);
            const target = domainSummary.allFolderNodes.find((f) => f.id === targetId);
            if (target) {
              e.preventDefault();
              setFolderContextMenu(null);
              setRenamingFolderId(target.id);
              setRenameFolderDraft(target.name);
              return;
            }
          }
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") {
          if (visibleSidebarKeys.length === 0) return;
          e.preventDefault();
          const curIdx = visibleSidebarKeys.indexOf(domainFilter);
          let nextIdx = 0;
          if (e.key === "Home") {
            nextIdx = 0;
          } else if (e.key === "End") {
            nextIdx = visibleSidebarKeys.length - 1;
          } else if (curIdx < 0) {
            nextIdx = 0;
          } else if (e.key === "ArrowDown") {
            nextIdx = Math.min(visibleSidebarKeys.length - 1, curIdx + 1);
          } else {
            nextIdx = Math.max(0, curIdx - 1);
          }
          const nextKey = visibleSidebarKeys[nextIdx];
          if (nextKey) {
            setDomainFilter(nextKey);
            if (parseScopedDomainKey(nextKey)) {
              setSelectedDomains([nextKey]);
            } else {
              setSelectedDomains([]);
            }
            window.requestAnimationFrame(() => {
              const row = sidebarPaneRef.current?.querySelector(
                `[data-sidebar-key="${CSS.escape(nextKey)}"]`
              ) as HTMLElement | null;
              row?.scrollIntoView({ block: "nearest" });
            });
          }
          return;
        }

        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          let toggleId: string | null = null;
          let hasExpandableChildren = false;
          if (domainFilter === "all") {
            toggleId = "all";
            hasExpandableChildren = domainSummary.orgDomains.length > 0;
          } else if (domainFilter === "__favorites__") {
            toggleId = "__favorites__";
            hasExpandableChildren = domainSummary.favoriteDomains.length > 0;
          } else if (domainFilter === "__personal__") {
            toggleId = "__personal__";
            hasExpandableChildren = domainSummary.personalDomains.length > 0;
          } else if (domainFilter.startsWith("__custom__:")) {
            const cfId = domainFilter.slice("__custom__:".length);
            toggleId = cfId;
            hasExpandableChildren =
              domainSummary.allFolderNodes.some((n) => n.parentId === cfId) ||
              (domainSummary.folderDomainsMap.get(cfId)?.length || 0) > 0;
          }
          if (toggleId && hasExpandableChildren) {
            e.preventDefault();
            const targetId = toggleId;
            updateCollapsedFolderIds((prev) => {
              const next = new Set(prev);
              if (e.key === "ArrowLeft") next.add(targetId);
              else next.delete(targetId);
              return next;
            });
            return;
          }
        }

        if (e.key === "Delete" && domainFilter.startsWith("__custom__:")) {
          const cfId = domainFilter.slice("__custom__:".length);
          const cf = domainSummary.allFolderNodes.find((n) => n.id === cfId);
          if (cf) {
            e.preventDefault();
            setDeleteFolderContactAction("keep");
            setPendingDeleteFolder(cf);
          }
          return;
        }
      }

      if (focusedPane === "contacts") {
        if (filteredContacts.length === 0) return;

        if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") {
          e.preventDefault();
          const curIdx = selectedId
            ? filteredContacts.findIndex((c) => c.id === selectedId)
            : -1;
          let nextIdx = 0;
          if (e.key === "Home") {
            nextIdx = 0;
          } else if (e.key === "End") {
            nextIdx = filteredContacts.length - 1;
          } else if (curIdx < 0) {
            nextIdx = 0;
          } else if (e.key === "ArrowDown") {
            nextIdx = Math.min(filteredContacts.length - 1, curIdx + 1);
          } else {
            nextIdx = Math.max(0, curIdx - 1);
          }
          const nextContact = filteredContacts[nextIdx];
          if (!nextContact) return;

          setIsNewMode(false);
          setSelectedId(nextContact.id);
          setDraft({ ...nextContact, tags: [...(nextContact.tags || [])] });

          if (e.shiftKey) {
            if (shiftBaseCheckedRef.current === null) {
              shiftBaseCheckedRef.current = [...checkedIds];
            }
            const anchorId = contactAnchorIdRef.current || selectedId || nextContact.id;
            contactAnchorIdRef.current = anchorId;
            const anchorIdx = filteredContacts.findIndex((c) => c.id === anchorId);
            const lo = Math.min(anchorIdx >= 0 ? anchorIdx : nextIdx, nextIdx);
            const hi = Math.max(anchorIdx >= 0 ? anchorIdx : nextIdx, nextIdx);
            const rangeIds = filteredContacts.slice(lo, hi + 1).map((c) => c.id);
            setCheckedIds(
              Array.from(new Set([...shiftBaseCheckedRef.current, ...rangeIds]))
            );
          } else {
            shiftBaseCheckedRef.current = null;
            contactAnchorIdRef.current = nextContact.id;
          }

          scrollContactIndexIntoView(nextIdx);
          return;
        }

        if (e.key === " " && selectedId) {
          e.preventDefault();
          shiftBaseCheckedRef.current = null;
          contactAnchorIdRef.current = selectedId;
          setCheckedIds((prev) =>
            prev.includes(selectedId)
              ? prev.filter((id) => id !== selectedId)
              : [...prev, selectedId]
          );
          return;
        }

        if (
          e.key === "Escape" &&
          (checkedIds.length > 0 || selectedId || isNewMode) &&
          !contactContextMenu &&
          !exportModalOpen &&
          !lightboxImageUrl
        ) {
          e.preventDefault();
          shiftBaseCheckedRef.current = null;
          contactAnchorIdRef.current = null;
          setCheckedIds([]);
          setIsNewMode(false);
          setSelectedId(null);
          setDraft(createEmptyContact());
          return;
        }

        if ((e.ctrlKey || e.metaKey) && (e.key === "a" || e.key === "A")) {
          e.preventDefault();
          setCheckedIds(filteredContacts.map((c) => c.id));
          return;
        }

        if (e.key === "Delete") {
          const targetIds =
            checkedIds.length > 0
              ? [...checkedIds]
              : selectedId
                ? [selectedId]
                : [];
          if (targetIds.length > 0) {
            e.preventDefault();
            const removeSet = new Set(targetIds);
            const curIdx = selectedId
              ? filteredContacts.findIndex((c) => c.id === selectedId)
              : -1;
            let nextNeighbor: string | null = null;
            if (curIdx >= 0) {
              for (let i = curIdx + 1; i < filteredContacts.length; i++) {
                if (!removeSet.has(filteredContacts[i].id)) {
                  nextNeighbor = filteredContacts[i].id;
                  break;
                }
              }
              if (!nextNeighbor) {
                for (let i = curIdx - 1; i >= 0; i--) {
                  if (!removeSet.has(filteredContacts[i].id)) {
                    nextNeighbor = filteredContacts[i].id;
                    break;
                  }
                }
              }
            }
            void handleDeleteContacts(targetIds, nextNeighbor);
          }
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isActive,
    extractModalOpen,
    pendingDeleteFolder,
    addingUnderParentId,
    renamingFolderId,
    focusedPane,
    visibleSidebarKeys,
    domainFilter,
    domainSummary.allFolderNodes,
    filteredContacts,
    selectedId,
    checkedIds,
  ]);

  const buildFullCardText = (c: ContactRecord): string => {
    const lines: string[] = [];
    if (c.name) lines.push(c.name);
    const role = [c.jobTitle, c.department, c.company].filter(Boolean).join(" · ");
    if (role) lines.push(role);
    if (c.email) lines.push(`Email: ${c.email}`);
    if (c.phone) lines.push(`Tel: ${c.phone}`);
    if (c.mobile) lines.push(`Mobile: ${c.mobile}`);
    if (c.website) lines.push(`Web: ${c.website}`);
    if (c.address) lines.push(`Address: ${c.address}`);
    return lines.join("\n");
  };

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-slate-950 text-slate-100">
      {!isViewerFullMode && (
        <>
      {/* Column 1: Collapsible Domain & Group Auto-Classification Sidebar */}
      {isFolderCollapsed ? (
        <aside
          ref={sidebarPaneRef}
          onMouseDown={(e) => focusPane("folders", e)}
          className="relative w-12 shrink-0 border-r border-slate-800 bg-slate-900/90 py-2.5 px-1.5 flex flex-col items-center gap-1.5"
        >
          {focusedPane === "folders" && (
            <div className="pointer-events-none absolute inset-0 z-20 border-2 border-indigo-400/90" />
          )}
          <button
            type="button"
            onClick={toggleFolderSidebar}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer mb-0.5"
            title="Expand Contact Folders (Alt+1)"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={openNewContactScreen}
            className="w-8 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-500 flex items-center justify-center text-white shadow-sm transition cursor-pointer"
            title="New Contact (Ctrl+N)"
          >
            <UserPlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleOpenExtractModal}
            className="w-8 h-8 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 flex items-center justify-center text-emerald-300 transition cursor-pointer mb-1"
            title="Extract from Emails"
          >
            <Sparkles className="w-4 h-4" />
          </button>

          {[
            {
              id: "all",
              label: "All Contacts",
              count: contacts.length,
              droppable: true,
              icon: <Users className="w-4 h-4 text-indigo-400" />,
            },
            {
              id: "__favorites__",
              label: "Favorites",
              count: domainSummary.favorites,
              droppable: true,
              icon: <Star className="w-4 h-4 text-amber-400" />,
            },
            {
              id: "__personal__",
              label: "Personal Mail",
              count: domainSummary.personal,
              droppable: true,
              icon: <User className="w-4 h-4 text-sky-400" />,
            },
          ].map((g) => {
            const active = domainFilter === g.id;
            const isDropOver = contactDrag?.overTarget === g.id;
            return (
              <button
                key={g.id}
                type="button"
                data-sidebar-key={g.id}
                data-contact-drop-target={g.droppable ? g.id : undefined}
                data-contact-drop-label={g.droppable ? g.label : undefined}
                onClick={() => {
                  setFocusedPane("folders");
                  setSelectedDomains([]);
                  setDomainFilter(g.id);
                }}
                title={`${g.label} (${g.count})`}
                className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                  isDropOver
                    ? "bg-emerald-500/25 border border-emerald-400 text-emerald-100 ring-2 ring-emerald-400/70"
                    : active
                      ? "bg-indigo-600/25 border border-indigo-500/50 text-white"
                      : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 border border-transparent"
                }`}
              >
                {g.icon}
                {g.count > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-indigo-600 text-[9px] font-bold text-white flex items-center justify-center">
                    {g.count > 99 ? "99+" : g.count}
                  </span>
                )}
              </button>
            );
          })}

          {domainSummary.customList.length > 0 && (
            <div className="w-6 border-t border-slate-800 my-0.5" />
          )}

          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center gap-1.5 w-full">
            {domainSummary.customList.map((cf) => {
              const key = `__custom__:${cf.id}`;
              const active = domainFilter === key;
              const isDropOver = contactDrag?.overTarget === key;
              return (
                <button
                  key={cf.id}
                  type="button"
                  data-sidebar-key={key}
                  data-contact-drop-target={key}
                  data-contact-drop-label={cf.pathLabel}
                  onClick={() => {
                    setFocusedPane("folders");
                    setSelectedDomains([]);
                    setDomainFilter(key);
                  }}
                  title={`${cf.pathLabel} (${cf.count})`}
                  className={`relative w-8 h-8 rounded-lg shrink-0 flex items-center justify-center transition cursor-pointer ${
                    isDropOver
                      ? "bg-emerald-500/25 border border-emerald-400 text-emerald-100 ring-2 ring-emerald-400/70"
                      : active
                        ? "bg-indigo-600/25 border border-indigo-500/50 text-indigo-200"
                        : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 border border-transparent"
                  }`}
                >
                  <Folder className="w-4 h-4 text-indigo-400" />
                  {cf.count > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-slate-700 text-[9px] font-bold text-slate-100 flex items-center justify-center">
                      {cf.count > 99 ? "99+" : cf.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>
      ) : (
      <div className="relative flex shrink-0 h-full min-h-0 overflow-hidden">
      <aside
        ref={sidebarPaneRef}
        style={{
          width: `${Math.round(folderSidebarWidth / peopleFolderZoom)}px`,
          ...(peopleFolderZoom !== 1 ? { zoom: peopleFolderZoom } : {}),
        }}
        onMouseDown={(e) => focusPane("folders", e)}
        className="relative shrink-0 h-full bg-slate-900/80 flex flex-col min-h-0 overflow-hidden"
      >
        {focusedPane === "folders" && (
          <div className="pointer-events-none absolute inset-0 z-20 border-2 border-indigo-400/90" />
        )}
        {/* Top Header Row matching Email Tab: FOLDERS + Collapse Toggle | Extract, vCard, New, Sidebar Collapse */}
        <div className="shrink-0 px-3 pt-3 pb-1.5 flex items-center justify-between gap-1">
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
              onClick={handleOpenExtractModal}
              className="rounded p-1 text-emerald-300 hover:text-emerald-200 hover:bg-slate-800 transition cursor-pointer"
              title="Extract Contacts from Emails"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleImportVcfFiles()}
              className="rounded p-1 text-sky-300 hover:text-sky-200 hover:bg-slate-800 transition cursor-pointer"
              title="Import vCard (.vcf) files"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={openNewContactScreen}
              className="rounded bg-indigo-600 hover:bg-indigo-500 p-1 text-white shadow-sm transition cursor-pointer"
              title="New Contact (Ctrl+N)"
            >
              <UserPlus className="w-3.5 h-3.5" />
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

        {/* Unified Folder Tree with Nested Domains under All Contacts / Favorites / Personal / Custom Folders */}
        {selectedDomains.length > 1 && (
          <div className="mx-2 mt-2 px-2 py-1 rounded-md bg-indigo-950/70 border border-indigo-500/40 flex items-center justify-between gap-1 shrink-0">
            <span className="text-[10px] font-semibold text-indigo-200 truncate">
              {selectedDomains.length} domains selected
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedDomains([]);
                if (parseScopedDomainKey(domainFilter)) {
                  setDomainFilter("all");
                }
              }}
              className="text-[10px] text-indigo-300 hover:text-white underline cursor-pointer shrink-0"
              title="Clear multi-selected domains"
            >
              Clear
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-2">
          {(() => {
            const renderScopedDomains = (
              scopeId: string,
              domains: { domain: string; count: number }[],
              paddingLeftPx: number,
              maxHeightClass?: string
            ) => {
              if (domains.length === 0) return null;
              const scopedKeys = domains.map((d) =>
                makeScopedDomainKey(scopeId, d.domain)
              );
              return (
                <div
                  className={`mt-0.5 space-y-0.5 ${maxHeightClass || ""}`}
                >
                  {domains.map((item) => {
                    const scopedKey = makeScopedDomainKey(scopeId, item.domain);
                    const isMultiSelected = selectedDomains.includes(scopedKey);
                    const active = domainFilter === scopedKey || isMultiSelected;
                    return (
                      <div
                        key={scopedKey}
                        data-sidebar-key={scopedKey}
                        onMouseDown={(e) =>
                          handleDomainRowMouseDown(e, scopedKey, item.domain)
                        }
                        onClick={(e) => {
                          if (justFinishedDragRef.current) return;
                          setFocusedPane("folders");
                          if (e.shiftKey && lastClickedDomainRef.current) {
                            const a = scopedKeys.indexOf(lastClickedDomainRef.current);
                            const b = scopedKeys.indexOf(scopedKey);
                            if (a >= 0 && b >= 0) {
                              const lo = Math.min(a, b);
                              const hi = Math.max(a, b);
                              const slice = scopedKeys.slice(lo, hi + 1);
                              setSelectedDomains((prev) =>
                                Array.from(new Set([...prev, ...slice]))
                              );
                              setDomainFilter(scopedKey);
                              return;
                            }
                          }
                          if (e.ctrlKey || e.metaKey) {
                            lastClickedDomainRef.current = scopedKey;
                            setSelectedDomains((prev) =>
                              prev.includes(scopedKey)
                                ? prev.filter((k) => k !== scopedKey)
                                : [...prev, scopedKey]
                            );
                            setDomainFilter(scopedKey);
                            return;
                          }
                          lastClickedDomainRef.current = scopedKey;
                          setSelectedDomains([scopedKey]);
                          setDomainFilter(scopedKey);
                        }}
                        style={{ paddingLeft: `${paddingLeftPx}px` }}
                        title={`${item.domain} (${item.count}) — Click: filter · Ctrl/Shift+Click: multi-select · Drag to move to folder`}
                        className={`group w-full flex items-center justify-between rounded-md pr-2 py-1 text-[11px] font-medium transition cursor-pointer select-none ${
                          active
                            ? "bg-indigo-600/20 text-white border border-indigo-500/40"
                            : "text-slate-300/90 hover:bg-slate-800/70 border border-transparent"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isMultiSelected}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => {
                              setFocusedPane("folders");
                              lastClickedDomainRef.current = scopedKey;
                              setSelectedDomains((prev) =>
                                prev.includes(scopedKey)
                                  ? prev.filter((k) => k !== scopedKey)
                                  : [...prev, scopedKey]
                              );
                              setDomainFilter(scopedKey);
                            }}
                            className={`rounded border-slate-600 text-indigo-500 cursor-pointer shrink-0 transition ${
                              isMultiSelected
                                ? "opacity-100"
                                : "opacity-0 group-hover:opacity-100"
                            }`}
                          />
                          <Building2 className="w-3 h-3 text-emerald-400/90 shrink-0" />
                          <span className="truncate">{item.domain}</span>
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold shrink-0 ${
                            active
                              ? "bg-indigo-600 text-white"
                              : "bg-slate-800/90 text-slate-400"
                          }`}
                        >
                          {item.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            };

            const systemGroups = [
              {
                id: "all",
                label: "All Contacts",
                dropLabel: "All Contacts (Unassign)",
                count: contacts.length,
                domains: domainSummary.orgDomains,
                maxHeightClass: "max-h-56 overflow-y-auto pr-0.5",
                icon: <Users className="w-3.5 h-3.5 text-indigo-400 shrink-0" />,
              },
              {
                id: "__favorites__",
                label: "Favorites",
                dropLabel: "Favorites",
                count: domainSummary.favorites,
                domains: domainSummary.favoriteDomains,
                maxHeightClass: "max-h-40 overflow-y-auto pr-0.5",
                icon: <Star className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
              },
            ];

            const allNodes = domainSummary.allFolderNodes;
            const nodeIdSet = new Set(allNodes.map((n) => n.id));
            const countMap = new Map(
              domainSummary.customList.map((item) => [item.id, item.count])
            );
            const renderBranch = (
              parentId: string | null,
              depth: number
            ): React.ReactNode => {
              const children = allNodes
                .filter((f) =>
                  parentId === null
                    ? !f.parentId || !nodeIdSet.has(f.parentId)
                    : f.parentId === parentId
                )
                .sort(
                  (a, b) =>
                    (a.sortOrder ?? 999999) - (b.sortOrder ?? 999999) ||
                    a.name.localeCompare(b.name)
                );
              return children.map((cf, childIdx) => {
                const key = `__custom__:${cf.id}`;
                const active = domainFilter === key;
                const isRenaming = renamingFolderId === cf.id;
                const canMoveUp = childIdx > 0;
                const canMoveDown = childIdx < children.length - 1;
                const isDropOver = contactDrag?.overTarget === key;
                const hasSubfolders = allNodes.some((c) => c.parentId === cf.id);
                const cfDomains = domainSummary.folderDomainsMap.get(cf.id) || [];
                const hasExpandable = hasSubfolders || cfDomains.length > 0;
                const isExpanded = !collapsedFolderIds.has(cf.id);
                const count = countMap.get(cf.id) || 0;
                const pathLabel =
                  domainSummary.folderPathMap.get(cf.id) || cf.name;
                const paddingLeftPx = depth === 0 ? 10 : 10 + depth * 14;
                const cfIconId = folderIcons[cf.id] || "folder";
                return (
                  <div key={cf.id}>
                    {isRenaming ? (
                      <div
                        style={{ paddingLeft: `${paddingLeftPx}px` }}
                        className="pr-1 py-1 flex items-center gap-1"
                      >
                        <input
                          autoFocus
                          type="text"
                          value={renameFolderDraft}
                          onChange={(e) => setRenameFolderDraft(e.target.value)}
                          onFocus={(e) => e.currentTarget.select()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleCommitRenameFolder();
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              setRenamingFolderId(null);
                              setRenameFolderDraft("");
                            }
                          }}
                          className="w-full min-w-0 rounded bg-slate-950 border border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCommitRenameFolder()}
                          className="rounded bg-indigo-600 hover:bg-indigo-500 p-1 text-white cursor-pointer"
                          title="Save Name"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingFolderId(null);
                            setRenameFolderDraft("");
                          }}
                          className="rounded bg-slate-800 hover:bg-slate-700 p-1 text-slate-300 cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                    <div
                      data-sidebar-key={key}
                      data-contact-drop-target={key}
                      data-contact-drop-label={pathLabel}
                      onMouseDown={(e) => handleCustomFolderMouseDown(e, cf)}
                      onClick={() => {
                        if (justFinishedDragRef.current) return;
                        setFocusedPane("folders");
                        setSelectedDomains([]);
                        setDomainFilter(key);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setFocusedPane("folders");
                        setSelectedDomains([]);
                        setDomainFilter(key);
                        setContactContextMenu(null);
                        const menuW = 248;
                        const menuH = 320;
                        const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
                        const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
                        setFolderContextMenu({
                          x,
                          y,
                          folder: cf,
                          canMoveUp,
                          canMoveDown,
                        });
                      }}
                      style={{ paddingLeft: `${paddingLeftPx}px` }}
                      title={`${pathLabel} (Right-click for menu · F2 to rename · Drag to re-parent)`}
                      className={`group w-full flex items-center justify-between rounded-lg pr-2 py-1.5 text-xs font-medium transition cursor-pointer select-none ${
                        isDropOver
                          ? "bg-emerald-500/25 text-emerald-100 border border-emerald-400 ring-1 ring-emerald-400/70"
                          : active
                            ? "bg-indigo-600/20 text-white border border-indigo-500/40"
                            : "text-slate-300 hover:bg-slate-800/70 border border-transparent"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        {renderPeopleFolderIcon(
                          cfIconId,
                          "w-3.5 h-3.5 text-indigo-400 shrink-0"
                        )}
                        <span className="truncate">{cf.name}</span>
                        {hasExpandable && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateCollapsedFolderIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(cf.id)) next.delete(cf.id);
                                else next.add(cf.id);
                                return next;
                              });
                            }}
                            className="p-0.5 rounded text-slate-400 hover:text-white cursor-pointer shrink-0"
                            title={
                              isExpanded
                                ? "Collapse subfolders & domains"
                                : `Expand (${cfDomains.length} domain${cfDomains.length === 1 ? "" : "s"})`
                            }
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </span>
                      <span className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAddingUnderParentId(cf.id);
                            setNewFolderDraft("");
                            updateCollapsedFolderIds((prev) => {
                              const next = new Set(prev);
                              next.delete(cf.id);
                              return next;
                            });
                          }}
                          title={`Add subfolder inside "${cf.name}"`}
                          className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-slate-400 hover:text-emerald-300 transition cursor-pointer"
                        >
                          <FolderPlus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteFolderContactAction("keep");
                            setPendingDeleteFolder(cf);
                          }}
                          title={`Delete folder "${cf.name}"`}
                          className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-slate-500 hover:text-rose-300 transition cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ml-0.5 ${
                            active
                              ? "bg-indigo-600 text-white"
                              : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {count}
                        </span>
                      </span>
                    </div>
                    )}

                    {addingUnderParentId === cf.id && (
                      <div
                        style={{ paddingLeft: `${paddingLeftPx + 14}px` }}
                        className="pr-1 py-1 flex items-center gap-1"
                      >
                        <input
                          autoFocus
                          type="text"
                          value={newFolderDraft}
                          onChange={(e) => setNewFolderDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleCreateCustomFolder();
                            if (e.key === "Escape")
                              setAddingUnderParentId(undefined);
                          }}
                          placeholder="Subfolder name..."
                          className="w-full min-w-0 rounded bg-slate-950 border border-emerald-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleCreateCustomFolder}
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
                    )}

                    {hasExpandable && isExpanded && (
                      <>
                        {hasSubfolders && renderBranch(cf.id, depth + 1)}
                        {renderScopedDomains(key, cfDomains, paddingLeftPx + 12)}
                      </>
                    )}
                  </div>
                );
              });
            };

            return (
              <>
                {/* Collapsible Default Folders Section (Matching Email Tab FOLDERS) */}
                {!isDefaultFoldersCollapsed && (
                  <div className="space-y-0.5 pb-2 border-b border-slate-800">
                    {systemGroups.map((g) => {
                    const active = domainFilter === g.id;
                    const isDropOver = contactDrag?.overTarget === g.id;
                    const hasDomains = g.domains.length > 0;
                    const isExpanded = !collapsedFolderIds.has(g.id);
                    return (
                      <div key={g.id}>
                        <div
                          data-sidebar-key={g.id}
                          data-contact-drop-target={g.id}
                          data-contact-drop-label={g.dropLabel}
                          onClick={() => {
                            setFocusedPane("folders");
                            setSelectedDomains([]);
                            setDomainFilter(g.id);
                          }}
                          className={`w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer select-none ${
                            isDropOver
                              ? "bg-emerald-500/25 text-emerald-100 border border-emerald-400 ring-1 ring-emerald-400/70"
                              : active
                                ? "bg-indigo-600/20 text-white border border-indigo-500/40"
                                : "text-slate-300 hover:bg-slate-800/70 border border-transparent"
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            {g.icon}
                            <span className="truncate">{g.label}</span>
                            {hasDomains && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateCollapsedFolderIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(g.id)) next.delete(g.id);
                                    else next.add(g.id);
                                    return next;
                                  });
                                }}
                                className="p-0.5 rounded text-slate-400 hover:text-white cursor-pointer shrink-0"
                                title={
                                  isExpanded
                                    ? `Collapse domains (${g.domains.length})`
                                    : `Expand domains (${g.domains.length})`
                                }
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
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${
                              active
                                ? "bg-indigo-600 text-white"
                                : "bg-slate-800 text-slate-400"
                            }`}
                          >
                            {g.count}
                          </span>
                        </div>
                        {hasDomains &&
                          isExpanded &&
                          renderScopedDomains(g.id, g.domains, 18, g.maxHeightClass)}
                      </div>
                    );
                  })}

                  {/* Editable FOLDERS Hierarchy (Personal Mail + user-created top folders & subfolders) */}
                  {buildTopFolderDepthList(peopleTopFolders).map(({ folder, depth }) => {
                    const isPersonal = folder.id === "__personal__";
                    const filterKey = isPersonal ? "__personal__" : `__top__:${folder.id}`;
                    const active = domainFilter === filterKey;
                    const isDropOver = contactDrag?.overTarget === filterKey;
                    const descIds = getTopFolderDescendantIds(peopleTopFolders, folder.id);
                    const count = isPersonal
                      ? contacts.filter((c) => {
                          const d = (c.domain || extractDomain(c.email)).toLowerCase();
                          const g = (c.groupName || "").trim();
                          return g === "Personal" || PERSONAL_DOMAINS.has(d) || descIds.has(g);
                        }).length
                      : contacts.filter((c) => descIds.has((c.groupName || "").trim())).length;
                    const hasPersonalDomains = isPersonal && domainSummary.personalDomains.length > 0;
                    const isExpanded = !collapsedFolderIds.has(filterKey);

                    return (
                      <div key={folder.id}>
                        <div
                          data-sidebar-key={filterKey}
                          data-contact-drop-target={filterKey}
                          data-contact-drop-label={folder.name}
                          style={{ paddingLeft: `${10 + depth * 14}px` }}
                          onClick={() => {
                            setFocusedPane("folders");
                            setSelectedDomains([]);
                            setDomainFilter(filterKey);
                          }}
                          className={`w-full flex items-center justify-between rounded-lg pr-2.5 py-1.5 text-xs font-medium transition cursor-pointer select-none ${
                            isDropOver
                              ? "bg-emerald-500/25 text-emerald-100 border border-emerald-400 ring-1 ring-emerald-400/70"
                              : active
                                ? "bg-indigo-600/20 text-white border border-indigo-500/40"
                                : "text-slate-300 hover:bg-slate-800/70 border border-transparent"
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            {isPersonal ? (
                              <User className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            ) : (
                              <Folder className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            )}
                            <span className="truncate">{folder.name}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 shrink-0">
                            <span
                              className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                                active
                                  ? "bg-indigo-600 text-white"
                                  : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              {count}
                            </span>
                            {hasPersonalDomains && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateCollapsedFolderIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(filterKey)) next.delete(filterKey);
                                    else next.add(filterKey);
                                    return next;
                                  });
                                }}
                                title={isExpanded ? "Collapse domains" : "Expand domains"}
                                className="rounded p-0.5 text-slate-400 hover:text-white hover:bg-slate-700/80 transition cursor-pointer"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-3 h-3" />
                                ) : (
                                  <ChevronRight className="w-3 h-3" />
                                )}
                              </button>
                            )}
                          </span>
                        </div>
                        {hasPersonalDomains &&
                          isExpanded &&
                          renderScopedDomains(
                            "__personal__",
                            domainSummary.personalDomains,
                            18 + depth * 14,
                            "max-h-40 overflow-y-auto pr-0.5"
                          )}
                      </div>
                    );
                  })}
                  </div>
                )}

                {/* Hierarchical Custom Folders Section (Nested Subfolders + Nested Domains) */}
                <div>
                  <div
                    data-contact-drop-target="__custom_root__"
                    data-contact-drop-label="Top Level"
                    className={`mb-1 px-1.5 py-1 rounded flex items-center justify-between gap-1 transition ${
                      contactDrag?.overTarget === "__custom_root__"
                        ? "bg-emerald-500/25 ring-1 ring-emerald-400 text-emerald-200"
                        : ""
                    }`}
                    title="Drop a subfolder here to move it to top level"
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      My Folders ({domainSummary.customList.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingUnderParentId(null);
                        setNewFolderDraft("");
                      }}
                      title="Create a top-level custom contact folder"
                      className="rounded p-0.5 text-slate-400 hover:text-indigo-300 hover:bg-slate-800 transition cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {addingUnderParentId === null && (
                    <div className="pb-1.5 flex items-center gap-1">
                      <input
                        autoFocus
                        type="text"
                        value={newFolderDraft}
                        onChange={(e) => setNewFolderDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleCreateCustomFolder();
                          if (e.key === "Escape") setAddingUnderParentId(undefined);
                        }}
                        placeholder="Folder name..."
                        className="w-full min-w-0 rounded bg-slate-950 border border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCreateCustomFolder}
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
                  )}

                  {domainSummary.customList.length === 0 ? (
                    <div className="px-2 py-1.5 text-[11px] text-slate-500">
                      Create a folder and drag contacts or domains into it.
                    </div>
                  ) : (
                    <div className="space-y-0.5">{renderBranch(null, 0)}</div>
                  )}
                </div>
              </>
            );
          })()}
        </div>
      </aside>

      {/* Drag Resize Handle between Contact Folders & Contact List */}
      <div
        onMouseDown={handleStartFolderResize}
        onDoubleClick={() => {
          setFolderSidebarWidth(224);
          try {
            localStorage.setItem("marhhub_contacts_folder_width", "224");
          } catch {
            // ignore
          }
        }}
        title="Drag to resize Contact Folders panel (Double-click to reset width)"
        className="w-1.5 shrink-0 cursor-col-resize bg-slate-800/80 hover:bg-indigo-500/70 active:bg-indigo-500 transition-colors"
      />
      </div>
      )}

      {/* Column 2: Collapsible Searchable Contact Directory + Flat Top Bulk Action Bar */}
      {isContactListCollapsed ? (
        <div
          onMouseDown={(e) => focusPane("contacts", e)}
          className="relative w-9 shrink-0 border-r border-slate-800 bg-slate-900/60 py-2.5 px-1 flex flex-col items-center gap-2 select-none"
        >
          {focusedPane === "contacts" && (
            <div className="pointer-events-none absolute inset-0 z-20 border-2 border-indigo-400/90" />
          )}
          <button
            type="button"
            onClick={toggleContactList}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Show Contact List (Alt+2)"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
          <span
            className="rounded-full bg-indigo-600/25 border border-indigo-500/40 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300"
            title={`${filteredContacts.length} contact(s)`}
          >
            {filteredContacts.length}
          </span>
        </div>
      ) : (
      <div className="relative flex shrink-0 h-full min-h-0 overflow-hidden">
      <div
        ref={contactListPaneRef}
        style={{
          width: `${Math.round(contactListWidth / peopleListZoom)}px`,
          ...(peopleListZoom !== 1 ? { zoom: peopleListZoom } : {}),
        }}
        onMouseDown={(e) => focusPane("contacts", e)}
        className="relative shrink-0 h-full bg-slate-900/40 flex flex-col min-h-0 overflow-hidden"
      >
        {focusedPane === "contacts" && (
          <div className="pointer-events-none absolute inset-0 z-20 border-2 border-indigo-400/90" />
        )}
        <div className="px-3 pt-3 pb-2.5 border-b border-slate-800 space-y-2 shrink-0">
          {/* Flat Bulk Action Bar aligned on the same line as People & Contacts header */}
          <div className="pb-1 flex items-center gap-1.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0">
              <label
                className="inline-flex items-center gap-1.5 cursor-pointer"
                title="Select all visible contacts"
              >
                <input
                  type="checkbox"
                  checked={allFilteredChecked}
                  disabled={filteredContacts.length === 0}
                  onChange={() => {
                    if (allFilteredChecked) {
                      setCheckedIds([]);
                      setShowOnlySelected(false);
                    } else {
                      setCheckedIds(filteredContacts.map((c) => c.id));
                    }
                  }}
                  className="rounded border-slate-600 text-indigo-500 cursor-pointer"
                />
                {checkedIds.length === 0 && <span>All</span>}
              </label>
              {checkedIds.length > 0 && (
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
                        ? "Showing only selected contacts (click to show all)"
                        : "Click to show only selected contacts"
                    }
                    className={`px-1.5 py-0.5 text-[10.5px] font-semibold transition cursor-pointer ${
                      showOnlySelected
                        ? "hover:bg-emerald-500"
                        : "hover:bg-emerald-500/25"
                    }`}
                  >
                    Selected ({checkedIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCheckedIds([]);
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

            <div className="flex-1 min-w-0 flex items-center justify-end gap-1">
              <button
                type="button"
                disabled={checkedContacts.length === 0}
                onClick={() =>
                  handleComposeToEmails(checkedContacts.map((c) => c.email))
                }
                title="Compose a new email to all selected contacts"
                className="inline-flex items-center gap-1 rounded bg-indigo-600 hover:bg-indigo-500 disabled:opacity-35 disabled:cursor-not-allowed px-2 py-0.5 text-[11px] font-semibold text-white transition cursor-pointer shrink-0"
              >
                <Send className="w-3 h-3" />
                <span>Compose{checkedContacts.length > 0 ? ` (${checkedContacts.length})` : ""}</span>
              </button>
              <button
                type="button"
                disabled={checkedContacts.length === 0}
                onClick={() =>
                  handleCopyText(
                    `${checkedContacts.length} emails`,
                    checkedContacts.map((c) => c.email).join("; ")
                  )
                }
                title="Copy all selected email addresses"
                className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed px-2 py-0.5 text-[11px] font-medium text-sky-300 transition cursor-pointer shrink-0"
              >
                <Copy className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={checkedContacts.length === 0 && filteredContacts.length === 0}
                onClick={() => setExportModalOpen((prev) => !prev)}
                title={
                  checkedContacts.length > 0
                    ? `Export ${checkedContacts.length} selected contact(s) to vCard, Excel, or CSV`
                    : `Export all ${filteredContacts.length} visible contact(s) to vCard, Excel, or CSV`
                }
                className={`inline-flex items-center gap-1 rounded disabled:opacity-35 disabled:cursor-not-allowed px-2 py-0.5 text-[11px] font-medium transition cursor-pointer shrink-0 ${
                  exportModalOpen
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-800 hover:bg-emerald-700/70 text-emerald-300"
                }`}
              >
                <Download className="w-3 h-3" />
                <span>Export</span>
              </button>
              <button
                type="button"
                disabled={checkedIds.length === 0}
                onClick={() => handleDeleteContacts(checkedIds)}
                title="Delete selected contacts"
                className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-rose-900/70 disabled:opacity-35 disabled:cursor-not-allowed px-2 py-0.5 text-[11px] font-medium text-rose-300 transition cursor-pointer shrink-0"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={toggleContactList}
              className="shrink-0 pl-1 border-l border-slate-800 inline-flex items-center justify-center rounded p-1 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              title="Hide Contact List (Alt+2)"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Multi-Field Instant Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, company, phone, tag..."
              className="w-full rounded-md bg-slate-950 border border-slate-800 pl-8 pr-7 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-1.5 top-1.5 rounded p-0.5 text-slate-500 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Virtualized Contact List (Fast 60fps ArrowUp/Down even with 2,000+ contacts) */}
        <div
          ref={contactListScrollRef}
          onScroll={(e) => setContactScrollTop(e.currentTarget.scrollTop)}
          className="flex-1 min-h-0 overflow-y-auto"
        >
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Loading contacts...
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 space-y-2">
              <div>No contacts found.</div>
              {contacts.length === 0 && (
                <button
                  type="button"
                  onClick={handleOpenExtractModal}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Extract Contacts from Emails
                </button>
              )}
            </div>
          ) : (
            (() => {
              const totalHeight = filteredContacts.length * CONTACT_ROW_HEIGHT;
              const overscan = 8;
              const startIdx = Math.max(
                0,
                Math.floor(contactScrollTop / CONTACT_ROW_HEIGHT) - overscan
              );
              const visibleCount =
                Math.ceil(contactViewportHeight / CONTACT_ROW_HEIGHT) +
                overscan * 2;
              const endIdx = Math.min(
                filteredContacts.length,
                startIdx + visibleCount
              );
              const visibleSlice = filteredContacts.slice(startIdx, endIdx);
              const offsetY = startIdx * CONTACT_ROW_HEIGHT;

              return (
                <div style={{ height: `${totalHeight}px`, position: "relative" }}>
                  <div style={{ transform: `translateY(${offsetY}px)` }}>
                    {visibleSlice.map((c) => (
                      <ContactListRow
                        key={c.id}
                        contact={c}
                        isSelected={!isNewMode && selectedId === c.id}
                        isChecked={checkedSet.has(c.id)}
                        onMouseDown={handleContactRowMouseDown}
                        onClick={handleSelectContactRow}
                        onContextMenu={handleContactRowContextMenu}
                        onToggleCheck={handleToggleContactCheck}
                        onCopyEmail={handleCopyContactEmail}
                        onToggleFavorite={handleToggleFavorite}
                      />
                    ))}
                  </div>
                </div>
              );
            })()
          )}
        </div>
      </div>

      {/* Drag Resize Handle between Contact List & Contact Viewer */}
      <div
        onMouseDown={handleStartContactListResize}
        onDoubleClick={() => {
          setContactListWidth(384);
          try {
            localStorage.setItem("marhhub_contacts_list_width", "384");
          } catch {
            // ignore
          }
        }}
        title="Drag to resize Contact List panel (Double-click to reset width)"
        className="w-1.5 shrink-0 cursor-col-resize bg-slate-800/80 hover:bg-indigo-500/70 active:bg-indigo-500 transition-colors"
      />
      </div>
      )}
        </>
      )}

      {/* Column 3: Business Card Preview + Full Editor */}
      <div
        ref={detailPaneRef}
        onMouseDown={(e) => focusPane("detail", e)}
        className="relative flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden"
      >
        {focusedPane === "detail" && (
          <div className="pointer-events-none absolute inset-0 z-20 border-2 border-indigo-400/90" />
        )}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col">
        {!isNewMode && !selectedContact ? (
          <div className="flex-1 flex flex-col items-center justify-center text-sm text-slate-500 gap-2.5">
            <Users className="w-8 h-8 text-slate-700" />
            <div>Select a contact or create a new business card.</div>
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
          <div
            style={{ zoom: `${viewerZoom}%` }}
            className="w-full min-h-full flex flex-col gap-4"
          >
            {/* Business Card Visual Preview + 1-Click Copy & Compose Actions */}
            <div className="shrink-0 rounded-xl bg-linear-to-br from-slate-900 via-slate-900 to-indigo-950/40 border border-slate-700/80 p-4 shadow-xl space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative group/avatar shrink-0">
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      title="Click to attach or change profile photo"
                      className="relative w-12 h-12 rounded-xl overflow-hidden cursor-pointer block"
                    >
                      {draft.photoDataUrl ? (
                        <img
                          src={draft.photoDataUrl}
                          alt={draft.name || "Contact photo"}
                          className="w-full h-full object-cover border border-slate-600 rounded-xl"
                        />
                      ) : (
                        <div
                          className={`w-full h-full rounded-xl border flex items-center justify-center text-base font-bold ${getAvatarColorClass(
                            draft.domain || draft.email || "new"
                          )}`}
                        >
                          {getInitials(draft.name, draft.email)}
                        </div>
                      )}
                      <span className="absolute inset-0 bg-black/55 opacity-0 group-hover/avatar:opacity-100 flex items-center justify-center transition">
                        <Camera className="w-4 h-4 text-white" />
                      </span>
                    </button>
                    {draft.photoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, photoDataUrl: "" }))
                        }
                        title="Remove profile photo"
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center opacity-0 group-hover/avatar:opacity-100 transition cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleAttachPhotoFile(file);
                        e.currentTarget.value = "";
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-white truncate">
                        {draft.name || (isNewMode ? "New Contact" : draft.email)}
                      </h2>
                      {draft.groupName && (
                        <span className="rounded-full bg-indigo-600/25 border border-indigo-500/40 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
                          {draft.groupName}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 truncate mt-0.5">
                      {[draft.jobTitle, draft.department, draft.company]
                        .filter(Boolean)
                        .join(" · ") || draft.domain || "Business Card"}
                    </div>
                    {draft.email && (
                      <div className="text-xs font-mono text-sky-300 mt-1 truncate">
                        {draft.email}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {viewerZoom !== 100 && (
                    <button
                      type="button"
                      onClick={resetViewerZoom}
                      title="Reset zoom to 100% (Ctrl + Mouse Wheel to zoom)"
                      className="rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-[10px] font-mono text-indigo-300 transition cursor-pointer"
                    >
                      {viewerZoom}%
                    </button>
                  )}
                  {!isNewMode && selectedContact && (
                    <button
                      type="button"
                      onClick={() => handleToggleFavorite(selectedContact)}
                      className={`rounded-lg p-1.5 border transition cursor-pointer ${draft.isFavorite
                          ? "bg-amber-500/15 border-amber-500/40 text-amber-400"
                          : "bg-slate-900 border-slate-700 text-slate-400 hover:text-amber-300"
                        }`}
                      title="Toggle Favorite"
                    >
                      <Star
                        className="w-4 h-4"
                        fill={draft.isFavorite ? "currentColor" : "none"}
                      />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsViewerFullMode((v) => !v)}
                    className={`rounded-lg p-1.5 border transition cursor-pointer ${
                      isViewerFullMode
                        ? "bg-indigo-600/25 border-indigo-500/60 text-indigo-200 hover:bg-indigo-600/35"
                        : "bg-slate-900 border-slate-700 text-slate-400 hover:text-white"
                    }`}
                    title={
                      isViewerFullMode
                        ? "Exit Contact Viewer Full Mode (Alt+F)"
                        : "Contact Viewer Full Mode (Alt+F)"
                    }
                  >
                    {isViewerFullMode ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* 1-Click Action Pills: Compose + Copy Name / Email / Full Card */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  disabled={!draft.email.includes("@")}
                  onClick={() => handleComposeToEmails([draft.email])}
                  className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Email</span>
                </button>

                <button
                  type="button"
                  disabled={!draft.name.trim()}
                  onClick={() => handleCopyText("Name", draft.name)}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-40 px-2.5 py-1.5 text-xs text-slate-200 transition cursor-pointer"
                >
                  {copiedFlash === "Name" ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  <span>Copy Name</span>
                </button>

                <button
                  type="button"
                  disabled={!draft.email.trim()}
                  onClick={() => handleCopyText("Email", draft.email)}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-40 px-2.5 py-1.5 text-xs text-sky-300 transition cursor-pointer"
                >
                  {copiedFlash === "Email" ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Mail className="w-3.5 h-3.5 text-sky-400" />
                  )}
                  <span>Copy Email</span>
                </button>

                <button
                  type="button"
                  disabled={!draft.email.trim()}
                  onClick={() =>
                    handleCopyText(
                      "Formatted Address",
                      draft.name.trim()
                        ? `${draft.name.trim()} <${draft.email.trim()}>`
                        : draft.email.trim()
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-40 px-2.5 py-1.5 text-xs text-slate-200 transition cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Name &lt;Email&gt;</span>
                </button>

                {(draft.mobile || draft.phone) && (
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText("Phone", draft.mobile || draft.phone)
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs text-emerald-300 transition cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Copy Phone</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!draft.email.trim() && !draft.name.trim()}
                  onClick={() =>
                    handleCopyText("Business Card", buildFullCardText(draft))
                  }
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-40 px-2.5 py-1.5 text-xs text-slate-300 transition cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-amber-400" />
                  <span>Copy Card</span>
                </button>

                {!isNewMode && draft.email.includes("@") && (
                  <>
                    <div className="h-4 w-px bg-slate-800 mx-0.5" />
                    <button
                      type="button"
                      onClick={() => {
                        setShowRelatedEmailsPreview((prev) => {
                          const next = !prev;
                          if (next && !previewEmailId && relatedEmails.length > 0) {
                            setPreviewEmailId(relatedEmails[0].id);
                          }
                          return next;
                        });
                      }}
                      title="Preview related emails for this contact inline"
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                        showRelatedEmailsPreview
                          ? "bg-indigo-600/25 border-indigo-500/60 text-indigo-200"
                          : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-300"
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>
                        Preview
                        {relatedEmails.length > 0 ? ` (${relatedEmails.length})` : ""}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={loadingRelatedEmails && relatedEmails.length === 0}
                      onClick={() =>
                        void handleOpenRelatedEmailViewer(
                          draft.email,
                          previewEmailFull ||
                            relatedEmails.find((m) => m.id === previewEmailId) ||
                            relatedEmails[0] ||
                            null
                        )
                      }
                      title="Open latest related email in Standalone Email Viewer"
                      className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-indigo-600/30 border border-slate-700 hover:border-indigo-500/50 disabled:opacity-40 px-2.5 py-1.5 text-xs font-medium text-indigo-300 transition cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Viewer</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Inline Related Emails Preview Drawer */}
            {showRelatedEmailsPreview && !isNewMode && draft.email.includes("@") && (
              <div className="shrink-0 rounded-xl bg-slate-900/80 border border-indigo-500/40 shadow-lg overflow-hidden">
                <div className="px-3.5 py-2 border-b border-slate-800 bg-slate-900 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-indigo-200 min-w-0">
                    <Mail className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span className="truncate">
                      Related Emails ({relatedEmails.length}) — {draft.email}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowRelatedEmailsPreview(false)}
                    className="rounded p-0.5 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                    title="Close Related Emails Preview"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {loadingRelatedEmails ? (
                  <div className="p-4 flex items-center gap-2 text-xs text-slate-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                    <span>Searching related emails...</span>
                  </div>
                ) : relatedEmails.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500">
                    No related emails found in MarhHub for {draft.email}.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/80">
                    <div className="max-h-36 overflow-y-auto divide-y divide-slate-800/60">
                      {relatedEmails.slice(0, 12).map((em) => {
                        const active = previewEmailId === em.id;
                        return (
                          <div
                            key={em.id}
                            onClick={() => setPreviewEmailId(em.id)}
                            className={`px-3.5 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition ${
                              active
                                ? "bg-indigo-600/20 text-slate-100"
                                : "hover:bg-slate-800/50 text-slate-300"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold truncate">
                                {em.subject || "(No Subject)"}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {em.senderName} · {em.receivedAt.slice(0, 16).replace("T", " ")}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleOpenRelatedEmailViewer(draft.email, em);
                              }}
                              title="Open this email in Standalone Email Viewer"
                              className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-indigo-600 px-2 py-1 text-[10px] font-semibold text-indigo-200 hover:text-white border border-slate-700 transition cursor-pointer shrink-0"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Open Viewer</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {previewEmailId && (
                      <div className="h-64 flex flex-col bg-slate-950 overflow-hidden">
                        {loadingPreviewBody ? (
                          <div className="flex-1 flex items-center justify-center gap-2 text-xs text-slate-400">
                            <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                            <span>Loading email body...</span>
                          </div>
                        ) : previewEmailFull ? (
                          <EmailBodyViewer
                            messageId={previewEmailFull.id}
                            bodyText={previewEmailFull.bodyText}
                            bodyHtml={previewEmailFull.bodyHtml}
                          />
                        ) : (
                          <div className="p-4 text-xs text-slate-500">
                            Unable to load email preview.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Editable Business Card Details Form (Full Width & Natural Height) */}
            <div className="shrink-0 flex-1 flex flex-col rounded-xl bg-slate-900/70 border border-slate-800 p-4 gap-4">
              <div className="flex items-center justify-between shrink-0">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Business Card Information
                </h3>
                {!isNewMode && draft.emailCount > 0 && (
                  <span className="text-[11px] text-slate-400">
                    {draft.emailCount} email(s) received
                    {draft.lastContactedAt
                      ? ` · Last: ${draft.lastContactedAt.slice(0, 10)}`
                      : ""}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 text-xs shrink-0">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Full Name
                  </label>
                  <input
                    ref={nameInputRef}
                    type="text"
                    value={draft.name}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="e.g., Kim Minsoo"
                    className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => {
                      const nextEmail = e.target.value;
                      const nextDomain = extractDomain(nextEmail);
                      setDraft((prev) => ({
                        ...prev,
                        email: nextEmail,
                        domain: nextDomain || prev.domain,
                      }));
                    }}
                    placeholder="name@company.com"
                    className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100 font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                    <Building2 className="w-3 h-3" />
                    Company / Organization
                  </label>
                  <input
                    type="text"
                    value={draft.company}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, company: e.target.value }))
                    }
                    placeholder="Company name"
                    className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                    <Briefcase className="w-3 h-3" />
                    Job Title / Position
                  </label>
                  <input
                    type="text"
                    value={draft.jobTitle}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, jobTitle: e.target.value }))
                    }
                    placeholder="e.g., Senior Engineer / Director"
                    className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Department
                  </label>
                  <input
                    type="text"
                    value={draft.department}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        department: e.target.value,
                      }))
                    }
                    placeholder="e.g., R&D Team"
                    className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Domain / Auto-Group
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={draft.domain}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, domain: e.target.value }))
                      }
                      placeholder="company.com"
                      className="w-1/2 rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-300 font-mono focus:outline-none focus:border-indigo-500"
                    />
                    <input
                      type="text"
                      value={draft.groupName}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          groupName: e.target.value,
                        }))
                      }
                      placeholder="Group label"
                      className="w-1/2 rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                    <Phone className="w-3 h-3" />
                    Office Phone
                  </label>
                  <input
                    type="text"
                    value={draft.phone}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, phone: e.target.value }))
                    }
                    placeholder="+82-2-0000-0000"
                    className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100 font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                    <Smartphone className="w-3 h-3" />
                    Mobile
                  </label>
                  <input
                    type="text"
                    value={draft.mobile}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, mobile: e.target.value }))
                    }
                    placeholder="+82-10-0000-0000"
                    className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100 font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                    <Globe className="w-3 h-3" />
                    Website
                  </label>
                  <input
                    type="text"
                    value={draft.website}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, website: e.target.value }))
                    }
                    placeholder="https://company.com"
                    className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100 font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                    <MapPin className="w-3 h-3" />
                    Office Address
                  </label>
                  <input
                    type="text"
                    value={draft.address}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, address: e.target.value }))
                    }
                    placeholder="Street, City, Country"
                    className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Tags */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1 text-[11px] text-slate-400">
                  <Tag className="w-3 h-3" />
                  Tags
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {draft.tags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 rounded-full bg-indigo-600/20 border border-indigo-500/40 px-2 py-0.5 text-[11px] text-indigo-200"
                    >
                      {t}
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            tags: prev.tags.filter((x) => x !== t),
                          }))
                        }
                        className="text-indigo-300 hover:text-rose-300 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                      placeholder="Add tag..."
                      className="w-28 rounded bg-slate-950 border border-slate-700 px-2 py-0.5 text-[11px] text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddTag}
                      className="rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 p-1 text-slate-300 cursor-pointer"
                      title="Add tag"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Business Card / Photo Attachment (Upload, Drag & Drop, or Ctrl+V Paste) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingCardImage(true);
                }}
                onDragLeave={() => setIsDraggingCardImage(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingCardImage(false);
                  const file = Array.from(e.dataTransfer.files).find((f) =>
                    f.type.startsWith("image/")
                  );
                  if (file) void handleAttachCardImageFile(file);
                }}
                onPaste={(e) => {
                  const items = Array.from(e.clipboardData?.items || []);
                  const imgItem = items.find((i) => i.type.startsWith("image/"));
                  const file = imgItem?.getAsFile();
                  if (file) {
                    e.preventDefault();
                    void handleAttachCardImageFile(file);
                  }
                }}
                className={`shrink-0 rounded-lg border p-2.5 transition ${
                  isDraggingCardImage
                    ? "bg-indigo-950/40 border-indigo-400 border-dashed"
                    : "bg-slate-950/60 border-slate-800"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                    <ImagePlus className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Business Card / Photo Attachment</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => cardImageInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-0.5 text-[11px] text-indigo-300 transition cursor-pointer"
                    >
                      <ImagePlus className="w-3 h-3" />
                      <span>{draft.cardImageDataUrl ? "Change Image" : "Attach Image"}</span>
                    </button>
                    {draft.cardImageDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, cardImageDataUrl: "" }))
                        }
                        className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-rose-950/70 border border-slate-700 px-2 py-0.5 text-[11px] text-rose-300 transition cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    )}
                    <input
                      ref={cardImageInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleAttachCardImageFile(file);
                        e.currentTarget.value = "";
                      }}
                    />
                  </div>
                </div>

                {draft.cardImageDataUrl ? (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setLightboxImageUrl(draft.cardImageDataUrl || null)}
                      title="Click to view full-size image"
                      className="group relative rounded-lg overflow-hidden border border-slate-700 hover:border-indigo-400 transition cursor-pointer"
                    >
                      <img
                        src={draft.cardImageDataUrl}
                        alt="Business card attachment"
                        className="max-h-32 max-w-64 object-contain bg-slate-900"
                      />
                    </button>
                    <div className="text-[11px] text-slate-400 space-y-1">
                      <div>Click image to view full size.</div>
                      <div>Drag &amp; drop a new image here to replace.</div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => cardImageInputRef.current?.click()}
                    className="w-full rounded-md border border-dashed border-slate-700 hover:border-indigo-500/70 bg-slate-900/50 hover:bg-slate-900 py-3 px-4 text-center text-[11px] text-slate-400 hover:text-slate-200 transition cursor-pointer"
                  >
                    Click to attach a business card photo or image, drag &amp; drop here, or paste (Ctrl+V)
                  </button>
                )}
              </div>

              {/* Notes (Expands to fill remaining height) */}
              <div className="flex-1 min-h-32 flex flex-col">
                <label className="block text-[11px] text-slate-400 mb-1 shrink-0">
                  Notes / Meeting Memo
                </label>
                <textarea
                  value={draft.notes}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Business card memo, project context, key notes..."
                  className="flex-1 min-h-28 w-full rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500 resize-none"
                />
              </div>

              {/* Save / Delete */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                {!isNewMode && selectedContact ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteContacts([selectedContact.id])}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-300 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Contact</span>
                  </button>
                ) : (
                  <div />
                )}

                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveContact}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? "Saving..." : "Save Contact"}</span>
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Floating Drag-to-Folder Indicator Pill */}
      {contactDrag && (
        <div
          style={{
            left: `${contactDrag.x + 14}px`,
            top: `${contactDrag.y + 14}px`,
          }}
          className={`pointer-events-none fixed z-50 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold shadow-2xl select-none ${
            contactDrag.overTarget
              ? "bg-emerald-950/95 border-emerald-400 text-emerald-100"
              : "bg-slate-900/95 border-indigo-400/70 text-slate-100"
          }`}
        >
          <FolderInput
            className={`w-3.5 h-3.5 shrink-0 ${
              contactDrag.overTarget ? "text-emerald-300" : "text-indigo-300"
            }`}
          />
          <span className="max-w-44 truncate">Move {contactDrag.label}</span>
          {contactDrag.overLabel && (
            <span className="text-emerald-300 shrink-0">
              → {contactDrag.overLabel}
            </span>
          )}
        </div>
      )}

      {/* Extract from Emails Selection Dialog (Only New / Non-Duplicate Senders) */}
      {extractModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[84vh] rounded-xl bg-slate-900 border border-slate-700 shadow-2xl flex flex-col overflow-hidden">
            {/* Dialog Header */}
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-100">
                    Extract New Contacts from Emails
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Showing only unregistered senders — existing contacts are automatically excluded.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExtractModalOpen(false)}
                className="rounded-md p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Filter & Options Bar */}
            <div className="px-5 py-2.5 border-b border-slate-800 bg-slate-950/60 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-48">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2 pointer-events-none" />
                  <input
                    type="text"
                    value={extractSearch}
                    onChange={(e) => setExtractSearch(e.target.value)}
                    placeholder="Filter by name, email, or domain..."
                    className="w-full rounded-md bg-slate-900 border border-slate-700 pl-8 pr-3 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={extractSkipNoreply}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setExtractSkipNoreply(next);
                      void loadExtractPreview(next);
                    }}
                    className="rounded border-slate-600 text-emerald-500 cursor-pointer"
                  />
                  <span>Hide no-reply</span>
                </label>

                {domainSummary.customList.length > 0 && (
                  <select
                    value={extractTargetFolder}
                    onChange={(e) => setExtractTargetFolder(e.target.value)}
                    className="rounded-md bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-indigo-200 focus:outline-none focus:border-indigo-500"
                    title="Auto-match existing domain folders or assign all imported contacts to a specific folder"
                  >
                    <option value="">Auto: Match Existing Folder / Domain</option>
                    <option value="__unassigned__">Unassigned (Domain only)</option>
                    {domainSummary.customList.map((cf) => (
                      <option key={cf.id} value={cf.id}>
                        Folder: {cf.pathLabel}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  Found{" "}
                  <strong className="text-slate-200">
                    {filteredExtractCandidates.length}
                  </strong>{" "}
                  new sender(s) ·{" "}
                  <strong className="text-emerald-300">
                    {extractSelectedEmails.size}
                  </strong>{" "}
                  selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = new Set(extractSelectedEmails);
                      for (const c of filteredExtractCandidates) {
                        next.add(c.email);
                      }
                      setExtractSelectedEmails(next);
                    }}
                    className="text-indigo-300 hover:text-indigo-200 underline cursor-pointer"
                  >
                    Select Visible
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtractSelectedEmails(new Set())}
                    className="text-slate-400 hover:text-slate-200 underline cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>
            </div>

            {/* Candidate List */}
            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-800/70">
              {extractLoading ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Scanning emails for new contacts...
                </div>
              ) : filteredExtractCandidates.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  All senders from your emails are already registered in People &amp; Contacts!
                </div>
              ) : (
                filteredExtractCandidates.map((c) => {
                  const checked = extractSelectedEmails.has(c.email);
                  const d = (c.domain || extractDomain(c.email)).toLowerCase();
                  const inferredFolderId =
                    extractTargetFolder === ""
                      ? domainSummary.inferredDomainFolderMap.get(d)
                      : undefined;
                  const inferredFolderLabel = inferredFolderId
                    ? domainSummary.folderPathMap.get(inferredFolderId) ||
                      inferredFolderId
                    : null;
                  return (
                    <label
                      key={c.email}
                      className={`px-5 py-2.5 flex items-center gap-3 transition cursor-pointer ${
                        checked ? "bg-emerald-950/20" : "hover:bg-slate-800/50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setExtractSelectedEmails((prev) => {
                            const next = new Set(prev);
                            if (next.has(c.email)) {
                              next.delete(c.email);
                            } else {
                              next.add(c.email);
                            }
                            return next;
                          });
                        }}
                        className="rounded border-slate-600 text-emerald-500 cursor-pointer shrink-0"
                      />
                      <div
                        className={`w-7 h-7 rounded-md border flex items-center justify-center text-[10px] font-bold shrink-0 ${getAvatarColorClass(
                          c.domain || c.email
                        )}`}
                      >
                        {getInitials(c.name, c.email)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-100 truncate">
                            {c.name}
                          </span>
                          {c.domain && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.2 text-[10px] text-slate-400 shrink-0">
                              {c.domain}
                            </span>
                          )}
                          {inferredFolderLabel && (
                            <span
                              className="inline-flex items-center gap-1 rounded bg-indigo-500/20 border border-indigo-500/40 px-1.5 py-0.2 text-[10px] text-indigo-200 truncate max-w-44"
                              title={`Auto-classified to "${inferredFolderLabel}" based on existing contacts with this domain`}
                            >
                              <Folder className="w-2.5 h-2.5 text-indigo-300 shrink-0" />
                              <span className="truncate">{inferredFolderLabel}</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-sky-300/90 truncate">
                          {c.email}
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {c.emailCount} mail{c.emailCount === 1 ? "" : "s"}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            {/* Dialog Footer */}
            <div className="px-5 py-3 border-t border-slate-800 bg-slate-900 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setExtractModalOpen(false)}
                className="rounded-md bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={extractImporting || extractSelectedEmails.size === 0}
                onClick={handleConfirmExtractImport}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-4 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>
                  {extractImporting
                    ? "Importing..."
                    : `Import Selected (${extractSelectedEmails.size})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Size Image Lightbox */}
      {lightboxImageUrl && (
        <div
          onClick={() => setLightboxImageUrl(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-6 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[88vh] rounded-xl overflow-hidden border border-slate-700 bg-slate-950 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLightboxImageUrl(null)}
              className="absolute top-2 right-2 rounded-full bg-slate-900/90 hover:bg-rose-600 p-1.5 text-slate-200 hover:text-white transition cursor-pointer"
              title="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxImageUrl}
              alt="Contact attachment full preview"
              className="max-w-full max-h-[85vh] object-contain"
            />
          </div>
        </div>
      )}

      {/* Custom Contact Folder Right-Click Context Menu (matches Email My Folders) */}
      {folderContextMenu &&
        createPortal(
          (() => {
        const cf = folderContextMenu.folder;
        const activeIconId = folderIcons[cf.id] || "folder";
        return (
          <div
            style={{
              left: `${folderContextMenu.x}px`,
              top: `${folderContextMenu.y}px`,
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed z-50 w-60 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-1.5 text-xs text-slate-200 space-y-0.5"
          >
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
              {cf.name}
            </div>

            <button
              type="button"
              disabled={!folderContextMenu.canMoveUp}
              onClick={() => {
                setFolderContextMenu(null);
                void handleReorderCustomFolder(cf.id, "up");
              }}
              className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5 text-slate-400" />
              <span>Move Up</span>
            </button>

            <button
              type="button"
              disabled={!folderContextMenu.canMoveDown}
              onClick={() => {
                setFolderContextMenu(null);
                void handleReorderCustomFolder(cf.id, "down");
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
                setFolderContextMenu(null);
                setAddingUnderParentId(cf.id);
                setNewFolderDraft("");
                updateCollapsedFolderIds((prev) => {
                  const next = new Set(prev);
                  next.delete(cf.id);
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
                setFolderContextMenu(null);
                setRenamingFolderId(cf.id);
                setRenameFolderDraft(cf.name);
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
                {PEOPLE_FOLDER_ICON_OPTIONS.map((opt) => {
                  const isActiveIcon = activeIconId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        handleUpdateFolderIcon(cf.id, opt.id);
                        setFolderContextMenu(null);
                      }}
                      title={opt.label}
                      className={`rounded p-1 flex items-center justify-center transition cursor-pointer ${
                        isActiveIcon
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-950/70 text-slate-400 hover:text-white hover:bg-slate-800"
                      }`}
                    >
                      {renderPeopleFolderIcon(opt.id, "w-3 h-3")}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="my-1 border-t border-slate-800" />

            <button
              type="button"
              onClick={() => {
                setFolderContextMenu(null);
                setDeleteFolderContactAction("keep");
                setPendingDeleteFolder(cf);
              }}
              className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-rose-300 hover:bg-rose-950/60 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>Delete Folder</span>
            </button>
          </div>
        );
      })(),
          document.body
        )}

      {/* Contact List Right-Click Context Menu */}
      {contactContextMenu &&
        createPortal(
          (() => {
        const targets = contactContextMenu.targetContacts;
        const count = targets.length;
        const countSuffix = count > 1 ? ` (${count})` : "";
        return (
          <div
            style={{
              left: `${contactContextMenu.x}px`,
              top: `${contactContextMenu.y}px`,
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed z-50 min-w-52 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-1.5 text-xs text-slate-200 space-y-0.5"
          >
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
              {count > 1
                ? `${count} Contacts Selected`
                : contactContextMenu.contact.name || contactContextMenu.contact.email}
            </div>
            <button
              type="button"
              onClick={() => {
                const emails = targets.map((t) => t.email);
                setContactContextMenu(null);
                void handleComposeToEmails(emails);
              }}
              className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span>Compose{countSuffix}</span>
            </button>
            {contactContextMenu.contact.email.includes("@") && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const c = contactContextMenu.contact;
                    setContactContextMenu(null);
                    setIsNewMode(false);
                    setSelectedId(c.id);
                    setDraft({ ...c, tags: [...(c.tags || [])] });
                    setShowRelatedEmailsPreview(true);
                    setFocusedPane("detail");
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>Preview Related Emails</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const emailAddr = contactContextMenu.contact.email;
                    setContactContextMenu(null);
                    void handleOpenRelatedEmailViewer(emailAddr);
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <span>Open Email in Viewer</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                const emails = targets.map((t) => t.email).join("; ");
                setContactContextMenu(null);
                void handleCopyText(
                  count > 1 ? `${count} emails` : "Email",
                  emails
                );
              }}
              className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Copy Email Addresses{countSuffix}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (count === 1 && !checkedSet.has(targets[0].id)) {
                  setCheckedIds([targets[0].id]);
                }
                setContactContextMenu(null);
                setExportModalOpen(true);
              }}
              className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 hover:bg-slate-800 transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Export{countSuffix}</span>
            </button>
            <div className="my-1 border-t border-slate-800" />
            <button
              type="button"
              onClick={() => {
                const ids = targets.map((t) => t.id);
                setContactContextMenu(null);
                void handleDeleteContacts(ids);
              }}
              className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-rose-300 hover:bg-rose-950/60 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>Delete{countSuffix}</span>
            </button>
          </div>
        );
      })(),
          document.body
        )}

      {/* Modeless Export Contacts Dialog (Multiple .vcf, Single .vcf, Excel .xlsx, CSV) */}
      {exportModalOpen && (
        <ExportContactsModal
          contacts={checkedContacts.length > 0 ? checkedContacts : filteredContacts}
          selectionModeLabel={
            checkedContacts.length > 0 ? "Checked" : "Current List"
          }
          folderPathMap={domainSummary.folderPathMap}
          onClose={() => setExportModalOpen(false)}
        />
      )}

      {/* Delete Custom Folder Confirmation Dialog */}
      {pendingDeleteFolder && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-400" />
                <span>Delete Custom Folder</span>
              </h3>
              <button
                type="button"
                onClick={() => setPendingDeleteFolder(null)}
                className="rounded p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-300">
              <p>
                Delete folder{" "}
                <strong className="text-white">
                  &quot;
                  {domainSummary.folderPathMap.get(pendingDeleteFolder.id) ||
                    pendingDeleteFolder.name}
                  &quot;
                </strong>
                {pendingDeleteStats.subfolderCount > 0 && (
                  <>
                    {" "}
                    and its{" "}
                    <strong className="text-amber-300">
                      {pendingDeleteStats.subfolderCount} subfolder(s)
                    </strong>
                  </>
                )}
                ?
              </p>

              {pendingDeleteStats.affectedContacts.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-400">
                    This folder contains{" "}
                    <strong className="text-indigo-300">
                      {pendingDeleteStats.affectedContacts.length} contact(s)
                    </strong>
                    . Choose what to do with them:
                  </div>

                  <label
                    className={`flex items-start gap-2.5 rounded-lg border p-2.5 cursor-pointer transition ${
                      deleteFolderContactAction === "keep"
                        ? "bg-indigo-600/15 border-indigo-500/60 text-slate-100"
                        : "bg-slate-950/70 border-slate-800 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="deleteFolderContactAction"
                      checked={deleteFolderContactAction === "keep"}
                      onChange={() => setDeleteFolderContactAction("keep")}
                      className="mt-0.5 text-indigo-500 cursor-pointer"
                    />
                    <div>
                      <div className="font-semibold">
                        Keep contacts &amp; return to Domain group (Default)
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Only the folder is removed; contacts stay in People &amp; Contacts.
                      </div>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 rounded-lg border p-2.5 cursor-pointer transition ${
                      deleteFolderContactAction === "delete"
                        ? "bg-rose-600/15 border-rose-500/60 text-rose-100"
                        : "bg-slate-950/70 border-slate-800 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="deleteFolderContactAction"
                      checked={deleteFolderContactAction === "delete"}
                      onChange={() => setDeleteFolderContactAction("delete")}
                      className="mt-0.5 text-rose-500 cursor-pointer"
                    />
                    <div>
                      <div className="font-semibold text-rose-300">
                        Delete all {pendingDeleteStats.affectedContacts.length} contact(s) permanently
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Removes both the folder and every contact inside it.
                      </div>
                    </div>
                  </label>
                </div>
              ) : (
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 text-[11px] text-slate-400">
                  This folder has no contacts inside it.
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-800 bg-slate-900 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteFolder(null)}
                className="rounded-md bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
              >
                Cancel (Esc)
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteCustomFolder()}
                className={`rounded-md px-4 py-1.5 text-xs font-semibold text-white transition cursor-pointer ${
                  deleteFolderContactAction === "delete" &&
                  pendingDeleteStats.affectedContacts.length > 0
                    ? "bg-rose-600 hover:bg-rose-500"
                    : "bg-indigo-600 hover:bg-indigo-500"
                }`}
              >
                Delete Folder (Enter)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
