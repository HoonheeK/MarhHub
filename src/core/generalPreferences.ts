import { useEffect, useState } from "react";
import type React from "react";

export type AppMenuId = "email" | "people" | "chat" | "memo" | "file";
export type AppThemeMode = "dark" | "light";
export type EmailLangKey = "ko" | "ja" | "zh" | "latin";
export type UiFontSizeLevel = "xs" | "sm" | "md" | "lg" | "xl";
export type UiFontScaleArea =
  | "windowHeaders"
  | "emailFolder"
  | "emailList"
  | "peopleFolder"
  | "peopleList"
  | "chat"
  | "file";

export interface ModuleFontPreference {
  fontFamily: string;
  fontSizePx: number;
}

export interface MenuVisibilityItem {
  id: AppMenuId;
  visible: boolean;
}

export interface AppGeneralPreferences {
  themeMode: AppThemeMode;
  menuItems: MenuVisibilityItem[];
  uiFontFamily: string;
  uiFontSize: UiFontSizeLevel;
  areaFontSizes: Partial<Record<UiFontScaleArea, UiFontSizeLevel>>;
  emailLanguageFonts: Record<EmailLangKey, string>;
  disableUpdateCheck?: boolean;
}

export const UI_FONT_SIZE_OPTIONS: Array<{
  id: UiFontSizeLevel;
  label: string;
  shortLabel: string;
  zoom: number;
  previewPx: number;
}> = [
  { id: "xs", label: "Extra Small", shortLabel: "X-Small", zoom: 0.85, previewPx: 11 },
  { id: "sm", label: "Small", shortLabel: "Small", zoom: 0.92, previewPx: 12 },
  { id: "md", label: "Medium", shortLabel: "Medium", zoom: 1.0, previewPx: 13 },
  { id: "lg", label: "Large", shortLabel: "Large", zoom: 1.1, previewPx: 14.5 },
  { id: "xl", label: "Extra Large", shortLabel: "X-Large", zoom: 1.2, previewPx: 16 },
];

export const UI_FONT_AREA_META: Array<{
  id: UiFontScaleArea;
  label: string;
  desc: string;
}> = [
  {
    id: "windowHeaders",
    label: "Window Headers",
    desc: "App · Preferences · Lab · Email Viewer · Mail Rules · Compose",
  },
  {
    id: "emailFolder",
    label: "Email · Folder",
    desc: "Left folder tree in Email tab",
  },
  {
    id: "emailList",
    label: "Email · Mail List",
    desc: "Message list in Email tab",
  },
  {
    id: "peopleFolder",
    label: "People · Folder",
    desc: "Left folder & group tree in People tab",
  },
  {
    id: "peopleList",
    label: "People · Contacts List",
    desc: "Contacts list in People tab",
  },
  {
    id: "chat",
    label: "Chat",
    desc: "Chat workspace view",
  },
  {
    id: "file",
    label: "File",
    desc: "File explorer & provenance view",
  },
];

export const APP_MENU_META: Record<
  AppMenuId,
  { label: string; desc: string }
> = {
  email: {
    label: "Email",
    desc: "Email Inbox, Custom Folders & Attachment Intake",
  },
  people: {
    label: "People",
    desc: "People & Contacts — Business Cards & Email Directory",
  },
  chat: {
    label: "Chat",
    desc: "Zero-Server Email Chat (Isolated in chat.db)",
  },
  memo: {
    label: "Memo",
    desc: "Timestamped Email Memos & Linked Message Viewer",
  },
  file: {
    label: "File",
    desc: "File Management & Provenance Explorer",
  },
};

