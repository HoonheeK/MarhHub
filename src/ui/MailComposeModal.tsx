import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlignLeft,
  Bold,
  Check,
  Copy,
  Eraser,
  ExternalLink,
  Forward,
  Highlighter,
  ImagePlus,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Palette,
  Paperclip,
  Quote,
  Redo2,
  Reply,
  ReplyAll,
  Save,
  Search,
  Send,
  Square,
  SquarePen,
  Strikethrough,
  Table,
  Type,
  Underline,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useHubStore } from "../core/useHubStore";
import { getPlatformAdapter } from "../adapters";
import { loadEmailPreferences } from "../core/emailPreferences";
import type { ContactRecord, LocalAttachmentInfo, UnifiedMessage } from "../core/models";
import { FindReplaceBar, parseSearchEscapeSequences } from "./FindReplaceBar";
import { PeopleRecipientInput } from "./PeopleRecipientInput";
import {
  getAreaFontStyle,
  useAppGeneralPreferences,
} from "../core/generalPreferences";

export type ComposeMode = "new" | "draft" | "reply" | "reply-all" | "forward";
type ComposeFormat = "html" | "text";

interface MailComposeModalProps {
  open: boolean;
  mode: ComposeMode;
  originalMessage: UnifiedMessage | null;
  initialTo?: string;
  initialAttachments?: LocalAttachmentInfo[];
  initialSubject?: string;
  initialBody?: string;
  standalone?: boolean;
  onClose: () => void;
}

const SMTP_PROVIDERS = new Set([
  "naver-personal",
  "google",
  "yandex",
  "daum",
  "custom-mail",
  "outlook-local",
]);

const FONT_SIZE_OPTIONS = [10, 12, 14, 16, 18, 22, 28, 36];

const TEXT_COLOR_SWATCHES = [
  "#0f172a",
  "#475569",
  "#dc2626",
  "#ea580c",
  "#ca8a04",
  "#16a34a",
  "#0284c7",
  "#2563eb",
  "#7c3aed",
  "#db2777",
];

const BG_COLOR_SWATCHES = [
  "transparent",
  "#fef08a",
  "#fed7aa",
  "#fecaca",
  "#bbf7d0",
  "#bae6fd",
  "#ddd6fe",
  "#fbcfe8",
  "#e2e8f0",
  "#1e293b",
];

