import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Eye,
  EyeOff,
  Folder,
  FolderCog,
  FolderOpen,
  FolderPlus,
  HardDrive,
  KeyRound,
  Loader2,
  Mail,
  MessageSquare,
  Minus,
  Moon,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Square,
  Sun,
  Tag,
  Trash2,
  Type,
  Users,
  X,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import type {
  ContactFolderRecord,
  MailStorageCleanupResult,
  MailStorageStats,
} from "../core/models";
import { useHubStore } from "../core/useHubStore";
import {
  loadEmailPreferences,
  saveEmailPreferences,
  TAG_COLOR_STYLES,
  TAG_SHAPE_OPTIONS,
  type EmailPreferences,
  type FolderBadgeMode,
  type TagColorKey,
  type TagShapeKey,
} from "../core/emailPreferences";
import {
  APP_MENU_META,
  applyThemeToDocument,
  applyUiFontFamilyToDocument,
  EMAIL_LANGUAGE_META,
  FONT_FAMILY_OPTIONS,
  getAreaFontStyle,
  loadAppGeneralPreferences,
  resolveFontFamilyCss,
  resolveLanguageFontCss,
  saveAppGeneralPreferences,
  UI_FONT_AREA_META,
  UI_FONT_SIZE_OPTIONS,
  type AppGeneralPreferences,
  type AppMenuId,
  type AppThemeMode,
  type UiFontScaleArea,
  type UiFontSizeLevel,
} from "../core/generalPreferences";
import { TagShapeGlyph } from "./TagShapeGlyph";
import { AccountSettingsPanel } from "./AccountSettingsModal";
import { ProjectRoutingSettingsPanel } from "./ProjectSettingsModal";
import { StorageLocationPanel } from "./StorageLocationPanel";
import {
  buildTopFolderDepthList,
  getTopFolderDescendantIds,
  loadPeopleTopFolders,
  resetPeopleTopFolders,
  savePeopleTopFolders,
  type PeopleTopFolderItem,
} from "../core/peopleFolderPreferences";

export type PrefSection = "general" | "email" | "people" | "chat" | "file";
export type EmailPrefSubTab = "general" | "appearance" | "account" | "storage" | "routing";

function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

interface PreferencesWindowProps {
  initialSection?: PrefSection;
  initialEmailSubTab?: EmailPrefSubTab;
  standalone?: boolean;
  onClose?: () => void;
}

