import React, { useEffect, useRef, useState } from "react";
import {
  Bold,
  Eraser,
  Highlighter,
  ImagePlus,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Palette,
  Quote,
  Redo2,
  Strikethrough,
  Table,
  Underline,
  Undo2,
} from "lucide-react";

export const RICH_HTML_FONT_SIZES = [10, 12, 14, 16, 18, 22, 28, 36];

export const RICH_HTML_TEXT_COLORS = [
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

export const RICH_HTML_BG_COLORS = [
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

export const RICH_HTML_PROSE_CLASS =
  "[&_h1]:text-2xl [&_h1]:font-bold [&_h1]:my-2.5 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:my-2 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:my-1.5 [&_h4]:text-base [&_h4]:font-semibold [&_h4]:my-1.5 [&_h5]:text-sm [&_h5]:font-semibold [&_h5]:my-1 [&_h6]:text-xs [&_h6]:font-semibold [&_h6]:text-slate-600 [&_h6]:my-1 [&_ul]:list-disc [&_ul]:pl-6 [&_ul_ul]:list-[circle] [&_ul_ul_ul]:list-[square] [&_ol]:list-decimal [&_ol]:pl-6 [&_ol_ol]:list-[lower-alpha] [&_ol_ol_ol]:list-[lower-roman] [&_blockquote]:border-l-4 [&_blockquote]:border-indigo-400 [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_a]:text-blue-600 [&_a]:underline [&_table]:border-collapse [&_table]:w-full [&_td]:border [&_td]:border-slate-300 [&_td]:p-1.5 [&_th]:border [&_th]:border-slate-300 [&_th]:p-1.5 [&_th]:bg-slate-100 [&_img]:max-w-full [&_img]:h-auto";

export function escapeRichHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function plainTextToRichHtml(text: string): string {
  if (!text) return "";
  return escapeRichHtml(text).replace(/\r\n|\n/g, "<br>");
}

interface RichHtmlEditorProps {
  editorRef?: React.RefObject<HTMLDivElement | null>;
  initialHtml?: string;
  /** When this key changes (e.g. switching accounts), editor innerHTML is force-synced to initialHtml. */
  syncKey?: string;
  onChange: (html: string, plainText: string) => void;
  onSendShortcut?: () => void;
  onZoomDelta?: (deltaPercent: number) => void;
  onZoomReset?: () => void;
  zoomPercent?: number;
  containerHeight?: number;
  popoverPlacement?: "up" | "down";
  placeholder?: string;
  compactToolbar?: boolean;
}

export const RichHtmlEditor: React.FC<RichHtmlEditorProps> = ({
  editorRef: externalRef,
  initialHtml,
  syncKey,
  onChange,
  onSendShortcut,
  onZoomDelta,
  onZoomReset,
  zoomPercent = 100,
  containerHeight,
  popoverPlacement = "down",
  placeholder = "Write or paste formatted HTML / tables / images... (Enter: new line · Ctrl+Enter: Send)",
  compactToolbar = false,
}) => {
  const internalRef = useRef<HTMLDivElement>(null);
  const wysiwygRef = externalRef || internalRef;
  const imageInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<Range | null>(null);

  const [fontSizePx, setFontSizePx] = useState(14);
  const [openPopover, setOpenPopover] = useState<
    "text-color" | "bg-color" | "table" | "link" | null
  >(null);
  const [tableHover, setTableHover] = useState({ rows: 3, cols: 3 });
  const [linkUrlInput, setLinkUrlInput] = useState("https://");
  const [linkTextInput, setLinkTextInput] = useState("");
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  const lastSyncKeyRef = useRef<string | undefined>(undefined);

  // Sync initialHtml on mount (when empty) or unconditionally whenever syncKey changes (e.g. account switch)
  useEffect(() => {
    const el = wysiwygRef.current;
    if (!el) return;
    if (syncKey !== undefined && lastSyncKeyRef.current !== syncKey) {
      lastSyncKeyRef.current = syncKey;
      el.innerHTML = initialHtml || "";
      return;
    }
    if (initialHtml && el.innerHTML.trim() === "") {
      el.innerHTML = initialHtml;
    }
  }, [initialHtml, syncKey, wysiwygRef]);

  // Close open formatting popover on outside mousedown
  useEffect(() => {
    if (!openPopover) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest("[data-rich-popover='true']")) return;
      setOpenPopover(null);
    };
    window.addEventListener("mousedown", onDocDown);
    return () => window.removeEventListener("mousedown", onDocDown);
  }, [openPopover]);

  const emitChange = () => {
    const el = wysiwygRef.current;
    if (!el) return;
    onChange(el.innerHTML, el.innerText || "");
  };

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

  const execWysiwygCmd = (command: string, value?: string) => {
    const el = wysiwygRef.current;
    if (!el) return;
    restoreEditorSelection();
    document.execCommand(command, false, value);
    emitChange();
    saveEditorSelection();
  };

  const applyFontSize = (px: number) => {
    setFontSizePx(px);
    const el = wysiwygRef.current;
    if (!el) return;
    restoreEditorSelection();
    document.execCommand("fontSize", false, "7");
    const fonts = el.querySelectorAll('font[size="7"]');
    fonts.forEach((fontEl) => {
      const span = document.createElement("span");
      span.style.fontSize = `${px}px`;
      span.innerHTML = fontEl.innerHTML;
      fontEl.replaceWith(span);
    });
    emitChange();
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
    emitChange();
    setOpenPopover(null);
    saveEditorSelection();
  };

  const insertImageFiles = (files: FileList | File[]) => {
    const el = wysiwygRef.current;
    if (!el) return;
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (imageFiles.length === 0) return;

    imageFiles.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === "string" ? reader.result : null;
        if (!dataUrl || !wysiwygRef.current) return;
        restoreEditorSelection();
        const imgHtml = `<img src="${dataUrl}" alt="${escapeRichHtml(
          file.name
        )}" style="max-width:100%;height:auto;border-radius:4px;margin:6px 0;display:block;" /><p><br/></p>`;
        document.execCommand("insertHTML", false, imgHtml);
        emitChange();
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
    // If blockquote became completely empty, remove it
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
    emitChange();
    saveEditorSelection();
  };

  const handleToggleBlockquote = () => {
    const el = wysiwygRef.current;
    if (!el) return;
    restoreEditorSelection();
    const sel = window.getSelection();
    const bq = findClosestTag(sel?.anchorNode, ["BLOCKQUOTE"]);
    if (bq) {
      // Exit blockquote cleanly
      document.execCommand("formatBlock", false, "p");
      // If browser still kept it inside blockquote, break out manually
      const stillBq = findClosestTag(window.getSelection()?.anchorNode, ["BLOCKQUOTE"]);
      if (stillBq) {
        exitBlockquoteToParagraph(stillBq);
        return;
      }
      emitChange();
      saveEditorSelection();
      return;
    }
    document.execCommand("formatBlock", false, "blockquote");
    emitChange();
    saveEditorSelection();
  };

  const handleClearFormatting = () => {
    const el = wysiwygRef.current;
    if (!el) return;
    restoreEditorSelection();
    const sel = window.getSelection();
    if (sel && sel.isCollapsed && sel.anchorNode) {
      // No text selected: select the current block/line so Clear Formatting works immediately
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
    const bq = findClosestTag(window.getSelection()?.anchorNode, ["BLOCKQUOTE"]);
    if (bq) {
      document.execCommand("formatBlock", false, "p");
    } else {
      const heading = findClosestTag(window.getSelection()?.anchorNode, [
        "H1",
        "H2",
        "H3",
        "H4",
        "H5",
        "H6",
      ]);
      if (heading) {
        document.execCommand("formatBlock", false, "p");
      }
    }
    emitChange();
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
    const anchorHtml = `<a href="${escapeRichHtml(
      normalizedUrl
    )}" target="_blank" rel="noopener noreferrer">${escapeRichHtml(displayText)}</a>`;
    document.execCommand("insertHTML", false, anchorHtml);
    emitChange();
    setOpenPopover(null);
    saveEditorSelection();
  };

  const popoverPosClass =
    popoverPlacement === "up"
      ? "absolute left-0 bottom-full mb-1.5 z-40"
      : "absolute left-0 top-full mt-1.5 z-40";

  const btnPad = compactToolbar ? "p-1" : "p-1.5";

  return (
    <div className="flex-1 min-w-0 flex flex-col rounded-lg border border-indigo-500/60 overflow-visible bg-slate-900/95">
      {/* Full Composer-Grade Rich WYSIWYG Formatting Toolbar */}
      <div className="px-2 py-1 border-b border-slate-800 bg-slate-900/95 flex flex-wrap items-center gap-0.5 shrink-0 relative rounded-t-lg">
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            execWysiwygCmd("undo");
          }}
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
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
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
          title="Redo (Ctrl+Y)"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <div className="h-4 w-px bg-slate-800 mx-0.5" />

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
          {RICH_HTML_FONT_SIZES.map((sz) => (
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
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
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
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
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
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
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
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
          title="Strikethrough"
        >
          <Strikethrough className="w-3.5 h-3.5" />
        </button>

        <div className="h-4 w-px bg-slate-800 mx-0.5" />

        {/* Text Color Picker */}
        <div data-rich-popover="true" className="relative">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              saveEditorSelection();
              setOpenPopover((p) => (p === "text-color" ? null : "text-color"));
            }}
            className={`rounded ${btnPad} transition cursor-pointer ${openPopover === "text-color"
                ? "bg-indigo-600/30 text-white"
                : "text-slate-300 hover:text-white hover:bg-slate-800"
              }`}
            title="Font Color"
          >
            <Palette className="w-3.5 h-3.5 text-rose-400" />
          </button>
          {openPopover === "text-color" && (
            <div
              className={`${popoverPosClass} rounded-lg bg-slate-900 border border-slate-700 shadow-2xl p-2 w-44 space-y-2`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Font Color
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {RICH_HTML_TEXT_COLORS.map((col) => (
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

        {/* Highlight / Background Color Picker */}
        <div data-rich-popover="true" className="relative">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              saveEditorSelection();
              setOpenPopover((p) => (p === "bg-color" ? null : "bg-color"));
            }}
            className={`rounded ${btnPad} transition cursor-pointer ${openPopover === "bg-color"
                ? "bg-indigo-600/30 text-white"
                : "text-slate-300 hover:text-white hover:bg-slate-800"
              }`}
            title="Highlight / Background Color"
          >
            <Highlighter className="w-3.5 h-3.5 text-amber-300" />
          </button>
          {openPopover === "bg-color" && (
            <div
              className={`${popoverPosClass} rounded-lg bg-slate-900 border border-slate-700 shadow-2xl p-2 w-44 space-y-2`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Background Color
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {RICH_HTML_BG_COLORS.map((col) => (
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

        <div className="h-4 w-px bg-slate-800 mx-0.5" />

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            execWysiwygCmd("insertUnorderedList");
          }}
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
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
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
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
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
          title="Blockquote (Click again or press Enter on an empty line to exit)"
        >
          <Quote className="w-3.5 h-3.5" />
        </button>

        <div className="h-4 w-px bg-slate-800 mx-0.5" />

        {/* Interactive 6x6 Table Grid Picker */}
        <div data-rich-popover="true" className="relative">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              saveEditorSelection();
              setOpenPopover((p) => (p === "table" ? null : "table"));
            }}
            className={`rounded ${btnPad} transition cursor-pointer ${openPopover === "table"
                ? "bg-indigo-600/30 text-white"
                : "text-slate-300 hover:text-white hover:bg-slate-800"
              }`}
            title="Insert Table"
          >
            <Table className="w-3.5 h-3.5 text-sky-400" />
          </button>
          {openPopover === "table" && (
            <div
              className={`${popoverPosClass} w-max min-w-46 rounded-lg bg-slate-900 border border-slate-700 shadow-2xl p-3 space-y-2`}
            >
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

        {/* Insert Image (File Picker + Drag & Drop + Clipboard Paste) */}
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            saveEditorSelection();
            imageInputRef.current?.click();
          }}
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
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
        <div data-rich-popover="true" className="relative">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleOpenLinkDialog();
            }}
            className={`rounded ${btnPad} transition cursor-pointer ${openPopover === "link"
                ? "bg-indigo-600/30 text-white"
                : "text-slate-300 hover:text-white hover:bg-slate-800"
              }`}
            title="Insert Link"
          >
            <LinkIcon className="w-3.5 h-3.5" />
          </button>
          {openPopover === "link" && (
            <div
              className={`${popoverPosClass} w-72 rounded-lg bg-slate-900 border border-slate-700 shadow-2xl p-3 space-y-2.5`}
            >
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
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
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
          className={`rounded ${btnPad} text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer`}
          title="Clear Formatting — removes bold/color/heading/blockquote from selected text (or current line)"
        >
          <Eraser className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Rich ContentEditable Body (Drag & Drop Images + Clipboard Image Paste + Zoom) */}
      <div
        style={containerHeight ? { height: containerHeight } : undefined}
        onDragOver={(e) => {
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
          setIsDraggingImage(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            insertImageFiles(e.dataTransfer.files);
          }
        }}
        className={`relative overflow-y-auto bg-white text-slate-900 rounded-b-lg ${containerHeight ? "shrink-0" : "flex-1 min-h-0"
          }`}
      >
        <div
          ref={wysiwygRef}
          contentEditable
          suppressContentEditableWarning
          onInput={emitChange}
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
                emitChange();
                saveEditorSelection();
                return;
              }
            }
            // Exit Blockquote cleanly when pressing Enter on an empty line inside blockquote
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
                    if (block !== bq) {
                      block.remove();
                    }
                    exitBlockquoteToParagraph(bq);
                    return;
                  }
                }
              }
            }
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && onSendShortcut) {
              e.preventDefault();
              onSendShortcut();
            } else if (e.ctrlKey && (e.key === "=" || e.key === "+") && onZoomDelta) {
              e.preventDefault();
              onZoomDelta(10);
            } else if (e.ctrlKey && e.key === "-" && onZoomDelta) {
              e.preventDefault();
              onZoomDelta(-10);
            } else if (e.ctrlKey && e.key === "0" && onZoomReset) {
              e.preventDefault();
              onZoomReset();
            }
          }}
          data-placeholder={placeholder}
          style={{ zoom: `${zoomPercent}%` }}
          className={`min-h-full px-3 py-2 text-sm leading-relaxed focus:outline-none ${RICH_HTML_PROSE_CLASS}`}
        />
        {isDraggingImage && (
          <div className="pointer-events-none absolute inset-1.5 z-30 rounded-lg border-2 border-dashed border-indigo-500 bg-indigo-950/75 flex flex-col items-center justify-center gap-1.5 text-indigo-200">
            <ImagePlus className="w-6 h-6 text-indigo-400" />
            <div className="text-xs font-semibold">
              Drop image(s) here to insert inline
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
