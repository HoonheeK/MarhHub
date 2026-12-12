import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  AlignLeft,
  Code2,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Search,
  ShieldAlert,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import { loadEmailPreferences } from "../core/emailPreferences";
import {
  detectEmailLanguage,
  loadAppGeneralPreferences,
  resolveEmailFontStack,
  type AppGeneralPreferences,
} from "../core/generalPreferences";
import {
  analyzeLinkSecurity,
  shouldBypassLinkIntercept,
} from "../core/linkSecurity";
import { FindReplaceBar } from "./FindReplaceBar";
import {
  LinkInterceptModal,
  type LinkInterceptRequest,
} from "./LinkInterceptModal";

export interface BodyContextMenuPayload {
  x: number;
  y: number;
  linkUrl?: string | null;
  selectedText?: string | null;
}

export interface EmailBodyViewerHandle {
  scrollByLine: (direction: 1 | -1) => void;
  scrollByPage: (direction: 1 | -1) => void;
  scrollByHorizontalPage: (direction: 1 | -1) => void;
  scrollToEdge: (edge: "top" | "bottom") => void;
  adjustZoom: (deltaPercent: number) => void;
  resetZoom: () => void;
  openFind: () => void;
}

interface EmailBodyViewerProps {
  messageId?: string;
  bodyText: string;
  bodyHtml?: string;
  isLoadingBody?: boolean;
  onBodyContextMenu?: (payload: BodyContextMenuPayload) => void;
  onFocusViewer?: () => void;
  onTabFromIframe?: (reverse: boolean) => void;
}

function cleanDisplayPlainText(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const URL_REGEX = /(https?:\/\/[^\s<>"')\]}]+)/gi;

const DANGEROUS_TAGS = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "applet",
  "base",
  "meta",
  "link",
  "title",
  "noscript",
  "template",
  "form",
]);

const BASE_SHADOW_CSS = `
  :host {
    display: block;
    width: 100%;
    min-height: 100%;
    box-sizing: border-box;
    background: #ffffff;
    color: #1e293b;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif;
    font-size: 13.5px;
    line-height: 1.6;
    word-break: break-word;
  }
  .marhhub-email-canvas {
    padding: 16px 20px;
    box-sizing: border-box;
    background: #ffffff;
    color: #1e293b;
    min-height: 100%;
  }
  img {
    max-width: 100%;
    height: auto;
  }
  table {
    max-width: 100% !important;
  }
  a {
    color: #2563eb;
    cursor: pointer;
  }
  :where(h1) { color: inherit; font-size: 22px; font-weight: 700; margin: 14px 0 8px; line-height: 1.3; }
  :where(h2) { color: inherit; font-size: 19px; font-weight: 700; margin: 12px 0 6px; line-height: 1.35; }
  :where(h3) { color: inherit; font-size: 16px; font-weight: 700; margin: 10px 0 6px; line-height: 1.4; }
  :where(h4) { color: inherit; font-size: 14.5px; font-weight: 600; margin: 8px 0 4px; }
  :where(blockquote) { margin: 8px 0; padding: 6px 12px; border-left: 3px solid #6366f1; background: rgba(100, 116, 139, 0.08); color: inherit; }
  :where(hr) { border: 0; border-top: 1px solid #cbd5e1; margin: 12px 0; }
  mark.marhhub-find-hit {
    background: #fef08a;
    color: #0f172a;
    border-radius: 2px;
    padding: 0 1px;
  }
  mark.marhhub-find-active {
    background: #fb923c;
    color: #0f172a;
    outline: 2px solid #ea580c;
  }
`;

function unwrapShadowHighlights(root: HTMLElement) {
  const marks = root.querySelectorAll("mark.marhhub-find-hit");
  if (marks.length === 0) return;
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
  });
  root.normalize();
}