export const FONT_FAMILY_OPTIONS: Array<{
  id: string;
  label: string;
  css: string;
}> = [
  {
    id: "system",
    label: "System Default",
    css: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif',
  },
  {
    id: "segoe",
    label: "Segoe UI",
    css: '"Segoe UI", "Malgun Gothic", sans-serif',
  },
  {
    id: "malgun",
    label: "맑은 고딕 (Malgun Gothic)",
    css: '"Malgun Gothic", "Segoe UI", sans-serif',
  },
  {
    id: "noto",
    label: "Noto Sans KR",
    css: '"Noto Sans KR", "Noto Sans", "Malgun Gothic", sans-serif',
  },
  {
    id: "inter",
    label: "Inter / Clean Sans",
    css: '"Inter", "Segoe UI", "Malgun Gothic", sans-serif',
  },
  {
    id: "gulim",
    label: "굴림 / 돋움 (Dotum)",
    css: '"Dotum", "Gulim", "Malgun Gothic", sans-serif',
  },
  {
    id: "yugothic",
    label: "Yu Gothic UI (日本語)",
    css: '"Yu Gothic UI", "Yu Gothic", "Meiryo", sans-serif',
  },
  {
    id: "meiryo",
    label: "Meiryo / メイリオ (日本語)",
    css: '"Meiryo", "Yu Gothic UI", sans-serif',
  },
  {
    id: "yahei",
    label: "Microsoft YaHei / 微软雅黑 (中文)",
    css: '"Microsoft YaHei", "PingFang SC", "SimSun", sans-serif',
  },
  {
    id: "jhenghei",
    label: "Microsoft JhengHei / 微軟正黑體 (繁體)",
    css: '"Microsoft JhengHei", "PingFang TC", sans-serif',
  },
  {
    id: "arial",
    label: "Arial / Helvetica (EN/DE)",
    css: '"Arial", "Helvetica Neue", Helvetica, sans-serif',
  },
  {
    id: "calibri",
    label: "Calibri (EN/DE)",
    css: '"Calibri", "Segoe UI", Arial, sans-serif',
  },
  {
    id: "georgia",
    label: "Georgia (Serif EN/DE)",
    css: '"Georgia", "Times New Roman", serif',
  },
  {
    id: "mono",
    label: "Monospace (Consolas)",
    css: '"Cascadia Code", "Consolas", "D2Coding", monospace',
  },
];

export const EMAIL_LANGUAGE_META: Array<{
  id: EmailLangKey;
  label: string;
  sample: string;
  options: Array<{ id: string; label: string; css: string }>;
}> = [
  {
    id: "ko",
    label: "한국어 (Korean)",
    sample: "안녕하세요 MarhHub 123",
    options: [
      { id: "malgun", label: "맑은 고딕 (Malgun Gothic)", css: '"Malgun Gothic"' },
      { id: "noto-kr", label: "Noto Sans KR", css: '"Noto Sans KR", "Malgun Gothic"' },
      { id: "nanum", label: "나눔고딕 (NanumGothic)", css: '"NanumGothic", "Malgun Gothic"' },
      { id: "dotum", label: "돋움 (Dotum)", css: '"Dotum", "Malgun Gothic"' },
      { id: "batang", label: "바탕 (Batang Serif)", css: '"Batang", serif' },
    ],
  },
  {
    id: "ja",
    label: "日本語 (Japanese)",
    sample: "お世話になっております 123",
    options: [
      { id: "yugothic", label: "Yu Gothic UI (游ゴシック)", css: '"Yu Gothic UI", "Yu Gothic", "Meiryo"' },
      { id: "meiryo", label: "Meiryo (メイリオ)", css: '"Meiryo", "Yu Gothic UI"' },
      { id: "noto-jp", label: "Noto Sans JP", css: '"Noto Sans JP", "Yu Gothic UI", "Meiryo"' },
      { id: "mspgothic", label: "MS PGothic (ＭＳ Ｐゴシック)", css: '"MS PGothic", "Meiryo"' },
      { id: "yumincho", label: "Yu Mincho (游明朝)", css: '"Yu Mincho", "MS PMincho", serif' },
    ],
  },
  {
    id: "zh",
    label: "中文 (Chinese)",
    sample: "您好，请查收邮件 123",
    options: [
      { id: "yahei", label: "Microsoft YaHei (微软雅黑 · 简体)", css: '"Microsoft YaHei", "PingFang SC"' },
      { id: "jhenghei", label: "Microsoft JhengHei (微軟正黑體 · 繁體)", css: '"Microsoft JhengHei", "PingFang TC"' },
      { id: "noto-sc", label: "Noto Sans SC (思源黑体)", css: '"Noto Sans SC", "Microsoft YaHei"' },
      { id: "simsun", label: "SimSun (宋体)", css: '"SimSun", "Songti SC", serif' },
      { id: "simhei", label: "SimHei (黑体)", css: '"SimHei", "Microsoft YaHei"' },
    ],
  },
  {
    id: "latin",
    label: "English / Deutsch (Latin)",
    sample: "Hello · Grüße aus Berlin 123",
    options: [
      { id: "segoe", label: "Segoe UI", css: '"Segoe UI", -apple-system, BlinkMacSystemFont' },
      { id: "arial", label: "Arial / Helvetica", css: '"Arial", "Helvetica Neue", Helvetica' },
      { id: "calibri", label: "Calibri", css: '"Calibri", "Segoe UI", Arial' },
      { id: "inter", label: "Inter", css: '"Inter", "Segoe UI", Arial' },
      { id: "verdana", label: "Verdana", css: '"Verdana", "Segoe UI", sans-serif' },
      { id: "georgia", label: "Georgia (Serif)", css: '"Georgia", "Times New Roman", serif' },
      { id: "consolas", label: "Consolas (Monospace)", css: '"Cascadia Code", "Consolas", monospace' },
    ],
  },
];

