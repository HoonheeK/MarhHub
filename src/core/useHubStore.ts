import { create } from "zustand";
import { getPlatformAdapter } from "../adapters";
import { executeMailRules, loadMailRuleConfig } from "./mailRules";
import { syncConnectedAccount } from "../connectors/externalSync";
import { formatErrorDetail, type AppErrorRecord } from "./errorUtils";
import { loadEmailPreferences } from "./emailPreferences";
import {
  nowHms,
  saveSyncLogSnapshot,
  type SyncAccountProgress,
  type SyncLogLevel,
  type SyncSessionSnapshot,
} from "./syncLog";
import type {
  ConnectedAccount,
  FileIntakeRecord,
  FolderCounts,
  IntakeResult,
  MailFolder,
  ProjectSpace,
  SaveDraftRequest,
  SendMailRequest,
  SyncOutboxSummary,
  TriageFolder,
  UnifiedMessage,
} from "./models";

export type ActiveTab = "inbox" | "contacts" | "memo" | "provenance";
export type CommChannelView = "email" | "chat";

export interface UndoableAction {
  id: string;
  label: string;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

const MAX_UNDO_STACK = 50;

// Lightweight 80-entry LRU cache for full email bodies (instant back/forth & neighbor switching)
const MESSAGE_DETAIL_CACHE = new Map<string, UnifiedMessage>();
const MAX_DETAIL_CACHE = 80;
const IN_FLIGHT_PREFETCH = new Set<string>();
let LIST_LOAD_SEQ = 0;

function cacheMessageDetail(msg: UnifiedMessage) {
  if (MESSAGE_DETAIL_CACHE.has(msg.id)) {
    MESSAGE_DETAIL_CACHE.delete(msg.id);
  }
  MESSAGE_DETAIL_CACHE.set(msg.id, msg);
  if (MESSAGE_DETAIL_CACHE.size > MAX_DETAIL_CACHE) {
    const oldestKey = MESSAGE_DETAIL_CACHE.keys().next().value;
    if (oldestKey) MESSAGE_DETAIL_CACHE.delete(oldestKey);
  }
}

interface HubState {
  initialized: boolean;
  runtimeLabel: string;
  dbInfo: string;
  activeTab: ActiveTab;
  commChannel: CommChannelView;
  isAccountModalOpen: boolean;
  isProjectModalOpen: boolean;
  folderFilter: TriageFolder;
  folderCounts: FolderCounts;
  mailFolders: MailFolder[];
  providerFilter: string;
  searchQuery: string;

  projectSpaces: ProjectSpace[];
  selectedProjectSpaceId: string;

  messages: UnifiedMessage[];
  selectedMessageId: string | null;
  selectedMessageDetail: UnifiedMessage | null;
  loadingMessageId: string | null;
  listLoading: { label: string; expectedCount: number; startedAt: number } | null;
  checkedMessageCount: number;

  intakeRecords: FileIntakeRecord[];
  selectedProvenanceId: string | null;
  provenanceQuery: string;
  provenanceProjectFilter: string;

  accounts: ConnectedAccount[];
  outbox: SyncOutboxSummary;

  toastMessage: string | null;
  lastError: AppErrorRecord | null;
  lastSyncSummary: { newCount: number; fetchedCount: number; syncedAt: string } | null;
  syncProgress: {
    accountName: string;
    newTotal: number;
    remaining: number;
  } | null;
  syncCancelRequested: boolean;
  autoSyncIntervalMin: number;
  disabledSyncAccountIds: string[];
  busy: boolean;
  undoStack: UndoableAction[];
  redoStack: UndoableAction[];
  undoBusy: boolean;

  pushUndoAction: (action: Omit<UndoableAction, "id">) => void;
  performUndo: () => Promise<void>;
  performRedo: () => Promise<void>;
  refreshMailWorkspace: () => Promise<void>;

  reportError: (title: string, err: unknown, context?: string) => void;
  clearError: () => void;
  initialize: () => Promise<void>;
  setActiveTab: (tab: ActiveTab) => void;
  setCommChannel: (channel: CommChannelView) => void;
  setAccountModalOpen: (open: boolean) => void;
  setProjectModalOpen: (open: boolean) => void;
  syncAllAccounts: (silent?: boolean, onlyAccountId?: string) => Promise<void>;
  stopSync: () => void;
  setAutoSyncIntervalMin: (minutes: number) => void;
  toggleSyncAccountEnabled: (accountId: string) => void;
  setFolderFilter: (folder: TriageFolder) => Promise<void>;
  createMailFolder: (name: string, parentId?: string | null, icon?: string | null) => Promise<void>;
  renameMailFolder: (folderId: string, newName: string) => Promise<void>;
  updateMailFolderIcon: (folderId: string, icon: string) => Promise<void>;
  reorderMailFolder: (folderId: string, direction: "up" | "down") => Promise<void>;
  moveMailFolder: (
    folderId: string,
    newParentId: string | null,
    targetIndex?: number | null
  ) => Promise<void>;
  deleteMailFolder: (
    folderId: string,
    moveTo?: "trash" | "archive" | "inbox",
    preferredNextFolderId?: TriageFolder
  ) => Promise<void>;
  autoOrganizeInbox: () => Promise<void>;
  resetAutoOrganized: () => Promise<void>;
  saveDraft: (request: SaveDraftRequest) => Promise<string | null>;
  sendSmtpMail: (request: SendMailRequest) => Promise<boolean>;
  setProviderFilter: (provider: string) => Promise<void>;
  setSearchQuery: (query: string) => Promise<void>;
  setMessagesRead: (messageIds: string[], isUnread: boolean) => Promise<void>;
  setMessagesStarred: (messageIds: string[], isStarred: boolean) => Promise<void>;
  setMessageTags: (messageId: string, tags: string[]) => Promise<void>;
  moveMessagesToFolder: (
    messageIds: string[],
    targetFolder: TriageFolder,
    preferredNextId?: string | null
  ) => Promise<void>;
  permanentlyDeleteMessages: (
    messageIds: string[],
    preferredNextId?: string | null
  ) => Promise<void>;
  emptyTrash: () => Promise<void>;
  setSelectedMessageId: (id: string | null) => void;
  loadMessageDetail: (id: string | null) => Promise<void>;
  prefetchMessages: (ids: string[]) => void;
  setCheckedMessageCount: (count: number) => void;
  setSelectedProjectSpaceId: (id: string) => void;

  runIntakeWorkflow: (
    message: UnifiedMessage,
    selectedAttachmentIds: string[],
    reviewMemo: string
  ) => Promise<IntakeResult | null>;

  refreshProvenance: (projectFilter?: string, query?: string) => Promise<void>;
  setSelectedProvenanceId: (id: string | null) => void;
  inspectLocalFileProvenance: () => Promise<void>;

  createLocalFileDropMessage: (
    filePath: string,
    provider: UnifiedMessage["provider"],
    senderOrg: string,
    subject: string
  ) => Promise<void>;