function parseAddressList(raw: string): string[] {
  return raw
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function formatRecipientWithDisplayName(
  rawEntry: string,
  contactNameByEmail: Map<string, string>,
  fallbackNameByEmail?: Map<string, string>
): string {
  const trimmed = rawEntry.trim();
  if (!trimmed) return "";

  const angleMatch = trimmed.match(/^(.*?)<\s*([^<>\s]+@[^<>\s]+)\s*>$/);
  let displayName = "";
  let email = "";

  if (angleMatch) {
    displayName = angleMatch[1].trim().replace(/^["']|["']$/g, "").trim();
    email = angleMatch[2].trim();
  } else {
    const emailMatch = trimmed.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    if (!emailMatch) return trimmed;
    email = emailMatch[0].trim();
  }

  const emailLower = email.toLowerCase();
  // Never repeat email as display name ("foo@bar.com <foo@bar.com>")
  if (!displayName || displayName.toLowerCase() === emailLower) {
    const lookedUp =
      contactNameByEmail.get(emailLower) ||
      fallbackNameByEmail?.get(emailLower) ||
      "";
    if (lookedUp && lookedUp.toLowerCase() !== emailLower) {
      displayName = lookedUp;
    } else {
      displayName = "";
    }
  }

  if (!displayName) {
    return email;
  }
  const safeName = /[,;"]/.test(displayName)
    ? `"${displayName.replace(/"/g, '\\"')}"`
    : displayName;
  return `${safeName} <${email}>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function plainTextToHtml(text: string): string {
  if (!text) return "";
  return escapeHtml(text).replace(/\r\n|\n/g, "<br>");
}

function buildQuotedPlain(mode: ComposeMode, msg: UnifiedMessage): string {
  const header =
    mode === "forward"
      ? `---------- Forwarded message ----------\nFrom: ${msg.senderName} <${msg.senderAddress}>\nDate: ${msg.receivedAt.slice(0, 19).replace("T", " ")}\nSubject: ${msg.subject}\n\n`
      : `\n\n--- On ${msg.receivedAt.slice(0, 19).replace("T", " ")}, ${msg.senderName} <${msg.senderAddress}> wrote: ---\n`;
  const plain = (msg.bodyText || msg.snippet || "").trim();
  if (mode === "forward") {
    return `\n\n${header}${plain}`;
  }
  const quoted = plain
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  return `${header}${quoted}`;
}

function extractCleanQuotedHtml(rawHtml: string): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, "text/html");
    doc
      .querySelectorAll("script, style, link, meta, title, iframe, object, embed, base")
      .forEach((el) => el.remove());
    doc.body.querySelectorAll("*").forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        if (attr.name.toLowerCase().startsWith("on")) {
          el.removeAttribute(attr.name);
        }
      }
    });
    return doc.body.innerHTML;
  } catch {
    return rawHtml;
  }
}

function buildQuotedHtml(mode: ComposeMode, msg: UnifiedMessage): string {
  const meta =
    mode === "forward"
      ? `<div style="margin-top:16px;padding-top:10px;border-top:1px solid #cbd5e1;color:#475569;font-size:12px;">
          <strong>---------- Forwarded message ----------</strong><br/>
          From: ${escapeHtml(msg.senderName)} &lt;${escapeHtml(msg.senderAddress)}&gt;<br/>
          Date: ${escapeHtml(msg.receivedAt.slice(0, 19).replace("T", " "))}<br/>
          Subject: ${escapeHtml(msg.subject)}
        </div>`
      : `<div style="margin-top:16px;color:#64748b;font-size:12px;">
          On ${escapeHtml(msg.receivedAt.slice(0, 19).replace("T", " "))}, ${escapeHtml(msg.senderName)} &lt;${escapeHtml(msg.senderAddress)}&gt; wrote:
        </div>`;

  const inner =
    msg.bodyHtml && msg.bodyHtml.trim().length > 0
      ? extractCleanQuotedHtml(msg.bodyHtml)
      : plainTextToHtml((msg.bodyText || msg.snippet || "").trim());

  if (mode === "forward") {
    return `<p><br/></p>${meta}<div style="margin-top:10px;">${inner}</div>`;
  }
  return `<p><br/></p>${meta}<blockquote style="margin:8px 0 0 0;padding:8px 12px;border-left:3px solid #6366f1;color:#334155;">${inner}</blockquote>`;
}

function wrapEmailHtmlDocument(innerHtml: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body {
    margin: 0;
    padding: 16px 20px;
    background: #ffffff;
    color: #1e293b;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif;
    font-size: 14px;
    line-height: 1.65;
    word-break: break-word;
  }
  h1 { color: #0f172a; font-size: 24px; font-weight: 700; margin: 16px 0 8px; }
  h2 { color: #0f172a; font-size: 20px; font-weight: 700; margin: 14px 0 8px; }
  h3 { color: #0f172a; font-size: 17px; font-weight: 700; margin: 12px 0 6px; }
  h4 { color: #0f172a; font-size: 15px; font-weight: 600; margin: 10px 0 6px; }
  h5 { color: #334155; font-size: 13.5px; font-weight: 600; margin: 8px 0 4px; }
  h6 { color: #475569; font-size: 12px; font-weight: 600; margin: 8px 0 4px; }
  p { margin: 0 0 8px; }
  blockquote {
    margin: 8px 0;
    padding: 6px 12px;
    border-left: 3px solid #6366f1;
    background: #f8fafc;
    color: #475569;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    margin: 10px 0;
  }
  th, td {
    border: 1px solid #cbd5e1;
    padding: 6px 10px;
    text-align: left;
  }
  th { background: #f1f5f9; font-weight: 600; }
  img { max-width: 100%; height: auto; }
  a { color: #2563eb; }
</style>
</head>
<body>${innerHtml}</body>
</html>`;
}

export const MailComposeModal: React.FC<MailComposeModalProps> = ({
  open,
  mode,
  originalMessage,
  initialTo = "",
  initialAttachments,
  initialSubject = "",
  initialBody = "",
  standalone = false,
  onClose,
}) => {
  const generalPrefs = useAppGeneralPreferences();
  const { accounts, saveDraft, sendSmtpMail, busy } = useHubStore();
  const adapter = getPlatformAdapter();
  const isDesktop = adapter.env === "tauri-windows";
  const wysiwygRef = useRef<HTMLDivElement>(null);
  const editorContainerRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const draftIdRef = useRef<string | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const isSendingRef = useRef(false);
  const [draftStatus, setDraftStatus] = useState<string | null>(null);

  const smtpAccounts = useMemo(
    () => accounts.filter((a) => SMTP_PROVIDERS.has(a.provider)),
    [accounts]
  );

  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [toField, setToField] = useState("");
  const [ccField, setCcField] = useState("");
  const [peopleContacts, setPeopleContacts] = useState<ContactRecord[]>([]);

  useEffect(() => {
    if (!open) return;
    let unlisten: (() => void) | null = null;
    adapter
      .onDraftRemoteSyncEvent((payload) => {
        if (!payload.draftId || payload.draftId !== draftIdRef.current) return;
        if (payload.ok) {
          setDraftStatus(`Draft synced to ${payload.folder || "Drafts"}`);
        } else {
          setDraftStatus("Draft saved locally");
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => { });
    return () => {
      unlisten?.();
    };
  }, [open, adapter]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    adapter
      .listContacts()
      .then((list) => {
        if (!cancelled) setPeopleContacts(list);
      })
      .catch(() => {
        // ignore contact load failures in compose
      });
    return () => {
      cancelled = true;
    };
  }, [open, adapter]);
  const [subject, setSubject] = useState("");
  const [plainBody, setPlainBody] = useState("");
  const [htmlBody, setHtmlBody] = useState("");
  const [localAttachments, setLocalAttachments] = useState<LocalAttachmentInfo[]>([]);
  const [isDraggingOsFilesIn, setIsDraggingOsFilesIn] = useState(false);
  const attDragStartRef = useRef<{ path: string; x: number; y: number; started: boolean } | null>(
    null
  );
  const [composeFormat, setComposeFormat] = useState<ComposeFormat>(
    () => loadEmailPreferences().defaultComposerMode
  );
  const [isMaximized, setIsMaximized] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Rich Toolbar Popover & Drag-Drop UI state
  const [fontSizePx, setFontSizePx] = useState(14);
  const [openPopover, setOpenPopover] = useState<
    "text-color" | "bg-color" | "table" | "link" | null
  >(null);
  const [tableHover, setTableHover] = useState<{ rows: number; cols: number }>({
    rows: 3,
    cols: 3,
  });
  const [linkUrlInput, setLinkUrlInput] = useState("https://");
  const [linkTextInput, setLinkTextInput] = useState("");
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [showFindBar, setShowFindBar] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [findMatchCase, setFindMatchCase] = useState(false);
  const [findMatchCount, setFindMatchCount] = useState(0);
  const [findCurrentIndex, setFindCurrentIndex] = useState(0);
  const [findFocusTrigger, setFindFocusTrigger] = useState(0);
  const plainTextareaRef = useRef<HTMLTextAreaElement>(null);
  const htmlMatchesRef = useRef<Array<{ node: Text; start: number; end: number }>>([]);
  const plainMatchesRef = useRef<Array<{ start: number; end: number }>>([]);
  const [zoomPercent, setZoomPercent] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("marhhub_mail_compose_zoom"));
      if (saved >= 50 && saved <= 250) return saved;
    } catch { }
    return 100;
  });

  const adjustZoom = (delta: number) => {
    setZoomPercent((prev) => {
      const next = Math.min(250, Math.max(50, Math.round((prev + delta) / 10) * 10));
      try {
        localStorage.setItem("marhhub_mail_compose_zoom", String(next));
      } catch { }
      return next;
    });
  };

  const resetZoom = () => {
    setZoomPercent(100);
    try {
      localStorage.setItem("marhhub_mail_compose_zoom", "100");
    } catch { }
  };

  // Ctrl+F / Ctrl+H shortcut inside Compose to open modeless Find & Replace
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "f" || e.key === "F" || e.key === "h" || e.key === "H")) {
        e.preventDefault();
        setShowFindBar(true);
        setFindFocusTrigger((n) => n + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const collectHtmlMatches = (query: string, matchCase: boolean) => {
    const el = wysiwygRef.current;
    if (!el || !query) return [] as Array<{ node: Text; start: number; end: number }>;
    const needle = matchCase ? query : query.toLowerCase();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const out: Array<{ node: Text; start: number; end: number }> = [];
    let node = walker.nextNode();
    while (node) {
      const text = node.nodeValue || "";
      const hay = matchCase ? text : text.toLowerCase();
      let pos = hay.indexOf(needle);
      while (pos !== -1) {
        out.push({ node: node as Text, start: pos, end: pos + query.length });
        pos = hay.indexOf(needle, pos + query.length);
      }
      node = walker.nextNode();
    }
    return out;
  };

  const collectPlainMatches = (text: string, query: string, matchCase: boolean) => {
    if (!text || !query) return [] as Array<{ start: number; end: number }>;
    const hay = matchCase ? text : text.toLowerCase();
    const needle = matchCase ? query : query.toLowerCase();
    const out: Array<{ start: number; end: number }> = [];
    let pos = hay.indexOf(needle);
    while (pos !== -1) {
      out.push({ start: pos, end: pos + query.length });
      pos = hay.indexOf(needle, pos + query.length);
    }
    return out;
  };

  const clearComposeHighlights = () => {
    const hlRegistry = (
      CSS as unknown as {
        highlights?: Map<string, unknown>;
      }
    ).highlights;
    hlRegistry?.delete("marhhub-compose-find");
    hlRegistry?.delete("marhhub-compose-find-active");
  };

  useEffect(() => {
    return () => clearComposeHighlights();
  }, []);

  const highlightComposeMatch = (index: number) => {
    if (composeFormat === "html") {
      const hits = htmlMatchesRef.current;
      const hit = hits[index];
      if (!hit || !hit.node.isConnected) {
        clearComposeHighlights();
        return;
      }
      try {
        // Use CSS Custom Highlight API instead of window.getSelection() so focus NEVER leaves the Find input!
        const HighlightCtor = (
          window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }
        ).Highlight;
        const hlRegistry = (
          CSS as unknown as { highlights?: Map<string, unknown> }
        ).highlights;
        if (HighlightCtor && hlRegistry) {
          const allRanges: Range[] = [];
          let activeRange: Range | null = null;
          for (let i = 0; i < hits.length; i++) {
            const h = hits[i];
            if (!h.node.isConnected) continue;
            const r = document.createRange();
            r.setStart(h.node, h.start);
            r.setEnd(h.node, h.end);
            allRanges.push(r);
            if (i === index) activeRange = r;
          }
          hlRegistry.set("marhhub-compose-find", new HighlightCtor(...allRanges));
          if (activeRange) {
            hlRegistry.set("marhhub-compose-find-active", new HighlightCtor(activeRange));
          } else {
            hlRegistry.delete("marhhub-compose-find-active");
          }
        }
        hit.node.parentElement?.scrollIntoView({
          block: "center",
          inline: "nearest",
          behavior: "smooth",
        });
      } catch {
        // ignore stale range
      }
    } else {
      clearComposeHighlights();
      const hit = plainMatchesRef.current[index];
      const ta = plainTextareaRef.current;
      if (!hit || !ta) return;
      // Preserve focus on Find/Replace input when updating textarea selection
      const prevActive = document.activeElement as HTMLElement | null;
      ta.setSelectionRange(hit.start, hit.end);
      const beforeLines = plainBody.slice(0, hit.start).split("\n").length - 1;
      const lineHeight = Math.round((14 * zoomPercent) / 100) * 1.6;
      ta.scrollTop = Math.max(0, beforeLines * lineHeight - ta.clientHeight / 3);
      if (prevActive && prevActive !== ta && document.activeElement !== prevActive) {
        prevActive.focus();
      }
    }
  };

  useEffect(() => {
    if (!showFindBar || !findQuery) {
      htmlMatchesRef.current = [];
      plainMatchesRef.current = [];
      clearComposeHighlights();
      setFindMatchCount(0);
      setFindCurrentIndex(0);
      return;
    }
    const parsedQuery = parseSearchEscapeSequences(findQuery);
    if (!parsedQuery) {
      clearComposeHighlights();
      setFindMatchCount(0);
      setFindCurrentIndex(0);
      return;
    }
    if (composeFormat === "html") {
      const hits = collectHtmlMatches(parsedQuery, findMatchCase);
      htmlMatchesRef.current = hits;
      setFindMatchCount(hits.length);
      const safeIdx = hits.length > 0 ? Math.min(findCurrentIndex, hits.length - 1) : 0;
      setFindCurrentIndex(safeIdx);
      if (hits.length > 0) {
        highlightComposeMatch(safeIdx);
      } else {
        clearComposeHighlights();
      }
    } else {
      clearComposeHighlights();
      const hits = collectPlainMatches(plainBody, parsedQuery, findMatchCase);
      plainMatchesRef.current = hits;
      setFindMatchCount(hits.length);
      const safeIdx = hits.length > 0 ? Math.min(findCurrentIndex, hits.length - 1) : 0;
      setFindCurrentIndex(safeIdx);
      if (hits.length > 0) {
        highlightComposeMatch(safeIdx);
      }
    }
  }, [showFindBar, findQuery, findMatchCase, composeFormat, htmlBody, plainBody]);

  const handleFindNext = () => {
    if (findMatchCount === 0) return;
    const nextIdx = (findCurrentIndex + 1) % findMatchCount;
    setFindCurrentIndex(nextIdx);
    highlightComposeMatch(nextIdx);
  };

  const handleFindPrev = () => {
    if (findMatchCount === 0) return;
    const prevIdx = (findCurrentIndex - 1 + findMatchCount) % findMatchCount;
    setFindCurrentIndex(prevIdx);
    highlightComposeMatch(prevIdx);
  };

  const handleReplaceCurrent = (rawReplacement: string) => {
    const parsedQuery = parseSearchEscapeSequences(findQuery);
    if (!parsedQuery || findMatchCount === 0) return;
    const replacement = parseSearchEscapeSequences(rawReplacement);

    if (composeFormat === "html") {
      const el = wysiwygRef.current;
      const hits = collectHtmlMatches(parsedQuery, findMatchCase);
      const target = hits[Math.min(findCurrentIndex, hits.length - 1)];
      if (!el || !target) return;
      const val = target.node.nodeValue || "";
      target.node.nodeValue = val.slice(0, target.start) + replacement + val.slice(target.end);
      setHtmlBody(el.innerHTML);
    } else {
      const hits = collectPlainMatches(plainBody, parsedQuery, findMatchCase);
      const target = hits[Math.min(findCurrentIndex, hits.length - 1)];
      if (!target) return;
      const updated =
        plainBody.slice(0, target.start) + replacement + plainBody.slice(target.end);
      setPlainBody(updated);
    }
  };

  const handleReplaceAll = (rawReplacement: string) => {
    const parsedQuery = parseSearchEscapeSequences(findQuery);
    if (!parsedQuery) return;
    const replacement = parseSearchEscapeSequences(rawReplacement);

    if (composeFormat === "html") {
      const el = wysiwygRef.current;
      if (!el) return;
      const hits = collectHtmlMatches(parsedQuery, findMatchCase);
      if (hits.length === 0) return;
      // Replace in reverse order so earlier offsets in the same text node stay valid
      for (let i = hits.length - 1; i >= 0; i--) {
        const h = hits[i];
        const val = h.node.nodeValue || "";
        h.node.nodeValue = val.slice(0, h.start) + replacement + val.slice(h.end);
      }
      setHtmlBody(el.innerHTML);
      setFindCurrentIndex(0);
    } else {
      const hits = collectPlainMatches(plainBody, parsedQuery, findMatchCase);
      if (hits.length === 0) return;
      let out = "";
      let last = 0;
      for (const h of hits) {
        out += plainBody.slice(last, h.start) + replacement;
        last = h.end;
      }
      out += plainBody.slice(last);
      setPlainBody(out);
      setFindCurrentIndex(0);
    }
  };

  // Ctrl + Mouse Wheel Up/Down zoom on the compose editor area
  useEffect(() => {
    const el = editorContainerRef.current;
    if (!open || !el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      adjustZoom(e.deltaY < 0 ? 10 : -10);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [open, composeFormat]);

  useEffect(() => {
    if (!standalone || !isDesktop) return;
    let mounted = true;
    const syncMax = async () => {
      try {
        const m = await adapter.isWindowMaximized();
        if (mounted) setIsMaximized(m);
      } catch {
        // ignore
      }
    };
    syncMax();
    window.addEventListener("resize", syncMax);
    return () => {
      mounted = false;
      window.removeEventListener("resize", syncMax);
    };
  }, [standalone, isDesktop, adapter]);

  useEffect(() => {
    if (!open) return;
    setLocalError(null);
    setOpenPopover(null);
    setDraftStatus(null);
    isSendingRef.current = false;

    const matchedAcc =
      (originalMessage
        ? smtpAccounts.find((a) => a.id === originalMessage.accountId)
        : undefined) || smtpAccounts[0];
    setSelectedAccountId(matchedAcc?.id || "");

    if (mode === "new" || !originalMessage) {
      draftIdRef.current = null;
      setToField(initialTo.trim());
      setCcField("");
      setSubject(initialSubject || "");
      const bodyStr = initialBody || "";
      setPlainBody(bodyStr);
      const bodyHtmlInit = bodyStr ? plainTextToHtml(bodyStr) : "";
      setHtmlBody(bodyHtmlInit);
      if (wysiwygRef.current) wysiwygRef.current.innerHTML = bodyHtmlInit;
      setLocalAttachments(initialAttachments ? [...initialAttachments] : []);
      return;
    }

    if (mode === "draft") {
      draftIdRef.current = originalMessage.id;
      const rawTo = originalMessage.senderName.replace(/^To:\s*/i, "").trim();
      setToField(rawTo === "(No Recipient)" ? "" : rawTo);
      const rawCc = originalMessage.senderOrg.startsWith("Cc:")
        ? originalMessage.senderOrg.replace(/^Cc:\s*/i, "").trim()
        : "";
      setCcField(rawCc);
      setSubject(originalMessage.subject === "(No Subject)" ? "" : originalMessage.subject);
      setPlainBody(originalMessage.bodyText || "");
      const hasHtml = Boolean(originalMessage.bodyHtml && originalMessage.bodyHtml.trim().length > 0);
      if (hasHtml) {
        setComposeFormat("html");
        setHtmlBody(originalMessage.bodyHtml || "");
        if (wysiwygRef.current) wysiwygRef.current.innerHTML = originalMessage.bodyHtml || "";
      } else {
        setComposeFormat("text");
        setHtmlBody(plainTextToHtml(originalMessage.bodyText || ""));
      }
      return;
    }

    draftIdRef.current = null;
    const cleanSubj = originalMessage.subject || "(No Subject)";
    if (mode === "forward") {
      setToField("");
      setCcField("");
      setSubject(
        cleanSubj.toLowerCase().startsWith("fwd:") ? cleanSubj : `Fwd: ${cleanSubj}`
      );
    } else {
      setToField(originalMessage.senderAddress || "");
      setCcField("");
      setSubject(
        cleanSubj.toLowerCase().startsWith("re:") ? cleanSubj : `Re: ${cleanSubj}`
      );
    }

    const hasOriginalHtml = Boolean(
      originalMessage.bodyHtml && originalMessage.bodyHtml.trim().length > 0
    );
    const qPlain = buildQuotedPlain(mode, originalMessage);
    const qHtml = buildQuotedHtml(mode, originalMessage);
    setPlainBody(qPlain);
    setHtmlBody(qHtml);
    if (hasOriginalHtml) {
      setComposeFormat("html");
    }
    if (wysiwygRef.current) {
      wysiwygRef.current.innerHTML = qHtml;
    }
  }, [open, mode, originalMessage, smtpAccounts]);

  // Ensure WYSIWYG editor receives initial HTML when switching from Text -> HTML on Reply/Forward/Draft mount
  useEffect(() => {
    if (!open || composeFormat !== "html") return;
    const el = wysiwygRef.current;
    if (el && htmlBody && el.innerHTML !== htmlBody && el.innerHTML.trim() === "") {
      el.innerHTML = htmlBody;
    }
  }, [open, composeFormat, htmlBody]);

  // Listen for OS file drag-and-drop INTO Composer (Desktop / Explorer / MHZipy -> Attach)
  useEffect(() => {
    if (!open || !isDesktop) return;
    let unlisten: (() => void) | null = null;
    adapter
      .onWindowFileDropEvent((ev) => {
        if (ev.type === "enter") {
          setIsDraggingOsFilesIn(true);
        } else if (ev.type === "leave") {
          setIsDraggingOsFilesIn(false);
        } else if (ev.type === "drop") {
          setIsDraggingOsFilesIn(false);
          if (ev.paths && ev.paths.length > 0) {
            void adapter
              .inspectLocalFiles(ev.paths)
              .then((infos) => {
                if (infos.length === 0) return;
                setLocalAttachments((prev) => {
                  const existing = new Set(prev.map((x) => x.path.toLowerCase()));
                  const merged = [...prev];
                  for (const item of infos) {
                    if (!existing.has(item.path.toLowerCase())) {
                      merged.push(item);
                    }
                  }
                  return merged;
                });
              })
              .catch(() => { });
          }
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => { });
    return () => {
      unlisten?.();
      setIsDraggingOsFilesIn(false);
    };
  }, [open, isDesktop, adapter]);

  // Global mousemove/mouseup listener for smooth OS Drag-Out of Composer attachment pills
  useEffect(() => {
    if (!open || !isDesktop) return;
    const onMouseMove = (e: MouseEvent) => {
      const drag = attDragStartRef.current;
      if (!drag || drag.started) return;
      if ((e.buttons & 1) === 0) {
        attDragStartRef.current = null;
        return;
      }
      const dx = Math.abs(e.clientX - drag.x);
      const dy = Math.abs(e.clientY - drag.y);
      if (dx > 5 || dy > 5) {
        drag.started = true;
        const targetPath = drag.path;
        attDragStartRef.current = null;
        void adapter.startFileDrag(targetPath).catch((err) => {
          setLocalError(
            `Failed to drag file: ${err instanceof Error ? err.message : String(err)}`
          );
        });
      }
    };
    const onMouseUp = () => {
      attDragStartRef.current = null;
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [open, isDesktop, adapter]);

  const handleOpenLocalAttachment = (att: LocalAttachmentInfo) => {
    void adapter
      .openAttachment({
        id: att.path,
        fileName: att.name,
        mimeType: "",
        sizeBytes: att.sizeBytes,
        isArchive: att.name.toLowerCase().endsWith(".zip"),
        sourceLocalPath: att.path,
      })
      .catch((err) => {
        setLocalError(
          `Failed to open attachment: ${err instanceof Error ? err.message : String(err)}`
        );
      });
  };

  // Auto-save in-progress email to Draft folder after 1.5s of inactivity
  useEffect(() => {
    if (!open || isSendingRef.current) return;
    const hasContent =
      toField.trim().length > 0 ||
      ccField.trim().length > 0 ||
      subject.trim().length > 0 ||
      plainBody.trim().length > 0 ||
      htmlBody.replace(/<[^>]+>/g, "").trim().length > 0;
    if (!hasContent) return;

    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(async () => {
      if (isSendingRef.current) return;
      const acc = smtpAccounts.find((a) => a.id === selectedAccountId) || smtpAccounts[0];
      const finalPlain =
        composeFormat === "html"
          ? wysiwygRef.current?.innerText?.trim() || plainBody
          : plainBody;
      const finalHtml =
        composeFormat === "html"
          ? wysiwygRef.current?.innerHTML || htmlBody
          : null;
      const draftReq = {
        draftId: draftIdRef.current,
        accountId: acc?.id || "local-draft",
        fromEmail: acc?.email || "",
        to: parseAddressList(toField),
        cc: parseAddressList(ccField),
        subject: subject.trim(),
        bodyText: finalPlain,
        bodyHtml: finalHtml,
      };
      const savedId = standalone
        ? await adapter.saveDraft(draftReq).catch(() => null)
        : await saveDraft(draftReq);
      if (savedId) {
        draftIdRef.current = savedId;
        setDraftStatus("Draft saved");
      }
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [
    open,
    toField,
    ccField,
    subject,
    plainBody,
    htmlBody,
    composeFormat,
    selectedAccountId,
    smtpAccounts,
    saveDraft,
  ]);

  // Hydrate contentEditable when switching into HTML mode
  useEffect(() => {
    if (composeFormat === "html" && wysiwygRef.current) {
      if (wysiwygRef.current.innerHTML !== htmlBody) {
        wysiwygRef.current.innerHTML = htmlBody;
      }
    }
  }, [composeFormat]);

  // Close popovers on outside click
  useEffect(() => {
    if (!openPopover) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-compose-popover='true']")) return;
      setOpenPopover(null);
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [openPopover]);

  const [copiedRecipientField, setCopiedRecipientField] = useState<"to" | "cc" | null>(null);

  const contactNameByEmail = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of peopleContacts) {
      const em = (c.email || "").trim().toLowerCase();
      const nm = (c.name || "").trim();
      if (em && nm && nm.toLowerCase() !== em) {
        map.set(em, nm);
      }
    }
    return map;
  }, [peopleContacts]);

  const fallbackNameByEmail = useMemo(() => {
    const map = new Map<string, string>();
    if (originalMessage?.senderAddress && originalMessage?.senderName) {
      const em = originalMessage.senderAddress.trim().toLowerCase();
      const nm = originalMessage.senderName.trim();
      if (em && nm && nm.toLowerCase() !== em && !/^to:\s*/i.test(nm)) {
        map.set(em, nm);
      }
    }
    return map;
  }, [originalMessage]);

  if (!open) return null;

  const activeAccount = smtpAccounts.find((a) => a.id === selectedAccountId);

  const titleLabel =
    mode === "new"
      ? "New Mail"
      : mode === "draft"
        ? "Edit Draft"
        : mode === "reply"
          ? "Reply to Sender"
          : mode === "reply-all"
            ? "Reply All"
            : "Forward Message";

  const TitleIcon =
    mode === "new" || mode === "draft"
      ? SquarePen
      : mode === "reply"
        ? Reply
        : mode === "reply-all"
          ? ReplyAll
          : Forward;

  const saveEditorSelection = () => {
    const sel = window.getSelection();
    if (
      sel &&
      sel.rangeCount > 0 &&
      wysiwygRef.current &&
      wysiwygRef.current.contains(sel.anchorNode)
    ) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreEditorSelection = () => {
    const el = wysiwygRef.current;
    if (!el) return;
    el.focus();
    const range = savedRangeRef.current;
    if (range) {
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
  };

  const switchFormat = (next: ComposeFormat) => {
    if (next === composeFormat) return;
    setOpenPopover(null);
    if (next === "text") {
      const text = wysiwygRef.current?.innerText ?? plainBody;
      setPlainBody(text);
    } else {
      const converted = plainTextToHtml(plainBody);
      setHtmlBody(converted);
    }
    setComposeFormat(next);
  };

  const execWysiwygCmd = (command: string, value?: string) => {
    const el = wysiwygRef.current;
    if (!el) return;
    restoreEditorSelection();
    document.execCommand(command, false, value);
    setHtmlBody(el.innerHTML);
    saveEditorSelection();
  };

  const applyFontSize = (px: number) => {
    setFontSizePx(px);
    const el = wysiwygRef.current;
    if (!el) return;
    restoreEditorSelection();
    // Standard WYSIWYG trick: apply fontSize=7 then replace <font size="7"> with exact CSS px
    document.execCommand("fontSize", false, "7");
    const fonts = el.querySelectorAll('font[size="7"]');
    fonts.forEach((fontEl) => {
      const span = document.createElement("span");
      span.style.fontSize = `${px}px`;
      span.innerHTML = fontEl.innerHTML;
      fontEl.replaceWith(span);
    });
    setHtmlBody(el.innerHTML);
    saveEditorSelection();
  };

  const insertTableHtml = (rows: number, cols: number) => {
    const el = wysiwygRef.current;
    if (!el) return;
    restoreEditorSelection();

    let headerCells = "";
    for (let c = 1; c <= cols; c++) {
      headerCells += `<th style="border:1px solid #cbd5e1;padding:6px 10px;background:#f1f5f9;font-weight:600;text-align:left;">Header ${c}</th>`;
    }
    let bodyRows = "";
    for (let r = 1; r < rows; r++) {
      let cells = "";
      for (let c = 1; c <= cols; c++) {
        cells += `<td style="border:1px solid #cbd5e1;padding:6px 10px;">&nbsp;</td>`;
      }
      bodyRows += `<tr>${cells}</tr>`;
    }
    const tableMarkup = `<table style="border-collapse:collapse;width:100%;margin:10px 0;"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table><p><br/></p>`;
    document.execCommand("insertHTML", false, tableMarkup);
    setHtmlBody(el.innerHTML);
    setOpenPopover(null);
    saveEditorSelection();
  };

  const insertImageFiles = (files: FileList | File[]) => {
    const el = wysiwygRef.current;
    if (!el) return;
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (imageFiles.length === 0) return;

    // Ensure HTML mode if user dropped an image
    if (composeFormat !== "html") {
      switchFormat("html");
    }

    imageFiles.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === "string" ? reader.result : null;
        if (!dataUrl || !wysiwygRef.current) return;
        restoreEditorSelection();
        const imgHtml = `<img src="${dataUrl}" alt="${escapeHtml(
          file.name
        )}" style="max-width:100%;height:auto;border-radius:4px;margin:6px 0;display:block;" /><p><br/></p>`;
        document.execCommand("insertHTML", false, imgHtml);
        setHtmlBody(wysiwygRef.current.innerHTML);
        saveEditorSelection();
      };
      reader.readAsDataURL(file);
    });
  };

  const findClosestTag = (
    startNode: Node | null | undefined,
    tags: string[]
  ): HTMLElement | null => {
    const root = wysiwygRef.current;
    if (!root || !startNode) return null;
    let node: Node | null = startNode;
    while (node && node !== root) {
      if (
        node.nodeType === Node.ELEMENT_NODE &&
        tags.includes((node as HTMLElement).tagName)
      ) {
        return node as HTMLElement;
      }
      node = node.parentNode;
    }
    return null;
  };

  const exitBlockquoteToParagraph = (bq: HTMLElement) => {
    const p = document.createElement("p");
    p.innerHTML = "<br>";
    bq.parentNode?.insertBefore(p, bq.nextSibling);
    if (!bq.textContent?.trim() && !bq.querySelector("img, table, hr")) {
      bq.remove();
    }
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.setStart(p, 0);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    if (wysiwygRef.current) setHtmlBody(wysiwygRef.current.innerHTML);
    saveEditorSelection();
  };

  const handleToggleBlockquote = () => {
    const el = wysiwygRef.current;
    if (!el) return;
    restoreEditorSelection();
    const sel = window.getSelection();
    const bq = findClosestTag(sel?.anchorNode, ["BLOCKQUOTE"]);
    if (bq) {
      document.execCommand("formatBlock", false, "p");
      const stillBq = findClosestTag(window.getSelection()?.anchorNode, ["BLOCKQUOTE"]);
      if (stillBq) {
        exitBlockquoteToParagraph(stillBq);
        return;
      }
      setHtmlBody(el.innerHTML);
      saveEditorSelection();
      return;
    }
    document.execCommand("formatBlock", false, "blockquote");
    setHtmlBody(el.innerHTML);
    saveEditorSelection();
  };

  const handleClearFormatting = () => {
    const el = wysiwygRef.current;
    if (!el) return;
    restoreEditorSelection();
    const sel = window.getSelection();
    if (sel && sel.isCollapsed && sel.anchorNode) {
      const block = findClosestTag(sel.anchorNode, [
        "P",
        "DIV",
        "H1",
        "H2",
        "H3",
        "H4",
        "H5",
        "H6",
        "BLOCKQUOTE",
        "LI",
      ]);
      if (block) {
        const range = document.createRange();
        range.selectNodeContents(block);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
    document.execCommand("removeFormat", false);
    document.execCommand("unlink", false);
    const bqOrHeading = findClosestTag(window.getSelection()?.anchorNode, [
      "BLOCKQUOTE",
      "H1",
      "H2",
      "H3",
      "H4",
      "H5",
      "H6",
    ]);
    if (bqOrHeading) {
      document.execCommand("formatBlock", false, "p");
    }
    setHtmlBody(el.innerHTML);
    saveEditorSelection();
  };

  const handleOpenLinkDialog = () => {
    saveEditorSelection();
    const selText = window.getSelection()?.toString() || "";
    setLinkTextInput(selText);
    setLinkUrlInput("https://");
    setOpenPopover((p) => (p === "link" ? null : "link"));
  };

  const handleConfirmInsertLink = () => {
    const rawUrl = linkUrlInput.trim();
    if (!rawUrl || rawUrl === "https://") {
      setOpenPopover(null);
      return;
    }
    const normalizedUrl = /^https?:\/\/|^mailto:/i.test(rawUrl)
      ? rawUrl
      : `https://${rawUrl}`;
    const displayText = linkTextInput.trim() || normalizedUrl;
    const el = wysiwygRef.current;
    if (!el) return;
    restoreEditorSelection();
    const anchorHtml = `<a href="${escapeHtml(
      normalizedUrl
    )}" target="_blank" rel="noopener noreferrer">${escapeHtml(displayText)}</a>`;
    document.execCommand("insertHTML", false, anchorHtml);
    setHtmlBody(el.innerHTML);
    setOpenPopover(null);
    saveEditorSelection();
  };

  const handleToggleMaximize = async () => {
    try {
      const next = await adapter.toggleMaximizeWindow();
      setIsMaximized(next);
    } catch {
      // ignore
    }
  };

  const handleTopBarMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!standalone || !isDesktop || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input, select, a, [data-no-drag='true']")) return;
    if (e.detail === 2) {
      e.preventDefault();
      handleToggleMaximize();
      return;
    }
    adapter.startWindowDragging();
  };

  const handleManualSaveDraft = async () => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    const acc = activeAccount || smtpAccounts[0];
    const finalPlain =
      composeFormat === "html"
        ? wysiwygRef.current?.innerText?.trim() || plainBody
        : plainBody;
    const finalHtml =
      composeFormat === "html"
        ? wysiwygRef.current?.innerHTML || htmlBody
        : null;
    const draftReq = {
      draftId: draftIdRef.current,
      accountId: acc?.id || "local-draft",
      fromEmail: acc?.email || "",
      to: parseAddressList(toField),
      cc: parseAddressList(ccField),
      subject: subject.trim(),
      bodyText: finalPlain,
      bodyHtml: finalHtml,
    };
    const savedId = standalone
      ? await adapter.saveDraft(draftReq).catch(() => null)
      : await saveDraft(draftReq);
    if (savedId) {
      draftIdRef.current = savedId;
      setDraftStatus("Draft saved");
    }
  };

  const handleCloseWithDraftFlush = async () => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const finalPlain =
      composeFormat === "html"
        ? wysiwygRef.current?.innerText?.trim() || plainBody.trim()
        : plainBody.trim();
    const finalHtmlText =
      composeFormat === "html"
        ? (wysiwygRef.current?.innerHTML || htmlBody).replace(/<[^>]+>/g, "").trim()
        : "";
    const hasContent =
      toField.trim().length > 0 ||
      ccField.trim().length > 0 ||
      subject.trim().length > 0 ||
      finalPlain.length > 0 ||
      finalHtmlText.length > 0;
    if (!isSendingRef.current && hasContent) {
      await handleManualSaveDraft();
    }
    onClose();
  };

  const handleSendSmtp = async () => {
    setLocalError(null);
    const toList = parseAddressList(toField);
    const ccList = parseAddressList(ccField);
    if (!activeAccount) {
      setLocalError(
        "No SMTP-capable mail account is connected. Add one in Account Settings or use 'Open in Mail App'."
      );
      return;
    }
    if (toList.length === 0) {
      setLocalError("Please enter at least one recipient email address in To.");
      return;
    }

    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    isSendingRef.current = true;

    const finalPlain =
      composeFormat === "html"
        ? wysiwygRef.current?.innerText?.trim() || plainBody
        : plainBody;
    const finalHtml =
      composeFormat === "html"
        ? wrapEmailHtmlDocument(wysiwygRef.current?.innerHTML || htmlBody)
        : null;

    const ok = await sendSmtpMail({
      accountId: activeAccount.id,
      fromEmail: activeAccount.email,
      to: toList,
      cc: ccList,
      subject: subject.trim() || "(No Subject)",
      bodyText: finalPlain,
      bodyHtml: finalHtml,
      draftId: draftIdRef.current,
      attachmentPaths: localAttachments.map((a) => a.path),
    });
    if (ok) {
      onClose();
    } else {
      isSendingRef.current = false;
    }
  };

  const formatAddressesForExternal = (raw: string): string[] => {
    return parseAddressList(raw)
      .map((entry) =>
        formatRecipientWithDisplayName(entry, contactNameByEmail, fallbackNameByEmail)
      )
      .filter((s) => s.length > 0);
  };

  const handleCopyRecipients = async (field: "to" | "cc") => {
    const formatted = formatAddressesForExternal(field === "to" ? toField : ccField);
    if (formatted.length === 0) return;
    try {
      await adapter.copyToClipboard(formatted.join("; "));
      setCopiedRecipientField(field);
      window.setTimeout(() => {
        setCopiedRecipientField((cur) => (cur === field ? null : cur));
      }, 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleOpenMailto = () => {
    const toList = formatAddressesForExternal(toField);
    const ccList = formatAddressesForExternal(ccField);
    const finalPlain =
      composeFormat === "html"
        ? wysiwygRef.current?.innerText?.trim() || plainBody
        : plainBody;
    const queryParts: string[] = [];
    if (ccList.length > 0) {
      queryParts.push(`cc=${ccList.map((a) => encodeURIComponent(a)).join(",")}`);
    }
    if (subject.trim()) {
      queryParts.push(`subject=${encodeURIComponent(subject.trim())}`);
    }
    if (finalPlain) {
      queryParts.push(`body=${encodeURIComponent(finalPlain)}`);
    }
    const toPart = toList.map((a) => encodeURIComponent(a)).join(",");
    const url =
      queryParts.length > 0
        ? `mailto:${toPart}?${queryParts.join("&")}`
        : `mailto:${toPart}`;
    adapter.openExternalUrl(url);
  };

  const content = (
    <div
      className={
        standalone
          ? "h-screen w-screen bg-slate-950 text-slate-100 flex flex-col overflow-hidden border border-slate-800/90"
          : "w-full max-w-5xl h-[86vh] rounded-xl bg-slate-900 border border-slate-700 shadow-2xl flex flex-col overflow-hidden"
      }
    >
      {/* Frameless Compact Top Bar: Title + HTML/Plain Text Toggle + Min / Max / Close */}
      <div
        onMouseDown={handleTopBarMouseDown}
        style={getAreaFontStyle(generalPrefs, "windowHeaders")}
        className="min-h-9 py-1 px-3 border-b border-slate-800 bg-slate-900 flex items-center justify-between gap-2 shrink-0 select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <TitleIcon className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span className="text-xs font-bold text-slate-100 truncate">{titleLabel}</span>
        </div>

        <div data-no-drag="true" className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowFindBar((prev) => {
                const next = !prev;
                if (next) setFindFocusTrigger((n) => n + 1);
                return next;
              });
            }}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium border transition cursor-pointer ${showFindBar
              ? "bg-indigo-600 border-indigo-500 text-white"
              : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white"
              }`}
            title="Find & Replace (Ctrl+F / Ctrl+H)"
          >
            <Search className="w-3 h-3" />
            <span>Find</span>
          </button>

          {/* 2-Mode Format Toggle: HTML (WYSIWYG) vs Plain Text */}
          <div className="inline-flex items-center gap-0.5 rounded-md bg-slate-950 border border-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => switchFormat("html")}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${composeFormat === "html"
                ? "bg-indigo-600 text-white"
                : "text-slate-400 hover:text-slate-200"
                }`}
              title="HTML WYSIWYG Rich Editor"
            >
              <Type className="w-3 h-3" />
              HTML
            </button>
            <button
              type="button"
              onClick={() => switchFormat("text")}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${composeFormat === "text"
                ? "bg-indigo-600 text-white"
                : "text-slate-400 hover:text-slate-200"
                }`}
              title="Plain Text Only"
            >
              <AlignLeft className="w-3 h-3" />
              Plain Text
            </button>
          </div>

          {/* Min / Max / Close right beside Plain Text */}
          <div className="flex items-center ml-1 pl-1.5 border-l border-slate-800 gap-0.5">
            {standalone && isDesktop && (
              <>
                <button
                  type="button"
                  onClick={() => adapter.minimizeWindow()}
                  className="w-7 h-6.5 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  title="Minimize"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleMaximize}
                  className="w-7 h-6.5 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  title={isMaximized ? "Restore Down" : "Maximize"}
                >
                  {isMaximized ? (
                    <Copy className="w-3 h-3 rotate-180" />
                  ) : (
                    <Square className="w-3 h-3" />
                  )}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleCloseWithDraftFlush}
              className="w-7 h-6.5 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-rose-600 transition cursor-pointer"
              title="Close (Auto-saves draft if edited)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Metadata Fields (From / To / Cc / Subject) */}
      <div className="px-4 py-2.5 border-b border-slate-800 bg-slate-900/50 space-y-2 shrink-0">
        <div className="grid grid-cols-[60px_1fr] items-center gap-2">
          <label className="text-xs font-medium text-slate-400">From</label>
          {smtpAccounts.length > 0 ? (
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
            >
              {smtpAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.displayName} ({acc.email})
                </option>
              ))}
            </select>
          ) : (
            <div className="text-xs text-amber-300 bg-amber-950/30 border border-amber-500/30 rounded-md px-2.5 py-1.5">
              No SMTP account connected (you can still use "Open in Mail App" below).
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <div className="grid grid-cols-[60px_1fr_auto] items-start gap-1.5">
            <label className="text-xs font-medium text-slate-400 pt-1.5">To</label>
            <PeopleRecipientInput
              label="To"
              value={toField}
              onChange={setToField}
              contacts={peopleContacts}
              autoFocus={mode === "new" || mode === "forward"}
              placeholder="Search People or type email..."
            />
            <button
              type="button"
              disabled={parseAddressList(toField).length === 0}
              onClick={() => void handleCopyRecipients("to")}
              className="mt-0.5 p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-35 border border-slate-700 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
              title={`Copy all To addresses (${parseAddressList(toField).length})`}
            >
              {copiedRecipientField === "to" ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="grid grid-cols-[38px_1fr_auto] items-start gap-1.5">
            <label className="text-xs font-medium text-slate-400 pt-1.5">Cc</label>
            <PeopleRecipientInput
              label="Cc"
              value={ccField}
              onChange={setCcField}
              contacts={peopleContacts}
              placeholder="Search People or type Cc..."
            />
            <button
              type="button"
              disabled={parseAddressList(ccField).length === 0}
              onClick={() => void handleCopyRecipients("cc")}
              className="mt-0.5 p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-35 border border-slate-700 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
              title={`Copy all Cc addresses (${parseAddressList(ccField).length})`}
            >
              {copiedRecipientField === "cc" ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-[60px_1fr] items-center gap-2">
          <label className="text-xs font-medium text-slate-400">Subject</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Email subject..."
            className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* Attachments Row (Pre-populated from MHZipy or picked/dropped locally) */}
        <div
          className={`grid grid-cols-[60px_1fr] items-start gap-2 rounded-lg transition ${isDraggingOsFilesIn
              ? "bg-sky-500/15 ring-1 ring-sky-400/70 px-2 py-1.5 -mx-2"
              : ""
            }`}
        >
          <label className="text-xs font-medium text-slate-400 pt-1">Attach</label>
          <div className="flex flex-wrap items-center gap-1.5 min-h-6.5">
            <button
              type="button"
              onClick={async () => {
                const picked = await adapter.pickComposeAttachments();
                if (picked.length > 0) {
                  setLocalAttachments((prev) => {
                    const existing = new Set(prev.map((x) => x.path.toLowerCase()));
                    const merged = [...prev];
                    for (const item of picked) {
                      if (!existing.has(item.path.toLowerCase())) {
                        merged.push(item);
                      }
                    }
                    return merged;
                  });
                }
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950 hover:bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:text-white transition cursor-pointer"
              title="Attach local files (or drag & drop files from Desktop / Folder / MHZipy)"
            >
              <Paperclip className="w-3 h-3 text-sky-400" />
              Add Files
            </button>
            {isDraggingOsFilesIn && (
              <span className="text-[11px] font-semibold text-sky-300 px-1.5">
                Drop files anywhere to attach...
              </span>
            )}
            {localAttachments.map((att) => {
              const sizeStr =
                att.sizeBytes >= 1024 * 1024
                  ? `${(att.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                  : att.sizeBytes >= 1024
                    ? `${Math.max(1, Math.round(att.sizeBytes / 1024))} KB`
                    : `${att.sizeBytes} B`;
              return (
                <span
                  key={att.path}
                  onDoubleClick={(e) => {
                    if ((e.target as HTMLElement).closest("button")) return;
                    attDragStartRef.current = null;
                    handleOpenLocalAttachment(att);
                  }}
                  onMouseDown={(e) => {
                    if (!isDesktop || e.button !== 0 || e.detail >= 2) return;
                    if ((e.target as HTMLElement).closest("button")) return;
                    attDragStartRef.current = {
                      path: att.path,
                      x: e.clientX,
                      y: e.clientY,
                      started: false,
                    };
                  }}
                  title={`${att.path}\nDouble-click to open · Drag out to copy to Desktop / Folder / MHZipy`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 hover:border-sky-400/50 px-2 py-0.5 text-[11px] text-sky-200 max-w-65 select-none cursor-grab active:cursor-grabbing transition"
                >
                  <Paperclip className="w-3 h-3 shrink-0 text-sky-400" />
                  <span className="truncate">{att.name}</span>
                  <span className="text-[10px] text-slate-400 shrink-0">({sizeStr})</span>
                  <button
                    type="button"
                    onClick={() =>
                      setLocalAttachments((prev) => prev.filter((x) => x.path !== att.path))
                    }
                    className="text-slate-400 hover:text-rose-300 cursor-pointer shrink-0"
                    title="Remove attachment"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* Rich WYSIWYG Formatting Toolbar (Only in HTML mode) */}
      {composeFormat === "html" && (
        <div className="px-4 py-1.5 border-b border-slate-800 bg-slate-900/90 flex flex-wrap items-center gap-0.5 shrink-0 relative">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execWysiwygCmd("undo");
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execWysiwygCmd("redo");
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          {/* Heading Level Selector (Normal / H1 ~ H6) */}
          <select
            defaultValue="p"
            onMouseDown={saveEditorSelection}
            onChange={(e) => {
              execWysiwygCmd("formatBlock", e.target.value);
              e.target.value = "p";
            }}
            title="Heading Style (Normal, H1 ~ H6)"
            className="rounded bg-slate-950 border border-slate-700 px-1.5 py-0.5 text-[11px] text-slate-200 cursor-pointer focus:outline-none focus:border-indigo-500 mr-0.5"
          >
            <option value="p">Normal</option>
            <option value="h1">H1 — Title</option>
            <option value="h2">H2 — Section</option>
            <option value="h3">H3 — Sub</option>
            <option value="h4">H4</option>
            <option value="h5">H5</option>
            <option value="h6">H6</option>
          </select>

          {/* Font Size Selector */}
          <select
            value={fontSizePx}
            onMouseDown={saveEditorSelection}
            onChange={(e) => applyFontSize(Number(e.target.value))}
            title="Font Size"
            className="rounded bg-slate-950 border border-slate-700 px-1.5 py-0.5 text-[11px] text-slate-200 cursor-pointer focus:outline-none focus:border-indigo-500 mr-0.5"
          >
            {FONT_SIZE_OPTIONS.map((sz) => (
              <option key={sz} value={sz}>
                {sz}px
              </option>
            ))}
          </select>

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execWysiwygCmd("bold");
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Bold (Ctrl+B)"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execWysiwygCmd("italic");
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Italic (Ctrl+I)"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execWysiwygCmd("underline");
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Underline (Ctrl+U)"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execWysiwygCmd("strikeThrough");
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Strikethrough"
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          {/* Text Color Picker */}
          <div data-compose-popover="true" className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveEditorSelection();
                setOpenPopover((p) => (p === "text-color" ? null : "text-color"));
              }}
              className={`rounded p-1.5 transition cursor-pointer ${openPopover === "text-color"
                ? "bg-indigo-600/30 text-white"
                : "text-slate-300 hover:text-white hover:bg-slate-800"
                }`}
              title="Font Color"
            >
              <Palette className="w-3.5 h-3.5 text-rose-400" />
            </button>
            {openPopover === "text-color" && (
              <div className="absolute left-0 top-full mt-1.5 z-40 rounded-lg bg-slate-900 border border-slate-700 shadow-2xl p-2 w-44 space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Font Color
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {TEXT_COLOR_SWATCHES.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        execWysiwygCmd("foreColor", col);
                        setOpenPopover(null);
                      }}
                      style={{ backgroundColor: col }}
                      title={col}
                      className="w-6 h-6 rounded border border-slate-600 hover:scale-110 transition cursor-pointer"
                    />
                  ))}
                </div>
                <label className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800">
                  <span>Custom:</span>
                  <input
                    type="color"
                    defaultValue="#2563eb"
                    onChange={(e) => execWysiwygCmd("foreColor", e.target.value)}
                    className="w-7 h-5 bg-transparent cursor-pointer"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Background / Highlight Color Picker */}
          <div data-compose-popover="true" className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveEditorSelection();
                setOpenPopover((p) => (p === "bg-color" ? null : "bg-color"));
              }}
              className={`rounded p-1.5 transition cursor-pointer ${openPopover === "bg-color"
                ? "bg-indigo-600/30 text-white"
                : "text-slate-300 hover:text-white hover:bg-slate-800"
                }`}
              title="Highlight / Background Color"
            >
              <Highlighter className="w-3.5 h-3.5 text-amber-300" />
            </button>
            {openPopover === "bg-color" && (
              <div className="absolute left-0 top-full mt-1.5 z-40 rounded-lg bg-slate-900 border border-slate-700 shadow-2xl p-2 w-44 space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Background Color
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {BG_COLOR_SWATCHES.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        execWysiwygCmd("hiliteColor", col);
                        setOpenPopover(null);
                      }}
                      style={{
                        backgroundColor: col === "transparent" ? "#ffffff" : col,
                      }}
                      title={col === "transparent" ? "None (Clear)" : col}
                      className={`w-6 h-6 rounded border border-slate-600 hover:scale-110 transition cursor-pointer ${col === "transparent"
                        ? "relative after:content-[''] after:absolute after:inset-0 after:border-b-2 after:border-rose-500 after:-rotate-45 after:top-1/2"
                        : ""
                        }`}
                    />
                  ))}
                </div>
                <label className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800">
                  <span>Custom:</span>
                  <input
                    type="color"
                    defaultValue="#fef08a"
                    onChange={(e) => execWysiwygCmd("hiliteColor", e.target.value)}
                    className="w-7 h-5 bg-transparent cursor-pointer"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execWysiwygCmd("insertUnorderedList");
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Bullet List"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execWysiwygCmd("insertOrderedList");
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Numbered List"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleToggleBlockquote();
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Blockquote (Click again or press Enter on an empty line to exit)"
          >
            <Quote className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          {/* Interactive Table Grid Picker */}
          <div data-compose-popover="true" className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveEditorSelection();
                setOpenPopover((p) => (p === "table" ? null : "table"));
              }}
              className={`rounded p-1.5 transition cursor-pointer ${openPopover === "table"
                ? "bg-indigo-600/30 text-white"
                : "text-slate-300 hover:text-white hover:bg-slate-800"
                }`}
              title="Insert Table"
            >
              <Table className="w-3.5 h-3.5 text-sky-400" />
            </button>
            {openPopover === "table" && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-max min-w-46 rounded-lg bg-slate-900 border border-slate-700 shadow-2xl p-3 space-y-2">
                <div className="text-[11px] font-semibold text-slate-200 text-center whitespace-nowrap">
                  Insert {tableHover.cols} × {tableHover.rows} Table
                </div>
                <div className="grid grid-cols-6 gap-1.5 justify-items-center">
                  {Array.from({ length: 36 }).map((_, idx) => {
                    const r = Math.floor(idx / 6) + 1;
                    const c = (idx % 6) + 1;
                    const active = r <= tableHover.rows && c <= tableHover.cols;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onMouseEnter={() => setTableHover({ rows: r, cols: c })}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          insertTableHtml(r, c);
                        }}
                        className={`w-6 h-6 rounded-sm border transition cursor-pointer ${active
                          ? "bg-indigo-500/70 border-indigo-400"
                          : "bg-slate-950 border-slate-700 hover:border-slate-500"
                          }`}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Insert Image (File Picker) */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              saveEditorSelection();
              imageInputRef.current?.click();
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Insert Image (or Drag & Drop / Paste image directly into editor)"
          >
            <ImagePlus className="w-3.5 h-3.5 text-emerald-400" />
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                insertImageFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />

          {/* Insert Link Dialog Popover */}
          <div data-compose-popover="true" className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleOpenLinkDialog();
              }}
              className={`rounded p-1.5 transition cursor-pointer ${openPopover === "link"
                ? "bg-indigo-600/30 text-white"
                : "text-slate-300 hover:text-white hover:bg-slate-800"
                }`}
              title="Insert Link"
            >
              <LinkIcon className="w-3.5 h-3.5" />
            </button>
            {openPopover === "link" && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-72 rounded-lg bg-slate-900 border border-slate-700 shadow-2xl p-3 space-y-2.5">
                <div className="text-[11px] font-semibold text-slate-200">
                  Insert Link
                </div>
                <div className="space-y-1">
                  <label className="block text-[10px] text-slate-400">URL</label>
                  <input
                    type="text"
                    autoFocus
                    value={linkUrlInput}
                    onChange={(e) => setLinkUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleConfirmInsertLink();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setOpenPopover(null);
                      }
                    }}
                    placeholder="https://example.com"
                    className="w-full rounded bg-slate-950 border border-slate-700 focus:border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10px] text-slate-400">
                    Display Text (optional)
                  </label>
                  <input
                    type="text"
                    value={linkTextInput}
                    onChange={(e) => setLinkTextInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleConfirmInsertLink();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setOpenPopover(null);
                      }
                    }}
                    placeholder="Link label..."
                    className="w-full rounded bg-slate-950 border border-slate-700 focus:border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setOpenPopover(null)}
                    className="rounded px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmInsertLink}
                    className="rounded bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    Insert
                  </button>
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              execWysiwygCmd("insertHorizontalRule");
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Horizontal Divider"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleClearFormatting();
            }}
            className="rounded p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Clear Formatting — removes bold/color/heading/blockquote from selected text (or current line)"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Editor Body (Supports Drag & Drop Images + Clipboard Image Paste + Ctrl+Wheel Zoom!) */}
      <div
        ref={editorContainerRef}
        onDragOver={(e) => {
          if (composeFormat !== "html") return;
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            if (!isDraggingImage) setIsDraggingImage(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsDraggingImage(false);
          }
        }}
        onDrop={(e) => {
          if (composeFormat !== "html") return;
          setIsDraggingImage(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            insertImageFiles(e.dataTransfer.files);
          }
        }}
        className="relative flex-1 min-h-0 flex overflow-hidden"
      >
        <FindReplaceBar
          open={showFindBar}
          query={findQuery}
          onQueryChange={setFindQuery}
          matchCase={findMatchCase}
          onToggleMatchCase={() => setFindMatchCase((v) => !v)}
          matchCount={findMatchCount}
          currentIndex={findCurrentIndex}
          onNext={handleFindNext}
          onPrev={handleFindPrev}
          onClose={() => setShowFindBar(false)}
          allowReplace
          replaceText={replaceText}
          onReplaceTextChange={setReplaceText}
          onReplace={handleReplaceCurrent}
          onReplaceAll={handleReplaceAll}
          focusTrigger={findFocusTrigger}
        />

        {composeFormat === "html" ? (
          <>
            <div
              ref={wysiwygRef}
              contentEditable
              suppressContentEditableWarning
              onInput={(e) => setHtmlBody(e.currentTarget.innerHTML)}
              onMouseUp={saveEditorSelection}
              onKeyUp={saveEditorSelection}
              onPaste={(e) => {
                const items = e.clipboardData?.items;
                if (!items) return;
                const pastedImages: File[] = [];
                for (let i = 0; i < items.length; i++) {
                  if (items[i].type.startsWith("image/")) {
                    const f = items[i].getAsFile();
                    if (f) pastedImages.push(f);
                  }
                }
                if (pastedImages.length > 0) {
                  e.preventDefault();
                  insertImageFiles(pastedImages);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Tab") {
                  const sel = window.getSelection();
                  const inListDom = Boolean(
                    findClosestTag(sel?.anchorNode, ["LI", "UL", "OL"])
                  );
                  const inListCmd =
                    document.queryCommandState("insertUnorderedList") ||
                    document.queryCommandState("insertOrderedList");
                  if (inListDom || inListCmd) {
                    e.preventDefault();
                    e.stopPropagation();
                    document.execCommand(e.shiftKey ? "outdent" : "indent", false);
                    if (wysiwygRef.current) {
                      setHtmlBody(wysiwygRef.current.innerHTML);
                    }
                    saveEditorSelection();
                    return;
                  }
                }
                if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                  const sel = window.getSelection();
                  if (sel && sel.isCollapsed) {
                    const bq = findClosestTag(sel.anchorNode, ["BLOCKQUOTE"]);
                    if (bq) {
                      const block =
                        findClosestTag(sel.anchorNode, ["P", "DIV", "LI"]) || bq;
                      const lineText = (block.textContent || "").replace(/\u200B/g, "").trim();
                      if (lineText === "") {
                        e.preventDefault();
                        if (block !== bq) block.remove();
                        exitBlockquoteToParagraph(bq);
                        return;
                      }
                    }
                  }
                }
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleSendSmtp();
                } else if (e.ctrlKey && (e.key === "=" || e.key === "+")) {
                  e.preventDefault();
                  adjustZoom(10);
                } else if (e.ctrlKey && e.key === "-") {
                  e.preventDefault();
                  adjustZoom(-10);
                } else if (e.ctrlKey && e.key === "0") {
                  e.preventDefault();
                  resetZoom();
                }
              }}
              style={{ zoom: `${zoomPercent}%` }}
              className="flex-1 overflow-y-auto bg-white text-slate-900 p-5 text-sm leading-relaxed focus:outline-none [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:my-2.5 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:my-2 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:my-1.5 [&_h4]:text-base [&_h4]:font-semibold [&_h4]:my-1.5 [&_h5]:text-sm [&_h5]:font-semibold [&_h5]:my-1 [&_h6]:text-xs [&_h6]:font-semibold [&_h6]:text-slate-600 [&_h6]:my-1 [&_ul]:list-disc [&_ul]:pl-6 [&_ul_ul]:list-[circle] [&_ul_ul_ul]:list-[square] [&_ol]:list-decimal [&_ol]:pl-6 [&_ol_ol]:list-[lower-alpha] [&_ol_ol_ol]:list-[lower-roman] [&_blockquote]:border-l-4 [&_blockquote]:border-indigo-400 [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_a]:text-blue-600 [&_a]:underline [&_table]:border-collapse [&_table]:w-full [&_td]:border [&_td]:border-slate-300 [&_td]:p-1.5 [&_th]:border [&_th]:border-slate-300 [&_th]:p-1.5 [&_th]:bg-slate-100 [&_img]:max-w-full [&_img]:h-auto"
            />
            {isDraggingImage && (
              <div className="pointer-events-none absolute inset-2 z-30 rounded-xl border-2 border-dashed border-indigo-500 bg-indigo-950/75 flex flex-col items-center justify-center gap-2 text-indigo-200">
                <ImagePlus className="w-8 h-8 text-indigo-400" />
                <div className="text-sm font-semibold">
                  Drop image(s) here to insert into email
                </div>
              </div>
            )}
          </>
        ) : (
          <textarea
            ref={plainTextareaRef}
            value={plainBody}
            onChange={(e) => setPlainBody(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                handleSendSmtp();
              } else if (e.ctrlKey && (e.key === "=" || e.key === "+")) {
                e.preventDefault();
                adjustZoom(10);
              } else if (e.ctrlKey && e.key === "-") {
                e.preventDefault();
                adjustZoom(-10);
              } else if (e.ctrlKey && e.key === "0") {
                e.preventDefault();
                resetZoom();
              }
            }}
            style={{ fontSize: `${Math.round((14 * zoomPercent) / 100)}px` }}
            placeholder="Write your plain text message..."
            className="flex-1 w-full bg-slate-950 p-5 text-slate-100 leading-relaxed font-sans focus:outline-none resize-none"
          />
        )}
      </div>

      {localError && (
        <div className="mx-4 my-2 rounded-md bg-rose-950/50 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 shrink-0">
          {localError}
        </div>
      )}

      {/* Footer */}
      <div className="px-4 py-2.5 border-t border-slate-800 bg-slate-900 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleManualSaveDraft}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-medium text-amber-300 transition cursor-pointer"
            title="Save this message to Draft folder"
          >
            <Save className="w-3.5 h-3.5" />
            Save Draft
          </button>
          <button
            type="button"
            onClick={handleOpenMailto}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition cursor-pointer"
            title="Open draft in your system default mail client"
          >
            <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
            Open in Mail App
          </button>
          {draftStatus && (
            <span className="text-[11px] text-amber-300/90 font-medium">
              {draftStatus}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-0.5 rounded-md bg-slate-950 border border-slate-800 p-0.5 mr-1">
            <button
              type="button"
              onClick={() => adjustZoom(-10)}
              disabled={zoomPercent <= 50}
              className="rounded p-0.5 text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-35 transition cursor-pointer"
              title="Zoom Out (Ctrl + Wheel Down)"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={resetZoom}
              className="px-1.5 py-0.5 rounded text-[11px] font-mono text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer min-w-11 text-center"
              title="Reset Zoom to 100% (Ctrl + 0)"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(10)}
              disabled={zoomPercent >= 250}
              className="rounded p-0.5 text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-35 transition cursor-pointer"
              title="Zoom In (Ctrl + Wheel Up)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !activeAccount}
            onClick={handleSendSmtp}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed px-4 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
            title="Send email via SMTP (Ctrl+Enter)"
          >
            <Send className="w-3.5 h-3.5" />
            {busy ? "Sending..." : "Send via SMTP"}
          </button>
        </div>
      </div>
    </div>
  );

  if (standalone) {
    return content;
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      {content}
    </div>
  );
};
