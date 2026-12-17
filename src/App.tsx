import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Fingerprint,
  Folder,
  GripVertical,
  Info,
  Mail,
  MessageSquare,
  Minus,
  Paperclip,
  Redo2,
  RefreshCw,
  Settings,
  ShieldCheck,
  Square,
  StickyNote,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { useHubStore } from "./core/useHubStore";
import { getPlatformAdapter } from "./adapters";
import { InboxIntakeView } from "./ui/InboxIntakeView";
import { ChatHubView } from "./ui/ChatHubView";
import { MemoHubView } from "./ui/MemoHubView";
import { PeopleContactsView } from "./ui/PeopleContactsView";
import { ProvenanceExplorerView } from "./ui/ProvenanceExplorerView";
import { AccountSettingsModal } from "./ui/AccountSettingsModal";
import { ProjectSettingsModal } from "./ui/ProjectSettingsModal";
import {
  PreferencesWindow,
  type EmailPrefSubTab,
  type PrefSection,
} from "./ui/PreferencesWindow";
import { MailComposeModal, type ComposeMode } from "./ui/MailComposeModal";
import { StandaloneEmailViewerWindow } from "./ui/StandaloneEmailViewerWindow";
import type { LocalAttachmentInfo, StorageLocationConfig, UnifiedMessage } from "./core/models";
import { FirstRunStorageSetupModal } from "./ui/StorageLocationPanel";
import {
  AboutDialog,
  LicenseDialog,
  OpenSourceDialog,
  UpdateNoticeModals,
} from "./ui/BrandMenuDialogs";
import {
  checkForUpdates,
  type UpdateAlertPayload,
  type UpdateConfirmPayload,
} from "./core/updater";
import { CopyableErrorBox } from "./ui/CopyableErrorBox";
import { StandaloneMailRulesWindow } from "./ui/StandaloneMailRulesWindow";
import { StandaloneSyncLogWindow } from "./ui/StandaloneSyncLogWindow";
import { StandaloneThreadFlowWindow } from "./ui/StandaloneThreadFlowWindow";
import { StandaloneTriageLabWindow } from "./ui/StandaloneTriageLabWindow";
import { ProviderBadge } from "./ui/ProviderBadge";
import {
  APP_MENU_META,
  applyThemeToDocument,
  applyUiFontFamilyToDocument,
  getAreaFontStyle,
  loadAppGeneralPreferences,
  saveAppGeneralPreferences,
  type AppGeneralPreferences,
  type AppMenuId,
} from "./core/generalPreferences";

