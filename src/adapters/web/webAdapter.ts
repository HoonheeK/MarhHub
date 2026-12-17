import type { IPlatformAdapter } from "../types";
import type { UrlRedirectResolution } from "../../core/linkSecurity";
import { exportMessageToPdf } from "../../core/mailPdfExport";
import type {
  AttachmentMeta,
  AutoOrganizeResult,
  ChatHourlyStats,
  ChatMessageRecord,
  ChatParticipant,
  ChatRetentionCleanupResult,
  ChatRetentionPreview,
  ChatRoomRecord,
  ConnectedAccount,
  ContactExtractResult,
  ContactFolderRecord,
  ContactRecord,
  EmailMemoRecord,
  FileIntakeRecord,
  FolderCounts,
  IntakeRequest,
  IntakeResult,
  MailFolder,
  MailStorageCleanupResult,
  MailStorageStats,
  MailSyncOutcome,
  MarhNoteProjectSummary,
  NaverConnectionTestResult,
  NaverServerConfig,
  OutlookLocalAccount,
  OutlookLocalTestResult,
  ProjectSpace,
  SaveDraftRequest,
  SaveStorageLocationRequest,
  SendChatMessageRequest,
  SendMailRequest,
  StorageLocationConfig,
  SyncOutboxSummary,
  TriageFolder,
  UnifiedMessage,
} from "../../core/models";

const WEB_STORAGE_KEY = "marhhub_web_state_v1";

interface WebStateSnapshot {
  spaces: ProjectSpace[];
  messages: UnifiedMessage[];
  customFolders?: Array<{
    id: string;
    name: string;
    parentId?: string | null;
    icon?: string | null;
    sortOrder: number;
  }>;
  records: FileIntakeRecord[];
  accounts: ConnectedAccount[];
  outbox: SyncOutboxSummary["recentItems"];
}

function defaultWebSeed(): WebStateSnapshot {
  const now = new Date().toISOString();
  return {
    spaces: [
      {
        id: "019395a0-1001-7000-8000-000000000001",
        name: "NextGen Servo Controller",
        code: "PRJ-A",
        mhzipyRootFolder: "/cloud-vault/PRJ-A_NextGen_Controller",
        folderNamingRule: "date_sender",
        autoExtractZip: true,
        marhnoteWsDbPath: "/cloud-vault/marhnote/workspace.db",
        marhnoteProjectId: "proj-servo-2026",
        marhnoteProjectName: "NextGen Servo Controller",
        marhnoteIntakePageId: "page-intake-prj-a",
        updatedAt: now,
      },
    ],
    messages: [
      {
        id: "019395b0-2001-7000-8000-000000000101",
        provider: "naver-personal",
        accountId: "acc-naver-demo",
        externalId: "naver-uid-8841",
        kind: "email",
        senderName: "Minjun Kim (Manager)",
        senderAddress: "mj.kim@hanbit-tech.co.kr",
        senderOrg: "Hanbit Precision",
        subject: "[Urgent] Revised Quotation & BOM Sheet (Final_v3) for Servo Housing",
        snippet: "Attached revised unit pricing reflecting aluminum anodizing spec change...",
        bodyText:
          "Hello Team,\n\nPlease find attached the revised quotation (Final_v3) for the NextGen Servo Housing.\n(Running in Web Browser Mode via WebPlatformAdapter)",
        receivedAt: "2026-12-05T10:42:00+09:00",
        isUnread: true,
        deepLinkUrl: "https://mail.naver.com/v2/read/0/8841",
        attachments: [
          {
            id: "att-101-1",
            fileName: "Quotation_Final_v3.csv",
            mimeType: "text/csv",
            sizeBytes: 1840,
            isArchive: false,
            demoContent: "PartNo,UnitPrice_KRW\nHB-SV-101,48500\n",
          },
        ],
        intakeCount: 0,
      },
    ],
    records: [],
    accounts: [],
    outbox: [],
  };
}

/**
 * Browser / Cloud Sync Adapter (`WebPlatformAdapter`).
 * Proves 100% UI & Zustand Store reuse when compiled as a pure Web SPA (`npm run build:web`).
 * In Phase 2 production, `loadState`/`saveState` swap cleanly to `fetch('/api/v1/sync/...')` + WebSocket.
 */
export class WebPlatformAdapter implements IPlatformAdapter {
  public readonly env = "web-browser" as const;

