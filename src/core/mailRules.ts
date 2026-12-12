import type { IPlatformAdapter } from "../adapters/types";
import type { UnifiedMessage } from "./models";

export type MailRuleField =
  | "senderAddress"
  | "senderDomain"
  | "senderName"
  | "subject"
  | "body"
  | "subjectOrBody"
  | "hasAttachment"
  | "attachmentName"
  | "accountId";

export type MailRuleOperator =
  | "contains"
  | "not_contains"
  | "equals"
  | "starts_with"
  | "ends_with";

export interface MailRuleCondition {
  id: string;
  field: MailRuleField;
  operator: MailRuleOperator;
  value: string;
}

export interface MailRule {
  id: string;
  name: string;
  enabled: boolean;
  autoApplyOnSync: boolean;
  matchMode: "all" | "any";
  stopProcessingMoreRules: boolean;
  conditions: MailRuleCondition[];
  // Actions
  moveToFolderId: string; // "" = do not move, otherwise My Folder ID or "archive" | "spam" | "trash"
  markAsRead: boolean;
  markAsStarred: boolean;
  addTag: string;
  updatedAt: string;
}

export interface MailRuleConfig {
  autoApplyGlobal: boolean;
  rules: MailRule[];
}

export interface MailRuleExecutionSummary {
  matchedCount: number;
  movedCount: number;
  updatedCount: number;
  perRuleCounts: Record<string, number>;
}

export const MAIL_RULE_FIELD_OPTIONS: Array<{
  id: MailRuleField;
  label: string;
  kind: "text" | "boolean" | "account";
  placeholder?: string;
}> = [
  {
    id: "senderAddress",
    label: "From (Email Address)",
    kind: "text",
    placeholder: "e.g. billing@vendor.com, noreply@github.com",
  },
  {
    id: "senderDomain",
    label: "Sender Domain",
    kind: "text",
    placeholder: "e.g. google.com, github.com",
  },
  {
    id: "senderName",
    label: "From (Sender Name)",
    kind: "text",
    placeholder: "e.g. Google AI Studio, GitHub",
  },
  {
    id: "subject",
    label: "Subject",
    kind: "text",
    placeholder: "e.g. [Invoice], 견적서, Notification",
  },
  {
    id: "body",
    label: "Body / Snippet",
    kind: "text",
    placeholder: "e.g. unsubscribe, invoice, urgent",
  },
  {
    id: "subjectOrBody",
    label: "Subject or Body",
    kind: "text",
    placeholder: "Keywords in subject or body...",
  },
  {
    id: "hasAttachment",
    label: "Has Attachment",
    kind: "boolean",
  },
  {
    id: "attachmentName",
    label: "Attachment File Name",
    kind: "text",
    placeholder: "e.g. .pdf, .xlsx, .zip, invoice",
  },
  {
    id: "accountId",
    label: "Receiving Account",
    kind: "account",
  },
];

export const MAIL_RULE_OPERATOR_OPTIONS: Array<{
  id: MailRuleOperator;
  label: string;
}> = [
  { id: "contains", label: "contains" },
  { id: "not_contains", label: "does not contain" },
  { id: "equals", label: "equals" },
  { id: "starts_with", label: "starts with" },
  { id: "ends_with", label: "ends with" },
];

const STORAGE_KEY = "marhhub_mail_rules_v1";

export function createEmptyCondition(
  field: MailRuleField = "senderAddress",
  value = ""
): MailRuleCondition {
  return {
    id: `cond-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    field,
    operator: "contains",
    value,
  };
}

export function createEmptyMailRule(seed?: {
  name?: string;
  field?: MailRuleField;
  value?: string;
  moveToFolderId?: string;
}): MailRule {
  return {
    id: `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: seed?.name || "New Mail Rule",
    enabled: true,
    autoApplyOnSync: true,
    matchMode: "all",
    stopProcessingMoreRules: true,
    conditions: [createEmptyCondition(seed?.field || "senderAddress", seed?.value || "")],
    moveToFolderId: seed?.moveToFolderId || "",
    markAsRead: false,
    markAsStarred: false,
    addTag: "",
    updatedAt: new Date().toISOString(),
  };
}