export const PreferencesWindow: React.FC<PreferencesWindowProps> = ({
  initialSection = "general",
  initialEmailSubTab = "general",
  standalone = true,
  onClose,
}) => {
  const adapter = getPlatformAdapter();
  const isDesktop = adapter.env === "tauri-windows";
  const { autoSyncIntervalMin, setAutoSyncIntervalMin, showToast } = useHubStore();

  const [section, setSection] = useState<PrefSection>(() =>
    initialSection === "email" && initialEmailSubTab === "routing" ? "file" : initialSection
  );
  const [emailSubTab, setEmailSubTab] = useState<EmailPrefSubTab>(() =>
    initialEmailSubTab === "routing" ? "general" : initialEmailSubTab
  );
  const [prefZoom, setPrefZoom] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem("marhhub_prefs_zoom_v1"));
      if (Number.isFinite(raw) && raw >= 0.75 && raw <= 1.5) return Math.round(raw * 100) / 100;
    } catch {
      // ignore
    }
    return 1;
  });
  const updatePrefZoom = (next: number) => {
    const clamped = Math.round(Math.min(1.5, Math.max(0.75, next)) * 100) / 100;
    setPrefZoom(clamped);
    try {
      localStorage.setItem("marhhub_prefs_zoom_v1", String(clamped));
    } catch {
      // ignore
    }
  };
  const [prefs, setPrefs] = useState<EmailPreferences>(() => loadEmailPreferences());
  const [generalPrefs, setGeneralPrefs] = useState<AppGeneralPreferences>(() =>
    loadAppGeneralPreferences()
  );
  const [showAreaFontDetails, setShowAreaFontDetails] = useState<boolean>(() => {
    const loaded = loadAppGeneralPreferences();
    return Object.keys(loaded.areaFontSizes).length > 0;
  });
  const [hasGeneralChanges, setHasGeneralChanges] = useState(false);
  const [draftAutoSyncMin, setDraftAutoSyncMin] = useState<number>(autoSyncIntervalMin);
  const [hasPrefChanges, setHasPrefChanges] = useState(false);
  const [hasRoutingChanges, setHasRoutingChanges] = useState(false);
  const [hasAccountChanges, setHasAccountChanges] = useState(false);

  // Storage & Cache management state
  const [storageStats, setStorageStats] = useState<MailStorageStats | null>(null);
  const [storageLoading, setStorageLoading] = useState(false);
  const [storageBusy, setStorageBusy] = useState<"cleanup" | "prune" | null>(null);
  const [pruneDays, setPruneDays] = useState<number>(90);
  const [storageNotice, setStorageNotice] = useState<string | null>(null);

  // People Top FOLDERS (Personal Mail + user-created hierarchical folders) state
  const [peopleTopFolders, setPeopleTopFolders] = useState<PeopleTopFolderItem[]>(() =>
    loadPeopleTopFolders()
  );
  const [newTopFolderName, setNewTopFolderName] = useState("");
  const [newTopFolderParentId, setNewTopFolderParentId] = useState<string>("");
  const [editingTopFolderId, setEditingTopFolderId] = useState<string | null>(null);
  const [editingTopFolderName, setEditingTopFolderName] = useState("");
  const [editingTopFolderParentId, setEditingTopFolderParentId] = useState<string>("");

  // People Folders management state (Preferences -> People -> My Folders)
  const [peopleFolders, setPeopleFolders] = useState<ContactFolderRecord[]>([]);
  const [peopleFoldersLoading, setPeopleFoldersLoading] = useState(false);
  const [newPeopleFolderName, setNewPeopleFolderName] = useState("");
  const [newPeopleFolderParentId, setNewPeopleFolderParentId] = useState<string>("");
  const [editingPeopleFolderId, setEditingPeopleFolderId] = useState<string | null>(null);
  const [editingPeopleFolderName, setEditingPeopleFolderName] = useState("");
  const [editingPeopleFolderParentId, setEditingPeopleFolderParentId] = useState<string>("");
  const [peopleFolderBusy, setPeopleFolderBusy] = useState(false);

  const loadPeopleFolders = async () => {
    setPeopleFoldersLoading(true);
    try {
      const list = await adapter.listContactFolders();
      setPeopleFolders(list);
    } catch (err) {
      showToast(
        `Failed to load People folders: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setPeopleFoldersLoading(false);
    }
  };

  useEffect(() => {
    if (section === "people") {
      setPeopleTopFolders(loadPeopleTopFolders());
      void loadPeopleFolders();
    }
  }, [section]);

  const notifyPeopleFoldersChanged = () => {
    adapter.emitPreferencesUpdated().catch(() => { });
    window.dispatchEvent(new Event("marhhub:prefs-updated"));
  };

  const handleAddTopFolder = () => {
    const clean = newTopFolderName.trim();
    if (!clean) return;
    const parentId = newTopFolderParentId || null;
    if (
      peopleTopFolders.some(
        (f) =>
          f.name.trim().toLowerCase() === clean.toLowerCase() &&
          (f.parentId || null) === parentId
      )
    ) {
      showToast(`Folder "${clean}" already exists at this level.`);
      return;
    }
    const nextItem: PeopleTopFolderItem = {
      id: `pf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: clean,
      parentId,
    };
    const next = [...peopleTopFolders, nextItem];
    setPeopleTopFolders(next);
    savePeopleTopFolders(next);
    setNewTopFolderName("");
    setNewTopFolderParentId("");
    notifyPeopleFoldersChanged();
    showToast(`Added "${clean}" to Folders.`);
  };

  const handleSaveTopFolderEdit = (folder: PeopleTopFolderItem) => {
    const clean = editingTopFolderName.trim();
    if (!clean) {
      setEditingTopFolderId(null);
      return;
    }
    const descendants = getTopFolderDescendantIds(peopleTopFolders, folder.id);
    const nextParentId =
      editingTopFolderParentId && !descendants.has(editingTopFolderParentId)
        ? editingTopFolderParentId
        : null;
    const next = peopleTopFolders.map((f) =>
      f.id === folder.id ? { ...f, name: clean, parentId: nextParentId } : f
    );
    setPeopleTopFolders(next);
    savePeopleTopFolders(next);
    setEditingTopFolderId(null);
    setEditingTopFolderName("");
    setEditingTopFolderParentId("");
    notifyPeopleFoldersChanged();
    showToast(`Updated folder "${clean}".`);
  };

  const handleDeleteTopFolder = (folder: PeopleTopFolderItem) => {
    const descendants = getTopFolderDescendantIds(peopleTopFolders, folder.id);
    const next = peopleTopFolders.filter((f) => !descendants.has(f.id));
    setPeopleTopFolders(next);
    savePeopleTopFolders(next);
    if (editingTopFolderId && descendants.has(editingTopFolderId)) {
      setEditingTopFolderId(null);
    }
    notifyPeopleFoldersChanged();
    showToast(`Removed "${folder.name}" from Folders.`);
  };

  const handleResetTopFolders = () => {
    const defaults = resetPeopleTopFolders();
    setPeopleTopFolders(defaults);
    setEditingTopFolderId(null);
    notifyPeopleFoldersChanged();
    showToast("Restored default Folders (Personal Mail).");
  };

  const handleAddPeopleFolder = async () => {
    const clean = newPeopleFolderName.trim();
    if (!clean) return;
    if (
      peopleFolders.some(
        (f) =>
          f.name.trim().toLowerCase() === clean.toLowerCase() &&
          (f.parentId || "") === newPeopleFolderParentId
      )
    ) {
      showToast(`Folder "${clean}" already exists.`);
      return;
    }
    setPeopleFolderBusy(true);
    try {
      const id = `cf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await adapter.upsertContactFolder({
        id,
        name: clean,
        parentId: newPeopleFolderParentId || null,
        sortOrder: peopleFolders.length,
        updatedAt: new Date().toISOString(),
      });
      setNewPeopleFolderName("");
      setNewPeopleFolderParentId("");
      await loadPeopleFolders();
      notifyPeopleFoldersChanged();
      showToast(`Created People folder "${clean}".`);
    } catch (err) {
      showToast(
        `Failed to create folder: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setPeopleFolderBusy(false);
    }
  };

  const handleRenamePeopleFolder = async (folder: ContactFolderRecord) => {
    const clean = editingPeopleFolderName.trim();
    if (!clean) {
      setEditingPeopleFolderId(null);
      return;
    }
    const nextParentId =
      editingPeopleFolderParentId && editingPeopleFolderParentId !== folder.id
        ? editingPeopleFolderParentId
        : null;
    if (clean === folder.name.trim() && (folder.parentId || null) === nextParentId) {
      setEditingPeopleFolderId(null);
      return;
    }
    setPeopleFolderBusy(true);
    try {
      await adapter.upsertContactFolder({
        ...folder,
        name: clean,
        parentId: nextParentId,
        updatedAt: new Date().toISOString(),
      });
      setEditingPeopleFolderId(null);
      setEditingPeopleFolderName("");
      setEditingPeopleFolderParentId("");
      await loadPeopleFolders();
      notifyPeopleFoldersChanged();
      showToast(`Updated folder "${clean}".`);
    } catch (err) {
      showToast(
        `Failed to update folder: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setPeopleFolderBusy(false);
    }
  };

  const handleDeletePeopleFolder = async (folder: ContactFolderRecord) => {
    setPeopleFolderBusy(true);
    try {
      await adapter.deleteContactFolder(folder.id, false);
      if (editingPeopleFolderId === folder.id) {
        setEditingPeopleFolderId(null);
      }
      await loadPeopleFolders();
      notifyPeopleFoldersChanged();
      showToast(`Deleted People folder "${folder.name}" (contacts kept in All Contacts).`);
    } catch (err) {
      showToast(
        `Failed to delete folder: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setPeopleFolderBusy(false);
    }
  };

  const loadStorageStats = async () => {
    setStorageLoading(true);
    try {
      const stats = await adapter.getMailStorageStats();
      setStorageStats(stats);
    } catch (err) {
      showToast(
        `Failed to inspect storage: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setStorageLoading(false);
    }
  };

  useEffect(() => {
    if (section === "email" && emailSubTab === "storage") {
      void loadStorageStats();
    }
  }, [section, emailSubTab]);

  const handleRunStorageCleanup = async () => {
    setStorageBusy("cleanup");
    setStorageNotice(null);
    try {
      const res: MailStorageCleanupResult = await adapter.cleanupMailStorage();
      const dbSaved = Math.max(0, res.dbBytesBefore - res.dbBytesAfter);
      const summary = `Cleaned ${res.removedCacheFiles} cached file(s) (${formatStorageBytes(res.freedCacheBytes)} freed), purged ${res.purgedDeletedRows} deleted row(s), and compacted DB (${formatStorageBytes(dbSaved)} reclaimed).`;
      setStorageNotice(summary);
      showToast("Storage cleanup & DB compaction completed.");
      await loadStorageStats();
    } catch (err) {
      showToast(
        `Storage cleanup failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setStorageBusy(null);
    }
  };

  const handlePruneOldCache = async () => {
    setStorageBusy("prune");
    setStorageNotice(null);
    try {
      const res: MailStorageCleanupResult = await adapter.pruneOldMailCache(pruneDays);
      const summary = `Pruned ${res.removedCacheFiles} cached attachment file(s) older than ${pruneDays} days (${formatStorageBytes(res.freedCacheBytes)} freed).`;
      setStorageNotice(summary);
      showToast(`Pruned attachment cache older than ${pruneDays} days.`);
      await loadStorageStats();
    } catch (err) {
      showToast(
        `Cache pruning failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setStorageBusy(null);
    }
  };
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState<TagColorKey>("indigo");
  const [newTagShape, setNewTagShape] = useState<TagShapeKey>("circle");
  const [pendingDeletedTags, setPendingDeletedTags] = useState<string[]>([]);
  const [applying, setApplying] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const saveRoutingRef = useRef<(() => Promise<void>) | null>(null);
  const saveAccountRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    setDraftAutoSyncMin(autoSyncIntervalMin);
  }, [autoSyncIntervalMin]);

  // Ctrl + Mouse Wheel zoom for entire Preferences view
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      setPrefZoom((prev) => {
        const clamped = Math.round(Math.min(1.5, Math.max(0.75, prev + delta)) * 100) / 100;
        try {
          localStorage.setItem("marhhub_prefs_zoom_v1", String(clamped));
        } catch {
          // ignore
        }
        return clamped;
      });
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);

  // Listen for navigation events when Preferences window is already open
  useEffect(() => {
    if (!standalone) return;
    let unlisten: (() => void) | null = null;
    adapter
      .onPreferencesNavigateEvent(({ section: sec, subtab }) => {
        if (subtab === "routing") {
          setSection("file");
          return;
        }
        if (
          sec === "general" ||
          sec === "email" ||
          sec === "people" ||
          sec === "chat" ||
          sec === "file"
        ) {
          setSection(sec);
        } else if (sec === "files") {
          setSection("file");
        }
        if (
          subtab === "general" ||
          subtab === "appearance" ||
          subtab === "account" ||
          subtab === "storage" ||
          subtab === "routing"
        ) {
          setEmailSubTab(subtab);
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => { });
    return () => {
      unlisten?.();
    };
  }, [standalone, adapter]);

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
    syncMax();
    window.addEventListener("resize", syncMax);
    return () => {
      mounted = false;
      window.removeEventListener("resize", syncMax);
    };
  }, [standalone, isDesktop, adapter]);

  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      adapter.closeCurrentWindow();
    }
  };

  const handleToggleMaximize = async () => {
    try {
      const next = await adapter.toggleMaximizeWindow();
      setIsMaximized(next);
    } catch {
      // ignore
    }
  };

  const handleTitleMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (!standalone || !isDesktop || e.button !== 0) return;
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
    if (!standalone || !isDesktop) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input, select, [data-no-drag='true']")) return;
    e.preventDefault();
    dragStartRef.current = null;
    handleToggleMaximize();
  };

  const updatePrefs = (patch: Partial<EmailPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
    setHasPrefChanges(true);
  };

  const updateGeneralPrefs = (
    updater: (prev: AppGeneralPreferences) => AppGeneralPreferences
  ) => {
    setGeneralPrefs((prev) => {
      const next = updater(prev);
      applyThemeToDocument(next.themeMode);
      applyUiFontFamilyToDocument(next.uiFontFamily);
      return next;
    });
    setHasGeneralChanges(true);
  };

  useEffect(() => {
    applyThemeToDocument(generalPrefs.themeMode);
    applyUiFontFamilyToDocument(generalPrefs.uiFontFamily);
  }, [generalPrefs.themeMode, generalPrefs.uiFontFamily]);

  const handleMoveMenu = (index: number, direction: -1 | 1) => {
    updateGeneralPrefs((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.menuItems.length) return prev;
      const nextItems = [...prev.menuItems];
      [nextItems[index], nextItems[target]] = [nextItems[target], nextItems[index]];
      return { ...prev, menuItems: nextItems };
    });
  };

  const handleToggleMenuVisible = (id: AppMenuId) => {
    updateGeneralPrefs((prev) => {
      const visibleCount = prev.menuItems.filter((m) => m.visible).length;
      const target = prev.menuItems.find((m) => m.id === id);
      if (target?.visible && visibleCount <= 1) {
        return prev; // Keep at least 1 header menu visible
      }
      return {
        ...prev,
        menuItems: prev.menuItems.map((m) =>
          m.id === id ? { ...m, visible: !m.visible } : m
        ),
      };
    });
  };

  const hasAnyPendingChanges =
    hasGeneralChanges ||
    hasPrefChanges ||
    hasRoutingChanges ||
    hasAccountChanges ||
    draftAutoSyncMin !== autoSyncIntervalMin;

  const handleAddTag = () => {
    const clean = newTagName.trim();
    if (!clean) return;
    if (prefs.customTags.some((t) => t.name.toLowerCase() === clean.toLowerCase())) {
      setNewTagName("");
      return;
    }
    updatePrefs({
      customTags: [
        ...prefs.customTags,
        { name: clean, color: newTagColor, shape: newTagShape },
      ],
    });
    setPendingDeletedTags((prev) =>
      prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())
    );
    setNewTagName("");
  };

  const handleDeleteTag = (tagName: string) => {
    updatePrefs({
      customTags: prefs.customTags.filter(
        (t) => t.name.toLowerCase() !== tagName.toLowerCase()
      ),
    });
    setPendingDeletedTags((prev) =>
      prev.some((t) => t.toLowerCase() === tagName.toLowerCase())
        ? prev
        : [...prev, tagName]
    );
  };

  const handleApplyAll = async () => {
    setApplying(true);
    try {
      saveAppGeneralPreferences(generalPrefs);
      saveEmailPreferences(prefs);
      if (draftAutoSyncMin !== autoSyncIntervalMin) {
        setAutoSyncIntervalMin(draftAutoSyncMin);
      }
      if (prefs.purgeDeletedTagsFromMessages && pendingDeletedTags.length > 0) {
        for (const tag of pendingDeletedTags) {
          await adapter.removeTagFromAllMessages(tag);
        }
      }
      setPendingDeletedTags([]);
      if (saveAccountRef.current) {
        await saveAccountRef.current();
      }
      if (saveRoutingRef.current) {
        await saveRoutingRef.current();
      }
      await adapter.emitPreferencesUpdated();
      setHasGeneralChanges(false);
      setHasPrefChanges(false);
      setHasRoutingChanges(false);
      setHasAccountChanges(false);
      setSavedNotice(true);
      handleClose();
    } finally {
      setApplying(false);
    }
  };

  const sidebarItems: Array<{
    id: PrefSection;
    label: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
      {
        id: "general",
        label: "General",
        desc: "Theme, Menu Order & Default Fonts",
        icon: <SlidersHorizontal className="w-4 h-4" />,
      },
      {
        id: "email",
        label: "Email",
        desc: "General, Appearance, Account & Routing",
        icon: <Mail className="w-4 h-4" />,
      },
      {
        id: "people",
        label: "People",
        desc: "Contacts & Business Cards",
        icon: <Users className="w-4 h-4" />,
      },
      {
        id: "chat",
        label: "Chat",
        desc: "Email Chat, IDLE & Retention",
        icon: <MessageSquare className="w-4 h-4" />,
      },
      {
        id: "file",
        label: "File",
        desc: "MHZipy & Provenance",
        icon: <FolderCog className="w-4 h-4" />,
      },
    ];

  const emailSubTabs: Array<{
    id: EmailPrefSubTab;
    label: string;
    icon: React.ReactNode;
  }> = [
      {
        id: "general",
        label: "General",
        icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
      },
      {
        id: "appearance",
        label: "Appearance",
        icon: <Palette className="w-3.5 h-3.5" />,
      },
      {
        id: "account",
        label: "Account",
        icon: <KeyRound className="w-3.5 h-3.5" />,
      },
      {
        id: "storage",
        label: "Storage & Cache",
        icon: <HardDrive className="w-3.5 h-3.5" />,
      },
    ];

  return (
    <div
      className={
        standalone
          ? "h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden border border-slate-800/90"
          : "w-full max-w-4xl h-[84vh] rounded-xl flex flex-col bg-slate-950 text-slate-100 overflow-hidden border border-slate-700 shadow-2xl"
      }
    >
      {/* Frameless Custom Titlebar */}
      <header
        onMouseDown={handleTitleMouseDown}
        onMouseMove={handleTitleMouseMove}
        onMouseUp={handleTitleMouseUp}
        onDoubleClick={handleTitleDoubleClick}
        style={getAreaFontStyle(generalPrefs, "windowHeaders")}
        className="min-h-9 py-1 shrink-0 border-b border-slate-800 bg-slate-900 px-3 flex items-center justify-between gap-2 select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-5 h-5 rounded bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
            <Settings className="w-3.5 h-3.5 text-indigo-400" />
          </div>
          <span className="text-xs font-bold text-slate-100 truncate">
            Preferences — MarhHub
          </span>
          {savedNotice && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              <Check className="w-3 h-3" />
              Applied
            </span>
          )}
        </div>

        <div className="flex-1 h-full min-w-6" />

        <div data-no-drag="true" className="flex items-center gap-1 shrink-0">
          {/* Zoom Controls (Ctrl + Mouse Wheel) */}
          <div
            className="inline-flex items-center rounded-md border border-slate-700 bg-slate-950/70 overflow-hidden mr-1"
            title="Zoom Preferences (Ctrl + Mouse Wheel)"
          >
            <button
              type="button"
              onClick={() => updatePrefZoom(prefZoom - 0.05)}
              disabled={prefZoom <= 0.75}
              className="px-1.5 py-0.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 transition cursor-pointer"
              title="Zoom Out (Ctrl + Wheel Down)"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => updatePrefZoom(1)}
              className="px-1.5 py-0.5 text-[10px] font-mono text-slate-200 hover:bg-slate-800 border-x border-slate-800 tabular-nums cursor-pointer"
              title="Reset Zoom to 100%"
            >
              {Math.round(prefZoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => updatePrefZoom(prefZoom + 0.05)}
              disabled={prefZoom >= 1.5}
              className="px-1.5 py-0.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 transition cursor-pointer"
              title="Zoom In (Ctrl + Wheel Up)"
            >
              +
            </button>
          </div>

          <button
            type="button"
            disabled={applying}
            onClick={handleApplyAll}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-[11px] font-semibold border transition cursor-pointer mr-1 ${hasAnyPendingChanges
              ? "bg-indigo-600 hover:bg-indigo-500 border-indigo-400 text-white shadow-sm"
              : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300 hover:text-white"
              }`}
            title="Apply all preferences to MarhHub"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{applying ? "Applying..." : "Apply"}</span>
            {hasAnyPendingChanges && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
            )}
          </button>

          {standalone && isDesktop && (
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
                title={isMaximized ? "Restore Down" : "Maximize"}
              >
                {isMaximized ? (
                  <Copy className="w-3 h-3 rotate-180" />
                ) : (
                  <Square className="w-3 h-3" />
                )}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="w-7 h-6.5 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-rose-600 transition cursor-pointer"
            title="Close Preferences (Esc)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Split Body: Left Category Sidebar + Right Content Area */}
      <div
        style={{ zoom: prefZoom }}
        className="flex-1 min-h-0 flex overflow-hidden"
      >
        {/* Left Navigation Rail: Email / Chat / File Management */}
        <aside className="w-52 shrink-0 border-r border-slate-800 bg-slate-900/70 p-3 flex flex-col gap-1">
          <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Categories
          </div>
          {sidebarItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full rounded-lg px-2.5 py-2 text-left flex items-start gap-2.5 border transition cursor-pointer ${active
                  ? "bg-indigo-600/20 border-indigo-500/40 text-white"
                  : "border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-white"
                  }`}
              >
                <span className={`mt-0.5 shrink-0 ${active ? "text-indigo-400" : "text-slate-400"}`}>
                  {item.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold truncate">{item.label}</span>
                  <span className="block text-[10px] text-slate-500 truncate mt-0.5">
                    {item.desc}
                  </span>
                </span>
              </button>
            );
          })}
        </aside>

        {/* Right Detail Panel */}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {section === "general" && (
            <div className="flex-1 min-h-0 overflow-y-auto p-6">
              <div className="max-w-2xl space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-slate-100">
                    General Preferences
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Configure application theme, top header menu order &amp; visibility, and
                    default font family/size for each workspace module.
                  </p>
                </div>

                {/* 1. Theme Mode: Dark vs Light Mode (Soft Light Gray) */}
                <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                    <Palette className="w-4 h-4 text-indigo-400" />
                    <span>App Theme Mode</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        {
                          id: "dark" as AppThemeMode,
                          title: "Dark Mode",
                          desc: "Deep slate dark theme (default)",
                          icon: <Moon className="w-4 h-4 text-indigo-400" />,
                          swatch: "bg-[#020617] border-slate-700",
                        },
                        {
                          id: "light" as AppThemeMode,
                          title: "Light Mode (Light Gray)",
                          desc: "Soft bright gray surfaces with high-contrast text",
                          icon: <Sun className="w-4 h-4 text-amber-400" />,
                          swatch: "bg-[#e7ebf0] border-slate-400",
                        },
                      ]
                    ).map((opt) => {
                      const selected = generalPrefs.themeMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateGeneralPrefs((prev) => ({
                              ...prev,
                              themeMode: opt.id,
                            }))
                          }
                          className={`rounded-lg border p-3 text-left transition cursor-pointer flex items-start gap-3 ${selected
                            ? "bg-indigo-600/20 border-indigo-400 ring-1 ring-indigo-400/50"
                            : "bg-slate-950/70 border-slate-800 hover:border-slate-600"
                            }`}
                        >
                          <div
                            className={`w-8 h-8 rounded-md border flex items-center justify-center shrink-0 ${opt.swatch}`}
                          >
                            {opt.icon}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-100">
                              {opt.title}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                              {opt.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Top Header Menu Order & Visibility */}
                <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                      <SlidersHorizontal className="w-4 h-4 text-emerald-400" />
                      <span>Header Menu Order &amp; Visibility</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Reorder or show/hide top workspace menus (Email, People, Chat, File).
                      At least one menu must remain visible.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    {generalPrefs.menuItems.map((item, idx) => {
                      const meta = APP_MENU_META[item.id];
                      const visibleCount = generalPrefs.menuItems.filter(
                        (m) => m.visible
                      ).length;
                      const cannotHide = item.visible && visibleCount <= 1;
                      const icon =
                        item.id === "email" ? (
                          <Mail className="w-3.5 h-3.5 text-indigo-400" />
                        ) : item.id === "people" ? (
                          <Users className="w-3.5 h-3.5 text-sky-400" />
                        ) : item.id === "chat" ? (
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <FolderCog className="w-3.5 h-3.5 text-amber-400" />
                        );
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 transition ${item.visible
                            ? "bg-slate-950/70 border-slate-800"
                            : "bg-slate-950/30 border-slate-800/60 opacity-60"
                            }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-[10px] font-mono text-slate-500 w-4 text-center">
                              {idx + 1}
                            </span>
                            {icon}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-100">
                                {meta.label}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {meta.desc}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={cannotHide}
                              onClick={() => handleToggleMenuVisible(item.id)}
                              title={
                                cannotHide
                                  ? "At least one menu must stay visible"
                                  : item.visible
                                    ? "Hide from header"
                                    : "Show in header"
                              }
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${item.visible
                                ? "bg-emerald-600/20 border-emerald-500/40 text-emerald-300"
                                : "bg-slate-800 border-slate-700 text-slate-400"
                                }`}
                            >
                              {item.visible ? (
                                <>
                                  <Eye className="w-3 h-3" />
                                  <span>Visible</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3 h-3" />
                                  <span>Hidden</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveMenu(idx, -1)}
                              title="Move Up"
                              className="rounded p-1 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === generalPrefs.menuItems.length - 1}
                              onClick={() => handleMoveMenu(idx, 1)}
                              title="Move Down"
                              className="rounded p-1 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Unified UI Font Family & 5-Step UI Font Size */}
                <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3.5">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                      <Type className="w-4 h-4 text-sky-400" />
                      <span>Default UI Font Family &amp; Size</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Set a unified UI typeface and 5-step size scale across the app. Expand below to fine-tune individual areas.
                    </p>
                  </div>

                  {/* Unified App UI Font Family */}
                  <div className="grid grid-cols-[105px_minmax(0,1fr)_120px] items-center gap-2 rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 overflow-hidden">
                    <span className="text-xs font-semibold text-slate-200 truncate">
                      UI Font Family
                    </span>
                    <select
                      value={generalPrefs.uiFontFamily}
                      onChange={(e) =>
                        updateGeneralPrefs((prev) => ({
                          ...prev,
                          uiFontFamily: e.target.value,
                        }))
                      }
                      title={
                        FONT_FAMILY_OPTIONS.find((f) => f.id === generalPrefs.uiFontFamily)
                          ?.label
                      }
                      className="w-full min-w-0 rounded bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                    >
                      {FONT_FAMILY_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <span
                      style={{
                        fontFamily: resolveFontFamilyCss(generalPrefs.uiFontFamily),
                        fontSize: `${UI_FONT_SIZE_OPTIONS.find((o) => o.id === generalPrefs.uiFontSize)
                          ?.previewPx ?? 13
                          }px`,
                      }}
                      className="min-w-0 text-slate-300 truncate text-right"
                      title="Live preview"
                    >
                      Aa 가나다 123
                    </span>
                  </div>

                  {/* Global 5-Step UI Font Size */}
                  <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-200">
                        Global UI Size
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {
                          UI_FONT_SIZE_OPTIONS.find((o) => o.id === generalPrefs.uiFontSize)
                            ?.label
                        }{" "}
                        (
                        {Math.round(
                          (UI_FONT_SIZE_OPTIONS.find(
                            (o) => o.id === generalPrefs.uiFontSize
                          )?.zoom ?? 1) * 100
                        )}
                        %)
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {UI_FONT_SIZE_OPTIONS.map((opt) => {
                        const active = generalPrefs.uiFontSize === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateGeneralPrefs((prev) => ({
                                ...prev,
                                uiFontSize: opt.id,
                              }))
                            }
                            className={`rounded-md px-2 py-1.5 text-xs font-medium border transition cursor-pointer ${active
                              ? "bg-indigo-600 border-indigo-400 text-white shadow-sm"
                              : "bg-slate-900/90 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white"
                              }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Expandable Fine-Tune per Area */}
                  {(() => {
                    const customCount = Object.keys(generalPrefs.areaFontSizes).length;
                    const setAreaSize = (
                      area: UiFontScaleArea,
                      level: UiFontSizeLevel | null
                    ) => {
                      updateGeneralPrefs((prev) => {
                        const nextAreas = { ...prev.areaFontSizes };
                        if (level === null) {
                          delete nextAreas[area];
                        } else {
                          nextAreas[area] = level;
                        }
                        return { ...prev, areaFontSizes: nextAreas };
                      });
                    };

                    return (
                      <div className="rounded-lg bg-slate-950/50 border border-slate-800/90 overflow-hidden">
                        <div className="flex items-center justify-between gap-2 px-3 py-2">
                          <button
                            type="button"
                            onClick={() => setShowAreaFontDetails((v) => !v)}
                            className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white transition cursor-pointer"
                          >
                            {showAreaFontDetails ? (
                              <ChevronDown className="w-3.5 h-3.5 text-indigo-400" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            <span>Fine-Tune by Area</span>
                            {customCount > 0 && (
                              <span className="ml-1 rounded-full bg-indigo-500/20 border border-indigo-500/40 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                                {customCount} custom
                              </span>
                            )}
                          </button>
                          {customCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateGeneralPrefs((prev) => ({
                                  ...prev,
                                  areaFontSizes: {},
                                }))
                              }
                              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-700/70 transition cursor-pointer"
                              title="Reset all areas to inherit the Global UI Size"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reset All</span>
                            </button>
                          )}
                        </div>

                        {showAreaFontDetails && (
                          <div className="border-t border-slate-800/80 px-3 py-2.5 space-y-2">
                            {UI_FONT_AREA_META.map((area) => {
                              const override = generalPrefs.areaFontSizes[area.id];
                              const isInherit = !override;
                              return (
                                <div
                                  key={area.id}
                                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-slate-900/70 border border-slate-800/80 px-2.5 py-2"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-slate-200 truncate">
                                      {area.label}
                                    </div>
                                    <div className="text-[10px] text-slate-400 truncate">
                                      {area.desc}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setAreaSize(area.id, null)}
                                      className={`rounded px-2 py-1 text-[11px] font-medium border transition cursor-pointer ${isInherit
                                        ? "bg-slate-700 border-slate-500 text-white"
                                        : "bg-slate-950/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                                        }`}
                                      title="Inherit the Global UI Size"
                                    >
                                      Default
                                    </button>
                                    {UI_FONT_SIZE_OPTIONS.map((opt) => {
                                      const active = override === opt.id;
                                      return (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          onClick={() => setAreaSize(area.id, opt.id)}
                                          className={`rounded px-1.5 py-1 text-[11px] font-medium border transition cursor-pointer ${active
                                            ? "bg-indigo-600 border-indigo-400 text-white"
                                            : "bg-slate-950/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                                            }`}
                                          title={opt.label}
                                        >
                                          {opt.shortLabel}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* 4. Default Email Body Font by Language (Korean / Japanese / Chinese / English & German) */}
                <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                      <Type className="w-4 h-4 text-emerald-400" />
                      <span>Default Email Font by Language (언어별 기본 메일 폰트)</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Automatically detects each email&apos;s script (Korean, Japanese,
                      Chinese, English/German/Latin) and applies your preferred default
                      font in the Mail Viewer.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {EMAIL_LANGUAGE_META.map((lang) => {
                      const selectedId = generalPrefs.emailLanguageFonts[lang.id];
                      const previewCss = resolveLanguageFontCss(lang.id, selectedId);
                      const selectedOptLabel =
                        lang.options.find((o) => o.id === selectedId)?.label || "";
                      return (
                        <div
                          key={lang.id}
                          className="grid grid-cols-[140px_minmax(0,1fr)_145px] items-center gap-2 rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 overflow-hidden"
                        >
                          <span className="min-w-0 text-xs font-semibold text-slate-200 truncate" title={lang.label}>
                            {lang.label}
                          </span>
                          <select
                            value={selectedId}
                            onChange={(e) =>
                              updateGeneralPrefs((prev) => ({
                                ...prev,
                                emailLanguageFonts: {
                                  ...prev.emailLanguageFonts,
                                  [lang.id]: e.target.value,
                                },
                              }))
                            }
                            title={selectedOptLabel}
                            className="w-full min-w-0 rounded bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                          >
                            {lang.options.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <span
                            style={{ fontFamily: `${previewCss}, sans-serif` }}
                            className="min-w-0 text-xs text-slate-300 truncate text-right"
                            title={lang.sample}
                          >
                            {lang.sample}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 5. Default Storage Folders (Mail & Database + Project Vault) */}
                <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                      <HardDrive className="w-4 h-4 text-sky-400" />
                      <span>Default Storage Folders</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Choose where MarhHub stores your local mail &amp; chat databases, attachment cache, and default project vault folder.
                    </p>
                  </div>
                  <StorageLocationPanel
                    mode="preferences"
                    onSaved={() => {
                      adapter.emitPreferencesUpdated().catch(() => { });
                    }}
                    onToast={showToast}
                  />
                </div>
              </div>
            </div>
          )}

          {section === "email" && (
            <>
              {/* Email Top Sub-Tabs: General / Appearance / Project Routing & Storage Settings */}
              <div className="shrink-0 px-5 pt-3 border-b border-slate-800 bg-slate-900/40 flex items-center gap-1 overflow-x-auto">
                {emailSubTabs.map((tab) => {
                  const active = emailSubTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setEmailSubTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap ${active
                        ? "border-indigo-500 text-white"
                        : "border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700"
                        }`}
                    >
                      <span className={active ? "text-indigo-400" : "text-slate-500"}>
                        {tab.icon}
                      </span>
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-5">
                {emailSubTab === "general" && (
                  <div className="max-w-2xl space-y-5">
                    <div>
                      <h3 className="text-sm font-bold text-slate-100">Email General Settings</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Configure folder counters, read status behavior, and background sync.
                      </p>
                    </div>

                    {/* Folder List Badge Count Setting */}
                    <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 space-y-3">
                      <div>
                        <div className="text-xs font-semibold text-slate-200">
                          Folder List Counter Display
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Choose which message count badge is shown next to each mail folder.
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {(
                          [
                            {
                              id: "total" as FolderBadgeMode,
                              title: "Total Messages",
                              sub: "Show all mails (e.g. 120)",
                            },
                            {
                              id: "unread" as FolderBadgeMode,
                              title: "Unread Messages",
                              sub: "Show unread only (e.g. 8)",
                            },
                            {
                              id: "unread_total" as FolderBadgeMode,
                              title: "Unread / Total",
                              sub: "Show both (e.g. 8 / 120)",
                            },
                          ] as const
                        ).map((opt) => {
                          const active = prefs.folderBadgeMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updatePrefs({ folderBadgeMode: opt.id })}
                              className={`rounded-lg p-3 text-left border transition cursor-pointer ${active
                                ? "bg-indigo-600/20 border-indigo-500 text-white"
                                : "bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700"
                                }`}
                            >
                              <div className="text-xs font-semibold">{opt.title}</div>
                              <div className="text-[10px] text-slate-400 mt-0.5">{opt.sub}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Read Behavior */}
                    <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 space-y-3">
                      <label className="flex items-start justify-between gap-3 cursor-pointer">
                        <div>
                          <div className="text-xs font-semibold text-slate-200">
                            Automatically mark message as Read when selected
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Marks an unread message as read as soon as you open it in the Email Viewer.
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={prefs.autoMarkReadOnSelect}
                          onChange={(e) =>
                            updatePrefs({ autoMarkReadOnSelect: e.target.checked })
                          }
                          className="mt-1 rounded border-slate-600 text-indigo-500 cursor-pointer"
                        />
                      </label>
                    </div>

                    {/* Auto-Sync Interval */}
                    <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold text-slate-200">
                          Background Auto-Sync Interval
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Periodically fetch new emails from connected accounts in the background.
                        </div>
                      </div>
                      <select
                        value={draftAutoSyncMin}
                        onChange={(e) => {
                          setDraftAutoSyncMin(Number(e.target.value));
                          setHasPrefChanges(true);
                        }}
                        className="rounded-md bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-slate-100 cursor-pointer"
                      >
                        <option value={0}>Off</option>
                        <option value={1}>Every 1 min</option>
                        <option value={3}>Every 3 min</option>
                        <option value={5}>Every 5 min</option>
                        <option value={10}>Every 10 min</option>
                      </select>
                    </div>

                    {/* Mail Tags Management */}
                    <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 space-y-3">
                      <div>
                        <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                          <Tag className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Mail Tags</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Add or remove quick tags available in the Mail List and Email Viewer right-click menus.
                        </div>
                      </div>

                      {/* Existing Tag Pills */}
                      <div className="flex flex-wrap gap-1.5">
                        {prefs.customTags.length === 0 ? (
                          <span className="text-[11px] text-slate-500">
                            No tags configured. Add one below.
                          </span>
                        ) : (
                          prefs.customTags.map((tag) => {
                            const style = TAG_COLOR_STYLES[tag.color] || TAG_COLOR_STYLES.indigo;
                            return (
                              <span
                                key={tag.name}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${style.pill}`}
                              >
                                <TagShapeGlyph
                                  shape={tag.shape || "circle"}
                                  className={`w-2.5 h-2.5 shrink-0 ${style.text}`}
                                />
                                <span>{tag.name}</span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTag(tag.name)}
                                  className="rounded-full p-0.5 hover:bg-black/25 transition cursor-pointer"
                                  title={`Remove tag "${tag.name}"`}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            );
                          })
                        )}
                      </div>

                      {/* Add New Tag Form (Name + Shape + 15 Colors) */}
                      <div className="space-y-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={newTagName}
                            onChange={(e) => setNewTagName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddTag();
                              }
                            }}
                            placeholder="New tag name (e.g. Client, Review)..."
                            className="flex-1 min-w-44 rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                          />
                          <div className="flex items-center gap-0.5 rounded-md bg-slate-950 border border-slate-800 p-0.5">
                            {TAG_SHAPE_OPTIONS.map((sh) => (
                              <button
                                key={sh.id}
                                type="button"
                                onClick={() => setNewTagShape(sh.id)}
                                title={`Shape: ${sh.label}`}
                                className={`p-1 rounded transition cursor-pointer ${newTagShape === sh.id
                                  ? `bg-slate-800 ${TAG_COLOR_STYLES[newTagColor].text} ring-1 ring-indigo-500/70`
                                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-900"
                                  }`}
                              >
                                <TagShapeGlyph shape={sh.id} className="w-3.5 h-3.5" />
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={handleAddTag}
                            disabled={!newTagName.trim()}
                            className="inline-flex items-center gap-1 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-2.5 py-1 text-xs font-semibold text-white transition cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 rounded-md bg-slate-950/80 border border-slate-800 px-2 py-1.5">
                          <span className="text-[10px] text-slate-500 mr-1">Color:</span>
                          {(Object.keys(TAG_COLOR_STYLES) as TagColorKey[]).map((cKey) => (
                            <button
                              key={cKey}
                              type="button"
                              onClick={() => setNewTagColor(cKey)}
                              title={TAG_COLOR_STYLES[cKey].label}
                              className={`w-4 h-4 rounded-full ${TAG_COLOR_STYLES[cKey].dot} transition cursor-pointer ${newTagColor === cKey
                                ? "ring-2 ring-white ring-offset-1 ring-offset-slate-950 scale-110"
                                : "opacity-65 hover:opacity-100"
                                }`}
                            />
                          ))}
                        </div>
                      </div>

                      {/* Deleted Tag Policy */}
                      <label className="flex items-start justify-between gap-3 pt-2 border-t border-slate-800/80 cursor-pointer">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-300">
                            Also remove deleted tags from existing emails
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            Off (Safe): existing emails keep historical tags as neutral gray badges. On: deleting a tag also strips it from all emails on Apply.
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={prefs.purgeDeletedTagsFromMessages}
                          onChange={(e) =>
                            updatePrefs({ purgeDeletedTagsFromMessages: e.target.checked })
                          }
                          className="mt-0.5 rounded border-slate-600 text-indigo-500 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {emailSubTab === "appearance" && (
                  <div className="max-w-2xl space-y-5">
                    <div>
                      <h3 className="text-sm font-bold text-slate-100">Email Appearance</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Customize default Email Viewer rendering mode, zoom level, and remote images.
                      </p>
                    </div>

                    <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold text-slate-200">
                          Default Email Viewer Mode
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Choose whether HTML emails open in HTML or plain Text mode by default.
                        </div>
                      </div>
                      <div className="inline-flex rounded-md bg-slate-950 border border-slate-800 p-0.5">
                        <button
                          type="button"
                          onClick={() => updatePrefs({ defaultViewerMode: "html" })}
                          className={`rounded px-3 py-1 text-xs font-semibold transition cursor-pointer ${prefs.defaultViewerMode === "html"
                            ? "bg-indigo-600 text-white"
                            : "text-slate-400 hover:text-slate-200"
                            }`}
                        >
                          HTML
                        </button>
                        <button
                          type="button"
                          onClick={() => updatePrefs({ defaultViewerMode: "text" })}
                          className={`rounded px-3 py-1 text-xs font-semibold transition cursor-pointer ${prefs.defaultViewerMode === "text"
                            ? "bg-indigo-600 text-white"
                            : "text-slate-400 hover:text-slate-200"
                            }`}
                        >
                          Text
                        </button>
                      </div>
                    </div>

                    <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold text-slate-200">
                          Default Composer Mode
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Choose whether new emails open in HTML (WYSIWYG) or Plain Text editor by default.
                        </div>
                      </div>
                      <div className="inline-flex rounded-md bg-slate-950 border border-slate-800 p-0.5">
                        <button
                          type="button"
                          onClick={() => updatePrefs({ defaultComposerMode: "html" })}
                          className={`rounded px-3 py-1 text-xs font-semibold transition cursor-pointer ${prefs.defaultComposerMode === "html"
                            ? "bg-indigo-600 text-white"
                            : "text-slate-400 hover:text-slate-200"
                            }`}
                        >
                          HTML
                        </button>
                        <button
                          type="button"
                          onClick={() => updatePrefs({ defaultComposerMode: "text" })}
                          className={`rounded px-3 py-1 text-xs font-semibold transition cursor-pointer ${prefs.defaultComposerMode === "text"
                            ? "bg-indigo-600 text-white"
                            : "text-slate-400 hover:text-slate-200"
                            }`}
                        >
                          Plain Text
                        </button>
                      </div>
                    </div>

                    <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold text-slate-200">
                          Default Viewer Zoom
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Can also be adjusted anytime with Ctrl + Mouse Wheel in the Viewer.
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={50}
                          max={200}
                          step={10}
                          value={prefs.defaultViewerZoom}
                          onChange={(e) =>
                            updatePrefs({ defaultViewerZoom: Number(e.target.value) })
                          }
                          className="w-32 accent-indigo-500 cursor-pointer"
                        />
                        <span className="font-mono text-xs text-slate-200 w-10 text-right">
                          {prefs.defaultViewerZoom}%
                        </span>
                      </div>
                    </div>

                    <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4">
                      <label className="flex items-start justify-between gap-3 cursor-pointer">
                        <div>
                          <div className="text-xs font-semibold text-slate-200">
                            Load remote images via local cookie-free proxy by default
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            External images are fetched without cookies or referrer through MarhHub&apos;s Rust proxy.
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={prefs.defaultRemoteImages}
                          onChange={(e) =>
                            updatePrefs({ defaultRemoteImages: e.target.checked })
                          }
                          className="mt-1 rounded border-slate-600 text-indigo-500 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {emailSubTab === "account" && (
                  <div className="max-w-2xl space-y-4">
                    <div>
                      <h3 className="text-sm font-bold text-slate-100">
                        Email Account Settings
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Connect Gmail, Naver, Yandex, Daum, Custom POP3/IMAP, Outlook, or Teams.
                      </p>
                    </div>
                    <AccountSettingsPanel
                      onDirtyChange={setHasAccountChanges}
                      registerSaveHandler={(fn) => {
                        saveAccountRef.current = fn;
                      }}
                      onAccountsChanged={() => {
                        adapter.emitPreferencesUpdated().catch(() => { });
                      }}
                    />
                  </div>
                )}

                {emailSubTab === "storage" && (
                  <div className="max-w-2xl space-y-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-100">
                          Mail Storage &amp; Attachment Cache
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Monitor local database and attachment cache usage, reclaim disk space from deleted emails, or prune old cached attachments.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={storageLoading || storageBusy !== null}
                        onClick={() => void loadStorageStats()}
                        className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 disabled:opacity-50 transition cursor-pointer shrink-0"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${storageLoading ? "animate-spin" : ""}`}
                        />
                        <span>Refresh</span>
                      </button>
                    </div>

                    {storageNotice && (
                      <div className="rounded-lg bg-emerald-950/40 border border-emerald-500/40 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{storageNotice}</span>
                      </div>
                    )}

                    {/* Storage Metrics Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3.5 space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                          <HardDrive className="w-3.5 h-3.5 text-sky-400" />
                          <span>Attachment Cache</span>
                        </div>
                        <div className="text-lg font-bold text-white">
                          {storageStats
                            ? formatStorageBytes(storageStats.cacheTotalBytes)
                            : "—"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {storageStats
                            ? `${storageStats.cacheFileCount.toLocaleString()} cached file(s)`
                            : "Loading..."}
                        </div>
                      </div>

                      <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3.5 space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                          <Database className="w-3.5 h-3.5 text-indigo-400" />
                          <span>SQLite Mail DB</span>
                        </div>
                        <div className="text-lg font-bold text-white">
                          {storageStats
                            ? formatStorageBytes(storageStats.dbSizeBytes)
                            : "—"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {storageStats
                            ? `${storageStats.activeMessageCount.toLocaleString()} active · ${storageStats.trashMessageCount.toLocaleString()} in Trash`
                            : "Loading..."}
                        </div>
                      </div>

                      <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3.5 space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                          <Trash2 className="w-3.5 h-3.5 text-amber-400" />
                          <span>Reclaimable Orphan Cache</span>
                        </div>
                        <div className="text-lg font-bold text-amber-300">
                          {storageStats
                            ? formatStorageBytes(storageStats.orphanedCacheBytes)
                            : "—"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {storageStats
                            ? `${storageStats.orphanedCacheFileCount.toLocaleString()} orphan file(s) · ${storageStats.softDeletedMessageCount.toLocaleString()} deleted row(s)`
                            : "Loading..."}
                        </div>
                      </div>
                    </div>

                    {/* Cache Folder Path */}
                    {storageStats?.cacheDirPath && (
                      <div className="rounded-lg bg-slate-900/60 border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Mail Cache Directory
                          </div>
                          <div className="text-xs font-mono text-slate-300 truncate mt-0.5">
                            {storageStats.cacheDirPath}
                          </div>
                        </div>
                        {isDesktop && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const msg = await adapter.revealInMhzipyOrExplorer(
                                  storageStats.cacheDirPath
                                );
                                showToast(msg);
                              } catch (err) {
                                showToast(
                                  `Cannot open folder: ${err instanceof Error ? err.message : String(err)}`
                                );
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 transition cursor-pointer shrink-0"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                            <span>Open Folder</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Action 1: Clean Deleted / Orphaned Cache + Compact DB */}
                    <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 space-y-3">
                      <div>
                        <div className="text-xs font-semibold text-slate-100">
                          Clean Deleted &amp; Orphaned Cache + Compact Database
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                          Removes unreferenced files in <code className="text-slate-300">mail_cache</code> left behind by deleted emails, permanently purges soft-deleted email records, and runs SQLite <code className="text-slate-300">VACUUM</code> to shrink the database file on disk.
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-3 pt-1">
                        <span className="text-[11px] text-slate-500">
                          Automatic cleanup also runs whenever you use <strong>Delete Forever</strong> or <strong>Empty Trash</strong>.
                        </span>
                        <button
                          type="button"
                          disabled={storageBusy !== null}
                          onClick={() => void handleRunStorageCleanup()}
                          className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer shrink-0"
                        >
                          {storageBusy === "cleanup" ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Cleaning...</span>
                            </>
                          ) : (
                            <>
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Clean &amp; Compact Now</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Action 2: Prune Old Attachment Cache */}
                    <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 space-y-3">
                      <div>
                        <div className="text-xs font-semibold text-slate-100">
                          Prune Old Attachment Cache
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                          Deletes cached attachment files from emails older than the selected period while keeping the email messages intact. Files already archived to project folders via <strong>Save to Project</strong> (MHZipy) are never touched.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-2 text-xs text-slate-300">
                          <span className="text-slate-400">Delete cached attachments older than:</span>
                          <select
                            value={pruneDays}
                            onChange={(e) => setPruneDays(Number(e.target.value))}
                            className="rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                          >
                            <option value={30}>30 days</option>
                            <option value={90}>90 days</option>
                            <option value={180}>180 days</option>
                            <option value={365}>365 days</option>
                          </select>
                        </div>

                        <button
                          type="button"
                          disabled={storageBusy !== null}
                          onClick={() => void handlePruneOldCache()}
                          className="inline-flex items-center gap-1.5 rounded-md bg-amber-600/90 hover:bg-amber-500 disabled:opacity-50 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer shrink-0"
                        >
                          {storageBusy === "prune" ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Pruning...</span>
                            </>
                          ) : (
                            <>
                              <HardDrive className="w-3.5 h-3.5" />
                              <span>Prune Old Cache</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {section === "people" && (
            <div className="flex-1 min-h-0 overflow-y-auto p-6">
              <div className="max-w-2xl space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-100">
                    People Preferences
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Configure both top-level Folders (with editable Personal Mail &amp; subfolders) and My Folders hierarchy for the People workspace.
                  </p>
                </div>

                {/* 1. Top FOLDERS Section Manager (All Contacts & Favorites locked, Personal Mail + custom hierarchy editable) */}
                <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                        <Users className="w-4 h-4 text-sky-400" />
                        <span>Folders (Default &amp; Custom Hierarchy)</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        <strong>All Contacts</strong> and <strong>Favorites</strong> are fixed defaults. <strong>Personal Mail</strong> and any additional folders can be renamed, nested into hierarchies, or deleted.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetTopFolders}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-300 transition cursor-pointer shrink-0"
                      title="Restore default Personal Mail folder"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Default</span>
                    </button>
                  </div>

                  {/* Add Folder to FOLDERS */}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newTopFolderName}
                      onChange={(e) => setNewTopFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddTopFolder();
                        }
                      }}
                      placeholder="New folder in Folders (e.g. Family, Friends, VIP)..."
                      className="flex-1 min-w-45 rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                    <select
                      value={newTopFolderParentId}
                      onChange={(e) => setNewTopFolderParentId(e.target.value)}
                      className="rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                      title="Parent folder in Folders"
                    >
                      <option value="">Top Level</option>
                      {buildTopFolderDepthList(peopleTopFolders).map(({ folder, depth }) => (
                        <option key={folder.id} value={folder.id}>
                          {"\u00A0\u00A0".repeat(depth)}Under: {folder.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!newTopFolderName.trim()}
                      onClick={handleAddTopFolder}
                      className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer shrink-0"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>Add Folder</span>
                    </button>
                  </div>

                  {/* Fixed Defaults + Editable Hierarchy List */}
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 divide-y divide-slate-800/80 max-h-64 overflow-y-auto">
                    <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs text-slate-300 bg-slate-900/40">
                      <div className="flex items-center gap-2">
                        <Users className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <span className="font-medium text-slate-200">All Contacts</span>
                      </div>
                      <span className="rounded bg-slate-800 border border-slate-700 px-1.5 py-0.2 text-[10px] text-slate-400">
                        System Default
                      </span>
                    </div>
                    <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs text-slate-300 bg-slate-900/40">
                      <div className="flex items-center gap-2">
                        <Users className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="font-medium text-slate-200">Favorites</span>
                      </div>
                      <span className="rounded bg-slate-800 border border-slate-700 px-1.5 py-0.2 text-[10px] text-slate-400">
                        System Default
                      </span>
                    </div>

                    {buildTopFolderDepthList(peopleTopFolders).map(({ folder, depth, parentName }) => {
                      const isEditing = editingTopFolderId === folder.id;
                      const forbiddenParents = getTopFolderDescendantIds(peopleTopFolders, folder.id);
                      return (
                        <div
                          key={folder.id}
                          style={{ paddingLeft: `${12 + depth * 18}px` }}
                          className="pr-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-900/60 transition"
                        >
                          {isEditing ? (
                            <div className="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
                              <input
                                autoFocus
                                type="text"
                                value={editingTopFolderName}
                                onChange={(e) => setEditingTopFolderName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleSaveTopFolderEdit(folder);
                                  } else if (e.key === "Escape") {
                                    setEditingTopFolderId(null);
                                  }
                                }}
                                className="flex-1 min-w-35 rounded bg-slate-950 border border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                              />
                              <select
                                value={editingTopFolderParentId}
                                onChange={(e) => setEditingTopFolderParentId(e.target.value)}
                                className="rounded bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
                              >
                                <option value="">Top Level</option>
                                {peopleTopFolders
                                  .filter((cand) => !forbiddenParents.has(cand.id))
                                  .map((cand) => (
                                    <option key={cand.id} value={cand.id}>
                                      Under: {cand.name}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleSaveTopFolderEdit(folder)}
                                className="rounded bg-indigo-600 hover:bg-indigo-500 px-2 py-1 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingTopFolderId(null)}
                                className="rounded bg-slate-800 hover:bg-slate-700 px-2 py-1 text-[11px] text-slate-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-2 min-w-0">
                                <Folder
                                  className={`w-3.5 h-3.5 shrink-0 ${folder.isPersonalDefault ? "text-sky-400" : "text-emerald-400"
                                    }`}
                                />
                                <span className="font-medium text-slate-100 truncate">
                                  {folder.name}
                                </span>
                                {folder.isPersonalDefault && (
                                  <span className="rounded bg-sky-500/15 border border-sky-500/35 px-1.5 py-0.2 text-[10px] text-sky-300 shrink-0">
                                    Default · Editable
                                  </span>
                                )}
                                {parentName && (
                                  <span className="text-[10px] text-slate-500 truncate">
                                    (in {parentName})
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingTopFolderId(folder.id);
                                    setEditingTopFolderName(folder.name);
                                    setEditingTopFolderParentId(folder.parentId || "");
                                  }}
                                  title="Rename or move folder"
                                  className="rounded p-1 text-slate-400 hover:text-indigo-300 hover:bg-slate-800 transition cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTopFolder(folder)}
                                  title="Delete folder"
                                  className="rounded p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-950/50 transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 2. People Folders (My Folders) CRUD Manager */}
                <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                        <Folder className="w-4 h-4 text-indigo-400" />
                        <span>People Folders (My Folders)</span>
                        <span className="rounded-full bg-slate-800 px-1.5 py-0.2 text-[10px] font-semibold text-indigo-300">
                          {peopleFolders.length}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Add, rename, or delete custom folders shown in the People sidebar. Deleting a folder keeps its contacts safely in All Contacts.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={peopleFoldersLoading || peopleFolderBusy}
                      onClick={() => void loadPeopleFolders()}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-200 disabled:opacity-50 transition cursor-pointer shrink-0"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${peopleFoldersLoading ? "animate-spin" : ""}`}
                      />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {/* Add New Folder Bar */}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newPeopleFolderName}
                      onChange={(e) => setNewPeopleFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleAddPeopleFolder();
                        }
                      }}
                      placeholder="New folder name (e.g. Clients, Vendors, VIP)..."
                      className="flex-1 min-w-45 rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                    <select
                      value={newPeopleFolderParentId}
                      onChange={(e) => setNewPeopleFolderParentId(e.target.value)}
                      className="rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                      title="Parent folder"
                    >
                      <option value="">Top Level</option>
                      {peopleFolders.map((f) => (
                        <option key={f.id} value={f.id}>
                          Under: {f.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={peopleFolderBusy || !newPeopleFolderName.trim()}
                      onClick={() => void handleAddPeopleFolder()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer shrink-0"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>Add Folder</span>
                    </button>
                  </div>

                  {/* Existing Folders List */}
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 divide-y divide-slate-800/80 max-h-64 overflow-y-auto">
                    {peopleFoldersLoading && peopleFolders.length === 0 ? (
                      <div className="p-4 flex items-center gap-2 text-xs text-slate-400">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                        <span>Loading folders...</span>
                      </div>
                    ) : peopleFolders.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">
                        No custom People folders yet. Create one above to organize your contacts.
                      </div>
                    ) : (
                      peopleFolders.map((folder) => {
                        const isEditing = editingPeopleFolderId === folder.id;
                        const parentFolder = folder.parentId
                          ? peopleFolders.find((p) => p.id === folder.parentId)
                          : null;
                        return (
                          <div
                            key={folder.id}
                            className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-900/60 transition"
                          >
                            {isEditing ? (
                              <div className="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
                                <input
                                  autoFocus
                                  type="text"
                                  value={editingPeopleFolderName}
                                  onChange={(e) => setEditingPeopleFolderName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      void handleRenamePeopleFolder(folder);
                                    } else if (e.key === "Escape") {
                                      setEditingPeopleFolderId(null);
                                    }
                                  }}
                                  className="flex-1 min-w-35 rounded bg-slate-950 border border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                                />
                                <select
                                  value={editingPeopleFolderParentId}
                                  onChange={(e) => setEditingPeopleFolderParentId(e.target.value)}
                                  className="rounded bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
                                >
                                  <option value="">Top Level</option>
                                  {peopleFolders
                                    .filter((cand) => cand.id !== folder.id)
                                    .map((cand) => (
                                      <option key={cand.id} value={cand.id}>
                                        Under: {cand.name}
                                      </option>
                                    ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={peopleFolderBusy}
                                  onClick={() => void handleRenamePeopleFolder(folder)}
                                  className="rounded bg-indigo-600 hover:bg-indigo-500 px-2 py-1 text-[11px] font-semibold text-white cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPeopleFolderId(null)}
                                  className="rounded bg-slate-800 hover:bg-slate-700 px-2 py-1 text-[11px] text-slate-300 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="flex items-center gap-2 min-w-0">
                                  <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <span className="font-medium text-slate-100 truncate">
                                    {folder.name}
                                  </span>
                                  {parentFolder && (
                                    <span className="text-[10px] text-slate-500 truncate">
                                      (in {parentFolder.name})
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={peopleFolderBusy}
                                    onClick={() => {
                                      setEditingPeopleFolderId(folder.id);
                                      setEditingPeopleFolderName(folder.name);
                                      setEditingPeopleFolderParentId(folder.parentId || "");
                                    }}
                                    title="Rename or move folder"
                                    className="rounded p-1 text-slate-400 hover:text-indigo-300 hover:bg-slate-800 transition cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={peopleFolderBusy}
                                    onClick={() => void handleDeletePeopleFolder(folder)}
                                    title="Delete folder (keeps contacts in All Contacts)"
                                    className="rounded p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-950/50 transition cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === "chat" && (
            <div className="flex-1 min-h-0 overflow-y-auto p-6">
              <div className="max-w-2xl space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-100">Chat Preferences</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Zero-Server Email Chat (dedicated chat.db, IMAP IDLE real-time push &amp; MarhHub-Chats folder isolation).
                  </p>
                </div>
                <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-5 text-xs text-slate-400 space-y-2.5">
                  <div className="text-slate-200 font-semibold">
                    Email Chat &amp; Retention Settings
                  </div>
                  <p>
                    Chat messages use your configured email accounts under{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setSection("email");
                        setEmailSubTab("account");
                      }}
                      className="text-indigo-300 hover:text-indigo-200 underline font-medium cursor-pointer"
                    >
                      Email &gt; Account (Alt+A)
                    </button>
                    . IMAP accounts automatically isolate chat traffic into the{" "}
                    <code className="text-emerald-300">MarhHub-Chats</code> folder and
                    listen via real-time <code className="text-emerald-300">IMAP IDLE</code>.
                  </p>
                  <p>
                    Retention cleanup (30/90/180 days), Conversation Range Pinning, and
                    Chat Export (.md / .html / .json) are directly accessible from the
                    Chat header toolbar.
                  </p>
                </div>
              </div>
            </div>
          )}

          {section === "file" && (
            <div className="flex-1 min-h-0 overflow-y-auto p-6">
              <div className="max-w-2xl space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-100">
                    Project Routing &amp; Storage Settings
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Configure target MHZipy folders, attachment storage, ZIP auto-extraction, and linked MarhNote projects for each workspace.
                  </p>
                </div>
                <ProjectRoutingSettingsPanel
                  hideInlineSaveButton
                  onDirtyChange={setHasRoutingChanges}
                  registerSaveHandler={(fn) => {
                    saveRoutingRef.current = fn;
                  }}
                  onSaved={() => {
                    showToast("Saved Project Routing & Storage Settings.");
                  }}
                />
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
