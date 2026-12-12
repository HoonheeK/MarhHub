export type FolderBadgeMode = "total" | "unread" | "unread_total";

export type TagColorKey =
  | "red"
  | "rose"
  | "orange"
  | "amber"
  | "yellow"
  | "lime"
  | "emerald"
  | "teal"
  | "cyan"
  | "sky"
  | "blue"
  | "indigo"
  | "violet"
  | "pink"
  | "slate";

export type TagShapeKey =
  | "circle"
  | "square"
  | "triangle"
  | "diamond"
  | "star"
  | "flag";

export interface MailTagDef {
  name: string;
  color: TagColorKey;
  shape: TagShapeKey;
}

export const TAG_SHAPE_OPTIONS: Array<{ id: TagShapeKey; label: string }> = [
  { id: "circle", label: "Circle" },
  { id: "square", label: "Square" },
  { id: "triangle", label: "Triangle" },
  { id: "diamond", label: "Diamond" },
  { id: "star", label: "Star" },
  { id: "flag", label: "Flag" },
];

export const TAG_COLOR_STYLES: Record<
  TagColorKey,
  { pill: string; activeBtn: string; dot: string; text: string; label: string }
> = {
  red: {
    pill: "bg-red-500/20 border-red-400/40 text-red-200",
    activeBtn: "bg-red-600 border-red-400 text-white",
    dot: "bg-red-400",
    text: "text-red-400",
    label: "Red",
  },
  rose: {
    pill: "bg-rose-500/20 border-rose-400/40 text-rose-200",
    activeBtn: "bg-rose-600 border-rose-400 text-white",
    dot: "bg-rose-400",
    text: "text-rose-400",
    label: "Rose",
  },
  orange: {
    pill: "bg-orange-500/20 border-orange-400/40 text-orange-200",
    activeBtn: "bg-orange-600 border-orange-400 text-white",
    dot: "bg-orange-400",
    text: "text-orange-400",
    label: "Orange",
  },
  amber: {
    pill: "bg-amber-500/20 border-amber-400/40 text-amber-200",
    activeBtn: "bg-amber-600 border-amber-400 text-white",
    dot: "bg-amber-400",
    text: "text-amber-400",
    label: "Amber",
  },
  yellow: {
    pill: "bg-yellow-500/20 border-yellow-400/40 text-yellow-200",
    activeBtn: "bg-yellow-600 border-yellow-400 text-white",
    dot: "bg-yellow-300",
    text: "text-yellow-300",
    label: "Yellow",
  },
  lime: {
    pill: "bg-lime-500/20 border-lime-400/40 text-lime-200",
    activeBtn: "bg-lime-600 border-lime-400 text-white",
    dot: "bg-lime-400",
    text: "text-lime-400",
    label: "Lime",
  },
  emerald: {
    pill: "bg-emerald-500/20 border-emerald-400/40 text-emerald-200",
    activeBtn: "bg-emerald-600 border-emerald-400 text-white",
    dot: "bg-emerald-400",
    text: "text-emerald-400",
    label: "Emerald",
  },
  teal: {
    pill: "bg-teal-500/20 border-teal-400/40 text-teal-200",
    activeBtn: "bg-teal-600 border-teal-400 text-white",
    dot: "bg-teal-400",
    text: "text-teal-400",
    label: "Teal",
  },
  cyan: {
    pill: "bg-cyan-500/20 border-cyan-400/40 text-cyan-200",
    activeBtn: "bg-cyan-600 border-cyan-400 text-white",
    dot: "bg-cyan-400",
    text: "text-cyan-400",
    label: "Cyan",
  },
  sky: {
    pill: "bg-sky-500/20 border-sky-400/40 text-sky-200",
    activeBtn: "bg-sky-600 border-sky-400 text-white",
    dot: "bg-sky-400",
    text: "text-sky-400",
    label: "Sky",
  },
  blue: {
    pill: "bg-blue-500/20 border-blue-400/40 text-blue-200",
    activeBtn: "bg-blue-600 border-blue-400 text-white",
    dot: "bg-blue-400",
    text: "text-blue-400",
    label: "Blue",
  },
  indigo: {
    pill: "bg-indigo-500/20 border-indigo-400/40 text-indigo-200",
    activeBtn: "bg-indigo-600 border-indigo-400 text-white",
    dot: "bg-indigo-400",
    text: "text-indigo-400",
    label: "Indigo",
  },
  violet: {
    pill: "bg-violet-500/20 border-violet-400/40 text-violet-200",
    activeBtn: "bg-violet-600 border-violet-400 text-white",
    dot: "bg-violet-400",
    text: "text-violet-400",
    label: "Violet",
  },
  pink: {
    pill: "bg-pink-500/20 border-pink-400/40 text-pink-200",
    activeBtn: "bg-pink-600 border-pink-400 text-white",
    dot: "bg-pink-400",
    text: "text-pink-400",
    label: "Pink",
  },
  slate: {
    pill: "bg-slate-700/60 border-slate-600 text-slate-300",
    activeBtn: "bg-slate-600 border-slate-400 text-white",
    dot: "bg-slate-400",
    text: "text-slate-400",
    label: "Slate",
  },
};

