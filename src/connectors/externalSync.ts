import type { ConnectedAccount, MailSyncOutcome, UnifiedMessage } from "../core/models";
import type { IPlatformAdapter } from "../adapters/types";

/**
 * Multi-Ecosystem Connector Layer (MS Graph · Google Workspace · Naver Works · Naver Personal).
 * Uses standard `fetch` for OAuth REST APIs (works identically on Tauri Desktop & Web Server)
 * and delegates Naver Personal IMAP to `adapter.syncNaverPersonalImap` (`crates/naver-mail-caldav`).
 */
export async function syncConnectedAccount(
  adapter: IPlatformAdapter,
  account: ConnectedAccount
): Promise<MailSyncOutcome> {
  // Local Windows Classic Outlook COM Bridge (No Entra ID OAuth needed)
  if (account.provider === "outlook-local") {
    return await adapter.syncOutlookLocal(account.id, account.email, 50);
  }

  // All POP3S / IMAPS SSL providers (Naver, Yandex, Daum, Custom Mail)
  if (
    account.provider === "naver-personal" ||
    account.provider === "yandex" ||
    account.provider === "daum" ||
    account.provider === "custom-mail"
  ) {
    return await adapter.syncNaverPersonalImap(
      account.id,
      account.email,
      50,
      account.provider
    );
  }

  const token = await adapter.getAccountSecret(account.id);
  if (!token) {
    throw new Error(
      `No credential found in vault for ${account.displayName} (${account.provider}).`
    );
  }

  // If Google Gmail was added via POP3/IMAP SSL App Password (stored as JSON server config), use Rust POP3S/IMAPS!
  if (account.provider === "google" && token.trim().startsWith("{")) {
    return await adapter.syncNaverPersonalImap(
      account.id,
      account.email,
      50,
      "google"
    );
  }

  if (account.provider === "ms-graph") {
    const res = await fetch(
      "https://graph.microsoft.com/v1.0/me/messages?$top=10&$select=id,subject,bodyPreview,from,receivedDateTime,webLink,hasAttachments",
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (!res.ok) {
      throw new Error(`Microsoft Graph API returned HTTP ${res.status}`);
    }
    const json = await res.json();
    const items: any[] = json.value || [];
    let newCount = 0;
    for (const item of items) {
      const msg: UnifiedMessage = {
        id: `ms-graph-${item.id}`,
        provider: "ms-graph",
        accountId: account.id,
        externalId: item.id,
        kind: "email",
        senderName: item.from?.emailAddress?.name || "Outlook Sender",
        senderAddress: item.from?.emailAddress?.address || "",
        senderOrg: "Microsoft 365",
        subject: item.subject || "(No Subject)",
        snippet: item.bodyPreview || "",
        bodyText: item.bodyPreview || "",
        receivedAt: item.receivedDateTime || new Date().toISOString(),
        isUnread: true,
        deepLinkUrl: item.webLink || "https://outlook.office.com/mail",
        attachments: [],
        intakeCount: 0,
      };
      if (await adapter.insertMessage(msg)) newCount++;
    }
    return { fetchedCount: items.length, newCount, remainingCount: 0 };
  }

  if (account.provider === "google") {
    const listRes = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=8",
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (!listRes.ok) {
      throw new Error(`Gmail API returned HTTP ${listRes.status}`);
    }
    const listJson = await listRes.json();
    const summaries: Array<{ id: string }> = listJson.messages || [];
    let imported = 0;
    let newCount = 0;
    for (const s of summaries) {
      const detailRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${s.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!detailRes.ok) continue;
      const d = await detailRes.json();
      const headers: Array<{ name: string; value: string }> = d.payload?.headers || [];
      const getH = (n: string) =>
        headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value || "";
      const msg: UnifiedMessage = {
        id: `gmail-${d.id}`,
        provider: "google",
        accountId: account.id,
        externalId: d.id,
        kind: "email",
        senderName: getH("From") || "Gmail Sender",
        senderAddress: getH("From"),
        senderOrg: "Google Workspace",
        subject: getH("Subject") || "(No Subject)",
        snippet: d.snippet || "",
        bodyText: d.snippet || "",
        receivedAt: new Date().toISOString(),
        isUnread: true,
        deepLinkUrl: `https://mail.google.com/mail/u/0/#inbox/${d.id}`,
        attachments: [],
        intakeCount: 0,
      };
      if (await adapter.insertMessage(msg)) newCount++;
      imported++;
    }
    return { fetchedCount: imported, newCount, remainingCount: 0 };
  }

  if (account.provider === "naver-works") {
    const res = await fetch("https://www.worksapis.com/v1.0/users/me/mail/mailfolders/0/children?count=10", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new Error(`Naver Works API returned HTTP ${res.status}`);
    }
    const json = await res.json();
    const mails: any[] = json.mails || [];
    let newCount = 0;
    for (const m of mails) {
      const inserted = await adapter.insertMessage({
        id: `naver-works-${m.mailId}`,
        provider: "naver-works",
        accountId: account.id,
        externalId: String(m.mailId),
        kind: "works-msg",
        senderName: m.from?.name || "Naver Works User",
        senderAddress: m.from?.email || "",
        senderOrg: "Naver Works",
        subject: m.subject || "(No Subject)",
        snippet: m.bodyPreview || "",
        bodyText: m.bodyPreview || "",
        receivedAt: m.receivedTime || new Date().toISOString(),
        isUnread: true,
        deepLinkUrl: "https://mail.worksmobile.com",
        attachments: [],
        intakeCount: 0,
      });
      if (inserted) newCount++;
    }
    return { fetchedCount: mails.length, newCount, remainingCount: 0 };
  }

  return { fetchedCount: 0, newCount: 0, remainingCount: 0 };
}
