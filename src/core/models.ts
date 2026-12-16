export type ProviderType =
  | "ms-graph"
  | "outlook-local"
  | "google"
  | "naver-works"
  | "naver-personal"
  | "yandex"
  | "daum"
  | "custom-mail";

export interface OutlookLocalAccount {
  displayName: string;
  smtpAddress: string;
  accountType: string;
  storeName: string;
}

export interface OutlookLocalTestResult {
  ok: boolean;
  displayName: string;
  smtpAddress: string;
  inboxCount: number;
  message: string;
}

export type ChannelKind = "email" | "teams-chat" | "works-msg";

export type FolderNamingRule = "date_sender" | "sender_date" | "flat";

export type TriageFolder = string; // "inbox" | "saved" | "spam" | "trash" | custom "fld_..."

export interface AutoOrganizeResult {
  movedCount: number;
  foldersCreated: number;
}

export interface MailFolder {
  id: string;
  name: string;
  parentId?: string | null;
  icon?: string | null;
  isSystem: boolean;
  sortOrder: number;
  count: number;
  unreadCount?: number;
}

export interface LocalAttachmentInfo {
  path: string;
  name: string;
  sizeBytes: number;
}

export interface PendingComposePayload {
  attachments: LocalAttachmentInfo[];
  subject?: string | null;
  body?: string | null;
}

export interface SendMailRequest {
  accountId: string;
  fromEmail: string;
  to: string[];
  cc: string[];
  subject: string;
  bodyText: string;
  bodyHtml?: string | null;
  draftId?: string | null;
  attachmentPaths?: string[];
}

export interface SaveDraftRequest {
  draftId?: string | null;
  accountId: string;
  fromEmail: string;
  to: string[];
  cc: string[];
  subject: string;
  bodyText: string;
  bodyHtml?: string | null;
}

export interface MailSyncOutcome {
  fetchedCount: number;
  newCount: number;
  remainingCount?: number;
}

export interface MailStorageStats {
  dbSizeBytes: number;
  cacheTotalBytes: number;
  cacheFileCount: number;
  orphanedCacheBytes: number;
  orphanedCacheFileCount: number;
  activeMessageCount: number;
  trashMessageCount: number;
  softDeletedMessageCount: number;
  cacheDirPath: string;
}

export interface MailStorageCleanupResult {
  removedCacheFiles: number;
  freedCacheBytes: number;
  purgedDeletedRows: number;
  dbBytesBefore: number;
  dbBytesAfter: number;
}

export interface StorageLocationConfig {
  dataDir: string;
  projectVaultDir: string;
  defaultDataDir: string;
  defaultProjectVaultDir: string;
  setupCompleted: boolean;
}

export interface SaveStorageLocationRequest {
  dataDir: string;
  projectVaultDir: string;
  migrateExisting: boolean;
  markSetupCompleted: boolean;
}

export interface FolderCounts {
  inbox: number;
  draft: number;
  sent: number;
  archive: number;
  saved: number;
  spam: number;
  trash: number;
  unreadInbox?: number;
  unreadDraft?: number;
  unreadSent?: number;
  unreadArchive?: number;
  unreadSaved?: number;
  unreadSpam?: number;
  unreadTrash?: number;
}