  private loadState(): WebStateSnapshot {
    try {
      const raw = localStorage.getItem(WEB_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as WebStateSnapshot;
    } catch {
      // ignore storage errors
    }
    const seed = defaultWebSeed();
    this.saveState(seed);
    return seed;
  }

  private saveState(state: WebStateSnapshot): void {
    try {
      localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }

  async init(): Promise<string> {
    this.loadState();
    return "Browser LocalStorage + Sync Outbox Ready (Web Mode)";
  }

  async getStorageLocationConfig(): Promise<StorageLocationConfig> {
    const raw = localStorage.getItem("marhhub_web_storage_loc_v1");
    if (raw) {
      try {
        return JSON.parse(raw) as StorageLocationConfig;
      } catch {
        // ignore
      }
    }
    return {
      dataDir: "/browser-storage/marhhub",
      projectVaultDir: "/browser-storage/marhhub/ProjectVault",
      defaultDataDir: "/browser-storage/marhhub",
      defaultProjectVaultDir: "/browser-storage/marhhub/ProjectVault",
      setupCompleted: true,
    };
  }

  async saveStorageLocationConfig(
    request: SaveStorageLocationRequest
  ): Promise<StorageLocationConfig> {
    const next: StorageLocationConfig = {
      dataDir: request.dataDir || "/browser-storage/marhhub",
      projectVaultDir: request.projectVaultDir || "/browser-storage/marhhub/ProjectVault",
      defaultDataDir: "/browser-storage/marhhub",
      defaultProjectVaultDir: "/browser-storage/marhhub/ProjectVault",
      setupCompleted: request.markSetupCompleted,
    };
    try {
      localStorage.setItem("marhhub_web_storage_loc_v1", JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  }

  async listProjectSpaces(): Promise<ProjectSpace[]> {
    return this.loadState().spaces;
  }

  async saveProjectSpace(space: ProjectSpace): Promise<void> {
    const state = this.loadState();
    const idx = state.spaces.findIndex((s) => s.id === space.id);
    if (idx >= 0) state.spaces[idx] = space;
    else state.spaces.push(space);
    state.outbox.unshift({
      seq: state.outbox.length + 1,
      entityType: "project_space",
      entityId: space.id,
      operation: "upsert",
      createdAt: new Date().toISOString(),
      syncedAt: null,
    });
    this.saveState(state);
  }

  async listMarhNoteProjects(): Promise<MarhNoteProjectSummary[]> {
    return [
      {
        id: "proj-servo-2026",
        name: "NextGen Servo Controller (Synced Workspace)",
        updatedAt: new Date().toISOString(),
      },
    ];
  }

  async listMessages(
    folder?: string,
    provider?: string,
    query?: string
  ): Promise<UnifiedMessage[]> {
    const state = this.loadState();
    const q = query?.trim().toLowerCase();
    return state.messages
      .map((m) => ({
        ...m,
        triageFolder: (m.triageFolder || "inbox") as TriageFolder,
        intakeCount: state.records.filter((r) => r.messageId === m.id).length,
      }))
      .filter((m) => !folder || folder === "all" || m.triageFolder === folder)
      .filter((m) => !provider || provider === "all" || m.provider === provider)
      .filter(
        (m) =>
          !q ||
          `${m.subject} ${m.senderName} ${m.senderOrg} ${m.bodyText}`
            .toLowerCase()
            .includes(q)
      );
  }

  async getMessageById(messageId: string): Promise<UnifiedMessage | null> {
    const state = this.loadState();
    return state.messages.find((m) => m.id === messageId) || null;
  }

  async listThreadMessages(messageId: string): Promise<UnifiedMessage[]> {
    const state = this.loadState();
    const seed = state.messages.find((m) => m.id === messageId);
    if (!seed) return [];
    const norm = (s: string) =>
      s
        .replace(/^(?:\s*(?:\[외부(?:메일)?\]|\[external\]|\[ext\]|re\s*(?:\[\d+\]|\(\d+\))?[:：]|fw[d]?\s*(?:\[\d+\]|\(\d+\))?[:：]|회신[:：]|답장[:：]|전달[:：]|返信[:：]|転送[:：]))+/i, "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
    const seedKey = norm(seed.subject || "");
    const matched = state.messages.filter((m) => {
      if (m.id === seed.id) return true;
      if (seed.conversationId && m.conversationId && m.conversationId === seed.conversationId) {
        return true;
      }
      return Boolean(seedKey && norm(m.subject || "") === seedKey);
    });
    matched.sort((a, b) => (Date.parse(a.receivedAt) || 0) - (Date.parse(b.receivedAt) || 0));
    return matched;
  }

  async listEmailMemos(messageId?: string, query?: string): Promise<EmailMemoRecord[]> {
    try {
      const raw = localStorage.getItem("marhhub_web_email_memos_v1");
      const all: EmailMemoRecord[] = raw ? JSON.parse(raw) : [];
      let list = all;
      if (messageId) {
        list = list.filter((m) => m.messageId === messageId);
      } else if (query && query.trim()) {
        const q = query.trim().toLowerCase();
        list = list.filter((m) =>
          `${m.content} ${m.messageSubject} ${m.messageSenderName} ${m.messageSenderAddress}`
            .toLowerCase()
            .includes(q)
        );
      }
      return list.sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
    } catch {
      return [];
    }
  }

  async upsertEmailMemo(
    messageId: string,
    content: string,
    memoId?: string | null
  ): Promise<EmailMemoRecord> {
    const state = this.loadState();
    const msg = state.messages.find((m) => m.id === messageId);
    const all = await this.listEmailMemos();
    const nowIso = new Date().toISOString();
    const id = memoId || `memo-${Date.now()}`;
    const existing = all.find((x) => x.id === id);
    const rec: EmailMemoRecord = {
      id,
      messageId,
      content: content.trim(),
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
      messageSubject: msg?.subject || "(Deleted Email)",
      messageSenderName: msg?.senderName || "",
      messageSenderAddress: msg?.senderAddress || "",
      messageReceivedAt: msg?.receivedAt || "",
      messageTriageFolder: msg?.triageFolder || "inbox",
      messageProvider: msg?.provider || "custom-mail",
    };
    const next = [rec, ...all.filter((x) => x.id !== id)];
    localStorage.setItem("marhhub_web_email_memos_v1", JSON.stringify(next));
    return rec;
  }

  async deleteEmailMemo(memoId: string): Promise<void> {
    const all = await this.listEmailMemos();
    const next = all.filter((x) => x.id !== memoId);
    localStorage.setItem("marhhub_web_email_memos_v1", JSON.stringify(next));
  }

  async getFolderCounts(): Promise<FolderCounts> {
    const state = this.loadState();
    const counts: FolderCounts = {
      inbox: 0,
      draft: 0,
      sent: 0,
      archive: 0,
      saved: 0,
      spam: 0,
      trash: 0,
    };
    for (const m of state.messages) {
      const f = m.triageFolder || "inbox";
      if (f === "draft") counts.draft++;
      else if (f === "sent") counts.sent++;
      else if (f === "archive") counts.archive++;
      else if (f === "saved") counts.saved++;
      else if (f === "spam") counts.spam++;
      else if (f === "trash") counts.trash++;
      else if (f === "inbox") counts.inbox++;
    }
    return counts;
  }

  async listMailFolders(): Promise<MailFolder[]> {
    const state = this.loadState();
    const countMap = new Map<string, number>();
    for (const m of state.messages) {
      const f = m.triageFolder || "inbox";
      countMap.set(f, (countMap.get(f) || 0) + 1);
    }
    const base: MailFolder[] = [
      { id: "inbox", name: "All", isSystem: true, sortOrder: 0, count: countMap.get("inbox") || 0 },
      { id: "draft", name: "Draft", isSystem: true, sortOrder: 1, count: countMap.get("draft") || 0 },
      { id: "sent", name: "Sent", isSystem: true, sortOrder: 2, count: countMap.get("sent") || 0 },
      { id: "archive", name: "Archive", isSystem: true, sortOrder: 3, count: countMap.get("archive") || 0 },
      { id: "saved", name: "Saved", isSystem: true, sortOrder: 4, count: countMap.get("saved") || 0 },
      { id: "spam", name: "Spam", isSystem: true, sortOrder: 5, count: countMap.get("spam") || 0 },
      { id: "trash", name: "Trash", isSystem: true, sortOrder: 6, count: countMap.get("trash") || 0 },
    ];
    const custom = (state.customFolders || [])
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((cf) => ({
        id: cf.id,
        name: cf.name,
        parentId: cf.parentId || null,
        icon: cf.icon || "folder",
        isSystem: false,
        sortOrder: cf.sortOrder,
        count: countMap.get(cf.id) || 0,
      }));
    return [...base, ...custom];
  }

  async createMailFolder(
    name: string,
    parentId?: string | null,
    icon?: string | null
  ): Promise<MailFolder> {
    const state = this.loadState();
    const list = state.customFolders || [];
    const nextOrder = list.length + 10;
    const item = {
      id: `fld_${Date.now().toString(16)}`,
      name: name.trim(),
      parentId: parentId || null,
      icon: icon || "folder",
      sortOrder: nextOrder,
    };
    state.customFolders = [...list, item];
    this.saveState(state);
    return { ...item, isSystem: false, count: 0 };
  }

  async renameMailFolder(folderId: string, newName: string): Promise<void> {
    const state = this.loadState();
    state.customFolders = (state.customFolders || []).map((f) =>
      f.id === folderId ? { ...f, name: newName.trim() } : f
    );
    this.saveState(state);
  }

  async updateMailFolderIcon(folderId: string, icon: string): Promise<void> {
    const state = this.loadState();
    state.customFolders = (state.customFolders || []).map((f) =>
      f.id === folderId ? { ...f, icon } : f
    );
    this.saveState(state);
  }

  async moveMailFolder(
    folderId: string,
    newParentId: string | null,
    targetIndex?: number | null
  ): Promise<void> {
    const state = this.loadState();
    const all = state.customFolders || [];
    const target = all.find((f) => f.id === folderId);
    if (!target || newParentId === folderId) return;
    target.parentId = newParentId || null;
    const siblings = all
      .filter((f) => (f.parentId || null) === (newParentId || null) && f.id !== folderId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const insertAt =
      targetIndex !== null && targetIndex !== undefined
        ? Math.max(0, Math.min(targetIndex, siblings.length))
        : siblings.length;
    siblings.splice(insertAt, 0, target);
    siblings.forEach((f, i) => {
      f.sortOrder = (i + 1) * 10;
    });
    this.saveState(state);
  }

  async reorderMailFolder(folderId: string, direction: "up" | "down"): Promise<void> {
    const state = this.loadState();
    const all = state.customFolders || [];
    const target = all.find((f) => f.id === folderId);
    if (!target) return;
    const siblings = all
      .filter((f) => (f.parentId || null) === (target.parentId || null))
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = siblings.findIndex((f) => f.id === folderId);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;
    const tmp = siblings[idx].sortOrder;
    siblings[idx].sortOrder = siblings[swapIdx].sortOrder;
    siblings[swapIdx].sortOrder = tmp;
    this.saveState(state);
  }

  async deleteMailFolder(
    folderId: string,
    moveTo: "trash" | "archive" | "inbox" = "trash"
  ): Promise<number> {
    const state = this.loadState();
    const allCustom = state.customFolders || [];
    const toDelete = new Set<string>([folderId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const cf of allCustom) {
        if (cf.parentId && toDelete.has(cf.parentId) && !toDelete.has(cf.id)) {
          toDelete.add(cf.id);
          grew = true;
        }
      }
    }
    let moved = 0;
    state.messages = state.messages.map((m) => {
      if (m.triageFolder && toDelete.has(m.triageFolder)) {
        moved++;
        return { ...m, triageFolder: moveTo };
      }
      return m;
    });
    state.customFolders = allCustom.filter((f) => !toDelete.has(f.id));
    this.saveState(state);
    return moved;
  }

  async autoOrganizeInbox(): Promise<AutoOrganizeResult> {
    return { movedCount: 0, foldersCreated: 0 };
  }

  async resetAutoOrganized(): Promise<number> {
    return 0;
  }

  async setMessagesRead(messageIds: string[], isUnread: boolean): Promise<number> {
    const state = this.loadState();
    const idSet = new Set(messageIds);
    let updated = 0;
    state.messages = state.messages.map((m) => {
      if (idSet.has(m.id)) {
        updated++;
        return { ...m, isUnread };
      }
      return m;
    });
    this.saveState(state);
    return updated;
  }

  async setMessagesStarred(messageIds: string[], isStarred: boolean): Promise<number> {
    const state = this.loadState();
    const idSet = new Set(messageIds);
    let updated = 0;
    state.messages = state.messages.map((m) => {
      if (idSet.has(m.id)) {
        updated++;
        return { ...m, isStarred };
      }
      return m;
    });
    this.saveState(state);
    return updated;
  }

  async setMessageTags(messageId: string, tags: string[]): Promise<string[]> {
    const state = this.loadState();
    state.messages = state.messages.map((m) =>
      m.id === messageId ? { ...m, tags } : m
    );
    this.saveState(state);
    return tags;
  }

  async removeTagFromAllMessages(tagName: string): Promise<number> {
    const state = this.loadState();
    const target = tagName.trim().toLowerCase();
    let updated = 0;
    state.messages = state.messages.map((m) => {
      const cur = m.tags || [];
      const next = cur.filter((t) => t.toLowerCase() !== target);
      if (next.length !== cur.length) {
        updated++;
        return { ...m, tags: next };
      }
      return m;
    });
    this.saveState(state);
    return updated;
  }

  async moveMessagesToFolder(
    messageIds: string[],
    targetFolder: TriageFolder
  ): Promise<number> {
    const state = this.loadState();
    const setIds = new Set(messageIds);
    let updated = 0;
    state.messages = state.messages.map((m) => {
      if (setIds.has(m.id)) {
        updated++;
        return { ...m, triageFolder: targetFolder };
      }
      return m;
    });
    this.saveState(state);
    return updated;
  }

  async permanentlyDeleteMessages(messageIds: string[]): Promise<number> {
    const state = this.loadState();
    const setIds = new Set(messageIds);
    const before = state.messages.length;
    state.messages = state.messages.filter((m) => !setIds.has(m.id));
    this.saveState(state);
    return before - state.messages.length;
  }

  async emptyTrash(): Promise<number> {
    const state = this.loadState();
    const before = state.messages.length;
    state.messages = state.messages.filter((m) => (m.triageFolder || "inbox") !== "trash");
    this.saveState(state);
    return before - state.messages.length;
  }

  async getMailStorageStats(): Promise<MailStorageStats> {
    const state = this.loadState();
    const rawSize = JSON.stringify(state).length;
    const trashCount = state.messages.filter((m) => (m.triageFolder || "inbox") === "trash").length;
    return {
      dbSizeBytes: rawSize,
      cacheTotalBytes: 0,
      cacheFileCount: 0,
      orphanedCacheBytes: 0,
      orphanedCacheFileCount: 0,
      activeMessageCount: state.messages.length,
      trashMessageCount: trashCount,
      softDeletedMessageCount: 0,
      cacheDirPath: "(Browser LocalStorage)",
    };
  }

  async cleanupMailStorage(): Promise<MailStorageCleanupResult> {
    const stats = await this.getMailStorageStats();
    return {
      removedCacheFiles: 0,
      freedCacheBytes: 0,
      purgedDeletedRows: 0,
      dbBytesBefore: stats.dbSizeBytes,
      dbBytesAfter: stats.dbSizeBytes,
    };
  }

  async pruneOldMailCache(_olderThanDays: number): Promise<MailStorageCleanupResult> {
    return this.cleanupMailStorage();
  }

  async insertMessage(message: UnifiedMessage): Promise<boolean> {
    const state = this.loadState();
    const exists = state.messages.some((m) => m.id === message.id);
    if (exists) {
      state.messages = state.messages.map((m) => (m.id === message.id ? message : m));
    } else {
      state.messages.unshift(message);
    }
    this.saveState(state);
    return !exists;
  }

  async saveDraft(request: SaveDraftRequest): Promise<string> {
    const state = this.loadState();
    const id = request.draftId || `draft-web-${Date.now()}`;
    const item: UnifiedMessage = {
      id,
      provider: "custom-mail",
      accountId: request.accountId,
      externalId: id,
      kind: "email",
      senderName: `To: ${request.to.join(", ") || "(No Recipient)"}`,
      senderAddress: request.fromEmail,
      senderOrg: request.cc.length > 0 ? `Cc: ${request.cc.join(", ")}` : "Draft",
      subject: request.subject || "(No Subject)",
      snippet: request.bodyText.slice(0, 160),
      bodyText: request.bodyText,
      bodyHtml: request.bodyHtml || undefined,
      receivedAt: new Date().toISOString(),
      isUnread: false,
      deepLinkUrl: "",
      attachments: [],
      intakeCount: 0,
      triageFolder: "draft",
    };
    const idx = state.messages.findIndex((m) => m.id === id);
    if (idx >= 0) state.messages[idx] = item;
    else state.messages.unshift(item);
    this.saveState(state);
    return id;
  }

  async sendSmtpMail(request: SendMailRequest): Promise<void> {
    const state = this.loadState();
    if (request.draftId) {
      state.messages = state.messages.filter((m) => m.id !== request.draftId);
    }
    state.messages.unshift({
      id: `sent-web-${Date.now()}`,
      provider: "custom-mail",
      accountId: request.accountId,
      externalId: `sent-${Date.now()}`,
      kind: "email",
      senderName: `To: ${request.to.join(", ")}`,
      senderAddress: request.fromEmail,
      senderOrg: request.cc.length > 0 ? `Cc: ${request.cc.join(", ")}` : "Sent",
      subject: request.subject,
      snippet: request.bodyText.slice(0, 160),
      bodyText: request.bodyText,
      bodyHtml: request.bodyHtml || undefined,
      receivedAt: new Date().toISOString(),
      isUnread: false,
      deepLinkUrl: "",
      attachments: [],
      intakeCount: 0,
      triageFolder: "sent",
    });
    this.saveState(state);
    const mailto = `mailto:${encodeURIComponent(request.to.join(","))}?subject=${encodeURIComponent(
      request.subject
    )}&body=${encodeURIComponent(request.bodyText)}`;
    window.open(mailto, "_blank");
  }

  async exportMessageEml(message: UnifiedMessage): Promise<string | null> {
    const safeName =
      (message.subject || "email")
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
        .trim()
        .slice(0, 80) || "email";
    const eml = [
      `From: ${message.senderName} <${message.senderAddress}>`,
      `Subject: ${message.subject}`,
      `Date: ${message.receivedAt}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/plain; charset=UTF-8`,
      "",
      message.bodyText || "",
    ].join("\r\n");
    const blob = new Blob([eml], { type: "message/rfc822;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeName}.eml`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return `${safeName}.eml`;
  }

  async exportMessagePdf(message: UnifiedMessage): Promise<string | null> {
    exportMessageToPdf(message);
    return null;
  }

  async exportMessagesBatch(
    messages: UnifiedMessage[],
    format: "eml" | "pdf"
  ): Promise<{ dirPath: string; savedCount: number; failedCount: number; firstSavedPath: string | null } | null> {
    if (messages.length === 0) return null;
    if (format === "pdf") {
      exportMessageToPdf(messages[0]);
      return { dirPath: "Browser Downloads", savedCount: 1, failedCount: Math.max(0, messages.length - 1), firstSavedPath: null };
    }
    let savedCount = 0;
    for (const msg of messages) {
      await this.exportMessageEml(msg);
      savedCount++;
    }
    return { dirPath: "Browser Downloads", savedCount, failedCount: 0, firstSavedPath: null };
  }

  async executeIntake(request: IntakeRequest): Promise<IntakeResult> {
    const state = this.loadState();
    const now = new Date().toISOString();
    const dateShort = request.message.receivedAt.slice(0, 10);
    const vendor = (request.message.senderOrg || request.message.senderName).replace(
      /[^a-zA-Z0-9_-]/g,
      "_"
    );
    const targetFolder = `${request.projectSpace.mhzipyRootFolder}/${dateShort}_${vendor}`;

    const chosen = request.message.attachments.filter(
      (a) =>
        request.selectedAttachmentIds.length === 0 ||
        request.selectedAttachmentIds.includes(a.id)
    );

    const newRecords: FileIntakeRecord[] = chosen.map((att, i) => ({
      id: `web-intake-${Date.now()}-${i}`,
      projectSpaceId: request.projectSpace.id,
      projectName: request.projectSpace.name,
      messageId: request.message.id,
      provider: request.message.provider,
      kind: request.message.kind,
      senderName: request.message.senderName,
      senderAddress: request.message.senderAddress,
      senderOrg: request.message.senderOrg,
      subject: request.message.subject,
      messageReceivedAt: request.message.receivedAt,
      messageDeepLink: request.message.deepLinkUrl,
      originalFileName: att.fileName,
      savedFilePath: `${targetFolder}/${dateShort}_${vendor}_${att.fileName}`,
      savedFolderPath: targetFolder,
      extractedFolderPath: null,
      sha256Hash: `web-sha256-${att.id}-${att.sizeBytes}`,
      sizeBytes: att.sizeBytes,
      zipEntries: [],
      safetyWarning: null,
      marhnoteWsDbPath: request.projectSpace.marhnoteWsDbPath,
      marhnoteProjectId: request.projectSpace.marhnoteProjectId,
      marhnotePageId: request.projectSpace.marhnoteIntakePageId,
      reviewMemo: request.reviewMemo,
      ingestedAt: now,
    }));

    state.records.unshift(...newRecords);
    for (const r of newRecords) {
      state.outbox.unshift({
        seq: state.outbox.length + 1,
        entityType: "file_intake_record",
        entityId: r.id,
        operation: "upsert",
        createdAt: now,
        syncedAt: null,
      });
    }
    this.saveState(state);

    return {
      records: newRecords,
      marhnoteDeepLink: `marhnote://open?project=${encodeURIComponent(
        request.projectSpace.marhnoteProjectId
      )}&page=${encodeURIComponent(request.projectSpace.marhnoteIntakePageId)}`,
      targetFolder,
    };
  }

  async listIntakeRecords(projectId?: string, query?: string): Promise<FileIntakeRecord[]> {
    const state = this.loadState();
    const q = query?.trim().toLowerCase();
    return state.records
      .filter((r) => !projectId || projectId === "all" || r.projectSpaceId === projectId)
      .filter(
        (r) =>
          !q ||
          `${r.originalFileName} ${r.savedFilePath} ${r.senderName} ${r.subject} ${r.reviewMemo}`
            .toLowerCase()
            .includes(q)
      );
  }

  async lookupFileProvenance(filePath: string): Promise<FileIntakeRecord | null> {
    const state = this.loadState();
    const lower = filePath.toLowerCase();
    return (
      state.records.find(
        (r) =>
          r.savedFilePath.toLowerCase() === lower ||
          r.originalFileName.toLowerCase() === lower
      ) || null
    );
  }

  async listAccounts(): Promise<ConnectedAccount[]> {
    return this.loadState().accounts;
  }

  async saveAccount(account: ConnectedAccount): Promise<void> {
    const state = this.loadState();
    const idx = state.accounts.findIndex((a) => a.id === account.id);
    if (idx >= 0) state.accounts[idx] = account;
    else state.accounts.push(account);
    this.saveState(state);
  }

  async deleteAccount(accountId: string): Promise<void> {
    const state = this.loadState();
    state.accounts = state.accounts.filter((a) => a.id !== accountId);
    this.saveState(state);
  }

  async getAccountSecret(): Promise<string | null> {
    return null;
  }

  async testNaverConnection(
    _config: NaverServerConfig
  ): Promise<NaverConnectionTestResult> {
    throw new Error(
      "Direct POP3S/IMAPS socket connection requires Desktop Mode or Phase 2 Relay Server."
    );
  }

  async syncNaverPersonalImap(): Promise<MailSyncOutcome> {
    throw new Error(
      "In Web Browser mode, Naver Personal IMAP requires the Phase 2 Relay Server (`crates/naver-mail-caldav`)."
    );
  }

  async detectOutlookLocalAccounts(): Promise<OutlookLocalAccount[]> {
    throw new Error(
      "Classic Outlook Local (COM) integration is only available in the Windows Desktop app."
    );
  }

  async testOutlookLocalConnection(): Promise<OutlookLocalTestResult> {
    throw new Error(
      "Classic Outlook Local (COM) integration is only available in the Windows Desktop app."
    );
  }

  async syncOutlookLocal(): Promise<MailSyncOutcome> {
    throw new Error(
      "Classic Outlook Local (COM) integration is only available in the Windows Desktop app."
    );
  }

  async getSyncOutboxSummary(): Promise<SyncOutboxSummary> {
    const outbox = this.loadState().outbox;
    return {
      pendingCount: outbox.filter((o) => !o.syncedAt).length,
      totalCount: outbox.length,
      recentItems: outbox.slice(0, 15),
    };
  }

  async pickDirectory(defaultPath?: string): Promise<string | null> {
    return window.prompt("Enter Cloud / Project Folder Path:", defaultPath || "/cloud-vault/project");
  }

  async pickFile(): Promise<string | null> {
    return window.prompt("Enter File Name or Virtual Path to Lookup:");
  }

  async pickMultipleFiles(): Promise<string[]> {
    return [];
  }

  async revealInMhzipyOrExplorer(targetPath: string): Promise<string> {
    return `Web Mode: Selected path ${targetPath} (Connect Relay Server or open Desktop MHZipy)`;
  }

  async openInMhzipy(filePath: string): Promise<string> {
    return `Web Mode: Open in MHZipy unavailable (${filePath})`;
  }

  async exportMessageMarkdown(
    suggestedFileName: string,
    markdownContent: string
  ): Promise<string | null> {
    const blob = new Blob([markdownContent], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = suggestedFileName.endsWith(".md") ? suggestedFileName : `${suggestedFileName}.md`;
    a.click();
    URL.revokeObjectURL(url);
    return a.download;
  }

  async takePendingComposePayload() {
    return null;
  }

  async pickComposeAttachments() {
    return [];
  }

  async inspectLocalFiles() {
    return [];
  }

  async startFileDrag(): Promise<boolean> {
    return false;
  }

  async onWindowFileDropEvent(): Promise<() => void> {
    return () => {};
  }

  async onRegisterProjectFolderEvent(): Promise<() => void> {
    return () => {};
  }

  async openAttachment(attachment: AttachmentMeta): Promise<string> {
    return `Web Mode: Preview for "${attachment.fileName}" requires Desktop Mode (MHZipy).`;
  }

  async downloadAttachment(attachment: AttachmentMeta): Promise<string | null> {
    const content = attachment.demoContent || `Attachment: ${attachment.fileName}`;
    const blob = new Blob([content], { type: attachment.mimeType || "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = attachment.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return attachment.fileName;
  }

  async openMarhNoteLink(deepLink: string): Promise<string> {
    window.location.href = deepLink;
    return `Triggered MarhNote protocol from browser: ${deepLink}`;
  }

  async openExternalUrl(url: string): Promise<void> {
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async copyToClipboard(text: string): Promise<void> {
    await navigator.clipboard.writeText(text);
  }

  async listContacts(): Promise<ContactRecord[]> {
    return [];
  }

  async upsertContact(contact: ContactRecord): Promise<ContactRecord> {
    return contact;
  }

  async upsertContactsBatch(contacts: ContactRecord[]): Promise<number> {
    return contacts.length;
  }

  async deleteContacts(): Promise<number> {
    return 0;
  }

  async extractContactsFromEmails(): Promise<ContactExtractResult> {
    return { insertedCount: 0, updatedCount: 0, skippedCount: 0, totalContacts: 0 };
  }

  async previewExtractContactsFromEmails(): Promise<ContactRecord[]> {
    return [];
  }

  async listContactFolders(): Promise<ContactFolderRecord[]> {
    return [];
  }

  async upsertContactFolder(folder: ContactFolderRecord): Promise<ContactFolderRecord> {
    return folder;
  }

  async deleteContactFolder(): Promise<number> {
    return 0;
  }

  async exportTextFile(
    defaultFileName: string,
    _filterName: string,
    _extension: string,
    content: string
  ): Promise<string | null> {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultFileName;
    a.click();
    URL.revokeObjectURL(url);
    return defaultFileName;
  }

  async exportMultipleTextFiles(
    files: Array<{ fileName: string; content: string }>
  ): Promise<{ dirPath: string; savedCount: number } | null> {
    for (const f of files) {
      await this.exportTextFile(f.fileName, "vCard", "vcf", f.content);
    }
    return { dirPath: "Downloads", savedCount: files.length };
  }

  async exportContactsXlsx(
    defaultFileName: string,
    headers: string[],
    rows: string[][]
  ): Promise<string | null> {
    const csvLines = [headers, ...rows].map((r) =>
      r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")
    );
    const csvName = defaultFileName.replace(/\.xlsx$/i, ".csv");
    return this.exportTextFile(csvName, "CSV", "csv", "\uFEFF" + csvLines.join("\r\n"));
  }

  async pickAndReadVcfFiles(): Promise<Array<{ fileName: string; content: string }>> {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".vcf,.vcard,text/vcard";
      input.multiple = true;
      input.onchange = async () => {
        const list = Array.from(input.files || []);
        const out: Array<{ fileName: string; content: string }> = [];
        for (const f of list) {
          out.push({ fileName: f.name, content: await f.text() });
        }
        resolve(out);
      };
      input.click();
    });
  }

  async listChatRooms(): Promise<ChatRoomRecord[]> {
    return [];
  }
  async createChatRoom(
    title: string,
    participants: ChatParticipant[],
    accountId: string
  ): Promise<ChatRoomRecord> {
    const now = new Date().toISOString();
    return {
      id: `room-web-${Date.now()}`,
      title: title || participants.map((p) => p.name).join(", "),
      participants,
      accountId,
      isGroup: participants.length > 1,
      isPinned: false,
      lastMessagePreview: "",
      lastMessageAt: "",
      unreadCount: 0,
      createdAt: now,
      updatedAt: now,
    };
  }
  async deleteChatRoom(): Promise<void> {}
  async markChatRoomRead(): Promise<void> {}
  async listChatMessages(): Promise<ChatMessageRecord[]> {
    return [];
  }
  async sendChatMessage(request: SendChatMessageRequest): Promise<ChatMessageRecord> {
    const id = `chat-msg-web-${Date.now()}`;
    return {
      id,
      roomId: request.roomId,
      accountId: request.accountId,
      externalUid: "",
      rfcMessageId: "",
      inReplyTo: "",
      direction: "outgoing",
      senderName: request.senderName,
      senderAddress: request.fromEmail,
      bodyText: request.bodyText,
      bodyHtml: request.bodyHtml || "",
      rawBodyText: request.bodyText,
      attachments: [],
      sentAt: new Date().toISOString(),
      isPinned: false,
      intakeCount: 0,
      marhnoteDeepLink: `marhhub://chat/room/${request.roomId}/msg/${id}`,
    };
  }
  async toggleChatMessagePin(): Promise<void> {}
  async batchSetChatMessagesPin(messageIds: string[]): Promise<number> {
    return messageIds.length;
  }
  async previewChatRetention(
    _accountId: string | null,
    olderThanDays: number
  ): Promise<ChatRetentionPreview> {
    return {
      eligibleCount: 0,
      protectedPinnedCount: 0,
      protectedIntakeCount: 0,
      cutoffIso: new Date(Date.now() - olderThanDays * 86400_000).toISOString(),
    };
  }
  async executeChatRetention(): Promise<ChatRetentionCleanupResult> {
    return {
      deletedLocalCount: 0,
      deletedServerCount: 0,
      deletedRfcMessageIds: [],
    };
  }
  async getChatHourlyStats(): Promise<ChatHourlyStats> {
    return { sentLastHour: 0, receivedLastHour: 0, totalLastHour: 0 };
  }
  async startChatIdle(): Promise<string> {
    return "web-noop";
  }
  async stopChatIdle(): Promise<void> {}
  async onChatUpdatedEvent(): Promise<() => void> {
    return () => {};
  }
  async onChatIdleStatusEvent(): Promise<() => void> {
    return () => {};
  }

  async openComposeWindow(): Promise<boolean> {
    return false;
  }
  async openViewerWindow(messageId: string): Promise<boolean> {
    window.open(`${window.location.pathname}?window=viewer&msgId=${encodeURIComponent(messageId)}`, "_blank");
    return true;
  }
  async openPreferencesWindow(): Promise<boolean> {
    return false;
  }
  async emitPreferencesUpdated(): Promise<void> {}
  async onPreferencesUpdatedEvent(): Promise<() => void> {
    return () => {};
  }
  async onPreferencesNavigateEvent(): Promise<() => void> {
    return () => {};
  }
  async openTriageLabWindow(): Promise<boolean> {
    return false;
  }
  async emitTriageLabUpdated(): Promise<void> {}
  async onTriageLabUpdatedEvent(): Promise<() => void> {
    return () => {};
  }
  async onTriageLabNavigateEvent(): Promise<() => void> {
    return () => {};
  }
  async openMailRulesWindow(): Promise<boolean> {
    return false;
  }
  async emitMailRulesUpdated(): Promise<void> {}
  async onMailRulesNavigateEvent(): Promise<() => void> {
    return () => {};
  }
  async openThreadFlowWindow(): Promise<boolean> {
    return false;
  }
  async onThreadFlowNavigateEvent(): Promise<() => void> {
    return () => {};
  }
  async emitThreadFlowSelectMessage(): Promise<void> {}
  async onThreadFlowSelectMessageEvent(): Promise<() => void> {
    return () => {};
  }
  async openSyncLogWindow(): Promise<boolean> {
    return false;
  }
  async emitSyncLogUpdated(): Promise<void> {}
  async onSyncLogUpdatedEvent(): Promise<() => void> {
    return () => {};
  }
  async emitSyncLogStop(): Promise<void> {}
  async onSyncLogStopEvent(): Promise<() => void> {
    return () => {};
  }
  async onSyncBackendLogEvent(): Promise<() => void> {
    return () => {};
  }
  async closeCurrentWindow(): Promise<void> {}
  async onMailSentEvent(): Promise<() => void> {
    return () => {};
  }
  async onDraftRemoteSyncEvent(): Promise<() => void> {
    return () => {};
  }
  async onComposeOpenEvent(): Promise<() => void> {
    return () => {};
  }
  async onComposeResetEvent(): Promise<() => void> {
    return () => {};
  }
  async startWindowDragging(): Promise<void> {}
  async minimizeWindow(): Promise<void> {}
  async toggleMaximizeWindow(): Promise<boolean> {
    return false;
  }
  async isWindowMaximized(): Promise<boolean> {
    return false;
  }
  async toggleFullscreenWindow(): Promise<boolean> {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
      return true;
    } else {
      await document.exitFullscreen?.();
      return false;
    }
  }
  async closeWindowToTray(): Promise<void> {}

  async resolveUrlRedirects(url: string): Promise<UrlRedirectResolution> {
    return {
      originalUrl: url,
      finalUrl: url,
      hops: [url],
      redirectCount: 0,
      statusCode: null,
      error: "Automatic redirect tracing is unavailable in browser mode due to CORS restrictions. Use the desktop app for full redirect inspection.",
    };
  }
}