export function loadMailRuleConfig(): MailRuleConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { autoApplyGlobal: true, rules: [] };
    }
    const parsed = JSON.parse(raw) as Partial<MailRuleConfig>;
    const rules: MailRule[] = Array.isArray(parsed.rules)
      ? parsed.rules
          .filter((r): r is MailRule => Boolean(r && typeof r.id === "string"))
          .map((r) => ({
            id: r.id,
            name: typeof r.name === "string" && r.name.trim() ? r.name : "Untitled Rule",
            enabled: r.enabled !== false,
            autoApplyOnSync: r.autoApplyOnSync !== false,
            matchMode: r.matchMode === "any" ? "any" : "all",
            stopProcessingMoreRules: r.stopProcessingMoreRules !== false,
            conditions:
              Array.isArray(r.conditions) && r.conditions.length > 0
                ? r.conditions.map((c) => ({
                    id: c.id || createEmptyCondition().id,
                    field: c.field || "senderAddress",
                    operator: c.operator || "contains",
                    value: typeof c.value === "string" ? c.value : "",
                  }))
                : [createEmptyCondition()],
            moveToFolderId: typeof r.moveToFolderId === "string" ? r.moveToFolderId : "",
            markAsRead: Boolean(r.markAsRead),
            markAsStarred: Boolean(r.markAsStarred),
            addTag: typeof r.addTag === "string" ? r.addTag : "",
            updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date().toISOString(),
          }))
      : [];
    return {
      autoApplyGlobal: parsed.autoApplyGlobal !== false,
      rules,
    };
  } catch {
    return { autoApplyGlobal: true, rules: [] };
  }
}

export function saveMailRuleConfig(config: MailRuleConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent("marhhub:mail-rules-changed", { detail: config }));
}

function extractDomain(email: string): string {
  const parts = (email || "").trim().split("@");
  return parts.length === 2 ? parts[1].trim().toLowerCase() : "";
}

