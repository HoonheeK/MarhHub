import type { UrlRedirectResolution } from "../core/linkSecurity";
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
  LocalAttachmentInfo,
  MailFolder,
  MailStorageCleanupResult,
  MailStorageStats,
  MailSyncOutcome,
  MarhNoteProjectSummary,
  NaverConnectionTestResult,
  NaverServerConfig,
  OutlookLocalAccount,
  OutlookLocalTestResult,
  PendingComposePayload,
  ProjectSpace,
  SaveDraftRequest,
  SaveStorageLocationRequest,
  SendChatMessageRequest,
  SendMailRequest,
  StorageLocationConfig,
  SyncOutboxSummary,
  TriageFolder,
  UnifiedMessage,
} from "../core/models";

export type RuntimeEnvironment = "tauri-windows" | "web-browser";

export interface IPlatformAdapter {
  readonly env: RuntimeEnvironment;

  init(): Promise<string>;
  getStorageLocationConfig(): Promise<StorageLocationConfig>;
  saveStorageLocationConfig(request: SaveStorageLocationRequest): Promise<StorageLocationConfig>;

  // Project Spaces & MarhNote DB Discovery
  listProjectSpaces(): Promise<ProjectSpace[]>;
  saveProjectSpace(space: ProjectSpace): Promise<void>;
  listMarhNoteProjects(wsDbPath: string): Promise<MarhNoteProjectSummary[]>;

  // Unified Messages & Folder Triage
  listMessages(folder?: string, provider?: string, query?: string): Promise<UnifiedMessage[]>;
  getMessageById(messageId: string): Promise<UnifiedMessage | null>;
  listThreadMessages(messageId: string): Promise<UnifiedMessage[]>;
  listEmailMemos(messageId?: string, query?: string): Promise<EmailMemoRecord[]>;
  upsertEmailMemo(
    messageId: string,
    content: string,
    memoId?: string | null
  ): Promise<EmailMemoRecord>;
  deleteEmailMemo(memoId: string): Promise<void>;
  getFolderCounts(): Promise<FolderCounts>;
  listMailFolders(): Promise<MailFolder[]>;
  createMailFolder(name: string, parentId?: string | null, icon?: string | null): Promise<MailFolder>;
  renameMailFolder(folderId: string, newName: string): Promise<void>;
  updateMailFolderIcon(folderId: string, icon: string): Promise<void>;
  reorderMailFolder(folderId: string, direction: "up" | "down"): Promise<void>;
  moveMailFolder(
    folderId: string,
    newParentId: string | null,
    targetIndex?: number | null
  ): Promise<void>;
  deleteMailFolder(folderId: string, moveTo?: "trash" | "archive" | "inbox"): Promise<number>;
  autoOrganizeInbox(): Promise<AutoOrganizeResult>;
  resetAutoOrganized(): Promise<number>;
  setMessagesRead(messageIds: string[], isUnread: boolean): Promise<number>;
  setMessagesStarred(messageIds: string[], isStarred: boolean): Promise<number>;
  setMessageTags(messageId: string, tags: string[]): Promise<string[]>;
  removeTagFromAllMessages(tagName: string): Promise<number>;
  moveMessagesToFolder(messageIds: string[], targetFolder: TriageFolder): Promise<number>;
  permanentlyDeleteMessages(messageIds: string[]): Promise<number>;
  emptyTrash(): Promise<number>;
  getMailStorageStats(): Promise<MailStorageStats>;
  cleanupMailStorage(): Promise<MailStorageCleanupResult>;
  pruneOldMailCache(olderThanDays: number): Promise<MailStorageCleanupResult>;
  insertMessage(message: UnifiedMessage): Promise<boolean>;
  saveDraft(request: SaveDraftRequest): Promise<string>;
  sendSmtpMail(request: SendMailRequest): Promise<void>;
  exportMessageEml(message: UnifiedMessage): Promise<string | null>;
  exportMessagePdf(message: UnifiedMessage): Promise<string | null>;
  exportMessagesBatch(
    messages: UnifiedMessage[],
    format: "eml" | "pdf"
  ): Promise<{ dirPath: string; savedCount: number; failedCount: number; firstSavedPath: string | null } | null>;

  // Usecase 1: One-Click Intake (MHZipy Folder Save + MarhNote Provenance Log)
  executeIntake(request: IntakeRequest): Promise<IntakeResult>;
  listIntakeRecords(projectId?: string, query?: string): Promise<FileIntakeRecord[]>;
  lookupFileProvenance(filePath: string): Promise<FileIntakeRecord | null>;