export const DEFAULT_APP_GENERAL_PREFERENCES: AppGeneralPreferences = {
  themeMode: "dark",
  menuItems: [
    { id: "email", visible: true },
    { id: "people", visible: true },
    { id: "chat", visible: true },
    { id: "memo", visible: true },
    { id: "file", visible: true },
  ],
  uiFontFamily: "system",
  uiFontSize: "md",
  areaFontSizes: {},
  emailLanguageFonts: {
    ko: "malgun",
    ja: "yugothic",
    zh: "yahei",
    latin: "segoe",
  },
  disableUpdateCheck: false,
};

export const APP_GENERAL_PREFS_STORAGE_KEY = "marhhub_app_general_prefs_v1";
const ALL_MENU_IDS: AppMenuId[] = ["email", "people", "chat", "memo", "file"];
const ALL_FONT_SIZE_LEVELS: UiFontSizeLevel[] = ["xs", "sm", "md", "lg", "xl"];
const ALL_FONT_SCALE_AREAS: UiFontScaleArea[] = UI_FONT_AREA_META.map((a) => a.id);

function isValidFontSizeLevel(v: unknown): v is UiFontSizeLevel {
  return typeof v === "string" && ALL_FONT_SIZE_LEVELS.includes(v as UiFontSizeLevel);
}

function pxToUiFontSizeLevel(px: number): UiFontSizeLevel {
  if (px <= 11) return "xs";
  if (px === 12) return "sm";
  if (px === 13) return "md";
  if (px <= 15) return "lg";
  return "xl";
}

export function resolveFontFamilyCss(fontId: string): string {
  const found = FONT_FAMILY_OPTIONS.find((f) => f.id === fontId);
  return found ? found.css : FONT_FAMILY_OPTIONS[0].css;
}