export interface ProjectSpace {
  id: string;
  name: string;
  code: string;
  mhzipyRootFolder: string;
  folderNamingRule: FolderNamingRule;
  autoExtractZip: boolean;
  marhnoteWsDbPath: string;
  marhnoteProjectId: string;
  marhnoteProjectName: string;
  marhnoteIntakePageId: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface ConnectedAccount {
  id: string;
  provider: ProviderType;
  email: string;
  displayName: string;
  status: "active" | "disconnected" | "error";
  lastSyncedAt?: string | null;
  updatedAt: string;
}

export interface AttachmentMeta {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isArchive: boolean;
  sourceLocalPath?: string | null;
  demoContent?: string | null;
}

export interface UnifiedMessage {
  id: string;
  provider: ProviderType;
  accountId: string;
  externalId: string;
  kind: ChannelKind;
  senderName: string;
  senderAddress: string;
  senderOrg: string;
  subject: string;
  snippet: string;
  bodyText: string;
  bodyHtml?: string;
  receivedAt: string;
  isUnread: boolean;
  isStarred?: boolean;
  tags?: string[];
  deepLinkUrl: string;
  attachments: AttachmentMeta[];
  intakeCount: number;
  triageFolder?: TriageFolder;
  hasListUnsubscribe?: boolean;
  isAutoSubmitted?: boolean;
  toRecipients?: string;
  ccRecipients?: string;
  rfcMessageId?: string;
  inReplyTo?: string;
  referencesHeader?: string;
  conversationId?: string;
}

export interface EmailMemoRecord {
  id: string;
  messageId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  messageSubject: string;
  messageSenderName: string;
  messageSenderAddress: string;
  messageReceivedAt: string;
  messageTriageFolder: string;
  messageProvider: string;
}

export interface FileIntakeRecord {
  id: string;
  projectSpaceId: string;
  projectName: string;
  messageId: string;
  provider: ProviderType;
  kind: ChannelKind;
  senderName: string;
  senderAddress: string;
  senderOrg: string;
  subject: string;
  messageReceivedAt: string;
  messageDeepLink: string;
  originalFileName: string;
  savedFilePath: string;
  savedFolderPath: string;
  extractedFolderPath?: string | null;
  sha256Hash: string;
  sizeBytes: number;
  zipEntries: string[];
  safetyWarning?: string | null;
  marhnoteWsDbPath: string;
  marhnoteProjectId: string;
  marhnotePageId: string;
  reviewMemo: string;
  ingestedAt: string;
}

export interface IntakeRequest {
  message: UnifiedMessage;
  projectSpace: ProjectSpace;
  selectedAttachmentIds: string[];
  reviewMemo: string;
}

export interface IntakeResult {
  records: FileIntakeRecord[];
  marhnoteDeepLink: string;
  targetFolder: string;
}

export interface MarhNoteProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
}

export interface SyncOutboxItem {
  seq: number;
  entityType: string;
  entityId: string;
  operation: string;
  createdAt: string;
  syncedAt?: string | null;
}

export interface SyncOutboxSummary {
  pendingCount: number;
  totalCount: number;
  recentItems: SyncOutboxItem[];
}

export interface NaverServerConfig {
  loginId: string;
  appPassword: string;
  protocol: "pop3" | "imap";
  pop3Host: string;
  pop3Port: number;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
}

export interface NaverConnectionTestResult {
  ok: boolean;
  protocolUsed: string;
  normalizedId: string;
  messageCount: number;
  totalBytes: number;
  smtpOk: boolean;
  detail: string;
}

export interface ContactRecord {
  id: string;
  name: string;
  email: string;
  domain: string;
  company: string;
  department: string;
  jobTitle: string;
  phone: string;
  mobile: string;
  address: string;
  website: string;
  groupName: string;
  tags: string[];
  notes: string;
  isFavorite: boolean;
  sourceMessageId?: string | null;
  emailCount: number;
  lastContactedAt?: string | null;
  photoDataUrl?: string;
  cardImageDataUrl?: string;
  updatedAt: string;
}

export interface ContactExtractResult {
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
  totalContacts: number;
}

export interface ContactFolderRecord {
  id: string;
  name: string;
  parentId?: string | null;
  sortOrder?: number;
  updatedAt?: string;
}

export interface ChatParticipant {
  name: string;
  email: string;
}

export interface ChatRoomRecord {
  id: string;
  title: string;
  participants: ChatParticipant[];
  accountId: string;
  isGroup: boolean;
  isPinned: boolean;
  lastMessagePreview: string;
  lastMessageAt: string;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageRecord {
  id: string;
  roomId: string;
  accountId: string;
  externalUid: string;
  rfcMessageId: string;
  inReplyTo: string;
  direction: "outgoing" | "incoming";
  senderName: string;
  senderAddress: string;
  bodyText: string;
  bodyHtml?: string;
  rawBodyText: string;
  attachments: AttachmentMeta[];
  sentAt: string;
  isPinned: boolean;
  intakeCount: number;
  marhnoteDeepLink: string;
}

export interface ChatHourlyStats {
  sentLastHour: number;
  receivedLastHour: number;
  totalLastHour: number;
}

export interface ChatRetentionPreview {
  eligibleCount: number;
  protectedPinnedCount: number;
  protectedIntakeCount: number;
  cutoffIso: string;
}

export interface ChatRetentionCleanupResult {
  deletedLocalCount: number;
  deletedServerCount: number;
  deletedRfcMessageIds: string[];
}

export interface SendChatMessageRequest {
  roomId: string;
  accountId: string;
  fromEmail: string;
  senderName: string;
  toEmails: string[];
  roomTitle: string;
  bodyText: string;
  bodyHtml?: string | null;
  attachmentPaths?: string[];
}