  // Connected Accounts & Encrypted Vault
  listAccounts(): Promise<ConnectedAccount[]>;
  saveAccount(account: ConnectedAccount, secretToken?: string): Promise<void>;
  deleteAccount(accountId: string): Promise<void>;
  getAccountSecret(accountId: string): Promise<string | null>;
  testNaverConnection(config: NaverServerConfig): Promise<NaverConnectionTestResult>;
  syncNaverPersonalImap(
    accountId: string,
    email: string,
    limit?: number,
    provider?: string
  ): Promise<MailSyncOutcome>;
  detectOutlookLocalAccounts(): Promise<OutlookLocalAccount[]>;
  testOutlookLocalConnection(email: string): Promise<OutlookLocalTestResult>;
  syncOutlookLocal(
    accountId: string,
    email: string,
    limit?: number
  ): Promise<MailSyncOutcome>;

  // People & Contacts (Business Card Directory & Email Extraction)
  listContacts(query?: string, domain?: string): Promise<ContactRecord[]>;
  upsertContact(contact: ContactRecord): Promise<ContactRecord>;
  upsertContactsBatch(contacts: ContactRecord[]): Promise<number>;
  deleteContacts(contactIds: string[]): Promise<number>;
  extractContactsFromEmails(skipNoreply?: boolean): Promise<ContactExtractResult>;
  previewExtractContactsFromEmails(skipNoreply?: boolean): Promise<ContactRecord[]>;
  listContactFolders(): Promise<ContactFolderRecord[]>;
  upsertContactFolder(folder: ContactFolderRecord): Promise<ContactFolderRecord>;
  deleteContactFolder(folderId: string, deleteContacts?: boolean): Promise<number>;
  exportTextFile(
    defaultFileName: string,
    filterName: string,
    extension: string,
    content: string
  ): Promise<string | null>;
  exportMultipleTextFiles(
    files: Array<{ fileName: string; content: string }>
  ): Promise<{ dirPath: string; savedCount: number } | null>;
  exportContactsXlsx(
    defaultFileName: string,
    headers: string[],
    rows: string[][]
  ): Promise<string | null>;
  pickAndReadVcfFiles(): Promise<Array<{ fileName: string; content: string }>>;

  // Dedicated Zero-Server Chat (Separate chat.db)
  listChatRooms(): Promise<ChatRoomRecord[]>;
  createChatRoom(
    title: string,
    participants: ChatParticipant[],
    accountId: string
  ): Promise<ChatRoomRecord>;
  deleteChatRoom(roomId: string): Promise<void>;
  markChatRoomRead(roomId: string): Promise<void>;
  listChatMessages(roomId: string, limit?: number): Promise<ChatMessageRecord[]>;
  sendChatMessage(request: SendChatMessageRequest): Promise<ChatMessageRecord>;
  toggleChatMessagePin(messageId: string, pinned: boolean): Promise<void>;
  batchSetChatMessagesPin(messageIds: string[], pinned: boolean): Promise<number>;
  previewChatRetention(
    accountId: string | null,
    olderThanDays: number
  ): Promise<ChatRetentionPreview>;
  executeChatRetention(
    accountId: string | null,
    email: string | null,
    olderThanDays: number,
    alsoCleanServer: boolean
  ): Promise<ChatRetentionCleanupResult>;
  getChatHourlyStats(): Promise<ChatHourlyStats>;
  startChatIdle(accountId: string, email: string, provider?: string): Promise<string>;
  stopChatIdle(): Promise<void>;
  onChatUpdatedEvent(
    handler: (payload: { accountId: string }) => void
  ): Promise<() => void>;
  onChatIdleStatusEvent(
    handler: (payload: { accountId: string; status: string }) => void
  ): Promise<() => void>;

  // Sync Outbox (Phase 2 Web/Server Sync Readiness)
  getSyncOutboxSummary(): Promise<SyncOutboxSummary>;