export function loadAppGeneralPreferences(): AppGeneralPreferences {
  try {
    const raw = localStorage.getItem(APP_GENERAL_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_GENERAL_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<AppGeneralPreferences> & {
      moduleFonts?: Partial<Record<AppMenuId, ModuleFontPreference>>;
    };

    const themeMode: AppThemeMode = parsed.themeMode === "light" ? "light" : "dark";

    // Normalize menuItems to always contain all 4 menus in valid order, with at least 1 visible
    const seen = new Set<AppMenuId>();
    const normalizedItems: MenuVisibilityItem[] = [];
    if (Array.isArray(parsed.menuItems)) {
      for (const item of parsed.menuItems) {
        if (
          item &&
          ALL_MENU_IDS.includes(item.id as AppMenuId) &&
          !seen.has(item.id as AppMenuId)
        ) {
          seen.add(item.id as AppMenuId);
          normalizedItems.push({
            id: item.id as AppMenuId,
            visible: item.visible !== false,
          });
        }
      }
    }
    for (const id of ALL_MENU_IDS) {
      if (!seen.has(id)) {
        if (id === "memo") {
          const chatIdx = normalizedItems.findIndex((m) => m.id === "chat");
          if (chatIdx >= 0) {
            normalizedItems.splice(chatIdx + 1, 0, { id, visible: true });
          } else {
            normalizedItems.push({ id, visible: true });
          }
        } else {
          normalizedItems.push({ id, visible: true });
        }
      }
    }
    if (!normalizedItems.some((m) => m.visible)) {
      normalizedItems[0].visible = true;
    }

    // Unified UI font family (with migration from legacy moduleFonts.email)
    const legacyEmailFont = parsed.moduleFonts?.email;
    const candidateFamily =
      typeof parsed.uiFontFamily === "string"
        ? parsed.uiFontFamily
        : legacyEmailFont?.fontFamily;
    const uiFontFamily =
      candidateFamily && FONT_FAMILY_OPTIONS.some((f) => f.id === candidateFamily)
        ? candidateFamily
        : "system";

    // Global 5-step UI font size (with migration from legacy moduleFonts.email.fontSizePx)
    let uiFontSize: UiFontSizeLevel = "md";
    if (isValidFontSizeLevel(parsed.uiFontSize)) {
      uiFontSize = parsed.uiFontSize;
    } else if (legacyEmailFont && Number.isFinite(Number(legacyEmailFont.fontSizePx))) {
      uiFontSize = pxToUiFontSizeLevel(Number(legacyEmailFont.fontSizePx));
    }

    // Per-area optional overrides
    const areaFontSizes: Partial<Record<UiFontScaleArea, UiFontSizeLevel>> = {};
    if (parsed.areaFontSizes && typeof parsed.areaFontSizes === "object") {
      for (const area of ALL_FONT_SCALE_AREAS) {
        const lvl = parsed.areaFontSizes[area];
        if (isValidFontSizeLevel(lvl)) {
          areaFontSizes[area] = lvl;
        }
      }
    } else if (parsed.moduleFonts && typeof parsed.moduleFonts === "object") {
      // One-time migration from legacy per-menu px sizes if they differed from email
      const legacyPeoplePx = Number(parsed.moduleFonts.people?.fontSizePx);
      if (Number.isFinite(legacyPeoplePx)) {
        const lvl = pxToUiFontSizeLevel(legacyPeoplePx);
        if (lvl !== uiFontSize) {
          areaFontSizes.peopleFolder = lvl;
          areaFontSizes.peopleList = lvl;
        }
      }
      const legacyChatPx = Number(parsed.moduleFonts.chat?.fontSizePx);
      if (Number.isFinite(legacyChatPx)) {
        const lvl = pxToUiFontSizeLevel(legacyChatPx);
        if (lvl !== uiFontSize) areaFontSizes.chat = lvl;
      }
      const legacyFilePx = Number(parsed.moduleFonts.file?.fontSizePx);
      if (Number.isFinite(legacyFilePx)) {
        const lvl = pxToUiFontSizeLevel(legacyFilePx);
        if (lvl !== uiFontSize) areaFontSizes.file = lvl;
      }
    }

    const emailLanguageFonts: Record<EmailLangKey, string> = {
      ...DEFAULT_APP_GENERAL_PREFERENCES.emailLanguageFonts,
    };
    if (parsed.emailLanguageFonts && typeof parsed.emailLanguageFonts === "object") {
      for (const meta of EMAIL_LANGUAGE_META) {
        const chosen = parsed.emailLanguageFonts[meta.id];
        if (chosen && meta.options.some((o) => o.id === chosen)) {
          emailLanguageFonts[meta.id] = chosen;
        }
      }
    }

    return {
      themeMode,
      menuItems: normalizedItems,
      uiFontFamily,
      uiFontSize,
      areaFontSizes,
      emailLanguageFonts,
      disableUpdateCheck: Boolean(parsed.disableUpdateCheck),
    };
  } catch {
    return DEFAULT_APP_GENERAL_PREFERENCES;
  }
}

export function resolveLanguageFontCss(lang: EmailLangKey, fontId: string): string {
  const meta = EMAIL_LANGUAGE_META.find((m) => m.id === lang);
  const opt = meta?.options.find((o) => o.id === fontId) || meta?.options[0];
  return opt ? opt.css : '"Segoe UI"';
}

/**
 * Fast zero-latency Unicode script detector for email bodies (Japanese, Korean, Chinese, English/German/Latin).
 */
export function detectEmailLanguage(text: string): EmailLangKey {
  const sample = (text || "").slice(0, 2400);
  if (!sample.trim()) return "latin";

  // Hiragana / Katakana uniquely identifies Japanese
  if (/[\u3040-\u30FF\u31F0-\u31FF]/.test(sample)) {
    return "ja";
  }
  // Hangul uniquely identifies Korean
  if (/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(sample)) {
    return "ko";
  }
  // CJK Ideographs without Kana or Hangul -> Chinese
  if (/[\u4E00-\u9FFF]/.test(sample)) {
    return "zh";
  }
  // Latin / Western scripts (English, German, French, etc.)
  return "latin";
}

/**
 * Builds an ordered CSS font-family stack prioritizing the detected email language's
 * configured default font, followed by the remaining language defaults as clean fallbacks.
 */
export function resolveEmailFontStack(
  prefs: AppGeneralPreferences,
  detectedLang: EmailLangKey
): string {
  const order: EmailLangKey[] = [
    detectedLang,
    ...(["latin", "ko", "ja", "zh"] as EmailLangKey[]).filter((l) => l !== detectedLang),
  ];
  const parts = order.map((l) =>
    resolveLanguageFontCss(l, prefs.emailLanguageFonts[l])
  );
  return `${parts.join(", ")}, sans-serif`;
}

export function saveAppGeneralPreferences(prefs: AppGeneralPreferences): void {
  try {
    localStorage.setItem(APP_GENERAL_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
  applyThemeToDocument(prefs.themeMode);
  applyUiFontFamilyToDocument(prefs.uiFontFamily);
  window.dispatchEvent(
    new CustomEvent("marhhub:general-preferences-changed", { detail: prefs })
  );
}

export function applyThemeToDocument(themeMode: AppThemeMode): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = themeMode;
  }
}

export function applyUiFontFamilyToDocument(fontFamilyId: string): void {
  if (typeof document !== "undefined") {
    const css = resolveFontFamilyCss(fontFamilyId);
    document.documentElement.style.setProperty("--marhhub-ui-font", css);
    if (document.body) {
      document.body.style.fontFamily = css;
    }
  }
}

export function resolveAreaFontSizeLevel(
  prefs: AppGeneralPreferences,
  area: UiFontScaleArea
): UiFontSizeLevel {
  return prefs.areaFontSizes[area] ?? prefs.uiFontSize ?? "md";
}

export function resolveAreaFontZoom(
  prefs: AppGeneralPreferences,
  area: UiFontScaleArea
): number {
  const level = resolveAreaFontSizeLevel(prefs, area);
  const found = UI_FONT_SIZE_OPTIONS.find((o) => o.id === level);
  return found ? found.zoom : 1;
}

export function getAreaFontStyle(
  prefs: AppGeneralPreferences,
  area: UiFontScaleArea
): React.CSSProperties {
  const zoom = resolveAreaFontZoom(prefs, area);
  if (zoom === 1) return {};
  return { zoom };
}

/**
 * Subscribes to AppGeneralPreferences across both same-window custom events
 * and cross-window localStorage updates, and keeps theme + unified UI font synced.
 */
export function useAppGeneralPreferences(): AppGeneralPreferences {
  const [prefs, setPrefs] = useState<AppGeneralPreferences>(() => {
    const loaded = loadAppGeneralPreferences();
    applyThemeToDocument(loaded.themeMode);
    applyUiFontFamilyToDocument(loaded.uiFontFamily);
    return loaded;
  });

  useEffect(() => {
    const sync = () => {
      const next = loadAppGeneralPreferences();
      applyThemeToDocument(next.themeMode);
      applyUiFontFamilyToDocument(next.uiFontFamily);
      setPrefs(next);
    };
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === APP_GENERAL_PREFS_STORAGE_KEY) {
        sync();
      }
    };
    window.addEventListener("marhhub:general-preferences-changed", sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("marhhub:general-preferences-changed", sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return prefs;
}