function highlightShadowMatches(
  root: HTMLElement,
  query: string,
  matchCase: boolean
): HTMLElement[] {
  unwrapShadowHighlights(root);
  if (!query) return [];

  const needle = matchCase ? query : query.toLowerCase();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    const parentTag = node.parentElement?.tagName.toLowerCase();
    if (parentTag !== "style" && parentTag !== "script" && node.nodeValue) {
      textNodes.push(node as Text);
    }
    node = walker.nextNode();
  }

  const hits: HTMLElement[] = [];
  for (const textNode of textNodes) {
    const text = textNode.nodeValue || "";
    const hay = matchCase ? text : text.toLowerCase();
    let idx = hay.indexOf(needle);
    if (idx === -1) continue;

    const frag = document.createDocumentFragment();
    let last = 0;
    while (idx !== -1) {
      if (idx > last) {
        frag.appendChild(document.createTextNode(text.slice(last, idx)));
      }
      const mark = document.createElement("mark");
      mark.className = "marhhub-find-hit";
      mark.textContent = text.slice(idx, idx + query.length);
      frag.appendChild(mark);
      hits.push(mark);
      last = idx + query.length;
      idx = hay.indexOf(needle, last);
    }
    if (last < text.length) {
      frag.appendChild(document.createTextNode(text.slice(last)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }
  return hits;
}

// 60-entry LRU cache of pre-sanitized DocumentFragments (cloning a DocumentFragment is 5-10x faster than re-parsing HTML)
const SANITIZED_FRAGMENT_CACHE = new Map<string, DocumentFragment>();
const MAX_FRAGMENT_CACHE = 60;

function getCachedFragment(key: string): DocumentFragment | null {
  const hit = SANITIZED_FRAGMENT_CACHE.get(key);
  if (!hit) return null;
  SANITIZED_FRAGMENT_CACHE.delete(key);
  SANITIZED_FRAGMENT_CACHE.set(key, hit);
  return hit;
}

function putCachedFragment(key: string, frag: DocumentFragment) {
  if (SANITIZED_FRAGMENT_CACHE.has(key)) {
    SANITIZED_FRAGMENT_CACHE.delete(key);
  }
  SANITIZED_FRAGMENT_CACHE.set(key, frag);
  if (SANITIZED_FRAGMENT_CACHE.size > MAX_FRAGMENT_CACHE) {
    const oldest = SANITIZED_FRAGMENT_CACHE.keys().next().value;
    if (oldest) SANITIZED_FRAGMENT_CACHE.delete(oldest);
  }
}

function isDangerousUrl(val: string): boolean {
  const cleaned = val.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  return (
    cleaned.startsWith("javascript:") ||
    cleaned.startsWith("vbscript:") ||
    cleaned.startsWith("data:text/html")
  );
}

function normalizeRemoteUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  return trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
}

const TRACKER_URL_RE =
  /(?:pixel\.inbox\.exacttarget\.com|\/pixel\.gif|\/track\/open|\/wf\/open|\/open\.aspx|doubleclick\.net|mailtrack\.io|emltrk\.com|list-manage\.com\/track\/open|click\.exacttarget\.com\/open)/i;

function isTrackingPixelImg(el: Element, rawUrl: string): boolean {
  if (TRACKER_URL_RE.test(rawUrl)) return true;
  const wAttr = (el.getAttribute("width") || "").trim().replace(/px$/i, "");
  const hAttr = (el.getAttribute("height") || "").trim().replace(/px$/i, "");
  const isTinyDim =
    (wAttr === "1" || wAttr === "0") && (hAttr === "1" || hAttr === "0");
  if (isTinyDim && /^https?:\/\//i.test(rawUrl)) return true;
  return false;
}

function toProxiedImageUrl(rawUrl: string, useImageProxy: boolean): string {
  const normalized = normalizeRemoteUrl(rawUrl);
  if (!useImageProxy) return normalized;
  if (/^https?:\/\//i.test(normalized)) {
    return `http://marhimg.localhost/img?url=${encodeURIComponent(normalized)}`;
  }
  return normalized;
}

function rewriteCssRemoteUrls(
  css: string,
  allowRemoteImages: boolean,
  useImageProxy: boolean
): string {
  return css.replace(
    /url\s*\(\s*(['"]?)\s*((?:https?:)?\/\/[^)'"]+)\s*\1\s*\)/gi,
    (_match, _quote, rawUrl: string) => {
      if (!allowRemoteImages) return "none";
      const proxied = toProxiedImageUrl(rawUrl, useImageProxy);
      return `url("${proxied}")`;
    }
  );
}

/**
 * Single-pass HTML sanitizer returning a DocumentFragment directly (no innerHTML re-serialization or 2nd parse!).
 */
function buildSanitizedEmailFragment(
  rawHtml: string,
  allowRemoteImages: boolean,
  useImageProxy: boolean
): DocumentFragment {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(rawHtml, "text/html");
  const frag = document.createDocumentFragment();

  // Preserve safe <style> blocks from <head> and <body>
  parsed.querySelectorAll("style").forEach((styleEl) => {
    let css = styleEl.textContent || "";
    css = rewriteCssRemoteUrls(css, allowRemoteImages, useImageProxy);
    css = css.replace(/@import[^;]+;?/gi, "");
    if (css.trim()) {
      const safeStyle = document.createElement("style");
      safeStyle.textContent = css;
      frag.appendChild(safeStyle);
    }
    styleEl.remove();
  });

  const walk = (root: Element) => {
    const children = Array.from(root.children);
    for (const el of children) {
      const tag = el.tagName.toLowerCase();
      if (DANGEROUS_TAGS.has(tag)) {
        el.remove();
        continue;
      }

      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value || "";

        if (name.startsWith("on")) {
          el.removeAttribute(attr.name);
          continue;
        }

        if (
          (name === "href" ||
            name === "src" ||
            name === "xlink:href" ||
            name === "action" ||
            name === "formaction") &&
          isDangerousUrl(val)
        ) {
          el.removeAttribute(attr.name);
          continue;
        }

        if (name === "style") {
          const rewritten = rewriteCssRemoteUrls(val, allowRemoteImages, useImageProxy);
          if (rewritten !== val) {
            el.setAttribute("style", rewritten);
          }
        }

        if (name === "background") {
          const trimmedBg = val.trim();
          if (/^https?:\/\//i.test(trimmedBg) || trimmedBg.startsWith("//")) {
            if (!allowRemoteImages) {
              el.removeAttribute(attr.name);
            } else if (useImageProxy) {
              el.setAttribute("background", toProxiedImageUrl(trimmedBg, true));
            }
          }
        }
      }

      if (tag === "img") {
        el.setAttribute("referrerpolicy", "no-referrer");
        el.setAttribute("decoding", "async");
        el.setAttribute("loading", "lazy");
        const src = (el.getAttribute("src") || "").trim();
        const isRemote = /^https?:\/\//i.test(src) || src.startsWith("//");
        if (isRemote && isTrackingPixelImg(el, normalizeRemoteUrl(src))) {
          el.remove();
          continue;
        }
        if (!allowRemoteImages) {
          if (isRemote) {
            el.removeAttribute("src");
            el.removeAttribute("srcset");
            if (!el.getAttribute("alt")) {
              el.setAttribute("alt", "[Remote image blocked]");
            }
          }
        } else if (useImageProxy) {
          if (isRemote) {
            // Keep original URL so if a strict Akamai/WAF host (e.g. smbc-card.com) blocks proxy with 403, we fall back cleanly once
            el.setAttribute("data-orig-src", normalizeRemoteUrl(src));
            el.setAttribute("src", toProxiedImageUrl(src, true));
          }
          const srcset = el.getAttribute("srcset");
          if (srcset) {
            const rewrittenSrcset = srcset
              .split(",")
              .map((entry) => {
                const parts = entry.trim().split(/\s+/);
                if (parts.length === 0 || !parts[0]) return entry;
                if (/^https?:\/\//i.test(parts[0]) || parts[0].startsWith("//")) {
                  parts[0] = toProxiedImageUrl(parts[0], true);
                }
                return parts.join(" ");
              })
              .join(", ");
            el.setAttribute("srcset", rewrittenSrcset);
          }
        }
      }

      if (tag === "a") {
        const href = (el.getAttribute("href") || "").trim();
        if (href && !el.getAttribute("title")) {
          el.setAttribute("title", href);
        }
      }

      walk(el);
    }
  };

  if (parsed.body) {
    walk(parsed.body);
    while (parsed.body.firstChild) {
      frag.appendChild(document.adoptNode(parsed.body.firstChild));
    }
  }

  return frag;
}

const EmailBodyViewerInner = forwardRef<EmailBodyViewerHandle, EmailBodyViewerProps>(
  ({ messageId, bodyText, bodyHtml, isLoadingBody = false, onBodyContextMenu, onFocusViewer }, ref) => {
    const adapter = getPlatformAdapter();
    const hasHtml = Boolean(bodyHtml && bodyHtml.trim().length > 0);
    const [viewMode, setViewMode] = useState<"html" | "text">(
      () => loadEmailPreferences().defaultViewerMode
    );
    const [allowRemoteImages, setAllowRemoteImages] = useState(
      () => loadEmailPreferences().defaultRemoteImages
    );
    const [zoomPercent, setZoomPercent] = useState<number>(() => {
      try {
        const saved = Number(localStorage.getItem("marhhub_mail_viewer_zoom"));
        if (saved >= 50 && saved <= 250) return saved;
      } catch {}
      return loadEmailPreferences().defaultViewerZoom;
    });

    // Live-apply Viewer appearance changes when user clicks Apply in Preferences Window
    useEffect(() => {
      const onPrefsUpdated = () => {
        const p = loadEmailPreferences();
        setViewMode(p.defaultViewerMode);
        setAllowRemoteImages(p.defaultRemoteImages);
        setZoomPercent(p.defaultViewerZoom);
      };
      window.addEventListener("marhhub:prefs-updated", onPrefsUpdated);
      return () => window.removeEventListener("marhhub:prefs-updated", onPrefsUpdated);
    }, []);
    const [generalPrefs, setGeneralPrefs] = useState<AppGeneralPreferences>(() =>
      loadAppGeneralPreferences()
    );
    useEffect(() => {
      const syncGeneral = () => setGeneralPrefs(loadAppGeneralPreferences());
      window.addEventListener("marhhub:general-preferences-changed", syncGeneral);
      window.addEventListener("storage", syncGeneral);
      return () => {
        window.removeEventListener("marhhub:general-preferences-changed", syncGeneral);
        window.removeEventListener("storage", syncGeneral);
      };
    }, []);
    const resolvedEmailFontStack = useMemo(() => {
      const sample =
        bodyText && bodyText.trim().length > 0
          ? bodyText
          : (bodyHtml || "").replace(/<[^>]+>/g, " ");
      const lang = detectEmailLanguage(sample);
      return resolveEmailFontStack(generalPrefs, lang);
    }, [bodyText, bodyHtml, generalPrefs]);
    const [hoveredLink, setHoveredLink] = useState<{
      url: string;
      displayText?: string | null;
    } | null>(null);
    const [pendingLinkIntercept, setPendingLinkIntercept] =
      useState<LinkInterceptRequest | null>(null);

    const interceptOrOpenLink = useCallback(
      (url: string, displayText?: string | null) => {
        const trimmed = url.trim();
        if (!trimmed) return;
        if (/^(mailto:|tel:)/i.test(trimmed)) {
          adapter.openExternalUrl(trimmed);
          return;
        }
        const analysis = analyzeLinkSecurity(trimmed, displayText);
        if (shouldBypassLinkIntercept(analysis)) {
          adapter.openExternalUrl(trimmed);
          return;
        }
        setPendingLinkIntercept({
          url: trimmed,
          displayText: displayText?.trim() || null,
        });
      },
      [adapter]
    );
    const interceptOrOpenLinkRef = useRef(interceptOrOpenLink);
    interceptOrOpenLinkRef.current = interceptOrOpenLink;
    const [showFindBar, setShowFindBar] = useState(false);
    const [findQuery, setFindQuery] = useState("");
    const [findMatchCase, setFindMatchCase] = useState(false);
    const [findMatchCount, setFindMatchCount] = useState(0);
    const [findCurrentIndex, setFindCurrentIndex] = useState(0);
    const [findFocusTrigger, setFindFocusTrigger] = useState(0);
    const [htmlRenderSeq, setHtmlRenderSeq] = useState(0);
    const shadowHitsRef = useRef<HTMLElement[]>([]);
    const viewerRootRef = useRef<HTMLDivElement>(null);
    const htmlScrollRef = useRef<HTMLDivElement>(null);
    const shadowHostRef = useRef<HTMLDivElement>(null);
    const shadowRootRef = useRef<ShadowRoot | null>(null);
    const canvasRef = useRef<HTMLDivElement | null>(null);
    const zoomPercentRef = useRef<number>(zoomPercent);
    const textScrollRef = useRef<HTMLDivElement>(null);
    const onBodyContextMenuRef = useRef(onBodyContextMenu);
    const onFocusViewerRef = useRef(onFocusViewer);

    useEffect(() => {
      if (canvasRef.current) {
        canvasRef.current.style.fontFamily = resolvedEmailFontStack;
      }
    }, [resolvedEmailFontStack]);

    const adjustZoom = useCallback((deltaPercent: number) => {
      setZoomPercent((prev) => {
        const next = Math.min(250, Math.max(50, Math.round((prev + deltaPercent) / 10) * 10));
        try {
          localStorage.setItem("marhhub_mail_viewer_zoom", String(next));
        } catch {}
        return next;
      });
    }, []);

    const resetZoom = useCallback(() => {
      setZoomPercent(100);
      try {
        localStorage.setItem("marhhub_mail_viewer_zoom", "100");
      } catch {}
    }, []);

    useEffect(() => {
      onBodyContextMenuRef.current = onBodyContextMenu;
    }, [onBodyContextMenu]);

    useEffect(() => {
      onFocusViewerRef.current = onFocusViewer;
    }, [onFocusViewer]);

    const effectiveMode = hasHtml ? viewMode : "text";
    const cleanedText = useMemo(
      () => (effectiveMode === "text" && !isLoadingBody ? cleanDisplayPlainText(bodyText) : ""),
      [bodyText, effectiveMode, isLoadingBody]
    );

    const useImageProxy = adapter.env === "tauri-windows";

    const getActiveScrollContainer = useCallback((): HTMLDivElement | null => {
      return effectiveMode === "html" ? htmlScrollRef.current : textScrollRef.current;
    }, [effectiveMode]);

    useImperativeHandle(
      ref,
      () => ({
        scrollByLine: (direction: 1 | -1) => {
          const el = getActiveScrollContainer();
          if (el) {
            el.scrollBy({ top: direction * 64, behavior: "auto" });
          }
        },
        scrollByPage: (direction: 1 | -1) => {
          const el = getActiveScrollContainer();
          if (el) {
            const step = Math.max(180, Math.round(el.clientHeight * 0.85));
            el.scrollBy({ top: direction * step, behavior: "smooth" });
          }
        },
        scrollByHorizontalPage: (direction: 1 | -1) => {
          const el = getActiveScrollContainer();
          if (el) {
            const step = Math.max(180, Math.round(el.clientWidth * 0.85));
            el.scrollBy({ left: direction * step, behavior: "smooth" });
          }
        },
        scrollToEdge: (edge: "top" | "bottom") => {
          const el = getActiveScrollContainer();
          if (el) {
            el.scrollTo({ top: edge === "top" ? 0 : el.scrollHeight, behavior: "smooth" });
          }
        },
        adjustZoom,
        resetZoom,
        openFind: () => {
          setShowFindBar(true);
          setFindFocusTrigger((n) => n + 1);
        },
      }),
      [getActiveScrollContainer, adjustZoom, resetZoom]
    );

    useEffect(() => {
      setHoveredLink(null);
      if (htmlScrollRef.current) {
        htmlScrollRef.current.scrollTop = 0;
        htmlScrollRef.current.scrollLeft = 0;
      }
      if (textScrollRef.current) {
        textScrollRef.current.scrollTop = 0;
        textScrollRef.current.scrollLeft = 0;
      }
    }, [messageId, effectiveMode]);

    // Ctrl + Mouse Wheel zoom on the entire viewer container (works identically for HTML Shadow DOM & Plain Text)
    useEffect(() => {
      const el = viewerRootRef.current;
      if (!el) return;
      const onWheel = (e: WheelEvent) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        adjustZoom(e.deltaY < 0 ? 10 : -10);
      };
      el.addEventListener("wheel", onWheel, { passive: false, capture: true });
      return () => el.removeEventListener("wheel", onWheel, { capture: true });
    }, [adjustZoom]);

    // Attach Shadow DOM base shell & event listeners ONCE per mounted host
    useEffect(() => {
      const host = shadowHostRef.current;
      if (!host) return;
      const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
      shadowRootRef.current = shadow;

      if (!shadow.querySelector(".marhhub-email-canvas")) {
        const baseStyle = document.createElement("style");
        baseStyle.textContent = BASE_SHADOW_CSS;
        const canvas = document.createElement("div");
        canvas.className = "marhhub-email-canvas";
        canvas.style.zoom = `${zoomPercentRef.current}%`;
        canvas.style.fontFamily = resolvedEmailFontStack;
        shadow.replaceChildren(baseStyle, canvas);
        canvasRef.current = canvas;
      } else if (canvasRef.current) {
        canvasRef.current.style.fontFamily = resolvedEmailFontStack;
      } else {
        canvasRef.current = shadow.querySelector(".marhhub-email-canvas") as HTMLDivElement;
      }

      const findAnchorInfo = (
        target: EventTarget | null
      ): { href: string; displayText: string | null } | null => {
        const el = target instanceof Element ? target : (target as Node | null)?.parentElement;
        const anchor = el?.closest("a[href]") as HTMLAnchorElement | null;
        if (!anchor) return null;
        const raw = anchor.getAttribute("href")?.trim() || "";
        if (!raw || raw.startsWith("#")) return null;
        const href = anchor.href || raw;
        const displayText = anchor.textContent?.replace(/\s+/g, " ").trim() || null;
        return { href, displayText };
      };

      const handleMouseOver = (e: Event) => {
        const info = findAnchorInfo(e.target);
        if (info) {
          setHoveredLink({ url: info.href, displayText: info.displayText });
        }
      };

      const handleMouseOut = (e: Event) => {
        const me = e as MouseEvent;
        const fromInfo = findAnchorInfo(me.target);
        const toInfo = findAnchorInfo(me.relatedTarget);
        if (fromInfo && !toInfo) {
          setHoveredLink(null);
        }
      };

      const handleClick = (e: Event) => {
        const info = findAnchorInfo(e.target);
        if (info) {
          e.preventDefault();
          e.stopPropagation();
          interceptOrOpenLinkRef.current(info.href, info.displayText);
        }
      };

      const handleContextMenu = (e: Event) => {
        const me = e as MouseEvent;
        me.preventDefault();
        me.stopPropagation();
        const linkUrl = findAnchorInfo(me.target)?.href ?? null;
        const shadowSel = (
          shadow as unknown as { getSelection?: () => Selection | null }
        ).getSelection?.();
        const selectedText =
          shadowSel?.toString().trim() ||
          window.getSelection()?.toString().trim() ||
          null;
        onBodyContextMenuRef.current?.({
          x: me.clientX,
          y: me.clientY,
          linkUrl,
          selectedText,
        });
      };

      // Seamless 1-time fallback if a strict WAF host (e.g. Akamai on smbc-card.com) rejects the Rust proxy with 403
      const handleImgError = (e: Event) => {
        const target = e.target;
        if (target instanceof HTMLImageElement) {
          const orig = target.getAttribute("data-orig-src");
          if (orig) {
            target.removeAttribute("data-orig-src");
            target.removeAttribute("srcset");
            target.src = orig;
          }
        }
      };

      shadow.addEventListener("mouseover", handleMouseOver);
      shadow.addEventListener("mouseout", handleMouseOut);
      shadow.addEventListener("click", handleClick);
      shadow.addEventListener("contextmenu", handleContextMenu);
      shadow.addEventListener("error", handleImgError, true);

      return () => {
        shadow.removeEventListener("mouseover", handleMouseOver);
        shadow.removeEventListener("mouseout", handleMouseOut);
        shadow.removeEventListener("click", handleClick);
        shadow.removeEventListener("contextmenu", handleContextMenu);
        shadow.removeEventListener("error", handleImgError, true);
      };
    }, [adapter]);

    // Populate Shadow DOM canvas from cached DocumentFragment (single-pass parse on miss, 0-parse clone on hit!)
    useEffect(() => {
      if (effectiveMode !== "html" || isLoadingBody || !hasHtml || !bodyHtml) return;
      const canvas = canvasRef.current;
      if (!canvas) return;

      const cacheKey = messageId
        ? `${messageId}|${allowRemoteImages ? 1 : 0}|${useImageProxy ? 1 : 0}|${bodyHtml.length}`
        : null;

      let frag = cacheKey ? getCachedFragment(cacheKey) : null;
      if (!frag) {
        frag = buildSanitizedEmailFragment(bodyHtml, allowRemoteImages, useImageProxy);
        if (cacheKey) {
          putCachedFragment(cacheKey, frag);
        }
      }

      canvas.style.zoom = `${zoomPercentRef.current}%`;
      canvas.replaceChildren(frag.cloneNode(true));
      shadowHitsRef.current = [];
      setHtmlRenderSeq((n) => n + 1);
    }, [effectiveMode, isLoadingBody, hasHtml, bodyHtml, messageId, allowRemoteImages, useImageProxy]);

    // Highlight matches in Shadow DOM HTML mode
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (!showFindBar || !findQuery || effectiveMode !== "html" || isLoadingBody || !hasHtml) {
        unwrapShadowHighlights(canvas);
        shadowHitsRef.current = [];
        if (effectiveMode === "html") {
          setFindMatchCount(0);
          setFindCurrentIndex(0);
        }
        return;
      }
      const hits = highlightShadowMatches(canvas, findQuery, findMatchCase);
      shadowHitsRef.current = hits;
      setFindMatchCount(hits.length);
      setFindCurrentIndex(0);
      if (hits.length > 0) {
        hits[0].classList.add("marhhub-find-active");
        hits[0].scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
      }
    }, [showFindBar, findQuery, findMatchCase, effectiveMode, isLoadingBody, hasHtml, htmlRenderSeq]);

    // Update active match highlight & scroll when navigating Prev/Next
    useEffect(() => {
      if (!showFindBar || !findQuery || findMatchCount === 0) return;
      if (effectiveMode === "html") {
        const hits = shadowHitsRef.current;
        hits.forEach((el, idx) => {
          el.classList.toggle("marhhub-find-active", idx === findCurrentIndex);
        });
        hits[findCurrentIndex]?.scrollIntoView({
          block: "center",
          inline: "nearest",
          behavior: "smooth",
        });
      } else if (textScrollRef.current) {
        const activeMark = textScrollRef.current.querySelector(
          `[data-find-idx="${findCurrentIndex}"]`
        );
        activeMark?.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
      }
    }, [showFindBar, findQuery, findMatchCount, findCurrentIndex, effectiveMode]);

    // Count matches in Plain Text mode
    const plainTextMatchCount = useMemo(() => {
      if (!showFindBar || !findQuery || effectiveMode !== "text" || !cleanedText) return 0;
      const hay = findMatchCase ? cleanedText : cleanedText.toLowerCase();
      const needle = findMatchCase ? findQuery : findQuery.toLowerCase();
      let count = 0;
      let pos = hay.indexOf(needle);
      while (pos !== -1) {
        count++;
        pos = hay.indexOf(needle, pos + needle.length);
      }
      return count;
    }, [showFindBar, findQuery, findMatchCase, effectiveMode, cleanedText]);

    useEffect(() => {
      if (effectiveMode === "text") {
        setFindMatchCount(plainTextMatchCount);
        setFindCurrentIndex(0);
      }
    }, [effectiveMode, plainTextMatchCount, findQuery, findMatchCase]);

    const handleFindNext = useCallback(() => {
      if (findMatchCount === 0) return;
      setFindCurrentIndex((prev) => (prev + 1) % findMatchCount);
    }, [findMatchCount]);

    const handleFindPrev = useCallback(() => {
      if (findMatchCount === 0) return;
      setFindCurrentIndex((prev) => (prev - 1 + findMatchCount) % findMatchCount);
    }, [findMatchCount]);

    const handleCloseFind = useCallback(() => {
      setShowFindBar(false);
    }, []);

    // Update Shadow DOM zoom instantly without touching HTML nodes
    useEffect(() => {
      zoomPercentRef.current = zoomPercent;
      if (canvasRef.current) {
        canvasRef.current.style.zoom = `${zoomPercent}%`;
      }
    }, [zoomPercent]);

    // Render plain text with auto-detected clickable links + hover tooltip + right-click + Find highlights
    const renderedPlainText = useMemo(() => {
      if (!cleanedText) return null;
      const activeSearch = showFindBar && findQuery.length > 0;
      const needle = findMatchCase ? findQuery : findQuery.toLowerCase();
      let matchCursor = 0;

      const highlightSegment = (seg: string, keyPrefix: string): React.ReactNode => {
        if (!activeSearch || !needle) return seg;
        const hay = findMatchCase ? seg : seg.toLowerCase();
        let idx = hay.indexOf(needle);
        if (idx === -1) return seg;
        const nodes: React.ReactNode[] = [];
        let last = 0;
        while (idx !== -1) {
          if (idx > last) {
            nodes.push(seg.slice(last, idx));
          }
          const myIdx = matchCursor++;
          const isActive = myIdx === findCurrentIndex;
          nodes.push(
            <mark
              key={`${keyPrefix}-m-${myIdx}`}
              data-find-idx={myIdx}
              className={
                isActive
                  ? "bg-orange-400 text-slate-950 rounded-xs px-0.5 ring-1 ring-orange-600"
                  : "bg-yellow-300/90 text-slate-950 rounded-xs px-0.5"
              }
            >
              {seg.slice(idx, idx + findQuery.length)}
            </mark>
          );
          last = idx + findQuery.length;
          idx = hay.indexOf(needle, last);
        }
        if (last < seg.length) {
          nodes.push(seg.slice(last));
        }
        return nodes;
      };

      const parts = cleanedText.split(URL_REGEX);
      return parts.map((part, idx) => {
        if (part.match(/^https?:\/\//i)) {
          return (
            <a
              key={idx}
              href={part}
              title={part}
              onMouseEnter={() => setHoveredLink({ url: part, displayText: part })}
              onMouseLeave={() => setHoveredLink(null)}
              onClick={(e) => {
                e.preventDefault();
                interceptOrOpenLink(part, part);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const selectedText = window.getSelection()?.toString().trim() || null;
                onBodyContextMenuRef.current?.({
                  x: e.clientX,
                  y: e.clientY,
                  linkUrl: part,
                  selectedText,
                });
              }}
              className="text-sky-400 hover:text-sky-300 underline decoration-sky-500/50 break-all cursor-pointer"
            >
              {highlightSegment(part, `a-${idx}`)}
            </a>
          );
        }
        return <React.Fragment key={idx}>{highlightSegment(part, `t-${idx}`)}</React.Fragment>;
      });
    }, [cleanedText, interceptOrOpenLink, showFindBar, findQuery, findMatchCase, findCurrentIndex]);

    const hoveredLinkAnalysis = useMemo(() => {
      if (!hoveredLink) return null;
      return analyzeLinkSecurity(hoveredLink.url, hoveredLink.displayText);
    }, [hoveredLink]);

    const zoomControls = (
      <div className="inline-flex items-center gap-0.5 rounded-md bg-slate-950 border border-slate-800 p-0.5">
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
    );

    const showHtmlCanvas = !isLoadingBody && effectiveMode === "html" && hasHtml;
    const showPlainText = !isLoadingBody && !showHtmlCanvas;

    return (
      <div
        ref={viewerRootRef}
        className="relative flex-1 min-h-64 flex flex-col rounded-lg border border-slate-800 bg-slate-900/70 overflow-hidden"
      >
        {/* Unified Compact Viewer Control Bar (never unmounts when switching emails!) */}
        <div className="px-3 py-1.5 shrink-0 border-b border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-2">
          {hasHtml ? (
            <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-md border border-slate-800">
              <button
                type="button"
                onClick={() => setViewMode("html")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                  effectiveMode === "html"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                HTML
              </button>
              <button
                type="button"
                onClick={() => setViewMode("text")}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                  effectiveMode === "text"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <AlignLeft className="w-3.5 h-3.5" />
                Text
              </button>
            </div>
          ) : (
            <span className="text-[11px] font-medium text-slate-400">
              {isLoadingBody ? "Loading message..." : "Plain Text"}
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowFindBar((prev) => {
                  const next = !prev;
                  if (next) setFindFocusTrigger((n) => n + 1);
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium border transition cursor-pointer ${
                showFindBar
                  ? "bg-indigo-600 border-indigo-500 text-white"
                  : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white"
              }`}
              title="Find in Email (Ctrl+F)"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Find</span>
            </button>

            {zoomControls}

            {hasHtml && effectiveMode === "html" && (
              <button
                type="button"
                onClick={() => setAllowRemoteImages((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-[11px] font-medium border transition cursor-pointer ${
                  allowRemoteImages
                    ? "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                    : "bg-amber-500/15 border-amber-500/40 text-amber-300"
                }`}
                title="Toggle external remote images"
              >
                {allowRemoteImages ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    Images: On
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    Images: Blocked
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Body Area Wrapper (Hosts Modeless Find Bar) */}
        <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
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
            onClose={handleCloseFind}
            focusTrigger={findFocusTrigger}
          />

          {/* Loading indicator (no DOM teardown of ShadowRoot host!) */}
          {isLoadingBody && (
            <div className="flex-1 flex items-center justify-center gap-2 text-xs text-slate-400 bg-slate-950/40">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
              <span>Loading email body...</span>
            </div>
          )}

          {/* Persistent Shadow DOM HTML container (hidden via CSS when inactive -> zero ShadowRoot recreation!) */}
          <div
            ref={htmlScrollRef}
            onMouseDown={() => onFocusViewerRef.current?.()}
            className={`flex-1 min-h-0 w-full overflow-auto bg-white select-text ${
              showHtmlCanvas ? "block" : "hidden"
            }`}
          >
            <div ref={shadowHostRef} className="w-full min-h-full" />
          </div>

          {/* Plain Text container */}
          {showPlainText && (
            <div
              ref={textScrollRef}
              onMouseDown={() => onFocusViewerRef.current?.()}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const selectedText = window.getSelection()?.toString().trim() || null;
                onBodyContextMenuRef.current?.({
                  x: e.clientX,
                  y: e.clientY,
                  linkUrl: null,
                  selectedText,
                });
              }}
              style={{
                fontSize: `${Math.round((14 * zoomPercent) / 100)}px`,
                fontFamily: resolvedEmailFontStack,
              }}
              className="flex-1 overflow-auto p-4 text-slate-200 whitespace-pre-wrap leading-relaxed select-text"
            >
              {renderedPlainText}
            </div>
          )}
        </div>

        {/* Floating Link Preview Tooltip Bar (Chrome/Outlook style + Security Status) */}
        {hoveredLink && hoveredLinkAnalysis && (
          <div
            className={`absolute bottom-2 left-2 right-2 max-w-[92%] w-fit inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-mono shadow-xl pointer-events-none z-10 border ${
              hoveredLinkAnalysis.riskLevel === "danger"
                ? "bg-red-950/95 border-red-500/60 text-red-200"
                : hoveredLinkAnalysis.riskLevel === "warning"
                ? "bg-amber-950/95 border-amber-500/50 text-amber-200"
                : "bg-slate-950/95 border-slate-700 text-sky-300"
            }`}
          >
            {hoveredLinkAnalysis.riskLevel === "danger" ? (
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-red-400" />
            ) : hoveredLinkAnalysis.riskLevel === "warning" ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
            ) : (
              <Link2 className="w-3 h-3 shrink-0 text-sky-400" />
            )}
            {hoveredLinkAnalysis.findings.length > 0 && (
              <span
                className={`shrink-0 font-sans text-[10px] font-semibold px-1.5 py-0.2 rounded ${
                  hoveredLinkAnalysis.riskLevel === "danger"
                    ? "bg-red-500/25 text-red-200"
                    : "bg-amber-500/25 text-amber-200"
                }`}
              >
                {hoveredLinkAnalysis.findings[0].title}
              </span>
            )}
            <span className="truncate">{hoveredLink.url}</span>
          </div>
        )}

        {/* Just-In-Time Link Intercept Security Confirmation Modal */}
        <LinkInterceptModal
          request={pendingLinkIntercept}
          onClose={() => setPendingLinkIntercept(null)}
          onProceed={(targetUrl) => {
            setPendingLinkIntercept(null);
            adapter.openExternalUrl(targetUrl);
          }}
        />
      </div>
    );
  }
);

EmailBodyViewerInner.displayName = "EmailBodyViewer";

export const EmailBodyViewer = memo(EmailBodyViewerInner);