  saveProjectSpace: (space: ProjectSpace) => Promise<void>;
  saveAccountAndSync: (
    account: ConnectedAccount,
    secretToken?: string,
    syncNow?: boolean
  ) => Promise<void>;
  deleteAccount: (accountId: string) => Promise<void>;
  syncAccountById: (account: ConnectedAccount) => Promise<void>;
  showToast: (msg: string) => void;
}

export const useHubStore = create<HubState>((set, get) => ({
  initialized: false,
  runtimeLabel: getPlatformAdapter().env === "tauri-windows" ? "Desktop (Tauri v2)" : "Web Browser Mode",
  dbInfo: "",
  activeTab: "inbox",
  commChannel: "email",
  isAccountModalOpen: false,
  isProjectModalOpen: false,
  folderFilter: "inbox",
  folderCounts: { inbox: 0, draft: 0, sent: 0, archive: 0, saved: 0, spam: 0, trash: 0 },
  mailFolders: [],
  providerFilter: "all",
  searchQuery: "",

  projectSpaces: [],
  selectedProjectSpaceId: "",

  messages: [],
  selectedMessageId: null,
  selectedMessageDetail: null,
  loadingMessageId: null,
  listLoading: null,
  checkedMessageCount: 0,

  intakeRecords: [],
  selectedProvenanceId: null,
  provenanceQuery: "",
  provenanceProjectFilter: "all",

  accounts: [],
  outbox: { pendingCount: 0, totalCount: 0, recentItems: [] },

  toastMessage: null,
  lastError: null,
  lastSyncSummary: null,
  syncProgress: null,
  syncCancelRequested: false,
  autoSyncIntervalMin: (() => {
    try {
      const saved = Number(localStorage.getItem("marhhub_auto_sync_min"));
      if ([0, 1, 3, 5, 10].includes(saved)) return saved;
    } catch {}
    return 0;
  })(),
  disabledSyncAccountIds: (() => {
    try {
      const raw = localStorage.getItem("marhhub_sync_disabled_accounts");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === "string");
      }
    } catch {}
    return [];
  })(),
  busy: false,
  undoStack: [],
  redoStack: [],
  undoBusy: false,

  pushUndoAction: (action) => {
    const entry: UndoableAction = {
      id: `undo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ...action,
    };
    set((state) => ({
      undoStack: [...state.undoStack.slice(-(MAX_UNDO_STACK - 1)), entry],
      redoStack: [],
    }));
  },

  refreshMailWorkspace: async () => {
    const adapter = getPlatformAdapter();
    const seq = ++LIST_LOAD_SEQ;
    const state = get();
    const [folderCounts, mailFolders, outbox] = await Promise.all([
      adapter.getFolderCounts(),
      adapter.listMailFolders(),
      adapter.getSyncOutboxSummary(),
    ]);
    const validIds = new Set([
      "inbox",
      "draft",
      "sent",
      "archive",
      "saved",
      "spam",
      "trash",
      ...mailFolders.map((f) => f.id),
    ]);
    const latestFolder = get().folderFilter;
    const nextFolder: TriageFolder = validIds.has(latestFolder)
      ? latestFolder
      : "inbox";
    const messages = await adapter.listMessages(
      nextFolder,
      get().providerFilter,
      get().searchQuery
    );
    if (seq !== LIST_LOAD_SEQ) {
      set({ folderCounts, mailFolders, outbox });
      return;
    }
    const keepSelected =
      state.selectedMessageId && messages.some((m) => m.id === state.selectedMessageId)
        ? state.selectedMessageId
        : messages[0]?.id || null;
    set({
      folderFilter: nextFolder,
      messages,
      folderCounts,
      mailFolders,
      outbox,
      selectedMessageId: keepSelected,
      selectedMessageDetail: keepSelected ? get().selectedMessageDetail : null,
    });
    void get().loadMessageDetail(keepSelected);
  },

  performUndo: async () => {
    const { undoStack, undoBusy } = get();
    if (undoBusy || undoStack.length === 0) return;
    const action = undoStack[undoStack.length - 1];
    set({ undoBusy: true });
    try {
      await action.undo();
      set((state) => ({
        undoStack: state.undoStack.slice(0, -1),
        redoStack: [...state.redoStack.slice(-(MAX_UNDO_STACK - 1)), action],
      }));
      get().showToast(`Undo: ${action.label}`);
    } catch (err: unknown) {
      get().reportError("Undo Error", err, action.label);
    } finally {
      set({ undoBusy: false });
    }
  },

  performRedo: async () => {
    const { redoStack, undoBusy } = get();
    if (undoBusy || redoStack.length === 0) return;
    const action = redoStack[redoStack.length - 1];
    set({ undoBusy: true });
    try {
      await action.redo();
      set((state) => ({
        redoStack: state.redoStack.slice(0, -1),
        undoStack: [...state.undoStack.slice(-(MAX_UNDO_STACK - 1)), action],
      }));
      get().showToast(`Redo: ${action.label}`);
    } catch (err: unknown) {
      get().reportError("Redo Error", err, action.label);
    } finally {
      set({ undoBusy: false });
    }
  },

  reportError: (title: string, err: unknown, context?: string) => {
    set({
      lastError: {
        title,
        detail: formatErrorDetail(err),
        context,
        timestamp: new Date().toISOString(),
      },
    });
  },

  clearError: () => set({ lastError: null }),

  showToast: (msg: string) => {
    set({ toastMessage: msg });
    setTimeout(() => {
      if (get().toastMessage === msg) {
        set({ toastMessage: null });
      }
    }, 4500);
  },

  initialize: async () => {
    const adapter = getPlatformAdapter();
    set({ busy: true });
    try {
      const dbInfo = await adapter.init();
      const [spaces, messages, folderCounts, mailFolders, intakeRecords, accounts, outbox] =
        await Promise.all([
          adapter.listProjectSpaces(),
          adapter.listMessages("inbox", "all", ""),
          adapter.getFolderCounts(),
          adapter.listMailFolders(),
          adapter.listIntakeRecords("all", ""),
          adapter.listAccounts(),
          adapter.getSyncOutboxSummary(),
        ]);

      const initialSelectedId = messages[0]?.id || null;
      set({
        initialized: true,
        dbInfo,
        projectSpaces: spaces,
        selectedProjectSpaceId: spaces[0]?.id || "",
        messages,
        folderCounts,
        mailFolders,
        selectedMessageId: initialSelectedId,
        intakeRecords,
        selectedProvenanceId: intakeRecords[0]?.id || null,
        accounts,
        outbox,
      });
      if (initialSelectedId) {
        get().loadMessageDetail(initialSelectedId);
      }
    } catch (err: unknown) {
      get().reportError("Workspace Initialization Error", err);
    } finally {
      set({ busy: false });
    }
  },

  setActiveTab: (tab) => set({ activeTab: tab }),
  setCommChannel: (channel) => set({ activeTab: "inbox", commChannel: channel }),
  setAccountModalOpen: (open) => set({ isAccountModalOpen: open }),
  setProjectModalOpen: (open) => set({ isProjectModalOpen: open }),

  stopSync: () => {
    set({ syncCancelRequested: true });
    get().showToast("Stopping mail sync after current batch...");
  },

  setAutoSyncIntervalMin: (minutes) => {
    try {
      localStorage.setItem("marhhub_auto_sync_min", String(minutes));
    } catch {}
    set({ autoSyncIntervalMin: minutes });
    get().showToast(
      minutes > 0
        ? `Auto-Sync enabled (every ${minutes} min).`
        : "Auto-Sync turned off."
    );
  },

  toggleSyncAccountEnabled: (accountId) => {
    set((state) => {
      const isDisabled = state.disabledSyncAccountIds.includes(accountId);
      const next = isDisabled
        ? state.disabledSyncAccountIds.filter((id) => id !== accountId)
        : [...state.disabledSyncAccountIds, accountId];
      try {
        localStorage.setItem("marhhub_sync_disabled_accounts", JSON.stringify(next));
      } catch {}
      return { disabledSyncAccountIds: next };
    });
  },

  syncAllAccounts: async (silent = false, onlyAccountId) => {
    if (get().busy) return;
    const { accounts, disabledSyncAccountIds } = get();
    if (accounts.length === 0) {
      if (!silent) {
        set({ isAccountModalOpen: true });
        get().showToast("Connect a mail or messenger account first to fetch live messages.");
      }
      return;
    }
    const targetAccounts = onlyAccountId
      ? accounts.filter((a) => a.id === onlyAccountId)
      : accounts.filter((a) => !disabledSyncAccountIds.includes(a.id));
    if (targetAccounts.length === 0) {
      if (!silent) {
        get().showToast("No providers selected for Sync. Enable at least one in the Sync menu.");
      }
      return;
    }
    const adapter = getPlatformAdapter();
    set({ busy: true, syncCancelRequested: false, syncProgress: null, lastError: null });

    const runId = `sync-${Date.now()}`;
    let entrySeq = 0;
    const accProgressList: SyncAccountProgress[] = accounts.map((a) => {
      const isTarget = targetAccounts.some((t) => t.id === a.id);
      return {
        accountId: a.id,
        label: a.displayName || a.email || a.id,
        email: a.email,
        provider: a.provider,
        status: isTarget ? "pending" : "skipped",
        fetchedCount: 0,
        newCount: 0,
        remainingCount: 0,
        batchCount: 0,
      };
    });

    const snapshot: SyncSessionSnapshot = {
      runId,
      startedAt: nowHms(),
      finishedAt: null,
      isRunning: true,
      wasCancelled: false,
      summary: `Syncing ${targetAccounts.length} account(s)...`,
      totalFetched: 0,
      totalNew: 0,
      accounts: accProgressList,
      entries: [],
    };

    const publishSnapshot = () => {
      const copy: SyncSessionSnapshot = {
        ...snapshot,
        accounts: snapshot.accounts.map((a) => ({ ...a })),
        entries: [...snapshot.entries],
      };
      saveSyncLogSnapshot(copy);
      void adapter.emitSyncLogUpdated(copy);
    };

    const pushLog = (
      level: SyncLogLevel,
      message: string,
      opts?: { accountId?: string; accountLabel?: string; provider?: string; detail?: string }
    ) => {
      snapshot.entries.push({
        id: `${runId}-${++entrySeq}`,
        timestamp: nowHms(),
        level,
        message,
        accountId: opts?.accountId,
        accountLabel: opts?.accountLabel,
        provider: opts?.provider,
        detail: opts?.detail,
      });
      publishSnapshot();
    };

    pushLog(
      "info",
      `Started mail sync for ${targetAccounts.length} of ${accounts.length} account(s).`
    );
    for (const skipped of accProgressList.filter((a) => a.status === "skipped")) {
      pushLog("info", `Skipped (disabled in Sync menu).`, {
        accountId: skipped.accountId,
        accountLabel: skipped.label,
        provider: skipped.provider,
      });
    }

    if (!silent) {
      void adapter.openSyncLogWindow().catch(() => {});
    }

    let unlistenBackendLog: (() => void) | null = null;
    try {
      unlistenBackendLog = await adapter.onSyncBackendLogEvent((payload) => {
        if (!payload?.message) return;
        const matchedAcc = payload.accountId
          ? accProgressList.find((a) => a.accountId === payload.accountId)
          : undefined;
        const lvl =
          payload.level === "step" ||
          payload.level === "success" ||
          payload.level === "warn" ||
          payload.level === "error"
            ? payload.level
            : "info";
        pushLog(lvl, payload.message, {
          accountId: matchedAcc?.accountId ?? payload.accountId,
          accountLabel: matchedAcc?.label,
          provider: matchedAcc?.provider,
        });
      });
    } catch {
      unlistenBackendLog = null;
    }

    try {
      let totalFetched = 0;
      let totalNew = 0;
      let succeeded = 0;
      const errors: string[] = [];

      for (const acc of targetAccounts) {
        const accProg = accProgressList.find((p) => p.accountId === acc.id)!;
        if (get().syncCancelRequested) {
          accProg.status = "stopped";
          pushLog("warn", `Skipped remaining sync (stopped by user).`, {
            accountId: acc.id,
            accountLabel: accProg.label,
            provider: acc.provider,
          });
          continue;
        }
        accProg.status = "syncing";
        const methodDesc =
          acc.provider === "outlook-local"
            ? "Connecting to Classic Outlook COM (Inbox, Sent, Drafts, Archive + inline image repair)..."
            : acc.provider === "ms-graph"
            ? "Connecting to Microsoft Graph API..."
            : acc.provider === "naver-works"
            ? "Connecting to Naver Works API..."
            : "Connecting to mail server (IMAPS / POP3S — Inbox, Sent, Drafts, Archive)...";
        pushLog("step", methodDesc, {
          accountId: acc.id,
          accountLabel: accProg.label,
          provider: acc.provider,
        });

        let accSucceeded = false;
        let batches = 0;
        const maxBatches = 40; // Up to 2,000 messages per continuous catch-up run

        try {
          while (!get().syncCancelRequested && batches < maxBatches) {
            batches++;
            accProg.batchCount = batches;
            set({
              syncProgress: {
                accountName: acc.displayName,
                newTotal: totalNew,
                remaining: get().syncProgress?.remaining || 0,
              },
            });
            if (batches > 1) {
              pushLog("step", `Fetching batch #${batches}...`, {
                accountId: acc.id,
                accountLabel: accProg.label,
                provider: acc.provider,
              });
            }
            const outcome = await syncConnectedAccount(adapter, acc);
            totalFetched += outcome.fetchedCount;
            totalNew += outcome.newCount;
            accProg.fetchedCount += outcome.fetchedCount;
            accProg.newCount += outcome.newCount;
            accProg.remainingCount = outcome.remainingCount || 0;
            snapshot.totalFetched = totalFetched;
            snapshot.totalNew = totalNew;
            accSucceeded = true;

