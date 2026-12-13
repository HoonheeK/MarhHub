import type { ChannelKind, ProviderType } from "./models";

export interface AccountBadgeStyle {
  textColor: string;
  bgColor: string;
  borderColor: string;
}

export interface AccountBadgePreset extends AccountBadgeStyle {
  id: string;
  label: string;
}

const STORAGE_KEY = "marhhub_account_badge_styles_v1";

export const ACCOUNT_BADGE_COLOR_PRESETS: AccountBadgePreset[] = [
  { id: "rose", label: "Rose", textColor: "#fda4af", bgColor: "#4c0519", borderColor: "#9f1239" },
  { id: "green", label: "Green", textColor: "#86efac", bgColor: "#052e16", borderColor: "#166534" },
  { id: "emerald", label: "Emerald", textColor: "#6ee7b7", bgColor: "#022c22", borderColor: "#065f46" },
  { id: "sky", label: "Sky", textColor: "#7dd3fc", bgColor: "#082f49", borderColor: "#075985" },
  { id: "indigo", label: "Indigo", textColor: "#a5b4fc", bgColor: "#1e1b4b", borderColor: "#3730a3" },
  { id: "violet", label: "Violet", textColor: "#c4b5fd", bgColor: "#2e1065", borderColor: "#5b21b6" },
  { id: "fuchsia", label: "Fuchsia", textColor: "#f0abfc", bgColor: "#4a044e", borderColor: "#86198f" },
  { id: "amber", label: "Amber", textColor: "#fcd34d", bgColor: "#451a03", borderColor: "#92400e" },
  { id: "orange", label: "Orange", textColor: "#fdba74", bgColor: "#431407", borderColor: "#9a3412" },
  { id: "yellow", label: "Yellow", textColor: "#fde047", bgColor: "#422006", borderColor: "#854d0e" },
  { id: "cyan", label: "Cyan", textColor: "#67e8f9", bgColor: "#083344", borderColor: "#155e75" },
  { id: "slate", label: "Slate", textColor: "#e2e8f0", bgColor: "#1e293b", borderColor: "#475569" },
];

export function getDefaultProviderLabel(
  provider: ProviderType,
  kind?: ChannelKind
): string {
  if (provider === "ms-graph") {
    return kind === "teams-chat" ? "MS Teams" : "MS Outlook";
  }
  if (provider === "outlook-local") return "Outlook";
  if (provider === "google") return "Gmail";
  if (provider === "naver-works") return "Naver Works";
  if (provider === "yandex") return "Yandex";
  if (provider === "daum") return "Daum";
  if (provider === "custom-mail") return "Mail";
  return "Naver";
}

export function getDefaultProviderBadgeStyle(
  provider: ProviderType,
  kind?: ChannelKind
): AccountBadgeStyle {
  if (provider === "ms-graph") {
    return kind === "teams-chat"
      ? { textColor: "#a5b4fc", bgColor: "#1e1b4b", borderColor: "#3730a3" }
      : { textColor: "#7dd3fc", bgColor: "#082f49", borderColor: "#075985" };
  }
  if (provider === "outlook-local") {
    return { textColor: "#7dd3fc", bgColor: "#082f49", borderColor: "#0369a1" };
  }
  if (provider === "google") {
    return { textColor: "#fda4af", bgColor: "#4c0519", borderColor: "#9f1239" };
  }
  if (provider === "naver-works") {
    return { textColor: "#6ee7b7", bgColor: "#022c22", borderColor: "#065f46" };
  }
  if (provider === "yandex") {
    return { textColor: "#fcd34d", bgColor: "#451a03", borderColor: "#92400e" };
  }
  if (provider === "daum") {
    return { textColor: "#fde047", bgColor: "#422006", borderColor: "#854d0e" };
  }
  if (provider === "custom-mail") {
    return { textColor: "#67e8f9", bgColor: "#083344", borderColor: "#155e75" };
  }
  return { textColor: "#86efac", bgColor: "#052e16", borderColor: "#166534" };
}

export function loadAccountBadgeStyles(): Record<string, AccountBadgeStyle> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, AccountBadgeStyle>;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export function getAccountBadgeStyle(accountId?: string): AccountBadgeStyle | null {
  if (!accountId) return null;
  const all = loadAccountBadgeStyles();
  return all[accountId] || null;
}

export function saveAccountBadgeStyle(
  accountId: string,
  style: AccountBadgeStyle
): void {
  try {
    const all = loadAccountBadgeStyles();
    all[accountId] = style;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

export function removeAccountBadgeStyle(accountId: string): void {
  try {
    const all = loadAccountBadgeStyles();
    if (accountId in all) {
      delete all[accountId];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    }
  } catch {
    // ignore
  }
}
