import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type { IPlatformAdapter } from "../types";
import type { UrlRedirectResolution } from "../../core/linkSecurity";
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

export class TauriPlatformAdapter implements IPlatformAdapter {
  public readonly env = "tauri-windows" as const;

  async init(): Promise<string> {
    return await invoke<string>("hub_init");
  }

  async getStorageLocationConfig(): Promise<StorageLocationConfig> {
    return await invoke<StorageLocationConfig>("hub_get_storage_location_config");
  }

  async saveStorageLocationConfig(
    request: SaveStorageLocationRequest
  ): Promise<StorageLocationConfig> {
    return await invoke<StorageLocationConfig>("hub_save_storage_location_config", {
      dataDir: request.dataDir,
      projectVaultDir: request.projectVaultDir,
      migrateExisting: request.migrateExisting,
      markSetupCompleted: request.markSetupCompleted,
    });
  }

  async listProjectSpaces(): Promise<ProjectSpace[]> {
    return await invoke<ProjectSpace[]>("hub_list_project_spaces");
  }

  async saveProjectSpace(space: ProjectSpace): Promise<void> {
    await invoke("hub_save_project_space", { space });
  }

  async listMarhNoteProjects(wsDbPath: string): Promise<MarhNoteProjectSummary[]> {
    return await invoke<MarhNoteProjectSummary[]>("hub_list_marhnote_projects", {
      wsDbPath,
    });
  }

  async listMessages(
    folder?: string,
    provider?: string,
    query?: string
  ): Promise<UnifiedMessage[]> {
    return await invoke<UnifiedMessage[]>("hub_list_messages", {
      folder: folder || null,
      provider: provider || null,
      query: query || null,
    });
  }

  async getMessageById(messageId: string): Promise<UnifiedMessage | null> {
    return await invoke<UnifiedMessage | null>("hub_get_message_by_id", {
      messageId,
    });
  }

  async listThreadMessages(messageId: string): Promise<UnifiedMessage[]> {
    return await invoke<UnifiedMessage[]>("hub_list_thread_messages", {
      messageId,
    });
  }

  async listEmailMemos(messageId?: string, query?: string): Promise<EmailMemoRecord[]> {
    return await invoke<EmailMemoRecord[]>("hub_list_email_memos", {
      messageId: messageId ?? null,
      query: query ?? null,
    });
  }

  async upsertEmailMemo(
    messageId: string,
    content: string,
    memoId?: string | null
  ): Promise<EmailMemoRecord> {
    return await invoke<EmailMemoRecord>("hub_upsert_email_memo", {
      memoId: memoId ?? null,
      messageId,
      content,
    });
  }

  async deleteEmailMemo(memoId: string): Promise<void> {
    await invoke("hub_delete_email_memo", { memoId });
  }

  async getFolderCounts(): Promise<FolderCounts> {
    return await invoke<FolderCounts>("hub_get_folder_counts");
  }

  async listMailFolders(): Promise<MailFolder[]> {
    return await invoke<MailFolder[]>("hub_list_mail_folders");
  }

  async createMailFolder(
    name: string,
    parentId?: string | null,
    icon?: string | null
  ): Promise<MailFolder> {
    return await invoke<MailFolder>("hub_create_mail_folder", {
      name,
      parentId: parentId || null,
      icon: icon || null,
    });
  }

  async renameMailFolder(folderId: string, newName: string): Promise<void> {
    await invoke("hub_rename_mail_folder", { folderId, newName });
  }

  async updateMailFolderIcon(folderId: string, icon: string): Promise<void> {
    await invoke("hub_update_mail_folder_icon", { folderId, icon });
  }

  async reorderMailFolder(folderId: string, direction: "up" | "down"): Promise<void> {
    await invoke("hub_reorder_mail_folder", { folderId, direction });
  }

  async moveMailFolder(
    folderId: string,
    newParentId: string | null,
    targetIndex?: number | null
  ): Promise<void> {
    await invoke("hub_move_mail_folder", {
      folderId,
      newParentId: newParentId || null,
      targetIndex: targetIndex ?? null,
    });
  }