  // OS Shell, Dialogs & Cross-App Navigation
  pickDirectory(defaultPath?: string): Promise<string | null>;
  pickFile(filters?: Array<{ name: string; extensions: string[] }>): Promise<string | null>;
  pickMultipleFiles(): Promise<string[]>;
  revealInMhzipyOrExplorer(targetPath: string): Promise<string>;
  openInMhzipy(filePath: string, mode?: string): Promise<string>;
  exportMessageMarkdown(
    suggestedFileName: string,
    markdownContent: string,
    openInMhzipy?: boolean
  ): Promise<string | null>;
  takePendingComposePayload(): Promise<PendingComposePayload | null>;
  pickComposeAttachments(): Promise<LocalAttachmentInfo[]>;
  inspectLocalFiles(paths: string[]): Promise<LocalAttachmentInfo[]>;
  startFileDrag(filePath: string): Promise<boolean>;
  onWindowFileDropEvent(
    handler: (payload: { type: "enter" | "over" | "drop" | "leave"; paths: string[] }) => void
  ): Promise<() => void>;
  onRegisterProjectFolderEvent(
    handler: (payload: { folderPath: string; suggestedName?: string | null }) => void
  ): Promise<() => void>;
  openAttachment(attachment: AttachmentMeta): Promise<string>;
  downloadAttachment(attachment: AttachmentMeta): Promise<string | null>;
  openMarhNoteLink(deepLink: string, wsFolderFallback?: string): Promise<string>;
  openExternalUrl(url: string): Promise<void>;
  resolveUrlRedirects(url: string): Promise<UrlRedirectResolution>;
  copyToClipboard(text: string): Promise<void>;

  // Frameless Desktop Window Controls (no-op in Web mode)
  openComposeWindow(
    mode: string,
    messageId?: string | null,
    toEmails?: string | null
  ): Promise<boolean>;
  openViewerWindow(messageId: string, titleHint?: string): Promise<boolean>;
  openPreferencesWindow(section?: string, subtab?: string): Promise<boolean>;
  emitPreferencesUpdated(): Promise<void>;
  onPreferencesUpdatedEvent(handler: () => void): Promise<() => void>;
  onPreferencesNavigateEvent(
    handler: (payload: { section?: string; subtab?: string }) => void
  ): Promise<() => void>;
  openTriageLabWindow(folderId?: string, folderLabel?: string): Promise<boolean>;
  emitTriageLabUpdated(mailChanged?: boolean): Promise<void>;
  onTriageLabUpdatedEvent(handler: () => void): Promise<() => void>;
  onTriageLabNavigateEvent(
    handler: (payload: { folderId?: string; folderLabel?: string }) => void
  ): Promise<() => void>;
  openMailRulesWindow(folderId?: string, seedMessageId?: string | null): Promise<boolean>;
  emitMailRulesUpdated(mailChanged?: boolean): Promise<void>;
  onMailRulesNavigateEvent(
    handler: (payload: { folderId?: string; seedMessageId?: string | null }) => void
  ): Promise<() => void>;
  openThreadFlowWindow(messageId: string, titleHint?: string): Promise<boolean>;
  onThreadFlowNavigateEvent(
    handler: (payload: { messageId?: string }) => void
  ): Promise<() => void>;
  emitThreadFlowSelectMessage(messageId: string, folderId: string): Promise<void>;
  onThreadFlowSelectMessageEvent(
    handler: (payload: { messageId: string; folderId: string }) => void
  ): Promise<() => void>;
  openSyncLogWindow(): Promise<boolean>;
  emitSyncLogUpdated(payload: unknown): Promise<void>;
  onSyncLogUpdatedEvent(handler: (payload: unknown) => void): Promise<() => void>;
  emitSyncLogStop(): Promise<void>;
  onSyncLogStopEvent(handler: () => void): Promise<() => void>;
  onSyncBackendLogEvent(
    handler: (payload: { accountId?: string; level?: string; message?: string }) => void
  ): Promise<() => void>;
  closeCurrentWindow(): Promise<void>;
  onMailSentEvent(handler: () => void): Promise<() => void>;
  onDraftRemoteSyncEvent(
    handler: (payload: {
      draftId?: string;
      ok?: boolean;
      folder?: string;
      error?: string;
    }) => void
  ): Promise<() => void>;
  onComposeOpenEvent(
    handler: (payload: {
      mode?: string;
      messageId?: string | null;
      toEmails?: string | null;
      attachments?: LocalAttachmentInfo[];
      initialSubject?: string | null;
      initialBody?: string | null;
    }) => void
  ): Promise<() => void>;
  onComposeResetEvent(handler: () => void): Promise<() => void>;
  startWindowDragging(): Promise<void>;
  minimizeWindow(): Promise<void>;
  toggleMaximizeWindow(): Promise<boolean>;
  isWindowMaximized(): Promise<boolean>;
  toggleFullscreenWindow(): Promise<boolean>;
  closeWindowToTray(): Promise<void>;
}