            const remaining = outcome.remainingCount || 0;
            pushLog(
              outcome.newCount > 0 ? "success" : "info",
              `Batch #${batches}: fetched ${outcome.fetchedCount}, new ${outcome.newCount}${
                remaining > 0 ? ` (${remaining} remaining)` : ""
              }.`,
              {
                accountId: acc.id,
                accountLabel: accProg.label,
                provider: acc.provider,
              }
            );

            const [messages, folderCounts, mailFolders] = await Promise.all([
              adapter.listMessages(get().folderFilter, get().providerFilter, get().searchQuery),
              adapter.getFolderCounts(),
              adapter.listMailFolders(),
            ]);
            set({
              messages,
              folderCounts,
              mailFolders,
              syncProgress: {
                accountName: acc.displayName,
                newTotal: totalNew,
                remaining,
              },
            });

            // Stop looping for this account if caught up or no progress
            if (remaining === 0 || outcome.fetchedCount === 0) {
              break;
            }
          }
          if (get().syncCancelRequested) {
            accProg.status = "stopped";
            pushLog("warn", `Paused by user after ${accProg.batchCount} batch(es) (+${accProg.newCount} new).`, {
              accountId: acc.id,
              accountLabel: accProg.label,
              provider: acc.provider,
            });
          } else if (accSucceeded) {
            succeeded++;
            accProg.status = "done";
            pushLog(
              "success",
              accProg.newCount > 0
                ? `Completed: +${accProg.newCount} new (${accProg.fetchedCount} fetched).`
                : `Up to date (0 new messages).`,
              {
                accountId: acc.id,
                accountLabel: accProg.label,
                provider: acc.provider,
              }
            );
          }
        } catch (accErr: unknown) {
          const detail = formatErrorDetail(accErr);
          const firstLine = detail.split(/\r?\n/)[0] || detail;
          accProg.status = "error";
          accProg.error = firstLine;
          errors.push(`[${acc.displayName}] ${detail}`);
          pushLog("error", `Failed: ${firstLine}`, {
            accountId: acc.id,
            accountLabel: accProg.label,
            provider: acc.provider,
            detail,
          });
        }
      }

      const wasCancelled = get().syncCancelRequested;
      const nowTime = new Date().toTimeString().slice(0, 5);
      set({
        syncProgress: null,
        syncCancelRequested: false,
        lastSyncSummary: {
          newCount: totalNew,
          fetchedCount: totalFetched,
          syncedAt: nowTime,
        },
      });

      // Auto-apply enabled Mail Rules (with autoApplyOnSync) on newly synced Inbox messages
      let autoRuleMoved = 0;
      if (totalNew > 0) {
        try {
          const ruleCfg = loadMailRuleConfig();
          if (
            ruleCfg.autoApplyGlobal &&
            ruleCfg.rules.some((r) => r.enabled && r.autoApplyOnSync)
          ) {
            pushLog("step", "Evaluating auto-apply Mail Rules on Inbox...");
            const inboxMsgs = await adapter.listMessages("inbox");
            const summary = await executeMailRules(ruleCfg.rules, inboxMsgs, adapter, {
              onlyAutoApply: true,
            });
            autoRuleMoved = summary.movedCount;
            if (summary.matchedCount > 0) {
              await get().refreshMailWorkspace();
            }
            pushLog(
              "info",
              `Mail Rules evaluated: ${summary.matchedCount} matched, ${summary.movedCount} moved.`
            );
          }
        } catch (ruleErr: unknown) {
          pushLog("warn", `Mail Rules evaluation skipped: ${formatErrorDetail(ruleErr)}`);
        }
      }

      const finalSummary = wasCancelled
        ? `Sync stopped by user — +${totalNew} new (${succeeded}/${targetAccounts.length} accounts completed).`
        : errors.length > 0
        ? `Completed with ${errors.length} error(s) — +${totalNew} new (${succeeded}/${targetAccounts.length} accounts succeeded).`
        : totalNew > 0
        ? `Completed — +${totalNew} new message(s) across ${succeeded}/${targetAccounts.length} account(s).`
        : `Up to date — 0 new messages (${succeeded}/${targetAccounts.length} accounts checked).`;

      snapshot.isRunning = false;
      snapshot.wasCancelled = wasCancelled;
      snapshot.finishedAt = nowHms();
      snapshot.summary = finalSummary;
      pushLog(
        errors.length > 0 ? "error" : wasCancelled ? "warn" : "success",
        finalSummary
      );

      if (errors.length > 0 && !silent) {
        get().reportError(
          succeeded > 0 ? "Partial Mail Sync Error" : "Mail Sync Error",
          errors.join("\n\n"),
          `Synced ${succeeded}/${accounts.length} account(s) (+${totalNew} new)`
        );
      } else if (!silent || totalNew > 0) {
        const ruleSuffix =
          autoRuleMoved > 0 ? ` · Rules moved ${autoRuleMoved}` : "";
        get().showToast(
          wasCancelled
            ? `Sync paused (+${totalNew} new mail(s) downloaded).${ruleSuffix}`
            : totalNew > 0
            ? `Synced +${totalNew} new mail(s) across ${accounts.length} account(s).${ruleSuffix}`
            : `Up to date — 0 new mails.`
        );
      }
    } finally {
      if (unlistenBackendLog) {
        try {
          unlistenBackendLog();
        } catch {
          // ignore
        }
      }
      if (snapshot.isRunning) {
        snapshot.isRunning = false;
        snapshot.finishedAt = nowHms();
        publishSnapshot();
      }
      set({ busy: false, syncProgress: null, syncCancelRequested: false });
    }
  },

  setFolderFilter: async (folder) => {
    const adapter = getPlatformAdapter();
    const seq = ++LIST_LOAD_SEQ;
    const prevFolders = get().mailFolders;
    const prevCounts = get().folderCounts;
    const prevQuery = get().searchQuery;
    // If an All-Folders scoped search (e.g. Alt+S+S) is active, clear it on explicit folder switch
    // so clicking a specific folder always displays that folder's messages.
    const effectiveQuery =
      prevQuery.includes('"scope":"all"') ? "" : prevQuery;
    const matchedFolder = prevFolders.find((f) => f.id === folder);
    const label = matchedFolder?.name || (folder === "inbox" ? "Inbox" : folder);
    const expectedCount =
      matchedFolder?.count ??
      (folder === "inbox"
        ? prevCounts.inbox
        : folder === "draft"
          ? prevCounts.draft
          : folder === "sent"
            ? prevCounts.sent
            : folder === "archive"
              ? prevCounts.archive
              : folder === "saved"
                ? prevCounts.saved
                : folder === "spam"
                  ? prevCounts.spam
                  : folder === "trash"
                    ? prevCounts.trash
                    : 0);

    set({
      folderFilter: folder,
      searchQuery: effectiveQuery,
      listLoading: { label, expectedCount, startedAt: Date.now() },
    });
    try {
      // Only fetch the target folder's messages (no redundant full-DB count scans on folder switch!)
      const messages = await adapter.listMessages(
        folder,
        get().providerFilter,
        effectiveQuery
      );
      if (seq !== LIST_LOAD_SEQ) return;
      const nextId = messages[0]?.id || null;
      set({
        messages,
        selectedMessageId: nextId,
        selectedMessageDetail: nextId ? get().selectedMessageDetail : null,
        listLoading: null,
      });
      get().loadMessageDetail(nextId);
    } catch (err: unknown) {
      if (seq === LIST_LOAD_SEQ) {
        set({ listLoading: null });
      }
      get().reportError("Load Folder Error", err, `Folder: ${label}`);
    }
  },

  createMailFolder: async (name, parentId = null, icon = null) => {
    const adapter = getPlatformAdapter();
    try {
      const created = await adapter.createMailFolder(name, parentId, icon);
      const [mailFolders, outbox] = await Promise.all([
        adapter.listMailFolders(),
        adapter.getSyncOutboxSummary(),
      ]);
      set({ mailFolders, outbox });
      get().showToast(`Created folder "${created.name}".`);

      let currentFolderId = created.id;
      const folderName = created.name;
      const folderParentId = parentId ?? null;
      const folderIcon = icon ?? null;
      get().pushUndoAction({
        label: `Create folder "${folderName}"`,
        undo: async () => {
          await adapter.deleteMailFolder(currentFolderId, "inbox");
          await get().refreshMailWorkspace();
        },
        redo: async () => {
          const recreated = await adapter.createMailFolder(
            folderName,
            folderParentId,
            folderIcon
          );
          currentFolderId = recreated.id;
          await get().refreshMailWorkspace();
        },
      });
    } catch (err: unknown) {
      get().reportError("Create Folder Error", err);
    }
  },

  renameMailFolder: async (folderId, newName) => {
    const adapter = getPlatformAdapter();
    const prevName = get().mailFolders.find((f) => f.id === folderId)?.name || "";
    const cleanNewName = newName.trim();
    try {
      await adapter.renameMailFolder(folderId, cleanNewName);
      const [mailFolders, outbox] = await Promise.all([
        adapter.listMailFolders(),
        adapter.getSyncOutboxSummary(),
      ]);
      set({ mailFolders, outbox });
      get().showToast(`Renamed folder to "${cleanNewName}".`);

      if (prevName && prevName !== cleanNewName) {
        get().pushUndoAction({
          label: `Rename folder "${prevName}" → "${cleanNewName}"`,
          undo: async () => {
            await adapter.renameMailFolder(folderId, prevName);
            await get().refreshMailWorkspace();
          },
          redo: async () => {
            await adapter.renameMailFolder(folderId, cleanNewName);
            await get().refreshMailWorkspace();
          },
        });
      }
    } catch (err: unknown) {
      get().reportError("Rename Folder Error", err);
    }
  },

  updateMailFolderIcon: async (folderId, icon) => {
    const adapter = getPlatformAdapter();
    try {
      await adapter.updateMailFolderIcon(folderId, icon);
      const [mailFolders, outbox] = await Promise.all([
        adapter.listMailFolders(),
        adapter.getSyncOutboxSummary(),
      ]);
      set({ mailFolders, outbox });
      get().showToast("Updated folder icon.");
    } catch (err: unknown) {
      get().reportError("Update Folder Icon Error", err);
    }
  },

  reorderMailFolder: async (folderId, direction) => {
    const adapter = getPlatformAdapter();
    try {
      await adapter.reorderMailFolder(folderId, direction);
      const [mailFolders, outbox] = await Promise.all([
        adapter.listMailFolders(),
        adapter.getSyncOutboxSummary(),
      ]);
      set({ mailFolders, outbox });
    } catch (err: unknown) {
      get().reportError("Reorder Folder Error", err);
    }
  },

  moveMailFolder: async (folderId, newParentId, targetIndex = null) => {
    const adapter = getPlatformAdapter();
    try {
      await adapter.moveMailFolder(folderId, newParentId, targetIndex);
      const [mailFolders, outbox] = await Promise.all([
        adapter.listMailFolders(),
        adapter.getSyncOutboxSummary(),
      ]);
      set({ mailFolders, outbox });
    } catch (err: unknown) {
      get().reportError("Move Folder Error", err);
    }
  },

  saveDraft: async (request) => {
    const adapter = getPlatformAdapter();
    try {
      const id = await adapter.saveDraft(request);
      const [messages, folderCounts, mailFolders] = await Promise.all([
        adapter.listMessages(get().folderFilter, get().providerFilter, get().searchQuery),
        adapter.getFolderCounts(),
        adapter.listMailFolders(),
      ]);
      set({ messages, folderCounts, mailFolders });
      return id;
    } catch (err: unknown) {
      get().reportError("Save Draft Error", err);
      return null;
    }
  },

  sendSmtpMail: async (request) => {
    const adapter = getPlatformAdapter();
    set({ busy: true, lastError: null });
    try {
      await adapter.sendSmtpMail(request);
      const [messages, folderCounts, mailFolders] = await Promise.all([
        adapter.listMessages(get().folderFilter, get().providerFilter, get().searchQuery),
        adapter.getFolderCounts(),
        adapter.listMailFolders(),
      ]);
      set({ messages, folderCounts, mailFolders });
      get().showToast(`Sent email to ${request.to.join(", ")} (saved to Sent).`);
      return true;
    } catch (err: unknown) {
      get().reportError("Send Email Error", err, `To: ${request.to.join(", ")}`);
      return false;
    } finally {
      set({ busy: false });
    }
  },

  deleteMailFolder: async (folderId, moveTo = "trash", preferredNextFolderId) => {
    const adapter = getPlatformAdapter();
    const prevFolders = get().mailFolders;
    const prevFolder = prevFolders.find((f) => f.id === folderId) || null;

    // Collect folderId + any descendant subfolders so we can remove them optimistically from sidebar
    const removedIds = new Set<string>([folderId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of prevFolders) {
        if (f.parentId && removedIds.has(f.parentId) && !removedIds.has(f.id)) {
          removedIds.add(f.id);
          changed = true;
        }
      }
    }

    const optimisticFolders = prevFolders.filter((f) => !removedIds.has(f.id));
    const curFolderBeforeDelete = get().folderFilter;
    const isDeletingCurrentFolder = removedIds.has(curFolderBeforeDelete);
    const optimisticNextFolder: TriageFolder = isDeletingCurrentFolder
      ? preferredNextFolderId && !removedIds.has(preferredNextFolderId)
        ? preferredNextFolderId
        : "inbox"
      : curFolderBeforeDelete;

    // Immediately remove deleted folder(s) from sidebar so user cannot click a ghost folder while DB runs
    const seq = isDeletingCurrentFolder ? ++LIST_LOAD_SEQ : LIST_LOAD_SEQ;
    set({
      mailFolders: optimisticFolders,
      ...(isDeletingCurrentFolder
        ? {
            folderFilter: optimisticNextFolder,
            messages: [],
            selectedMessageId: null,
            selectedMessageDetail: null,
          }
        : {}),
    });

    try {
      const folderMsgIds =
        prevFolder && prevFolder.count > 0
          ? (await adapter.listMessages(folderId, "all", "")).map((m) => m.id)
          : [];

      const movedCount = await adapter.deleteMailFolder(folderId, moveTo);
      const [folderCounts, mailFolders, outbox] = await Promise.all([
        adapter.getFolderCounts(),
        adapter.listMailFolders(),
        adapter.getSyncOutboxSummary(),
      ]);

      const validFolderIds = new Set([
        "inbox",
        "draft",
        "sent",
        "archive",
        "saved",
        "spam",
        "trash",
        ...mailFolders.map((f) => f.id),
      ]);
      const latestFolder = get().folderFilter;
      const nextFolder: TriageFolder = validFolderIds.has(latestFolder)
        ? latestFolder
        : preferredNextFolderId && validFolderIds.has(preferredNextFolderId)
          ? preferredNextFolderId
          : "inbox";

      set({ folderCounts, mailFolders, outbox });

      // Only reload the message list if the user hasn't already switched to another folder meanwhile
      if (isDeletingCurrentFolder && seq === LIST_LOAD_SEQ) {
        const messages = await adapter.listMessages(
          nextFolder,
          get().providerFilter,
          get().searchQuery
        );
        if (seq === LIST_LOAD_SEQ) {
          const nextMsgId = messages[0]?.id || null;
          set({
            folderFilter: nextFolder,
            messages,
            selectedMessageId: nextMsgId,
            selectedMessageDetail: nextMsgId ? get().selectedMessageDetail : null,
          });
          get().loadMessageDetail(nextMsgId);
        }
      }

      const destLabel =
        moveTo === "trash" ? "Trash" : moveTo === "archive" ? "Archive" : "Inbox";
      get().showToast(
        movedCount > 0
          ? `Deleted folder (${movedCount} message(s) moved to ${destLabel}).`
          : "Deleted folder."
      );

      if (prevFolder) {
        let currentId = prevFolder.id;
        const fName = prevFolder.name;
        const fParent = prevFolder.parentId ?? null;
        const fIcon = prevFolder.icon ?? null;
        get().pushUndoAction({
          label: `Delete folder "${fName}"`,
          undo: async () => {
            const restored = await adapter.createMailFolder(fName, fParent, fIcon);
            currentId = restored.id;
            if (folderMsgIds.length > 0) {
              await adapter.moveMessagesToFolder(folderMsgIds, currentId);
            }
            await get().refreshMailWorkspace();
          },
          redo: async () => {
            await adapter.deleteMailFolder(currentId, moveTo);
            await get().refreshMailWorkspace();
          },
        });
      }
    } catch (err: unknown) {
      // Restore folders on failure
      set({ mailFolders: prevFolders });
      get().reportError("Delete Folder Error", err);
    }
  },

  autoOrganizeInbox: async () => {
    const adapter = getPlatformAdapter();
    set({ busy: true, lastError: null });
    try {
      const res = await adapter.autoOrganizeInbox();
      const [messages, folderCounts, mailFolders] = await Promise.all([
        adapter.listMessages(get().folderFilter, get().providerFilter, get().searchQuery),
        adapter.getFolderCounts(),
        adapter.listMailFolders(),
      ]);
      const nextId = messages[0]?.id || null;
      set({
        messages,
        folderCounts,
        mailFolders,
        selectedMessageId: nextId,
      });
      get().loadMessageDetail(nextId);
      if (res.movedCount === 0) {
        get().showToast("No emails in All to auto-classify.");
      } else {
        get().showToast(
          `Auto-classified ${res.movedCount} mail(s) into temporary folders under "Auto Classified".`
        );
      }
    } catch (err: unknown) {
      get().reportError("Auto-Classify Error", err);
    } finally {
      set({ busy: false });
    }
  },

  resetAutoOrganized: async () => {
    const adapter = getPlatformAdapter();
    set({ busy: true, lastError: null });
    try {
      const movedBack = await adapter.resetAutoOrganized();
      const nextFolder = get().folderFilter.startsWith("fld_auto_")
        ? "inbox"
        : get().folderFilter;
      const [messages, folderCounts, mailFolders] = await Promise.all([
        adapter.listMessages(nextFolder, get().providerFilter, get().searchQuery),
        adapter.getFolderCounts(),
        adapter.listMailFolders(),
      ]);
      const nextId = messages[0]?.id || null;
      set({
        folderFilter: nextFolder,
        messages,
        folderCounts,
        mailFolders,
        selectedMessageId: nextId,
      });
      get().loadMessageDetail(nextId);
      get().showToast(
        `Returned ${movedBack} auto-classified mail(s) back to Inbox and removed temporary folders.`
      );
    } catch (err: unknown) {
      get().reportError("Reset Auto-Classified Error", err);
    } finally {
      set({ busy: false });
    }
  },

  setProviderFilter: async (provider) => {
    const adapter = getPlatformAdapter();
    const seq = ++LIST_LOAD_SEQ;
    set({
      providerFilter: provider,
      listLoading: {
        label: `Filter: ${provider}`,
        expectedCount: get().messages.length,
        startedAt: Date.now(),
      },
    });
    try {
      const messages = await adapter.listMessages(
        get().folderFilter,
        provider,
        get().searchQuery
      );
      if (seq !== LIST_LOAD_SEQ) return;
      const nextId = messages[0]?.id || null;
      set({
        messages,
        selectedMessageId: nextId,
        listLoading: null,
      });
      get().loadMessageDetail(nextId);
    } catch {
      if (seq === LIST_LOAD_SEQ) set({ listLoading: null });
    }
  },

  setSearchQuery: async (query) => {
    const adapter = getPlatformAdapter();
    const seq = ++LIST_LOAD_SEQ;
    set({
      searchQuery: query,
      listLoading: {
        label: query ? `Searching "${query}"` : "Loading folder",
        expectedCount: get().messages.length,
        startedAt: Date.now(),
      },
    });
    try {
      const messages = await adapter.listMessages(
        get().folderFilter,
        get().providerFilter,
        query
      );
      if (seq !== LIST_LOAD_SEQ) return;
      set({ messages, listLoading: null });
    } catch {
      if (seq === LIST_LOAD_SEQ) set({ listLoading: null });
    }
  },

  setMessagesRead: async (messageIds, isUnread) => {
    if (messageIds.length === 0) return;
    const adapter = getPlatformAdapter();
    const idSet = new Set(messageIds);
    // Optimistic instant UI update + cache sync
    set((state) => ({
      messages: state.messages.map((m) =>
        idSet.has(m.id) ? { ...m, isUnread } : m
      ),
      selectedMessageDetail:
        state.selectedMessageDetail && idSet.has(state.selectedMessageDetail.id)
          ? { ...state.selectedMessageDetail, isUnread }
          : state.selectedMessageDetail,
    }));
    for (const id of messageIds) {
      const cached = MESSAGE_DETAIL_CACHE.get(id);
      if (cached) MESSAGE_DETAIL_CACHE.set(id, { ...cached, isUnread });
    }
    try {
      await adapter.setMessagesRead(messageIds, isUnread);
      const [folderCounts, mailFolders] = await Promise.all([
        adapter.getFolderCounts(),
        adapter.listMailFolders(),
      ]);
      set({ folderCounts, mailFolders });
    } catch (err: unknown) {
      get().reportError("Update Read Status Error", err);
    }
  },

  setMessagesStarred: async (messageIds, isStarred) => {
    if (messageIds.length === 0) return;
    const adapter = getPlatformAdapter();
    const idSet = new Set(messageIds);
    set((state) => ({
      messages: state.messages.map((m) =>
        idSet.has(m.id) ? { ...m, isStarred } : m
      ),
      selectedMessageDetail:
        state.selectedMessageDetail && idSet.has(state.selectedMessageDetail.id)
          ? { ...state.selectedMessageDetail, isStarred }
          : state.selectedMessageDetail,
    }));
    for (const id of messageIds) {
      const cached = MESSAGE_DETAIL_CACHE.get(id);
      if (cached) MESSAGE_DETAIL_CACHE.set(id, { ...cached, isStarred });
    }
    try {
      await adapter.setMessagesStarred(messageIds, isStarred);
    } catch (err: unknown) {
      get().reportError("Update Important Status Error", err);
    }
  },

  setMessageTags: async (messageId, tags) => {
    const adapter = getPlatformAdapter();
    set((state) => ({
      messages: state.messages.map((m) =>
        m.id === messageId ? { ...m, tags } : m
      ),
      selectedMessageDetail:
        state.selectedMessageDetail && state.selectedMessageDetail.id === messageId
          ? { ...state.selectedMessageDetail, tags }
          : state.selectedMessageDetail,
    }));
    const cached = MESSAGE_DETAIL_CACHE.get(messageId);
    if (cached) MESSAGE_DETAIL_CACHE.set(messageId, { ...cached, tags });
    try {
      const saved = await adapter.setMessageTags(messageId, tags);
      set((state) => ({
        messages: state.messages.map((m) =>
          m.id === messageId ? { ...m, tags: saved } : m
        ),
        selectedMessageDetail:
          state.selectedMessageDetail && state.selectedMessageDetail.id === messageId
            ? { ...state.selectedMessageDetail, tags: saved }
            : state.selectedMessageDetail,
      }));
    } catch (err: unknown) {
      get().reportError("Update Tags Error", err);
    }
  },

  moveMessagesToFolder: async (messageIds, targetFolder, preferredNextId) => {
    if (messageIds.length === 0) return;
    const adapter = getPlatformAdapter();
    const prevState = get();
    const removeSet = new Set(messageIds);
    const prevMessages = prevState.messages;
    const prevOrderedIds = prevMessages.map((m) => m.id);
    const prevSelectedId = prevState.selectedMessageId;
    const prevFolderCounts = prevState.folderCounts;
    const prevMailFolders = prevState.mailFolders;

    // 1) Optimistically compute next list, neighbor selection & folder counts (0ms UI response!)
    const removedMsgs = prevMessages.filter((m) => removeSet.has(m.id));
    const isMovingOutOfCurrent = targetFolder !== prevState.folderFilter;
    const nextMessages = isMovingOutOfCurrent
      ? prevMessages.filter((m) => !removeSet.has(m.id))
      : prevMessages;
    const nextIdSet = new Set(nextMessages.map((m) => m.id));

    let nextSelectedId: string | null = null;
    if (preferredNextId && nextIdSet.has(preferredNextId)) {
      nextSelectedId = preferredNextId;
    } else if (prevSelectedId && nextIdSet.has(prevSelectedId)) {
      nextSelectedId = prevSelectedId;
    } else {
      const anchorId =
        prevSelectedId && prevOrderedIds.includes(prevSelectedId)
          ? prevSelectedId
          : messageIds.find((id) => prevOrderedIds.includes(id)) || null;
      const anchorIdx = anchorId ? prevOrderedIds.indexOf(anchorId) : -1;
      if (anchorIdx >= 0) {
        for (let i = anchorIdx + 1; i < prevOrderedIds.length; i++) {
          if (nextIdSet.has(prevOrderedIds[i])) {
            nextSelectedId = prevOrderedIds[i];
            break;
          }
        }
        if (!nextSelectedId) {
          for (let i = anchorIdx - 1; i >= 0; i--) {
            if (nextIdSet.has(prevOrderedIds[i])) {
              nextSelectedId = prevOrderedIds[i];
              break;
            }
          }
        }
      }
      if (!nextSelectedId) {
        nextSelectedId = nextMessages[0]?.id || null;
      }
    }

    // Optimistic folder count delta
    const movedCount = removedMsgs.length || messageIds.length;
    const movedUnread = removedMsgs.filter((m) => m.isUnread).length;
    const nextCounts = { ...prevFolderCounts };
    const adjustSysCount = (folder: string, deltaTotal: number, deltaUnread: number) => {
      if (folder === "inbox") {
        nextCounts.inbox = Math.max(0, nextCounts.inbox + deltaTotal);
        nextCounts.unreadInbox = Math.max(0, (nextCounts.unreadInbox ?? 0) + deltaUnread);
      } else if (folder === "draft") {
        nextCounts.draft = Math.max(0, nextCounts.draft + deltaTotal);
        nextCounts.unreadDraft = Math.max(0, (nextCounts.unreadDraft ?? 0) + deltaUnread);
      } else if (folder === "sent") {
        nextCounts.sent = Math.max(0, nextCounts.sent + deltaTotal);
        nextCounts.unreadSent = Math.max(0, (nextCounts.unreadSent ?? 0) + deltaUnread);
      } else if (folder === "archive") {
        nextCounts.archive = Math.max(0, nextCounts.archive + deltaTotal);
        nextCounts.unreadArchive = Math.max(0, (nextCounts.unreadArchive ?? 0) + deltaUnread);
      } else if (folder === "saved") {
        nextCounts.saved = Math.max(0, nextCounts.saved + deltaTotal);
        nextCounts.unreadSaved = Math.max(0, (nextCounts.unreadSaved ?? 0) + deltaUnread);
      } else if (folder === "spam") {
        nextCounts.spam = Math.max(0, nextCounts.spam + deltaTotal);
        nextCounts.unreadSpam = Math.max(0, (nextCounts.unreadSpam ?? 0) + deltaUnread);
      } else if (folder === "trash") {
        nextCounts.trash = Math.max(0, nextCounts.trash + deltaTotal);
        nextCounts.unreadTrash = Math.max(0, (nextCounts.unreadTrash ?? 0) + deltaUnread);
      }
    };
    if (isMovingOutOfCurrent) {
      adjustSysCount(prevState.folderFilter, -movedCount, -movedUnread);
      adjustSysCount(targetFolder, movedCount, movedUnread);
    }
    const nextMailFolders = prevMailFolders.map((f) => {
      if (!isMovingOutOfCurrent) return f;
      if (f.id === prevState.folderFilter) {
        return {
          ...f,
          count: Math.max(0, f.count - movedCount),
          unreadCount: Math.max(0, (f.unreadCount ?? 0) - movedUnread),
        };
      }
      if (f.id === targetFolder) {
        return {
          ...f,
          count: f.count + movedCount,
          unreadCount: (f.unreadCount ?? 0) + movedUnread,
        };
      }
      return f;
    });

    const cachedNextDetail = nextSelectedId
      ? MESSAGE_DETAIL_CACHE.get(nextSelectedId) || null
      : null;

    set({
      messages: nextMessages,
      folderCounts: nextCounts,
      mailFolders: nextMailFolders,
      selectedMessageId: nextSelectedId,
      selectedMessageDetail:
        nextSelectedId === prevSelectedId
          ? prevState.selectedMessageDetail
          : cachedNextDetail,
    });
    if (nextSelectedId && !cachedNextDetail) {
      void get().loadMessageDetail(nextSelectedId);
    }

    const targetName =
      prevMailFolders.find((f) => f.id === targetFolder)?.name || targetFolder;
    get().showToast(`Moved ${movedCount} message(s) to "${targetName}".`);

    // 2) Persist to SQLite asynchronously (no full listMessages reload!)
    const prevFolderGroups = new Map<TriageFolder, string[]>();
    for (const id of messageIds) {
      const found = prevMessages.find((m) => m.id === id);
      const origFolder: TriageFolder =
        found?.triageFolder || (prevState.folderFilter !== "all" ? prevState.folderFilter : "inbox");
      if (origFolder !== targetFolder) {
        const arr = prevFolderGroups.get(origFolder) || [];
        arr.push(id);
        prevFolderGroups.set(origFolder, arr);
      }
    }

    try {
      await adapter.moveMessagesToFolder(messageIds, targetFolder);
      // Reconcile exact folder counts in background without blocking subsequent Delete keys
      Promise.all([adapter.getFolderCounts(), adapter.listMailFolders()])
        .then(([exactCounts, exactFolders]) => {
          set({ folderCounts: exactCounts, mailFolders: exactFolders });
        })
        .catch(() => {});

      if (prevFolderGroups.size > 0) {
        const idsCopy = [...messageIds];
        const groupsSnapshot = Array.from(prevFolderGroups.entries());
        const actionLabel =
          targetFolder === "trash"
            ? `Delete ${movedCount} message(s)`
            : `Move ${movedCount} message(s) to "${targetName}"`;
        get().pushUndoAction({
          label: actionLabel,
          undo: async () => {
            for (const [origFolder, ids] of groupsSnapshot) {
              await adapter.moveMessagesToFolder(ids, origFolder);
            }
            await get().refreshMailWorkspace();
          },
          redo: async () => {
            await adapter.moveMessagesToFolder(idsCopy, targetFolder);
            await get().refreshMailWorkspace();
          },
        });
      }
    } catch (err: unknown) {
      // Roll back on DB failure
      set({
        messages: prevMessages,
        folderCounts: prevFolderCounts,
        mailFolders: prevMailFolders,
        selectedMessageId: prevSelectedId,
      });
      get().reportError("Move Message Error", err, `Target: ${targetFolder}`);
    }
  },

  permanentlyDeleteMessages: async (messageIds, preferredNextId) => {
    if (messageIds.length === 0) return;
    const adapter = getPlatformAdapter();
    const prevState = get();
    const removeSet = new Set(messageIds);
    const prevMessages = prevState.messages;
    const prevOrderedIds = prevMessages.map((m) => m.id);
    const prevSelectedId = prevState.selectedMessageId;
    const prevFolderCounts = prevState.folderCounts;
    const prevMailFolders = prevState.mailFolders;

    const removedMsgs = prevMessages.filter((m) => removeSet.has(m.id));
    const nextMessages = prevMessages.filter((m) => !removeSet.has(m.id));
    const nextIdSet = new Set(nextMessages.map((m) => m.id));

    let nextSelectedId: string | null = null;
    if (preferredNextId && nextIdSet.has(preferredNextId)) {
      nextSelectedId = preferredNextId;
    } else if (prevSelectedId && nextIdSet.has(prevSelectedId)) {
      nextSelectedId = prevSelectedId;
    } else {
      const anchorId =
        prevSelectedId && prevOrderedIds.includes(prevSelectedId)
          ? prevSelectedId
          : messageIds.find((id) => prevOrderedIds.includes(id)) || null;
      const anchorIdx = anchorId ? prevOrderedIds.indexOf(anchorId) : -1;
      if (anchorIdx >= 0) {
        for (let i = anchorIdx + 1; i < prevOrderedIds.length; i++) {
          if (nextIdSet.has(prevOrderedIds[i])) {
            nextSelectedId = prevOrderedIds[i];
            break;
          }
        }
        if (!nextSelectedId) {
          for (let i = anchorIdx - 1; i >= 0; i--) {
            if (nextIdSet.has(prevOrderedIds[i])) {
              nextSelectedId = prevOrderedIds[i];
              break;
            }
          }
        }
      }
      if (!nextSelectedId) {
        nextSelectedId = nextMessages[0]?.id || null;
      }
    }

    const removedCount = removedMsgs.length || messageIds.length;
    const removedUnread = removedMsgs.filter((m) => m.isUnread).length;
    const nextCounts = { ...prevFolderCounts };
    if (prevState.folderFilter === "trash") {
      nextCounts.trash = Math.max(0, nextCounts.trash - removedCount);
      nextCounts.unreadTrash = Math.max(0, (nextCounts.unreadTrash ?? 0) - removedUnread);
    }
    const nextMailFolders = prevMailFolders.map((f) =>
      f.id === prevState.folderFilter
        ? {
            ...f,
            count: Math.max(0, f.count - removedCount),
            unreadCount: Math.max(0, (f.unreadCount ?? 0) - removedUnread),
          }
        : f
    );

    for (const id of messageIds) {
      MESSAGE_DETAIL_CACHE.delete(id);
    }
    const cachedNextDetail = nextSelectedId
      ? MESSAGE_DETAIL_CACHE.get(nextSelectedId) || null
      : null;

    set({
      messages: nextMessages,
      folderCounts: nextCounts,
      mailFolders: nextMailFolders,
      selectedMessageId: nextSelectedId,
      selectedMessageDetail:
        nextSelectedId === prevSelectedId
          ? prevState.selectedMessageDetail
          : cachedNextDetail,
    });
    if (nextSelectedId && !cachedNextDetail) {
      void get().loadMessageDetail(nextSelectedId);
    }
    get().showToast(`Permanently deleted ${removedCount} message(s).`);

    try {
      await adapter.permanentlyDeleteMessages(messageIds);
      Promise.all([adapter.getFolderCounts(), adapter.listMailFolders()])
        .then(([exactCounts, exactFolders]) => {
          set({ folderCounts: exactCounts, mailFolders: exactFolders });
        })
        .catch(() => {});
    } catch (err: unknown) {
      set({
        messages: prevMessages,
        folderCounts: prevFolderCounts,
        mailFolders: prevMailFolders,
        selectedMessageId: prevSelectedId,
      });
      get().reportError("Permanent Delete Error", err);
    }
  },

  emptyTrash: async () => {
    const adapter = getPlatformAdapter();
    try {
      const count = await adapter.emptyTrash();
      const [messages, folderCounts, mailFolders, outbox] = await Promise.all([
        adapter.listMessages(get().folderFilter, get().providerFilter, get().searchQuery),
        adapter.getFolderCounts(),
        adapter.listMailFolders(),
        adapter.getSyncOutboxSummary(),
      ]);
      set({
        messages,
        folderCounts,
        mailFolders,
        outbox,
        selectedMessageId: messages[0]?.id || null,
      });
      get().showToast(`Emptied Trash (${count} message(s) permanently removed).`);
    } catch (err: unknown) {
      get().reportError("Empty Trash Error", err);
    }
  },

  setSelectedMessageId: (id) => {
    if (!id) {
      set({ selectedMessageId: null, selectedMessageDetail: null, loadingMessageId: null });
      return;
    }
    const targetMsg = get().messages.find((m) => m.id === id);
    const shouldAutoRead =
      Boolean(targetMsg?.isUnread) && loadEmailPreferences().autoMarkReadOnSelect;
    const cached = MESSAGE_DETAIL_CACHE.get(id);
    if (cached) {
      // Refresh LRU position & update both fields in a single synchronous render
      const nextDetail = shouldAutoRead ? { ...cached, isUnread: false } : cached;
      cacheMessageDetail(nextDetail);
      set({ selectedMessageId: id, selectedMessageDetail: nextDetail, loadingMessageId: null });
    } else {
      set({ selectedMessageId: id, loadingMessageId: id });
      get().loadMessageDetail(id);
    }
    if (shouldAutoRead) {
      get().setMessagesRead([id], false);
    }
  },

  loadMessageDetail: async (id) => {
    if (!id) {
      set({ selectedMessageDetail: null, loadingMessageId: null });
      return;
    }
    const cached = MESSAGE_DETAIL_CACHE.get(id);
    if (cached) {
      cacheMessageDetail(cached);
      set({ selectedMessageDetail: cached, loadingMessageId: null });
      return;
    }
    set({ loadingMessageId: id });
    const adapter = getPlatformAdapter();
    try {
      const full = await adapter.getMessageById(id);
      if (full) {
        cacheMessageDetail(full);
        // Only apply if user hasn't already moved to another message
        if (get().selectedMessageId === id) {
          set({ selectedMessageDetail: full, loadingMessageId: null });
        }
      } else if (get().selectedMessageId === id) {
        set({ loadingMessageId: null });
      }
    } catch {
      if (get().selectedMessageId === id) {
        set({ loadingMessageId: null });
      }
    }
  },

  prefetchMessages: (ids) => {
    const adapter = getPlatformAdapter();
    for (const id of ids) {
      if (!id || MESSAGE_DETAIL_CACHE.has(id) || IN_FLIGHT_PREFETCH.has(id)) continue;
      IN_FLIGHT_PREFETCH.add(id);
      adapter
        .getMessageById(id)
        .then((full) => {
          if (full) cacheMessageDetail(full);
        })
        .catch(() => {})
        .finally(() => {
          IN_FLIGHT_PREFETCH.delete(id);
        });
    }
  },

  setCheckedMessageCount: (count) => set({ checkedMessageCount: count }),

  setSelectedProjectSpaceId: (id) => set({ selectedProjectSpaceId: id }),

  runIntakeWorkflow: async (message, selectedAttachmentIds, reviewMemo) => {
    const adapter = getPlatformAdapter();
    const space = get().projectSpaces.find((s) => s.id === get().selectedProjectSpaceId);
    if (!space) {
      get().showToast("Please select a target Project Space first.");
      return null;
    }

    set({ busy: true, lastError: null });
    try {
      const result = await adapter.executeIntake({
        message,
        projectSpace: space,
        selectedAttachmentIds,
        reviewMemo,
      });

      const [messages, folderCounts, intakeRecords, outbox] = await Promise.all([
        adapter.listMessages(get().folderFilter, get().providerFilter, get().searchQuery),
        adapter.getFolderCounts(),
        adapter.listIntakeRecords(get().provenanceProjectFilter, get().provenanceQuery),
        adapter.getSyncOutboxSummary(),
      ]);

      set({
        messages,
        folderCounts,
        intakeRecords,
        selectedProvenanceId: result.records[0]?.id || get().selectedProvenanceId,
        outbox,
      });

      get().showToast(
        `Saved ${result.records.length} file(s) to [${space.code}] folder & logged provenance to MarhNote!`
      );
      return result;
    } catch (err: unknown) {
      get().reportError(
        "Project Intake Error",
        err,
        `Project [${space.code}] -> ${space.mhzipyRootFolder}`
      );
      return null;
    } finally {
      set({ busy: false });
    }
  },

  refreshProvenance: async (projectFilter, query) => {
    const adapter = getPlatformAdapter();
    const nextProj = projectFilter ?? get().provenanceProjectFilter;
    const nextQuery = query ?? get().provenanceQuery;
    set({ provenanceProjectFilter: nextProj, provenanceQuery: nextQuery });
    const intakeRecords = await adapter.listIntakeRecords(nextProj, nextQuery);
    set({
      intakeRecords,
      selectedProvenanceId: intakeRecords[0]?.id || null,
    });
  },

  setSelectedProvenanceId: (id) => set({ selectedProvenanceId: id }),

  inspectLocalFileProvenance: async () => {
    const adapter = getPlatformAdapter();
    const picked = await adapter.pickFile();
    if (!picked) return;

    const match = await adapter.lookupFileProvenance(picked);
    if (match) {
      set({
        activeTab: "provenance",
        selectedProvenanceId: match.id,
      });
      get().showToast(
        `Provenance matched via SHA-256 / Path! Origin: ${match.senderName} (${match.provider})`
      );
    } else {
      get().showToast("No intake provenance record found for the selected file.");
    }
  },

  createLocalFileDropMessage: async (filePath, provider, senderOrg, subject) => {
    const adapter = getPlatformAdapter();
    const fileName = filePath.split(/[\\/]/).pop() || "attachment.dat";
    const isZip = fileName.toLowerCase().endsWith(".zip");
    const newMsg: UnifiedMessage = {
      id: `local-import-${Date.now()}`,
      provider,
      accountId: "local-import",
      externalId: `ext-${Date.now()}`,
      kind: provider === "ms-graph" ? "teams-chat" : "email",
      senderName: `${senderOrg} Contact`,
      senderAddress: `contact@${senderOrg.toLowerCase().replace(/[^a-z0-9]/g, "") || "partner"}.com`,
      senderOrg,
      subject,
      snippet: `Imported real local attachment (${fileName}) for Project Intake workflow...`,
      bodyText: `Real local file imported into Unified Inbox for Usecase 1 verification.\nSource Path: ${filePath}`,
      receivedAt: new Date().toISOString(),
      isUnread: true,
      deepLinkUrl: "",
      attachments: [
        {
          id: `att-${Date.now()}`,
          fileName,
          mimeType: isZip ? "application/zip" : "application/octet-stream",
          sizeBytes: 0,
          isArchive: isZip,
          sourceLocalPath: filePath,
          demoContent: null,
        },
      ],
      intakeCount: 0,
    };

    await adapter.insertMessage(newMsg);
    const [messages, folderCounts] = await Promise.all([
      adapter.listMessages("inbox", get().providerFilter, get().searchQuery),
      adapter.getFolderCounts(),
    ]);
    set({
      folderFilter: "inbox",
      messages,
      folderCounts,
      selectedMessageId: newMsg.id,
      activeTab: "inbox",
    });
    get().showToast(`Added "${fileName}" to Unified Inbox — ready for Project Intake!`);
  },

  saveProjectSpace: async (space) => {
    const adapter = getPlatformAdapter();
    await adapter.saveProjectSpace(space);
    const [projectSpaces, outbox] = await Promise.all([
      adapter.listProjectSpaces(),
      adapter.getSyncOutboxSummary(),
    ]);
    set({ projectSpaces, outbox, selectedProjectSpaceId: space.id });
    get().showToast(`Saved Project Space [${space.code}] ${space.name}`);
  },

  saveAccountAndSync: async (account, secretToken, syncNow) => {
    const adapter = getPlatformAdapter();
    set({ busy: true, lastError: null });
    try {
      await adapter.saveAccount(account, secretToken);
      const accounts = await adapter.listAccounts();
      set({ accounts });
      if (syncNow) {
        const outcome = await syncConnectedAccount(adapter, account);
        const [messages, folderCounts, mailFolders] = await Promise.all([
          adapter.listMessages(get().folderFilter, get().providerFilter, get().searchQuery),
          adapter.getFolderCounts(),
          adapter.listMailFolders(),
        ]);
        const nowTime = new Date().toTimeString().slice(0, 5);
        set({
          messages,
          folderCounts,
          mailFolders,
          lastSyncSummary: {
            newCount: outcome.newCount,
            fetchedCount: outcome.fetchedCount,
            syncedAt: nowTime,
          },
          selectedMessageId: messages[0]?.id || get().selectedMessageId,
        });
        if (outcome.fetchedCount === 0 && account.provider === "naver-personal") {
          get().showToast(
            `Connected to ${account.displayName}! (0 messages after your Naver POP3 cutoff time — send a new mail or adjust POP3 scope in Naver settings)`
          );
        } else {
          get().showToast(
            `Connected & synced +${outcome.newCount} new mail(s) (${outcome.fetchedCount} checked) from ${account.displayName}!`
          );
        }
      } else {
        get().showToast(`Saved account ${account.displayName} in encrypted vault.`);
      }
    } catch (err: unknown) {
      get().reportError(
        `Authentication / Sync Error (${account.displayName})`,
        err,
        `Provider: ${account.provider}, Account: ${account.email}`
      );
    } finally {
      set({ busy: false });
    }
  },

  deleteAccount: async (accountId) => {
    const adapter = getPlatformAdapter();
    try {
      await adapter.deleteAccount(accountId);
      const accounts = await adapter.listAccounts();
      set({ accounts });
      get().showToast("Removed account from vault.");
    } catch (err: unknown) {
      get().reportError("Remove Account Error", err, accountId);
    }
  },

  syncAccountById: async (account) => {
    const adapter = getPlatformAdapter();
    set({ busy: true, lastError: null });
    try {
      const outcome = await syncConnectedAccount(adapter, account);
      const [messages, folderCounts, mailFolders] = await Promise.all([
        adapter.listMessages(get().folderFilter, get().providerFilter, get().searchQuery),
        adapter.getFolderCounts(),
        adapter.listMailFolders(),
      ]);
      const nowTime = new Date().toTimeString().slice(0, 5);
      set({
        messages,
        folderCounts,
        mailFolders,
        lastSyncSummary: {
          newCount: outcome.newCount,
          fetchedCount: outcome.fetchedCount,
          syncedAt: nowTime,
        },
        selectedMessageId: messages[0]?.id || get().selectedMessageId,
      });
      if (outcome.fetchedCount === 0 && account.provider === "naver-personal") {
        get().showToast(
          `Synced ${account.displayName}: 0 messages exposed by Naver POP3 cutoff time.`
        );
      } else {
        get().showToast(
          outcome.newCount > 0
            ? `Synced +${outcome.newCount} new mail(s) (${outcome.fetchedCount} checked) from ${account.displayName}.`
            : `${account.displayName} is up to date — 0 new mails (${outcome.fetchedCount} checked).`
        );
      }
    } catch (err: unknown) {
      get().reportError(
        `Account Sync Error (${account.displayName})`,
        err,
        `Provider: ${account.provider}, Account: ${account.email}`
      );
    } finally {
      set({ busy: false });
    }
  },
}));