  async deleteMailFolder(
    folderId: string,
    moveTo: "trash" | "archive" | "inbox" = "trash"
  ): Promise<number> {
    return await invoke<number>("hub_delete_mail_folder", { folderId, moveTo });
  }

  async autoOrganizeInbox(): Promise<AutoOrganizeResult> {
    return await invoke<AutoOrganizeResult>("hub_auto_organize_inbox");
  }

  async resetAutoOrganized(): Promise<number> {
    return await invoke<number>("hub_reset_auto_organized");
  }

  async setMessagesRead(messageIds: string[], isUnread: boolean): Promise<number> {
    return await invoke<number>("hub_set_messages_read", {
      messageIds,
      isUnread,
    });
  }

  async setMessagesStarred(messageIds: string[], isStarred: boolean): Promise<number> {
    return await invoke<number>("hub_set_messages_starred", {
      messageIds,
      isStarred,
    });
  }

  async setMessageTags(messageId: string, tags: string[]): Promise<string[]> {
    return await invoke<string[]>("hub_set_message_tags", {
      messageId,
      tags,
    });
  }

  async removeTagFromAllMessages(tagName: string): Promise<number> {
    return await invoke<number>("hub_remove_tag_from_all_messages", { tagName });
  }

  async moveMessagesToFolder(
    messageIds: string[],
    targetFolder: TriageFolder
  ): Promise<number> {
    return await invoke<number>("hub_move_messages_to_folder", {
      messageIds,
      targetFolder,
    });
  }

  async permanentlyDeleteMessages(messageIds: string[]): Promise<number> {
    return await invoke<number>("hub_permanently_delete_messages", {
      messageIds,
    });
  }

  async emptyTrash(): Promise<number> {
    return await invoke<number>("hub_empty_trash");
  }

  async getMailStorageStats(): Promise<MailStorageStats> {
    return await invoke<MailStorageStats>("hub_get_mail_storage_stats");
  }

  async cleanupMailStorage(): Promise<MailStorageCleanupResult> {
    return await invoke<MailStorageCleanupResult>("hub_cleanup_mail_storage");
  }

  async pruneOldMailCache(olderThanDays: number): Promise<MailStorageCleanupResult> {
    return await invoke<MailStorageCleanupResult>("hub_prune_old_mail_cache", {
      olderThanDays,
    });
  }

  async insertMessage(message: UnifiedMessage): Promise<boolean> {
    return await invoke<boolean>("hub_insert_message", { message });
  }

  async saveDraft(request: SaveDraftRequest): Promise<string> {
    return await invoke<string>("hub_save_draft", {
      draftId: request.draftId || null,
      accountId: request.accountId,
      fromEmail: request.fromEmail,
      to: request.to,
      cc: request.cc,
      subject: request.subject,
      bodyText: request.bodyText,
      bodyHtml: request.bodyHtml || null,
    });
  }

  async sendSmtpMail(request: SendMailRequest): Promise<void> {
    await invoke("hub_send_smtp_mail", {
      accountId: request.accountId,
      fromEmail: request.fromEmail,
      to: request.to,
      cc: request.cc,
      subject: request.subject,
      bodyText: request.bodyText,
      bodyHtml: request.bodyHtml || null,
      draftId: request.draftId || null,
      attachmentPaths: request.attachmentPaths && request.attachmentPaths.length > 0 ? request.attachmentPaths : null,
    });
  }