function matchTextToken(
  haystack: string,
  operator: MailRuleOperator,
  rawPattern: string
): boolean {
  const h = (haystack || "").toLowerCase();
  const tokens = rawPattern
    .split(/[;,]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return false;

  switch (operator) {
    case "contains":
      return tokens.some((t) => h.includes(t));
    case "not_contains":
      return tokens.every((t) => !h.includes(t));
    case "equals":
      return tokens.some((t) => h.trim() === t);
    case "starts_with":
      return tokens.some((t) => h.trim().startsWith(t));
    case "ends_with":
      return tokens.some((t) => h.trim().endsWith(t));
    default:
      return false;
  }
}

export function evaluateConditionOnMessage(
  cond: MailRuleCondition,
  msg: UnifiedMessage
): boolean {
  switch (cond.field) {
    case "senderAddress":
      return matchTextToken(msg.senderAddress || "", cond.operator, cond.value);
    case "senderDomain": {
      const dom = extractDomain(msg.senderAddress || "") || (msg.senderOrg || "").toLowerCase();
      return matchTextToken(dom, cond.operator, cond.value);
    }
    case "senderName":
      return matchTextToken(msg.senderName || "", cond.operator, cond.value);
    case "subject":
      return matchTextToken(msg.subject || "", cond.operator, cond.value);
    case "body":
      return matchTextToken(
        `${msg.snippet || ""}\n${msg.bodyText || ""}`,
        cond.operator,
        cond.value
      );
    case "subjectOrBody":
      return matchTextToken(
        `${msg.subject || ""}\n${msg.snippet || ""}\n${msg.bodyText || ""}`,
        cond.operator,
        cond.value
      );
    case "hasAttachment": {
      const hasAtt = (msg.attachments?.length || 0) > 0;
      return cond.value === "no" ? !hasAtt : hasAtt;
    }
    case "attachmentName": {
      const names = (msg.attachments || []).map((a) => a.fileName).join(" ");
      return matchTextToken(names, cond.operator, cond.value);
    }
    case "accountId":
      return Boolean(cond.value) && msg.accountId === cond.value;
    default:
      return false;
  }
}

export function evaluateRuleOnMessage(rule: MailRule, msg: UnifiedMessage): boolean {
  const validConditions = rule.conditions.filter((c) => {
    if (c.field === "hasAttachment") return true;
    return c.value.trim().length > 0;
  });
  if (validConditions.length === 0) return false;
  if (rule.matchMode === "any") {
    return validConditions.some((c) => evaluateConditionOnMessage(c, msg));
  }
  return validConditions.every((c) => evaluateConditionOnMessage(c, msg));
}

export function ruleHasAction(rule: MailRule): boolean {
  return Boolean(
    rule.moveToFolderId.trim() ||
      rule.markAsRead ||
      rule.markAsStarred ||
      rule.addTag.trim()
  );
}

/**
 * Executes a list of mail rules against `targetMessages` using `adapter`.
 * Batches moves, read flags, stars, and tag updates cleanly.
 */
export async function executeMailRules(
  rules: MailRule[],
  targetMessages: UnifiedMessage[],
  adapter: IPlatformAdapter,
  options?: { onlyAutoApply?: boolean }
): Promise<MailRuleExecutionSummary> {
  const activeRules = rules.filter(
    (r) =>
      r.enabled &&
      ruleHasAction(r) &&
      (!options?.onlyAutoApply || r.autoApplyOnSync)
  );
  if (activeRules.length === 0 || targetMessages.length === 0) {
    return { matchedCount: 0, movedCount: 0, updatedCount: 0, perRuleCounts: {} };
  }

  const movesByFolder = new Map<string, string[]>();
  const readIds = new Set<string>();
  const starIds = new Set<string>();
  const tagUpdates = new Map<string, Set<string>>();
  const perRuleCounts: Record<string, number> = {};
  const matchedMsgIds = new Set<string>();

  for (const msg of targetMessages) {
    const currentFolder = msg.triageFolder || "inbox";
    let movedTarget: string | null = null;

    for (const rule of activeRules) {
      if (!evaluateRuleOnMessage(rule, msg)) continue;

      matchedMsgIds.add(msg.id);
      perRuleCounts[rule.id] = (perRuleCounts[rule.id] || 0) + 1;

      if (rule.moveToFolderId && !movedTarget && rule.moveToFolderId !== currentFolder) {
        movedTarget = rule.moveToFolderId;
        const arr = movesByFolder.get(movedTarget) || [];
        arr.push(msg.id);
        movesByFolder.set(movedTarget, arr);
      }
      if (rule.markAsRead && msg.isUnread) {
        readIds.add(msg.id);
      }
      if (rule.markAsStarred && !msg.isStarred) {
        starIds.add(msg.id);
      }
      const tag = rule.addTag.trim();
      if (tag) {
        const existing = tagUpdates.get(msg.id) || new Set<string>(msg.tags || []);
        const alreadyHas = Array.from(existing).some(
          (t) => t.toLowerCase() === tag.toLowerCase()
        );
        if (!alreadyHas) {
          existing.add(tag);
          tagUpdates.set(msg.id, existing);
        }
      }

      if (rule.stopProcessingMoreRules) {
        break;
      }
    }
  }

  let movedCount = 0;
  for (const [folderId, ids] of movesByFolder.entries()) {
    if (ids.length > 0) {
      await adapter.moveMessagesToFolder(ids, folderId);
      movedCount += ids.length;
    }
  }

  let updatedCount = 0;
  if (readIds.size > 0) {
    await adapter.setMessagesRead(Array.from(readIds), true);
    updatedCount += readIds.size;
  }
  if (starIds.size > 0) {
    await adapter.setMessagesStarred(Array.from(starIds), true);
    updatedCount += starIds.size;
  }
  for (const [msgId, tagsSet] of tagUpdates.entries()) {
    await adapter.setMessageTags(msgId, Array.from(tagsSet));
    updatedCount += 1;
  }

  return {
    matchedCount: matchedMsgIds.size,
    movedCount,
    updatedCount,
    perRuleCounts,
  };
}