export const DEFAULT_MAIL_TAGS: MailTagDef[] = [
  { name: "Important", color: "amber", shape: "star" },
  { name: "Urgent", color: "rose", shape: "triangle" },
  { name: "Work", color: "indigo", shape: "square" },
  { name: "Follow-up", color: "sky", shape: "flag" },
  { name: "Finance", color: "emerald", shape: "diamond" },
];

export interface EmailPreferences {
  folderBadgeMode: FolderBadgeMode;
  autoMarkReadOnSelect: boolean;
  defaultViewerMode: "html" | "text";
  defaultComposerMode: "html" | "text";
  defaultRemoteImages: boolean;
  defaultViewerZoom: number;
  customTags: MailTagDef[];
  purgeDeletedTagsFromMessages: boolean;
}

const STORAGE_KEY = "marhhub_email_preferences_v1";

export const DEFAULT_EMAIL_PREFERENCES: EmailPreferences = {
  folderBadgeMode: "total",
  autoMarkReadOnSelect: true,
  defaultViewerMode: "html",
  defaultComposerMode: "html",
  defaultRemoteImages: true,
  defaultViewerZoom: 100,
  customTags: DEFAULT_MAIL_TAGS,
  purgeDeletedTagsFromMessages: false,
};

export function loadEmailPreferences(): EmailPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_EMAIL_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<EmailPreferences>;
    const badgeMode: FolderBadgeMode =
      parsed.folderBadgeMode === "unread" ||
      parsed.folderBadgeMode === "unread_total" ||
      parsed.folderBadgeMode === "total"
        ? parsed.folderBadgeMode
        : "total";
    const viewerMode = parsed.defaultViewerMode === "text" ? "text" : "html";
    const composerMode = parsed.defaultComposerMode === "text" ? "text" : "html";
    const zoom =
      typeof parsed.defaultViewerZoom === "number" &&
      parsed.defaultViewerZoom >= 50 &&
      parsed.defaultViewerZoom <= 250
        ? parsed.defaultViewerZoom
        : 100;
    const validColors = new Set<string>(Object.keys(TAG_COLOR_STYLES));
    const validShapes = new Set<string>(TAG_SHAPE_OPTIONS.map((s) => s.id));
    const customTags: MailTagDef[] = Array.isArray(parsed.customTags)
      ? parsed.customTags
          .filter((t): t is MailTagDef => Boolean(t && typeof t.name === "string" && t.name.trim()))
          .map((t) => ({
            name: t.name.trim(),
            color: (validColors.has(t.color) ? t.color : "indigo") as TagColorKey,
            shape: (validShapes.has(t.shape) ? t.shape : "circle") as TagShapeKey,
          }))
      : DEFAULT_MAIL_TAGS;
    return {
      folderBadgeMode: badgeMode,
      autoMarkReadOnSelect:
        typeof parsed.autoMarkReadOnSelect === "boolean"
          ? parsed.autoMarkReadOnSelect
          : true,
      defaultViewerMode: viewerMode,
      defaultComposerMode: composerMode,
      defaultRemoteImages:
        typeof parsed.defaultRemoteImages === "boolean"
          ? parsed.defaultRemoteImages
          : true,
      defaultViewerZoom: zoom,
      customTags,
      purgeDeletedTagsFromMessages: Boolean(parsed.purgeDeletedTagsFromMessages),
    };
  } catch {
    return { ...DEFAULT_EMAIL_PREFERENCES };
  }
}

export function saveEmailPreferences(prefs: EmailPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    localStorage.setItem("marhhub_mail_viewer_zoom", String(prefs.defaultViewerZoom));
  } catch {
    // ignore storage errors
  }
}

export function getTagStyle(
  tagName: string,
  definedTags: MailTagDef[]
): {
  pill: string;
  activeBtn: string;
  dot: string;
  text: string;
  shape: TagShapeKey;
  isOrphaned: boolean;
} {
  const found = definedTags.find(
    (t) => t.name.toLowerCase() === tagName.trim().toLowerCase()
  );
  if (found) {
    const s = TAG_COLOR_STYLES[found.color] || TAG_COLOR_STYLES.indigo;
    return {
      pill: s.pill,
      activeBtn: s.activeBtn,
      dot: s.dot,
      text: s.text,
      shape: found.shape || "circle",
      isOrphaned: false,
    };
  }
  const s = TAG_COLOR_STYLES.slate;
  return {
    pill: s.pill,
    activeBtn: s.activeBtn,
    dot: s.dot,
    text: s.text,
    shape: "circle",
    isOrphaned: true,
  };
}