  async exportMessageEml(message: UnifiedMessage): Promise<string | null> {
    const safeName =
      (message.subject || "email")
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80) || "email";
    const targetPath = await save({
      defaultPath: `${safeName}.eml`,
      filters: [{ name: "Email Message (*.eml)", extensions: ["eml"] }],
    });
    if (!targetPath) return null;
    return await invoke<string>("hub_export_message_eml", {
      targetPath,
      message,
    });
  }

  async exportMessagePdf(message: UnifiedMessage): Promise<string | null> {
    const safeName =
      (message.subject || "email")
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80) || "email";
    const targetPath = await save({
      defaultPath: `${safeName}.pdf`,
      filters: [{ name: "PDF Document (*.pdf)", extensions: ["pdf"] }],
    });
    if (!targetPath) return null;
    return await invoke<string>("hub_export_message_pdf", {
      targetPath,
      message,
    });
  }

  async exportMessagesBatch(
    messages: UnifiedMessage[],
    format: "eml" | "pdf"
  ): Promise<{ dirPath: string; savedCount: number; failedCount: number; firstSavedPath: string | null } | null> {
    if (messages.length === 0) return null;
    const picked = await open({
      directory: true,
      multiple: false,
      title: `Select folder to export ${messages.length} emails as ${format.toUpperCase()}`,
    });
    if (!picked || typeof picked !== "string") return null;

    const dirPath = picked.replace(/[\\/]+$/, "");
    const usedNames = new Set<string>();
    const cmd = format === "eml" ? "hub_export_message_eml" : "hub_export_message_pdf";
    let savedCount = 0;
    let failedCount = 0;
    let firstSavedPath: string | null = null;

    for (const msg of messages) {
      const datePrefix = (msg.receivedAt || "").slice(0, 10).replace(/[^0-9-]/g, "");
      const safeSubj =
        (msg.subject || "email")
          .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 72) || "email";
      const baseName = datePrefix ? `${datePrefix}_${safeSubj}` : safeSubj;

      let candidate = baseName;
      let suffix = 2;
      while (usedNames.has(candidate.toLowerCase())) {
        candidate = `${baseName}_${suffix}`;
        suffix++;
      }
      usedNames.add(candidate.toLowerCase());

      const targetPath = `${dirPath}\\${candidate}.${format}`;
      try {
        const saved = await invoke<string>(cmd, { targetPath, message: msg });
        savedCount++;
        if (!firstSavedPath) firstSavedPath = saved || targetPath;
      } catch {
        failedCount++;
      }
    }

    return { dirPath, savedCount, failedCount, firstSavedPath };
  }

  async executeIntake(request: IntakeRequest): Promise<IntakeResult> {
    return await invoke<IntakeResult>("hub_execute_intake", { request });
  }

  async listIntakeRecords(projectId?: string, query?: string): Promise<FileIntakeRecord[]> {
    return await invoke<FileIntakeRecord[]>("hub_list_intake_records", {
      projectId: projectId || null,
      query: query || null,
    });
  }

  async lookupFileProvenance(filePath: string): Promise<FileIntakeRecord | null> {
    return await invoke<FileIntakeRecord | null>("hub_lookup_file_provenance", {
      filePath,
    });
  }

  async listAccounts(): Promise<ConnectedAccount[]> {
    return await invoke<ConnectedAccount[]>("hub_list_accounts");
  }

  async saveAccount(account: ConnectedAccount, secretToken?: string): Promise<void> {
    await invoke("hub_save_account", {
      account,
      secretToken: secretToken || null,
    });
  }

  async deleteAccount(accountId: string): Promise<void> {
    await invoke("hub_delete_account", { accountId });
  }

  async getAccountSecret(accountId: string): Promise<string | null> {
    return await invoke<string | null>("hub_get_account_secret", { accountId });
  }

  async testNaverConnection(
    config: NaverServerConfig
  ): Promise<NaverConnectionTestResult> {
    return await invoke<NaverConnectionTestResult>("hub_test_naver_connection", {
      config,
    });
  }

  async syncNaverPersonalImap(
    accountId: string,
    email: string,
    limit = 50,
    provider?: string
  ): Promise<MailSyncOutcome> {
    return await invoke<MailSyncOutcome>("hub_sync_naver_imap", {
      accountId,
      email,
      provider: provider || null,
      limit,
    });
  }

  async detectOutlookLocalAccounts(): Promise<OutlookLocalAccount[]> {
    return await invoke<OutlookLocalAccount[]>("hub_detect_outlook_local_accounts");
  }

  async testOutlookLocalConnection(email: string): Promise<OutlookLocalTestResult> {
    return await invoke<OutlookLocalTestResult>("hub_test_outlook_local_connection", {
      email,
    });
  }

  async syncOutlookLocal(
    accountId: string,
    email: string,
    limit = 50
  ): Promise<MailSyncOutcome> {
    return await invoke<MailSyncOutcome>("hub_sync_outlook_local", {
      accountId,
      email,
      limit,
    });
  }

  async listContacts(query?: string, domain?: string): Promise<ContactRecord[]> {
    return await invoke<ContactRecord[]>("hub_list_contacts", {
      query: query || null,
      domain: domain || null,
    });
  }

  async upsertContact(contact: ContactRecord): Promise<ContactRecord> {
    return await invoke<ContactRecord>("hub_upsert_contact", { contact });
  }

  async upsertContactsBatch(contacts: ContactRecord[]): Promise<number> {
    return await invoke<number>("hub_upsert_contacts_batch", { contacts });
  }

  async deleteContacts(contactIds: string[]): Promise<number> {
    return await invoke<number>("hub_delete_contacts", { contactIds });
  }

  async extractContactsFromEmails(skipNoreply = true): Promise<ContactExtractResult> {
    return await invoke<ContactExtractResult>("hub_extract_contacts_from_emails", {
      skipNoreply,
    });
  }

  async previewExtractContactsFromEmails(skipNoreply = true): Promise<ContactRecord[]> {
    return await invoke<ContactRecord[]>("hub_preview_extract_contacts_from_emails", {
      skipNoreply,
    });
  }

  async listContactFolders(): Promise<ContactFolderRecord[]> {
    return await invoke<ContactFolderRecord[]>("hub_list_contact_folders");
  }

  async upsertContactFolder(folder: ContactFolderRecord): Promise<ContactFolderRecord> {
    return await invoke<ContactFolderRecord>("hub_upsert_contact_folder", { folder });
  }

  async deleteContactFolder(folderId: string, deleteContacts = false): Promise<number> {
    return await invoke<number>("hub_delete_contact_folder", {
      folderId,
      deleteContacts,
    });
  }

  async exportTextFile(
    defaultFileName: string,
    filterName: string,
    extension: string,
    content: string
  ): Promise<string | null> {
    const targetPath = await save({
      defaultPath: defaultFileName,
      filters: [{ name: filterName, extensions: [extension] }],
    });
    if (!targetPath) return null;
    return await invoke<string>("hub_write_text_file", {
      targetPath,
      content,
    });
  }

  async exportMultipleTextFiles(
    files: Array<{ fileName: string; content: string }>
  ): Promise<{ dirPath: string; savedCount: number } | null> {
    const dir = await open({
      directory: true,
      multiple: false,
      title: "Select folder to save vCard (.vcf) files",
    });
    if (!dir || typeof dir !== "string") return null;
    const savedCount = await invoke<number>("hub_write_multiple_text_files", {
      targetDir: dir,
      files,
    });
    return { dirPath: dir, savedCount };
  }

  async exportContactsXlsx(
    defaultFileName: string,
    headers: string[],
    rows: string[][]
  ): Promise<string | null> {
    const targetPath = await save({
      defaultPath: defaultFileName,
      filters: [{ name: "Excel Workbook (*.xlsx)", extensions: ["xlsx"] }],
    });
    if (!targetPath) return null;
    return await invoke<string>("hub_export_contacts_xlsx", {
      targetPath,
      headers,
      rows,
    });
  }

  async pickAndReadVcfFiles(): Promise<Array<{ fileName: string; content: string }>> {
    const selected = await open({
      directory: false,
      multiple: true,
      filters: [{ name: "vCard Files (*.vcf)", extensions: ["vcf", "vcard"] }],
      title: "Select vCard (.vcf) file(s) to import",
    });
    if (!selected) return [];
    const paths = Array.isArray(selected) ? selected : [selected];
    if (paths.length === 0) return [];
    const contents = await invoke<string[]>("hub_read_text_files", { paths });
    return paths.map((p, idx) => ({
      fileName: p.split(/[\\/]/).pop() || `contact_${idx + 1}.vcf`,
      content: contents[idx] || "",
    }));
  }

  async listChatRooms(): Promise<ChatRoomRecord[]> {
    return await invoke<ChatRoomRecord[]>("hub_list_chat_rooms");
  }

  async createChatRoom(
    title: string,
    participants: ChatParticipant[],
    accountId: string
  ): Promise<ChatRoomRecord> {
    return await invoke<ChatRoomRecord>("hub_create_chat_room", {
      title,
      participants,
      accountId,
    });
  }

  async deleteChatRoom(roomId: string): Promise<void> {
    await invoke("hub_delete_chat_room", { roomId });
  }

  async markChatRoomRead(roomId: string): Promise<void> {
    await invoke("hub_mark_chat_room_read", { roomId });
  }

  async listChatMessages(roomId: string, limit = 100): Promise<ChatMessageRecord[]> {
    return await invoke<ChatMessageRecord[]>("hub_list_chat_messages", {
      roomId,
      limit,
    });
  }

  async sendChatMessage(request: SendChatMessageRequest): Promise<ChatMessageRecord> {
    return await invoke<ChatMessageRecord>("hub_send_chat_message", {
      roomId: request.roomId,
      accountId: request.accountId,
      fromEmail: request.fromEmail,
      senderName: request.senderName,
      toEmails: request.toEmails,
      roomTitle: request.roomTitle,
      bodyText: request.bodyText,
      bodyHtml: request.bodyHtml || null,
      attachmentPaths: request.attachmentPaths || [],
    });
  }

  async toggleChatMessagePin(messageId: string, pinned: boolean): Promise<void> {
    await invoke("hub_toggle_chat_message_pin", { messageId, pinned });
  }

  async batchSetChatMessagesPin(
    messageIds: string[],
    pinned: boolean
  ): Promise<number> {
    return await invoke<number>("hub_batch_set_chat_messages_pin", {
      messageIds,
      pinned,
    });
  }

  async previewChatRetention(
    accountId: string | null,
    olderThanDays: number
  ): Promise<ChatRetentionPreview> {
    return await invoke<ChatRetentionPreview>("hub_preview_chat_retention", {
      accountId: accountId || null,
      olderThanDays,
    });
  }

  async executeChatRetention(
    accountId: string | null,
    email: string | null,
    olderThanDays: number,
    alsoCleanServer: boolean
  ): Promise<ChatRetentionCleanupResult> {
    return await invoke<ChatRetentionCleanupResult>("hub_execute_chat_retention", {
      accountId: accountId || null,
      email: email || null,
      olderThanDays,
      alsoCleanServer,
    });
  }

  async getChatHourlyStats(): Promise<ChatHourlyStats> {
    return await invoke<ChatHourlyStats>("hub_get_chat_hourly_stats");
  }

  async startChatIdle(
    accountId: string,
    email: string,
    provider?: string
  ): Promise<string> {
    return await invoke<string>("hub_start_chat_idle", {
      accountId,
      email,
      provider: provider || null,
    });
  }

  async stopChatIdle(): Promise<void> {
    await invoke("hub_stop_chat_idle");
  }

  async onChatUpdatedEvent(
    handler: (payload: { accountId: string }) => void
  ): Promise<() => void> {
    const unlisten = await listen<{ accountId: string }>(
      "marhhub://chat-updated",
      (ev) => handler(ev.payload || { accountId: "" })
    );
    return unlisten;
  }

  async onChatIdleStatusEvent(
    handler: (payload: { accountId: string; status: string }) => void
  ): Promise<() => void> {
    const unlisten = await listen<{ accountId: string; status: string }>(
      "marhhub://chat-idle-status",
      (ev) => handler(ev.payload || { accountId: "", status: "stopped" })
    );
    return unlisten;
  }

  async getSyncOutboxSummary(): Promise<SyncOutboxSummary> {
    return await invoke<SyncOutboxSummary>("hub_get_sync_outbox");
  }

  async pickDirectory(defaultPath?: string): Promise<string | null> {
    const selected = await open({
      directory: true,
      multiple: false,
      defaultPath: defaultPath || undefined,
    });
    return typeof selected === "string" ? selected : null;
  }

  async pickFile(
    filters?: Array<{ name: string; extensions: string[] }>
  ): Promise<string | null> {
    const selected = await open({
      directory: false,
      multiple: false,
      filters,
    });
    return typeof selected === "string" ? selected : null;
  }

  async pickMultipleFiles(): Promise<string[]> {
    const selected = await open({
      directory: false,
      multiple: true,
      title: "Select File(s) to Attach",
    });
    if (!selected) return [];
    return Array.isArray(selected) ? selected : [selected];
  }

  async revealInMhzipyOrExplorer(targetPath: string): Promise<string> {
    return await invoke<string>("hub_reveal_in_mhzipy_or_explorer", { targetPath });
  }

  async openInMhzipy(filePath: string, mode?: string): Promise<string> {
    return await invoke<string>("hub_open_in_mhzipy", { filePath, mode: mode || null });
  }

  async exportMessageMarkdown(
    suggestedFileName: string,
    markdownContent: string,
    openInMhzipy = true
  ): Promise<string | null> {
    return await invoke<string | null>("hub_export_message_markdown", {
      suggestedFileName,
      markdownContent,
      openInMhzipy,
    });
  }

  async takePendingComposePayload() {
    return await invoke<{
      attachments: Array<{ path: string; name: string; sizeBytes: number }>;
      subject?: string | null;
      body?: string | null;
    } | null>("hub_take_pending_compose_payload");
  }

  async pickComposeAttachments() {
    return await invoke<Array<{ path: string; name: string; sizeBytes: number }>>(
      "hub_pick_compose_attachments"
    );
  }

  async inspectLocalFiles(paths: string[]) {
    if (!paths.length) return [];
    return await invoke<Array<{ path: string; name: string; sizeBytes: number }>>(
      "hub_inspect_local_files",
      { paths }
    );
  }

  async startFileDrag(filePath: string): Promise<boolean> {
    return await invoke<boolean>("hub_start_file_drag", { filePath });
  }

  async onWindowFileDropEvent(
    handler: (payload: { type: "enter" | "over" | "drop" | "leave"; paths: string[] }) => void
  ): Promise<() => void> {
    const unlisten = await getCurrentWindow().onDragDropEvent((ev) => {
      const p = ev.payload;
      if (p.type === "enter") {
        handler({ type: "enter", paths: p.paths || [] });
      } else if (p.type === "drop") {
        handler({ type: "drop", paths: p.paths || [] });
      } else if (p.type === "over") {
        handler({ type: "over", paths: [] });
      } else {
        handler({ type: "leave", paths: [] });
      }
    });
    return unlisten;
  }

  async onRegisterProjectFolderEvent(
    handler: (payload: { folderPath: string; suggestedName?: string | null }) => void
  ): Promise<() => void> {
    const unlisten = await listen<{ folderPath: string; suggestedName?: string | null }>(
      "marhhub:register-project-folder",
      (ev) => {
        if (ev.payload?.folderPath) handler(ev.payload);
      }
    );
    return unlisten;
  }

  async openAttachment(attachment: AttachmentMeta): Promise<string> {
    return await invoke<string>("hub_open_attachment", {
      filePath: attachment.sourceLocalPath || null,
      fileName: attachment.fileName,
      demoContent: attachment.demoContent || null,
    });
  }

  async downloadAttachment(attachment: AttachmentMeta): Promise<string | null> {
    const ext = attachment.fileName.includes(".")
      ? attachment.fileName.split(".").pop() || ""
      : "";
    const targetPath = await save({
      defaultPath: attachment.fileName,
      filters: ext ? [{ name: `${ext.toUpperCase()} File`, extensions: [ext] }] : undefined,
    });
    if (!targetPath) return null;
    return await invoke<string>("hub_download_attachment", {
      sourcePath: attachment.sourceLocalPath || null,
      targetPath,
      demoContent: attachment.demoContent || null,
    });
  }

  async openMarhNoteLink(deepLink: string, wsFolderFallback?: string): Promise<string> {
    return await invoke<string>("hub_open_marhnote_link", {
      deepLink,
      wsFolderFallback: wsFolderFallback || null,
    });
  }

  async openExternalUrl(url: string): Promise<void> {
    try {
      await openUrl(url);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  async copyToClipboard(text: string): Promise<void> {
    try {
      await writeText(text);
    } catch {
      await navigator.clipboard.writeText(text);
    }
  }

  async openComposeWindow(
    mode: string,
    messageId?: string | null,
    toEmails?: string | null
  ): Promise<boolean> {
    await invoke<string>("hub_open_compose_window", {
      mode,
      messageId: messageId || null,
      toEmails: toEmails || null,
    });
    return true;
  }

  async openViewerWindow(messageId: string, titleHint?: string): Promise<boolean> {
    await invoke<string>("hub_open_viewer_window", {
      messageId,
      titleHint: titleHint || null,
    });
    return true;
  }

  async openPreferencesWindow(section = "email", subtab = "general"): Promise<boolean> {
    await invoke<string>("hub_open_preferences_window", { section, subtab });
    return true;
  }

  async emitPreferencesUpdated(): Promise<void> {
    try {
      await invoke("hub_emit_preferences_updated");
    } catch {
      // ignore
    }
  }

  async onPreferencesUpdatedEvent(handler: () => void): Promise<() => void> {
    const unlisten = await listen("marhhub:preferences-updated", () => handler());
    return unlisten;
  }

  async onPreferencesNavigateEvent(
    handler: (payload: { section?: string; subtab?: string }) => void
  ): Promise<() => void> {
    const unlisten = await listen<{ section?: string; subtab?: string }>(
      "marhhub:preferences-navigate",
      (ev) => handler(ev.payload || {})
    );
    return unlisten;
  }

  async openTriageLabWindow(folderId = "inbox", folderLabel = "Inbox"): Promise<boolean> {
    await invoke<string>("hub_open_triage_lab_window", {
      folderId,
      folderLabel,
    });
    return true;
  }

  async emitTriageLabUpdated(mailChanged = false): Promise<void> {
    try {
      await invoke("hub_emit_triage_lab_updated", { mailChanged });
    } catch {
      // ignore
    }
  }

  async onTriageLabUpdatedEvent(handler: () => void): Promise<() => void> {
    const unlisten = await listen("marhhub:triage-lab-updated", () => handler());
    return unlisten;
  }

  async onTriageLabNavigateEvent(
    handler: (payload: { folderId?: string; folderLabel?: string }) => void
  ): Promise<() => void> {
    const unlisten = await listen<{ folderId?: string; folderLabel?: string }>(
      "marhhub:triage-lab-navigate",
      (ev) => handler(ev.payload || {})
    );
    return unlisten;
  }

  async openMailRulesWindow(folderId = "inbox", seedMessageId?: string | null): Promise<boolean> {
    await invoke<string>("hub_open_mail_rules_window", {
      folderId,
      seedMsgId: seedMessageId ?? null,
    });
    return true;
  }

  async emitMailRulesUpdated(mailChanged = false): Promise<void> {
    try {
      await invoke("hub_emit_mail_rules_updated", { mailChanged });
    } catch {
      // ignore
    }
  }

  async onMailRulesNavigateEvent(
    handler: (payload: { folderId?: string; seedMessageId?: string | null }) => void
  ): Promise<() => void> {
    const unlisten = await listen<{ folderId?: string; seedMessageId?: string | null }>(
      "marhhub:mail-rules-navigate",
      (ev) => handler(ev.payload || {})
    );
    return unlisten;
  }

  async openThreadFlowWindow(messageId: string, titleHint?: string): Promise<boolean> {
    await invoke<string>("hub_open_thread_flow_window", {
      messageId,
      titleHint: titleHint ?? null,
    });
    return true;
  }

  async onThreadFlowNavigateEvent(
    handler: (payload: { messageId?: string }) => void
  ): Promise<() => void> {
    const unlisten = await listen<{ messageId?: string }>(
      "marhhub:thread-flow-navigate",
      (ev) => handler(ev.payload || {})
    );
    return unlisten;
  }

  async emitThreadFlowSelectMessage(messageId: string, folderId: string): Promise<void> {
    try {
      await invoke("hub_emit_thread_flow_select_message", { messageId, folderId });
    } catch {
      // ignore
    }
  }

  async onThreadFlowSelectMessageEvent(
    handler: (payload: { messageId: string; folderId: string }) => void
  ): Promise<() => void> {
    const unlisten = await listen<{ messageId: string; folderId: string }>(
      "marhhub:thread-flow-select",
      (ev) => {
        if (ev.payload?.messageId) {
          handler(ev.payload);
        }
      }
    );
    return unlisten;
  }

  async openSyncLogWindow(): Promise<boolean> {
    await invoke<string>("hub_open_sync_log_window");
    return true;
  }

  async emitSyncLogUpdated(payload: unknown): Promise<void> {
    try {
      await invoke("hub_emit_sync_log_updated", { payload });
    } catch {
      // ignore if window is closed
    }
  }

  async onSyncLogUpdatedEvent(handler: (payload: unknown) => void): Promise<() => void> {
    const unlisten = await listen<unknown>("marhhub:sync-log-updated", (ev) => {
      handler(ev.payload);
    });
    return unlisten;
  }

  async emitSyncLogStop(): Promise<void> {
    try {
      await invoke("hub_emit_sync_log_stop");
    } catch {
      // ignore
    }
  }

  async onSyncLogStopEvent(handler: () => void): Promise<() => void> {
    const unlisten = await listen("marhhub:sync-log-stop", () => handler());
    return unlisten;
  }

  async onSyncBackendLogEvent(
    handler: (payload: { accountId?: string; level?: string; message?: string }) => void
  ): Promise<() => void> {
    const unlisten = await listen<{ accountId?: string; level?: string; message?: string }>(
      "marhhub:sync-backend-log",
      (ev) => {
        handler(ev.payload || {});
      }
    );
    return unlisten;
  }

  async closeCurrentWindow(): Promise<void> {
    try {
      await getCurrentWindow().close();
    } catch {
      try {
        await invoke("hub_close_window");
      } catch {
        window.close();
      }
    }
  }

  async onMailSentEvent(handler: () => void): Promise<() => void> {
    const unlisten = await listen("marhhub:mail-sent", () => handler());
    return unlisten;
  }

  async onDraftRemoteSyncEvent(
    handler: (payload: {
      draftId?: string;
      ok?: boolean;
      folder?: string;
      error?: string;
    }) => void
  ): Promise<() => void> {
    const unlisten = await listen<{
      draftId?: string;
      ok?: boolean;
      folder?: string;
      error?: string;
    }>("marhhub:draft-remote-sync", (ev) => handler(ev.payload || {}));
    return unlisten;
  }

  async onComposeOpenEvent(
    handler: (payload: {
      mode?: string;
      messageId?: string | null;
      toEmails?: string | null;
      attachments?: Array<{ path: string; name: string; sizeBytes: number }>;
      initialSubject?: string | null;
      initialBody?: string | null;
    }) => void
  ): Promise<() => void> {
    const unlisten = await listen<{
      mode?: string;
      messageId?: string | null;
      toEmails?: string | null;
      attachments?: Array<{ path: string; name: string; sizeBytes: number }>;
      initialSubject?: string | null;
      initialBody?: string | null;
    }>("marhhub:compose-open", (ev) => handler(ev.payload || {}));
    return unlisten;
  }

  async onComposeResetEvent(handler: () => void): Promise<() => void> {
    const unlisten = await listen("marhhub:compose-reset", () => handler());
    return unlisten;
  }

  async startWindowDragging(): Promise<void> {
    try {
      await invoke("hub_start_dragging");
    } catch {
      try {
        await getCurrentWindow().startDragging();
      } catch {
        // ignore drag errors
      }
    }
  }

  async minimizeWindow(): Promise<void> {
    try {
      await getCurrentWindow().minimize();
    } catch {
      await invoke("hub_minimize_window");
    }
  }

  async toggleMaximizeWindow(): Promise<boolean> {
    try {
      return await invoke<boolean>("hub_toggle_maximize");
    } catch {
      const win = getCurrentWindow();
      await win.toggleMaximize();
      return await win.isMaximized();
    }
  }

  async isWindowMaximized(): Promise<boolean> {
    try {
      return await invoke<boolean>("hub_is_window_maximized");
    } catch {
      return await getCurrentWindow().isMaximized();
    }
  }

  async toggleFullscreenWindow(): Promise<boolean> {
    try {
      return await invoke<boolean>("hub_toggle_fullscreen");
    } catch {
      const win = getCurrentWindow();
      const isFs = await win.isFullscreen();
      await win.setFullscreen(!isFs);
      return !isFs;
    }
  }

  async closeWindowToTray(): Promise<void> {
    await invoke("hub_close_window");
  }

  async resolveUrlRedirects(url: string): Promise<UrlRedirectResolution> {
    return await invoke<UrlRedirectResolution>("hub_resolve_url_redirects", { url });
  }
}