export const App: React.FC = () => {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const isComposeWindow = urlParams.get("window") === "compose";
  const isWarmCompose = isComposeWindow && urlParams.get("warm") === "1";
  const isViewerWindow = urlParams.get("window") === "viewer";
  const isPreferencesWindow = urlParams.get("window") === "preferences";
  const isTriageLabWindow = urlParams.get("window") === "triage-lab";
  const triageLabInitialFolder = urlParams.get("folder") || "inbox";
  const triageLabInitialLabel = urlParams.get("label") || "Inbox";
  const isMailRulesWindow = urlParams.get("window") === "mail-rules";
  const mailRulesInitialFolder = urlParams.get("folder") || "inbox";
  const mailRulesInitialSeedMsgId = urlParams.get("seedMsgId");
  const isThreadFlowWindow = urlParams.get("window") === "thread-flow";
  const threadFlowInitialMsgId = urlParams.get("msgId");
  const isSyncLogWindow = urlParams.get("window") === "sync-log";
  const isMainWindow =
    !isComposeWindow &&
    !isViewerWindow &&
    !isPreferencesWindow &&
    !isTriageLabWindow &&
    !isMailRulesWindow &&
    !isThreadFlowWindow &&
    !isSyncLogWindow;
  const composeMsgId = urlParams.get("msgId");
  const prefInitialSection = (urlParams.get("section") as PrefSection) || "general";
  const prefInitialSubTab = (urlParams.get("subtab") as EmailPrefSubTab) || "general";
  const [generalPrefs, setGeneralPrefs] = useState<AppGeneralPreferences>(() => {
    const loaded = loadAppGeneralPreferences();
    applyThemeToDocument(loaded.themeMode);
    applyUiFontFamilyToDocument(loaded.uiFontFamily);
    return loaded;
  });

  const [activeComposeMode, setActiveComposeMode] = useState<ComposeMode>(
    () => (urlParams.get("mode") as ComposeMode) || "new"
  );
  const [activeComposeInitialTo, setActiveComposeInitialTo] = useState<string>(
    () => urlParams.get("to") || ""
  );
  const [activeComposeInitialAttachments, setActiveComposeInitialAttachments] = useState<
    LocalAttachmentInfo[]
  >([]);
  const [activeComposeInitialSubject, setActiveComposeInitialSubject] = useState<string>("");
  const [activeComposeInitialBody, setActiveComposeInitialBody] = useState<string>("");
  const [pendingRegisterProjectFolder, setPendingRegisterProjectFolder] = useState<{
    folderPath: string;
    suggestedName?: string | null;
  } | null>(null);
  const [composeSessionKey, setComposeSessionKey] = useState(0);
  const [composeOpenActive, setComposeOpenActive] = useState(!isWarmCompose);
  const [standaloneOriginalMsg, setStandaloneOriginalMsg] = useState<UnifiedMessage | null>(null);
  const [standaloneReady, setStandaloneReady] = useState(!isComposeWindow && !isViewerWindow);
  const [firstRunStorageConfig, setFirstRunStorageConfig] =
    useState<StorageLocationConfig | null>(null);
  const [firstRunModalOpen, setFirstRunModalOpen] = useState(false);

  const {
    initialized,
    initialize,
    setFolderFilter,
    activeTab,
    commChannel,
    setActiveTab,
    setCommChannel,
    setAccountModalOpen,
    setProjectModalOpen,
    syncAllAccounts,
    stopSync,
    autoSyncIntervalMin,
    setAutoSyncIntervalMin,
    disabledSyncAccountIds,
    toggleSyncAccountEnabled,
    syncProgress,
    folderFilter,
    folderCounts,
    mailFolders,
    messages,
    selectedMessageId,
    checkedMessageCount,
    intakeRecords,
    accounts,
    busy,
    undoStack,
    redoStack,
    undoBusy,
    performUndo,
    performRedo,
    toastMessage,
    lastError,
    lastSyncSummary,
    isAccountModalOpen,
    clearError,
  } = useHubStore();

  const activeFolderPath = useMemo(() => {
    const byId = new Map(mailFolders.map((f) => [f.id, f]));
    const cur = byId.get(folderFilter);
    if (!cur) return "Inbox";
    if (cur.isSystem) return cur.name;
    const parts = [cur.name];
    let pId = cur.parentId || null;
    let guard = 0;
    while (pId && guard < 12) {
      const p = byId.get(pId);
      if (!p) break;
      parts.unshift(p.name);
      pId = p.parentId || null;
      guard++;
    }
    return parts.join(" / ");
  }, [mailFolders, folderFilter]);

  const messageMap = useMemo(() => {
    const map = new Map<string, UnifiedMessage>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const activeSelectedMessage = useMemo(
    () => (selectedMessageId ? messageMap.get(selectedMessageId) : null) || messages[0] || null,
    [messageMap, messages, selectedMessageId]
  );

  const adapter = getPlatformAdapter();
  const isDesktop = adapter.env === "tauri-windows";

  // Listen for MHZipy "Register as MarhHub Project Folder" requests
  useEffect(() => {
    if (!isMainWindow) return;
    let unlisten: (() => void) | null = null;
    adapter
      .onRegisterProjectFolderEvent((payload) => {
        setPendingRegisterProjectFolder(payload);
        setProjectModalOpen(true);
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, [isMainWindow, adapter, setProjectModalOpen]);

  // Check first-run storage folder setup in Main Window (desktop)

  useEffect(() => {
    if (!isMainWindow || !initialized) return;
    let cancelled = false;
    adapter
      .getStorageLocationConfig()
      .then((cfg) => {
        if (!cancelled && !cfg.setupCompleted) {
          setFirstRunStorageConfig(cfg);
          setFirstRunModalOpen(true);
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      cancelled = true;
    };
  }, [isMainWindow, initialized, adapter]);
  const [isMaximized, setIsMaximized] = useState(false);

  // Brand Menu & Dialogs (matching MHZipy structure)
  const [brandMenuOpen, setBrandMenuOpen] = useState(false);
  const [syncMenuOpen, setSyncMenuOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [openSourceOpen, setOpenSourceOpen] = useState(false);
  const [licenseOpen, setLicenseOpen] = useState(false);
  const [startupUpdateAlert, setStartupUpdateAlert] =
    useState<UpdateAlertPayload | null>(null);
  const [startupUpdateConfirm, setStartupUpdateConfirm] =
    useState<UpdateConfirmPayload | null>(null);
  const startupUpdateCheckedRef = useRef(false);
  const brandMenuRef = useRef<HTMLDivElement>(null);
  const syncMenuRef = useRef<HTMLDivElement>(null);
  const brandDragStartRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const headerDragStartRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);

  // Startup auto-update check (modeled after MHZipy, delayed so initial UI is never blocked)
  useEffect(() => {
    if (!isMainWindow || !isDesktop || startupUpdateCheckedRef.current) return;
    startupUpdateCheckedRef.current = true;
    const latestPrefs = loadAppGeneralPreferences();
    if (latestPrefs.disableUpdateCheck) return;
    const timer = window.setTimeout(() => {
      void checkForUpdates(
        false,
        (title, message) => setStartupUpdateAlert({ title, message }),
        (payload) => setStartupUpdateConfirm(payload)
      );
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [isMainWindow, isDesktop]);

  useEffect(() => {
    if (isComposeWindow || isViewerWindow) {
      let active = true;
      const fastInit = async () => {
        try {
          const [accs, msg, pendingPayload] = await Promise.all([
            adapter.listAccounts(),
            composeMsgId ? adapter.getMessageById(composeMsgId) : Promise.resolve(null),
            isComposeWindow ? adapter.takePendingComposePayload() : Promise.resolve(null),
          ]);
          if (!active) return;
          useHubStore.setState({ accounts: accs, initialized: true });
          setStandaloneOriginalMsg(msg);
          if (pendingPayload) {
            setActiveComposeInitialAttachments(pendingPayload.attachments || []);
            setActiveComposeInitialSubject(pendingPayload.subject || "");
            setActiveComposeInitialBody(pendingPayload.body || "");
          }
          setStandaloneReady(true);
        } catch {
          if (active) {
            useHubStore.setState({ initialized: true });
            setStandaloneReady(true);
          }
        }
      };
      fastInit();
      return () => {
        active = false;
      };
    }

    if (isTriageLabWindow || isMailRulesWindow) {
      useHubStore.setState({ initialized: true });
      return;
    }

    if (isPreferencesWindow) {
      let active = true;
      const fastPrefInit = async () => {
        try {
          const [spaces, accs] = await Promise.all([
            adapter.listProjectSpaces(),
            adapter.listAccounts(),
          ]);
          if (!active) return;
          useHubStore.setState({
            projectSpaces: spaces,
            selectedProjectSpaceId: spaces[0]?.id || "",
            accounts: accs,
            initialized: true,
          });
        } catch {
          if (active) {
            useHubStore.setState({ initialized: true });
          }
        }
      };
      fastPrefInit();
      return () => {
        active = false;
      };
    }

    initialize();
  }, [isComposeWindow, isViewerWindow, isPreferencesWindow, composeMsgId, adapter, initialize]);

  // Pre-warmed reusable Compose window event listeners (<20ms instant open)
  useEffect(() => {
    if (!isComposeWindow) return;
    let unlistenOpen: (() => void) | null = null;
    let unlistenReset: (() => void) | null = null;

    adapter
      .onComposeOpenEvent(
        async ({ mode, messageId, toEmails, attachments, initialSubject, initialBody }) => {
          const nextMode = (mode as ComposeMode) || "new";
          setActiveComposeMode(nextMode);
          setActiveComposeInitialTo(toEmails || "");
          setActiveComposeInitialAttachments(attachments || []);
          setActiveComposeInitialSubject(initialSubject || "");
          setActiveComposeInitialBody(initialBody || "");
          try {
            const [accs, msg] = await Promise.all([
              adapter.listAccounts(),
              messageId ? adapter.getMessageById(messageId) : Promise.resolve(null),
            ]);
            useHubStore.setState({ accounts: accs, initialized: true });
            setStandaloneOriginalMsg(msg);
          } catch {
            setStandaloneOriginalMsg(null);
          }
          setComposeSessionKey((k) => k + 1);
          setComposeOpenActive(true);
          setStandaloneReady(true);
        }
      )
      .then((fn) => {
        unlistenOpen = fn;
      })
      .catch(() => {});

    adapter
      .onComposeResetEvent(() => {
        setComposeOpenActive(false);
        setStandaloneOriginalMsg(null);
        setActiveComposeInitialTo("");
      })
      .then((fn) => {
        unlistenReset = fn;
      })
      .catch(() => {});

    return () => {
      unlistenOpen?.();
      unlistenReset?.();
    };
  }, [isComposeWindow, adapter]);

  // In main window, refresh folder counts, folders & list whenever a standalone compose window saves a draft or sends a mail (debounced so batch operations coalesce into 1 refresh)
  useEffect(() => {
    if (isComposeWindow || isViewerWindow || isPreferencesWindow || isTriageLabWindow || isMailRulesWindow) return;
    let unlisten: (() => void) | null = null;
    let debounceTimer: number | null = null;
    adapter
      .onMailSentEvent(() => {
        if (debounceTimer !== null) {
          window.clearTimeout(debounceTimer);
        }
        debounceTimer = window.setTimeout(async () => {
          debounceTimer = null;
          try {
            const state = useHubStore.getState();
            const [refreshedMessages, refreshedCounts, refreshedFolders] =
              await Promise.all([
                adapter.listMessages(
                  state.folderFilter,
                  state.providerFilter,
                  state.searchQuery
                ),
                adapter.getFolderCounts(),
                adapter.listMailFolders(),
              ]);
            useHubStore.setState({
              messages: refreshedMessages,
              folderCounts: refreshedCounts,
              mailFolders: refreshedFolders,
            });
          } catch {
            setFolderFilter(useHubStore.getState().folderFilter);
          }
        }, 120);
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => { });
    return () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      unlisten?.();
    };
  }, [isComposeWindow, isViewerWindow, isPreferencesWindow, adapter, setFolderFilter]);

  // In main window, sync preferences, accounts & project spaces whenever standalone Preferences window saves
  useEffect(() => {
    if (isComposeWindow || isViewerWindow || isPreferencesWindow || isTriageLabWindow || isMailRulesWindow) return;
    let unlisten: (() => void) | null = null;
    adapter
      .onPreferencesUpdatedEvent(async () => {
        // Refresh accounts immediately & independently so Sync Mail header and badges never lag
        adapter
          .listAccounts()
          .then((refreshedAccounts) => {
            useHubStore.setState({ accounts: refreshedAccounts });
            window.dispatchEvent(new CustomEvent("marhhub:prefs-updated"));
          })
          .catch(() => {});

        try {
          const state = useHubStore.getState();
          const [spaces, refreshedMessages, refreshedCounts] = await Promise.all([
            adapter.listProjectSpaces(),
            adapter.listMessages(state.folderFilter, state.providerFilter, state.searchQuery),
            adapter.getFolderCounts(),
          ]);
          const savedMin = Number(localStorage.getItem("marhhub_auto_sync_min") || "0");
          useHubStore.setState({
            projectSpaces: spaces,
            messages: refreshedMessages,
            folderCounts: refreshedCounts,
            autoSyncIntervalMin: [0, 1, 3, 5, 10].includes(savedMin) ? savedMin : 0,
          });
          window.dispatchEvent(new CustomEvent("marhhub:prefs-updated"));
        } catch {
          // ignore
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, [isComposeWindow, isPreferencesWindow, adapter]);

  // Keep theme & general preferences live-synced across all windows
  useEffect(() => {
    const syncGeneral = () => {
      const next = loadAppGeneralPreferences();
      applyThemeToDocument(next.themeMode);
      applyUiFontFamilyToDocument(next.uiFontFamily);
      setGeneralPrefs(next);
    };
    syncGeneral();
    window.addEventListener("marhhub:general-preferences-changed", syncGeneral);
    window.addEventListener("storage", syncGeneral);
    let unlisten: (() => void) | null = null;
    adapter
      .onPreferencesUpdatedEvent(() => {
        window.dispatchEvent(new CustomEvent("marhhub:general-preferences-changed"));
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      window.removeEventListener("marhhub:general-preferences-changed", syncGeneral);
      window.removeEventListener("storage", syncGeneral);
      unlisten?.();
    };
  }, [adapter]);

  const currentMenuId: AppMenuId =
    activeTab === "inbox"
      ? commChannel === "chat"
        ? "chat"
        : "email"
      : activeTab === "contacts"
        ? "people"
        : activeTab === "memo"
          ? "memo"
          : "file";

  // Lazy Keep-Alive: mount each tab on first visit and keep it alive when switching tabs
  // so Email (3,000+ messages), People, Chat, Memo, and File switch instantaneously without re-querying DB/re-classifying.
  const [visitedMenus, setVisitedMenus] = useState<Record<AppMenuId, boolean>>(() => ({
    email: currentMenuId === "email",
    people: currentMenuId === "people",
    chat: currentMenuId === "chat",
    memo: currentMenuId === "memo",
    file: currentMenuId === "file",
  }));

  useEffect(() => {
    setVisitedMenus((prev) => (prev[currentMenuId] ? prev : { ...prev, [currentMenuId]: true }));
  }, [currentMenuId]);

  const activateMenu = (id: AppMenuId) => {
    setBrandMenuOpen(false);
    if (id === "email") {
      setCommChannel("email");
    } else if (id === "chat") {
      setCommChannel("chat");
    } else if (id === "people") {
      setActiveTab("contacts");
    } else if (id === "memo") {
      setActiveTab("memo");
    } else {
      setActiveTab("provenance");
    }
  };

  // If the currently active menu is hidden in General Preferences, switch to the first visible menu
  useEffect(() => {
    if (isComposeWindow || isViewerWindow || isPreferencesWindow) return;
    const visibleItems = generalPrefs.menuItems.filter((m) => m.visible);
    if (
      visibleItems.length > 0 &&
      !visibleItems.some((m) => m.id === currentMenuId)
    ) {
      activateMenu(visibleItems[0].id);
    }
  }, [generalPrefs.menuItems, currentMenuId, isComposeWindow, isViewerWindow, isPreferencesWindow]);

  const openPreferences = async (
    section: PrefSection = "general",
    subtab: EmailPrefSubTab = "general"
  ) => {
    setBrandMenuOpen(false);
    if (isDesktop) {
      try {
        const opened = await adapter.openPreferencesWindow(section, subtab);
        if (opened) return;
      } catch {
        // fallback to modal
      }
    }
    if (subtab === "account") {
      setAccountModalOpen(true);
    } else {
      setProjectModalOpen(true);
    }
  };

  // Suppress default browser/WebView right-click menu globally (except inside editable text inputs)
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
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
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  // Periodic Background Auto-Sync Timer (Main Window only)
  useEffect(() => {
    if (isComposeWindow || isViewerWindow || isPreferencesWindow || isTriageLabWindow || isMailRulesWindow || autoSyncIntervalMin <= 0 || accounts.length === 0) return;
    const ms = autoSyncIntervalMin * 60 * 1000;
    const timer = window.setInterval(() => {
      syncAllAccounts(true);
    }, ms);
    return () => window.clearInterval(timer);
  }, [isComposeWindow, isPreferencesWindow, autoSyncIntervalMin, accounts.length, syncAllAccounts]);

  // Global keyboard shortcuts matching MHZipy (Alt+P -> Preferences, F11 -> Fullscreen)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTriageLabWindow || isMailRulesWindow) return;
      if (isPreferencesWindow) {
        if (e.key === "Escape") {
          e.preventDefault();
          adapter.closeCurrentWindow();
        }
        return;
      }
      if (e.key === "F11") {
        if (isViewerWindow || e.defaultPrevented) {
          return;
        }
        e.preventDefault();
        adapter
          .toggleFullscreenWindow()
          .then((isFs) => setIsMaximized(isFs))
          .catch(() => {});
      } else if (e.altKey && (e.key === "p" || e.key === "P")) {
        e.preventDefault();
        openPreferences("general", "general");
      } else if (
        !isComposeWindow &&
        !isViewerWindow &&
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        (e.key === "z" || e.key === "Z" || e.key === "y" || e.key === "Y")
      ) {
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
        if (!isTextInput) {
          if ((e.key === "z" || e.key === "Z") && !e.shiftKey) {
            e.preventDefault();
            void performUndo();
          } else {
            e.preventDefault();
            void performRedo();
          }
        }
      } else if (e.key === "Escape") {
        setBrandMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isComposeWindow, isViewerWindow, isPreferencesWindow, isDesktop, adapter, setProjectModalOpen, setAccountModalOpen, performUndo, performRedo]);

  // Listen for Stop Sync requests from the modeless Sync Activity window
  useEffect(() => {
    if (!isMainWindow) return;
    let unlisten: (() => void) | null = null;
    adapter
      .onSyncLogStopEvent(() => {
        stopSync();
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, [isMainWindow, adapter, stopSync]);

  // Close brand menu / sync menu on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (brandMenuOpen && brandMenuRef.current && !brandMenuRef.current.contains(target)) {
        setBrandMenuOpen(false);
      }
      if (syncMenuOpen && syncMenuRef.current && !syncMenuRef.current.contains(target)) {
        setSyncMenuOpen(false);
      }
    };
    if (brandMenuOpen || syncMenuOpen) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [brandMenuOpen, syncMenuOpen]);

  useEffect(() => {
    if (!isDesktop) return;
    let mounted = true;
    const syncMaxState = async () => {
      try {
        const maxed = await adapter.isWindowMaximized();
        if (mounted) setIsMaximized(maxed);
      } catch {
        // ignore
      }
    };
    syncMaxState();
    window.addEventListener("resize", syncMaxState);
    return () => {
      mounted = false;
      window.removeEventListener("resize", syncMaxState);
    };
  }, [isDesktop, adapter]);

  const handleToggleMaximize = async () => {
    try {
      const next = await adapter.toggleMaximizeWindow();
      setIsMaximized(next);
    } catch {
      // ignore
    }
  };

  // MHZipy-style Brand Button: click opens menu, drag moves frameless window
  const handleBrandMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    brandDragStartRef.current = { x: e.clientX, y: e.clientY, dragged: false };
  };

  const handleBrandMouseMove = (e: React.MouseEvent) => {
    if (!isDesktop || !brandDragStartRef.current || brandDragStartRef.current.dragged) return;
    const dx = Math.abs(e.clientX - brandDragStartRef.current.x);
    const dy = Math.abs(e.clientY - brandDragStartRef.current.y);
    if (dx > 4 || dy > 4) {
      brandDragStartRef.current.dragged = true;
      setBrandMenuOpen(false);
      adapter.startWindowDragging();
    }
  };

  const handleBrandMouseUp = () => {
    setTimeout(() => {
      brandDragStartRef.current = null;
    }, 0);
  };

  const handleBrandClick = () => {
    if (brandDragStartRef.current?.dragged) return;
    setBrandMenuOpen((prev) => !prev);
  };

  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (!isDesktop || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input, select, a, [data-no-drag='true']")) {
      return;
    }
    if (e.detail === 2) {
      e.preventDefault();
      void handleToggleMaximize();
      return;
    }
    void adapter.startWindowDragging();
  };

  const handleHeaderMouseMove = (_e: React.MouseEvent<HTMLElement>) => {};

  const handleHeaderMouseUp = () => {
    headerDragStartRef.current = null;
  };

  const handleHeaderDoubleClick = (e: React.MouseEvent<HTMLElement>) => {
    if (!isDesktop) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input, select, a, [data-no-drag='true']")) {
      return;
    }
    e.preventDefault();
    headerDragStartRef.current = null;
    handleToggleMaximize();
  };

  if (isSyncLogWindow) {
    return <StandaloneSyncLogWindow />;
  }

  if (isThreadFlowWindow) {
    return (
      <StandaloneThreadFlowWindow initialMsgId={threadFlowInitialMsgId} />
    );
  }

  if (isMailRulesWindow) {
    return (
      <StandaloneMailRulesWindow
        initialFolderId={mailRulesInitialFolder}
        initialSeedMsgId={mailRulesInitialSeedMsgId}
      />
    );
  }

  if (isTriageLabWindow) {
    return (
      <StandaloneTriageLabWindow
        initialFolderId={triageLabInitialFolder}
        initialFolderLabel={triageLabInitialLabel}
      />
    );
  }

  if (isPreferencesWindow) {
    if (!initialized) {
      return (
        <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-xs text-slate-400">
          Loading Preferences...
        </div>
      );
    }
    return (
      <>
        <PreferencesWindow
          standalone
          initialSection={prefInitialSection}
          initialEmailSubTab={prefInitialSubTab}
        />
        {lastError && (
          <div className="fixed bottom-4 right-4 z-60 w-full max-w-lg">
            <CopyableErrorBox error={lastError} onDismiss={clearError} />
          </div>
        )}
      </>
    );
  }

  if (isViewerWindow) {
    if (!initialized || !standaloneReady) {
      return (
        <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-xs text-slate-400">
          Loading Email Viewer...
        </div>
      );
    }
    return <StandaloneEmailViewerWindow message={standaloneOriginalMsg} />;
  }

  if (isComposeWindow) {
    if (!initialized || !standaloneReady) {
      return (
        <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-xs text-slate-400">
          Loading Composer...
        </div>
      );
    }
    return (
      <>
        <MailComposeModal
          key={composeSessionKey}
          open={composeOpenActive}
          standalone
          mode={activeComposeMode}
          originalMessage={standaloneOriginalMsg}
          initialTo={activeComposeInitialTo}
          initialAttachments={activeComposeInitialAttachments}
          initialSubject={activeComposeInitialSubject}
          initialBody={activeComposeInitialBody}
          onClose={() => adapter.closeCurrentWindow()}
        />
        {lastError && (
          <div className="fixed bottom-12 right-4 z-60 w-full max-w-lg">
            <CopyableErrorBox error={lastError} onDismiss={clearError} />
          </div>
        )}
      </>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden border border-slate-800/80">
      {/* Custom Frameless Titlebar + Workspace Switcher */}
      <header
        onMouseDown={handleHeaderMouseDown}
        onMouseMove={handleHeaderMouseMove}
        onMouseUp={handleHeaderMouseUp}
        onDoubleClick={handleHeaderDoubleClick}
        style={getAreaFontStyle(generalPrefs, "windowHeaders")}
        className="min-h-8.5 py-0.5 shrink-0 border-b border-slate-800 bg-slate-900 pl-2 pr-1 flex items-center justify-between gap-2 select-none"
      >
        {/* Left: Always-Available Drag Grip + MHZipy-Style Brand Menu + Main Workspace Tabs */}
        <div className="flex items-center gap-1.5 min-w-0">
          {isDesktop && (
            <div
              className="h-6 px-0.5 rounded flex items-center justify-center text-slate-500 hover:text-slate-300 hover:bg-slate-800/70 cursor-grab active:cursor-grabbing shrink-0 transition"
              title="Drag to move window (Double-click to maximize/restore)"
            >
              <GripVertical className="w-3.5 h-3.5 pointer-events-none" />
            </div>
          )}
          <div ref={brandMenuRef} data-no-drag="true" className="relative">
            <button
              type="button"
              onMouseDown={handleBrandMouseDown}
              onMouseMove={handleBrandMouseMove}
              onMouseUp={handleBrandMouseUp}
              onClick={handleBrandClick}
              title="MarhHub Menu (Click: Open Menu, Drag: Move Window)"
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 border transition cursor-pointer ${brandMenuOpen
                  ? "bg-indigo-600/20 border-indigo-500/50 text-white"
                  : "bg-slate-950/60 hover:bg-slate-800 border-slate-800 hover:border-slate-700 text-slate-100"
                }`}
            >
              <img
                src="/app-icon.png"
                alt="MarhHub"
                className="w-4.5 h-4.5 rounded shadow shrink-0 pointer-events-none"
              />
              <span className="text-xs font-bold tracking-tight">MarhHub</span>
              <ChevronDown
                className={`w-3 h-3 text-slate-400 transition-transform ${brandMenuOpen ? "rotate-180 text-indigo-300" : ""
                  }`}
              />
            </button>

            {brandMenuOpen && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute left-0 top-full mt-1.5 w-56 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-1.5 z-50 space-y-0.5"
              >
                <button
                  type="button"
                  onClick={() => openPreferences("general", "general")}
                  className="w-full rounded-lg px-3 py-2 flex items-center justify-between text-xs text-slate-200 hover:bg-slate-800 transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Settings className="w-4 h-4 text-indigo-400" />
                    <span>Preferences</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">Alt+P</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBrandMenuOpen(false);
                    setLicenseOpen(true);
                  }}
                  className="w-full rounded-lg px-3 py-2 flex items-center gap-2.5 text-xs text-slate-200 hover:bg-slate-800 transition cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>License</span>
                </button>

                <div className="my-1 border-t border-slate-800" />

                <button
                  type="button"
                  onClick={() => {
                    setBrandMenuOpen(false);
                    setAboutOpen(true);
                  }}
                  className="w-full rounded-lg px-3 py-2 flex items-center gap-2.5 text-xs text-slate-200 hover:bg-slate-800 transition cursor-pointer"
                >
                  <Info className="w-4 h-4 text-sky-400" />
                  <span>About MarhHub</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBrandMenuOpen(false);
                    setOpenSourceOpen(true);
                  }}
                  className="w-full rounded-lg px-3 py-2 flex items-center gap-2.5 text-xs text-slate-200 hover:bg-slate-800 transition cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 text-amber-400" />
                  <span>Open Source</span>
                </button>
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-slate-800 mx-0.5 shrink-0" />

          {/* Main Workspace Tabs Right Next to MarhHub: Email, People, Chat, File (Order & Visibility from General Preferences) */}
          <nav
            data-no-drag="true"
            className="flex items-center gap-0.5 bg-slate-950 p-0.5 rounded-md border border-slate-800 shrink-0"
          >
            {generalPrefs.menuItems
              .filter((item) => item.visible)
              .map((item) => {
                const isActive = currentMenuId === item.id;
                const meta = APP_MENU_META[item.id];
                const icon =
                  item.id === "email" ? (
                    <Mail className="w-3 h-3" />
                  ) : item.id === "people" ? (
                    <Users className="w-3 h-3" />
                  ) : item.id === "chat" ? (
                    <MessageSquare className="w-3 h-3" />
                  ) : item.id === "memo" ? (
                    <StickyNote className="w-3 h-3" />
                  ) : (
                    <Fingerprint className="w-3 h-3" />
                  );
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => activateMenu(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded px-2 lg:px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                      isActive
                        ? "bg-indigo-600 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                    title={meta.desc}
                  >
                    {icon}
                    <span>{meta.label}</span>
                    {item.id === "file" && intakeRecords.length > 0 && (
                      <span className="rounded-full bg-slate-800 px-1.5 py-0.2 text-[9px] text-indigo-300">
                        {intakeRecords.length}
                      </span>
                    )}
                  </button>
                );
              })}
          </nav>
        </div>

        {/* Dedicated Full-Height Header Drag Region */}
        <div
          className="flex-1 h-full min-w-8 cursor-grab active:cursor-grabbing"
          title="Drag to move window (Double-click to maximize/restore)"
        />

        {/* Right Toolbar: Tab Preferences + Undo/Redo + Sync Mail + Desktop Min/Max/Close-to-Tray Buttons */}
        <div
          data-no-drag="true"
          className="flex items-center gap-1.5 shrink-0"
        >
          {/* Context-Aware Preferences Button for the Active Tab (Email / People / Chat / File) */}
          <button
            type="button"
            onClick={() =>
              openPreferences(currentMenuId === "memo" ? "email" : currentMenuId, "general")
            }
            className="h-6 inline-flex items-center gap-1 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-700 px-2 text-[11px] font-medium text-slate-200 hover:text-white transition cursor-pointer"
            title={`Open ${APP_MENU_META[currentMenuId].label} Preferences`}
          >
            <Settings className="w-3 h-3 text-indigo-400" />
            <span className="hidden lg:inline">Preferences</span>
          </button>

          {/* Unified Undo / Redo Split Button Group (aligned h-6 with Sync Mail) */}
          <div className="inline-flex items-center">
            <button
              type="button"
              disabled={undoBusy || undoStack.length === 0}
              onClick={() => void performUndo()}
              className="h-6 w-6 inline-flex items-center justify-center rounded-l bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              title={
                undoStack.length > 0
                  ? `Undo: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)`
                  : "Nothing to Undo (Ctrl+Z)"
              }
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={undoBusy || redoStack.length === 0}
              onClick={() => void performRedo()}
              className="h-6 w-6 inline-flex items-center justify-center rounded-r bg-slate-800/90 hover:bg-slate-700 border-y border-r border-slate-700 text-slate-200 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              title={
                redoStack.length > 0
                  ? `Redo: ${redoStack[redoStack.length - 1].label} (Ctrl+Y)`
                  : "Nothing to Redo (Ctrl+Y)"
              }
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Unified Split Sync Mail Button (Click: Sync Now, Chevron: Auto-Sync Settings) */}
          <div ref={syncMenuRef} className="relative inline-flex items-center">
            <button
              type="button"
              disabled={busy}
              onClick={() => syncAllAccounts(false)}
              className="h-6 inline-flex items-center gap-1 rounded-l bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 px-2 text-[11px] font-semibold text-emerald-300 transition cursor-pointer disabled:opacity-60"
              title="Continuously sync all unsynced messages from connected accounts"
            >
              <RefreshCw className={`w-3 h-3 ${busy ? "animate-spin" : ""}`} />
              <span>{busy ? "Syncing..." : "Sync Mail"}</span>
              {autoSyncIntervalMin > 0 && !busy && (
                <span className="rounded bg-emerald-500/25 px-1 text-[9px] font-mono text-emerald-200">
                  {autoSyncIntervalMin}m
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                const nextOpen = !syncMenuOpen;
                setSyncMenuOpen(nextOpen);
                if (nextOpen) {
                  adapter
                    .listAccounts()
                    .then((latest) => {
                      useHubStore.setState({ accounts: latest });
                    })
                    .catch(() => {});
                }
              }}
              className="h-6 inline-flex items-center justify-center rounded-r bg-emerald-600/20 hover:bg-emerald-600/35 border-y border-r border-emerald-500/40 px-1.5 text-emerald-300 transition cursor-pointer"
              title="Sync Providers & Auto-Sync Settings"
            >
              <ChevronDown
                className={`w-3 h-3 transition-transform ${syncMenuOpen ? "rotate-180" : ""}`}
              />
            </button>

            {syncMenuOpen && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-1.5 w-60 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-1.5 z-50 space-y-0.5 text-xs"
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSyncMenuOpen(false);
                    syncAllAccounts(false);
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-emerald-300 hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sync Selected Now</span>
                </button>

                {accounts.length > 0 && (
                  <>
                    <div className="my-1 border-t border-slate-800" />
                    <div className="px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Sync Providers
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-0.5">
                      {accounts.map((acc) => {
                        const enabled = !disabledSyncAccountIds.includes(acc.id);
                        return (
                          <div
                            key={acc.id}
                            className="w-full rounded-lg px-2 py-1 flex items-center justify-between gap-1.5 hover:bg-slate-800/80 transition"
                          >
                            <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={enabled}
                                onChange={() => toggleSyncAccountEnabled(acc.id)}
                                className="rounded border-slate-600 text-emerald-500 cursor-pointer shrink-0"
                              />
                                <span className="min-w-0 flex flex-col gap-0.5">
                                  <span className="flex items-center">
                                    <ProviderBadge
                                      provider={acc.provider}
                                      accountId={acc.id}
                                    />
                                  </span>
                                  <span className="block text-[9px] text-slate-400 truncate">
                                    {acc.email}
                                  </span>
                                </span>
                            </label>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setSyncMenuOpen(false);
                                syncAllAccounts(false, acc.id);
                              }}
                              title={`Sync only ${acc.displayName} now`}
                              className="rounded p-1 text-slate-400 hover:text-emerald-300 hover:bg-slate-700 disabled:opacity-35 transition cursor-pointer shrink-0"
                            >
                              <RefreshCw className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSyncMenuOpen(false);
                    void adapter.openSyncLogWindow().catch(() => {});
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-indigo-300 hover:bg-slate-800 transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Open Sync Activity Window</span>
                </button>

                <div className="my-1 border-t border-slate-800" />
                <div className="px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Auto-Sync
                </div>
                {[
                  { min: 0, label: "Off" },
                  { min: 1, label: "Every 1 min" },
                  { min: 3, label: "Every 3 min" },
                  { min: 5, label: "Every 5 min" },
                  { min: 10, label: "Every 10 min" },
                ].map((opt) => {
                  const active = autoSyncIntervalMin === opt.min;
                  return (
                    <button
                      key={opt.min}
                      type="button"
                      onClick={() => {
                        setAutoSyncIntervalMin(opt.min);
                        setSyncMenuOpen(false);
                      }}
                      className={`w-full rounded-lg px-2.5 py-1.5 flex items-center justify-between transition cursor-pointer ${
                        active
                          ? "bg-indigo-600/25 text-white font-semibold"
                          : "text-slate-300 hover:bg-slate-800"
                      }`}
                    >
                      <span>{opt.label}</span>
                      {active && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {busy && syncProgress && (
            <button
              type="button"
              onClick={stopSync}
              className="inline-flex items-center gap-1 rounded bg-rose-600/80 hover:bg-rose-500 px-2 py-0.5 text-[11px] font-semibold text-white transition cursor-pointer"
              title="Stop continuous sync after current batch"
            >
              Stop
            </button>
          )}

          {/* Windows Custom Min / Max / Close-to-Tray Controls (Desktop only) */}
          {isDesktop && (
            <div className="flex items-center ml-1 pl-1.5 border-l border-slate-800 gap-0.5">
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
                  <Copy className="w-3 h-3 rotate-180" />
                ) : (
                  <Square className="w-3 h-3" />
                )}
              </button>

              <button
                type="button"
                onClick={() => adapter.closeWindowToTray()}
                className="w-7 h-6.5 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-rose-600 transition cursor-pointer"
                title="Hide to System Tray (Use Tray Menu to Quit)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Pure Workspace Body (applies per-area 5-step UI Font Size from General Preferences) */}
      {!initialized ? (
        <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
          Loading Workspace...
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden relative">
          {visitedMenus.email && (
            <div
              className={
                currentMenuId === "email"
                  ? "flex-1 min-h-0 flex overflow-hidden"
                  : "hidden"
              }
            >
              <InboxIntakeView isActive={currentMenuId === "email"} />
            </div>
          )}
          {visitedMenus.chat && (
            <div
              style={getAreaFontStyle(generalPrefs, "chat")}
              className={
                currentMenuId === "chat"
                  ? "flex-1 min-h-0 flex overflow-hidden"
                  : "hidden"
              }
            >
              <ChatHubView isActive={currentMenuId === "chat"} />
            </div>
          )}
          {visitedMenus.memo && (
            <div
              className={
                currentMenuId === "memo"
                  ? "flex-1 min-h-0 flex overflow-hidden"
                  : "hidden"
              }
            >
              <MemoHubView isActive={currentMenuId === "memo"} />
            </div>
          )}
          {visitedMenus.people && (
            <div
              className={
                currentMenuId === "people"
                  ? "flex-1 min-h-0 flex overflow-hidden"
                  : "hidden"
              }
            >
              <PeopleContactsView isActive={currentMenuId === "people"} />
            </div>
          )}
          {visitedMenus.file && (
            <div
              style={getAreaFontStyle(generalPrefs, "file")}
              className={
                currentMenuId === "file"
                  ? "flex-1 min-h-0 flex overflow-hidden"
                  : "hidden"
              }
            >
              <ProvenanceExplorerView />
            </div>
          )}
        </div>
      )}

      {/* Bottom Status Bar: Live Folder & Mail Status */}
      <footer className="h-6 shrink-0 border-t border-slate-800 bg-slate-900/95 px-3 flex items-center justify-between gap-4 text-[11px] text-slate-400 select-none">
        <div className="flex items-center gap-3 min-w-0 truncate">
          <span className="inline-flex items-center gap-1.5 text-slate-200 font-medium shrink-0">
            <Folder className="w-3 h-3 text-indigo-400" />
            <span>{activeFolderPath}</span>
          </span>

          <span className="text-slate-600">|</span>

          <span className="shrink-0">
            <strong className="text-slate-200">{messages.length}</strong>{" "}
            {messages.length === 1 ? "mail" : "mails"}
          </span>

          {checkedMessageCount > 0 && (
            <>
              <span className="text-slate-600">|</span>
              <span className="text-emerald-300 font-medium shrink-0">
                Selected: {checkedMessageCount}
              </span>
            </>
          )}

          <span className="text-slate-600 hidden sm:inline">|</span>
          <span className="hidden sm:inline text-slate-500 truncate">
            Inbox {folderCounts.inbox} · Draft {folderCounts.draft} · Sent{" "}
            {folderCounts.sent} · Archive {folderCounts.archive} · Saved{" "}
            {folderCounts.saved} · Spam {folderCounts.spam} · Trash{" "}
            {folderCounts.trash}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {activeSelectedMessage && activeTab === "inbox" && commChannel === "email" && (
            <span
              className="hidden md:inline-flex items-center gap-1.5 text-slate-400 max-w-64 truncate"
              title={`${activeSelectedMessage.senderName} <${activeSelectedMessage.senderAddress}>`}
            >
              <Mail className="w-3 h-3 text-slate-500 shrink-0" />
              <span className="truncate">{activeSelectedMessage.senderName}</span>
              {activeSelectedMessage.attachments.length > 0 && (
                <span className="inline-flex items-center gap-0.5 text-indigo-300 shrink-0">
                  <Paperclip className="w-3 h-3" />
                  {activeSelectedMessage.attachments.length}
                </span>
              )}
            </span>
          )}

          <span className="text-slate-600 hidden md:inline">|</span>

          <span className="text-slate-400">Accounts: {accounts.length}</span>

          <span className="text-slate-600">|</span>

          {lastSyncSummary && !busy && (
            <>
              <span
                className={`font-medium ${lastSyncSummary.newCount > 0 ? "text-emerald-300" : "text-slate-400"
                  }`}
                title={`Last sync at ${lastSyncSummary.syncedAt}: ${lastSyncSummary.newCount} new, ${lastSyncSummary.fetchedCount} checked`}
              >
                {lastSyncSummary.newCount > 0
                  ? `+${lastSyncSummary.newCount} new`
                  : "0 new"}{" "}
                ({lastSyncSummary.syncedAt})
              </span>
              <span className="text-slate-600">|</span>
            </>
          )}

          <span
            className={`inline-flex items-center gap-1 font-medium ${busy ? "text-amber-300" : "text-emerald-400"
              }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${busy ? "bg-amber-400 animate-pulse" : "bg-emerald-400"
                }`}
            />
            {busy && syncProgress
              ? `Syncing ${syncProgress.accountName} (+${syncProgress.newTotal} new${syncProgress.remaining > 0 ? `, ${syncProgress.remaining} left` : ""
              })`
              : busy
                ? "Syncing..."
                : "Ready"}
          </span>
        </div>
      </footer>

      {/* Separated Settings & Brand Menu Dialogs */}
      <FirstRunStorageSetupModal
        open={firstRunModalOpen}
        config={firstRunStorageConfig}
        onCompleted={(_cfg, dataDirChanged) => {
          setFirstRunModalOpen(false);
          if (dataDirChanged) {
            void initialize();
          }
        }}
        onToast={(msg) => useHubStore.getState().showToast(msg)}
      />
      <AccountSettingsModal />
      <ProjectSettingsModal
        initialRegisterFolder={pendingRegisterProjectFolder}
        onConsumedRegisterFolder={() => setPendingRegisterProjectFolder(null)}
      />
      <AboutDialog
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        disableUpdateCheck={Boolean(generalPrefs.disableUpdateCheck)}
        onToggleUpdateCheck={(disabled) => {
          const next: AppGeneralPreferences = {
            ...generalPrefs,
            disableUpdateCheck: disabled,
          };
          setGeneralPrefs(next);
          saveAppGeneralPreferences(next);
        }}
      />
      <UpdateNoticeModals
        alertMessage={startupUpdateAlert}
        onCloseAlert={() => setStartupUpdateAlert(null)}
        confirmAction={startupUpdateConfirm}
        onCloseConfirm={() => setStartupUpdateConfirm(null)}
      />
      <OpenSourceDialog open={openSourceOpen} onClose={() => setOpenSourceOpen(false)} />
      <LicenseDialog open={licenseOpen} onClose={() => setLicenseOpen(false)} />

      {/* Persistent Copyable Error Floating Card (when Account Modal is closed) */}
      {lastError && !isAccountModalOpen && (
        <div className="fixed bottom-16 right-4 z-60 w-full max-w-lg">
          <CopyableErrorBox error={lastError} onDismiss={clearError} />
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-8 right-4 z-50 max-w-md rounded-lg bg-slate-800 border border-indigo-500/50 px-4 py-2 text-xs font-medium text-slate-100 shadow-2xl">
          {toastMessage}
        </div>
      )}
    </div>
  );
};

export default App;
