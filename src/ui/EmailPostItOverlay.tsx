import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  GripHorizontal,
  Maximize2,
  Minimize2,
  Plus,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import type { EmailMemoRecord } from "../core/models";

export type PostItColor = "yellow" | "pink" | "sky" | "mint";

interface PostItLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  color: PostItColor;
  minimized: boolean;
}

interface DraftPostIt {
  tempId: string;
  content: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: PostItColor;
  createdPreview: string;
}

const LAYOUT_STORAGE_KEY = "marhhub.emailPostItLayout.v1";
const DEFAULT_W = 248;
const DEFAULT_H = 176;
const MIN_W = 190;
const MIN_H = 128;

const COLOR_STYLES: Record<
  PostItColor,
  {
    bg: string;
    header: string;
    border: string;
    text: string;
    muted: string;
    dot: string;
    textarea: string;
  }
> = {
  yellow: {
    bg: "bg-[#fef08a] text-stone-900",
    header: "bg-[#fde047] border-b border-amber-400/70 text-stone-800",
    border: "border-amber-400/90",
    text: "text-stone-900",
    muted: "text-stone-600",
    dot: "bg-[#facc15]",
    textarea: "bg-[#fef9c3]/80 text-stone-900 placeholder:text-stone-500 border-amber-400/70",
  },
  pink: {
    bg: "bg-[#fbcfe8] text-stone-900",
    header: "bg-[#f9a8d4] border-b border-pink-400/70 text-stone-800",
    border: "border-pink-400/90",
    text: "text-stone-900",
    muted: "text-stone-600",
    dot: "bg-[#f472b6]",
    textarea: "bg-[#fce7f3]/80 text-stone-900 placeholder:text-stone-500 border-pink-400/70",
  },
  sky: {
    bg: "bg-[#bae6fd] text-stone-900",
    header: "bg-[#7dd3fc] border-b border-sky-400/70 text-stone-800",
    border: "border-sky-400/90",
    text: "text-stone-900",
    muted: "text-stone-600",
    dot: "bg-[#38bdf8]",
    textarea: "bg-[#e0f2fe]/80 text-stone-900 placeholder:text-stone-500 border-sky-400/70",
  },
  mint: {
    bg: "bg-[#bbf7d0] text-stone-900",
    header: "bg-[#86efac] border-b border-emerald-400/70 text-stone-800",
    border: "border-emerald-400/90",
    text: "text-stone-900",
    muted: "text-stone-600",
    dot: "bg-[#4ade80]",
    textarea: "bg-[#dcfce7]/80 text-stone-900 placeholder:text-stone-500 border-emerald-400/70",
  },
};

const COLOR_ORDER: PostItColor[] = ["yellow", "pink", "sky", "mint"];

function readLayoutMap(): Record<string, PostItLayout> {
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeLayoutMap(map: Record<string, PostItLayout>): void {
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

function formatNowShort(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatIsoShort(iso: string): string {
  if (!iso) return "";
  return iso.slice(0, 16).replace("T", " ");
}

export interface EmailPostItOverlayProps {
  messageId: string;
  memos: EmailMemoRecord[];
  visible: boolean;
  createTrigger: number;
  onToggleVisible: (next: boolean) => void;
  onMemosChanged: () => void | Promise<void>;
  onToast?: (msg: string) => void;
}

export const EmailPostItOverlay: React.FC<EmailPostItOverlayProps> = ({
  messageId,
  memos,
  visible,
  createTrigger,
  onToggleVisible,
  onMemosChanged,
  onToast,
}) => {
  const adapter = getPlatformAdapter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [layouts, setLayouts] = useState<Record<string, PostItLayout>>(() => readLayoutMap());
  const [drafts, setDrafts] = useState<DraftPostIt[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [zOrder, setZOrder] = useState<string[]>([]);

  // Active pointer interaction (drag or resize) — renders an invisible shield over iframe
  const [interaction, setInteraction] = useState<{
    kind: "drag" | "resize";
    target: "memo" | "draft";
    id: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    originW: number;
    originH: number;
  } | null>(null);

  const prevCreateTriggerRef = useRef(createTrigger);
  const lastValidBoundsRef = useRef<{ width: number; height: number } | null>(null);
  const [containerBounds, setContainerBounds] = useState<{
    width: number;
    height: number;
  } | null>(null);

  // Observe real visible container size so tab switches (display:none -> visible)
  // and window resizes always restore the exact saved Post-it coordinates.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = (w: number, h: number) => {
      if (w <= 0 || h <= 0) return; // Ignore hidden (display:none) 0x0 transitions
      const next = { width: Math.round(w), height: Math.round(h) };
      lastValidBoundsRef.current = next;
      setContainerBounds((prev) =>
        prev && prev.width === next.width && prev.height === next.height ? prev : next
      );
    };

    updateSize(el.clientWidth, el.clientHeight);

    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          updateSize(width, height);
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, []);

  // Reset drafts/editing when switching email
  useEffect(() => {
    setDrafts([]);
    setEditingId(null);
    setEditingText("");
    setInteraction(null);
  }, [messageId]);

  const getContainerBounds = useCallback(() => {
    const el = containerRef.current;
    if (el && el.clientWidth > 0 && el.clientHeight > 0) {
      const live = { width: el.clientWidth, height: el.clientHeight };
      lastValidBoundsRef.current = live;
      return live;
    }
    if (containerBounds && containerBounds.width > 0 && containerBounds.height > 0) {
      return containerBounds;
    }
    if (lastValidBoundsRef.current) {
      return lastValidBoundsRef.current;
    }
    return null;
  }, [containerBounds]);

  const clampRect = useCallback(
    (x: number, y: number, w: number, h: number, minimized = false) => {
      const bounds = getContainerBounds();
      if (!bounds) {
        // Container is currently hidden (0x0) and not yet measured: keep saved coordinates intact
        return {
          x: Math.max(8, x),
          y: Math.max(8, y),
          w: Math.max(MIN_W, w),
          h: Math.max(MIN_H, h),
        };
      }
      const { width, height } = bounds;
      const clampedW = Math.min(Math.max(MIN_W, w), Math.max(MIN_W, width - 16));
      const clampedH = Math.min(Math.max(MIN_H, h), Math.max(MIN_H, height - 16));
      const effectiveH = minimized ? 34 : clampedH;
      const clampedX = Math.min(Math.max(8, x), Math.max(8, width - clampedW - 8));
      const clampedY = Math.min(Math.max(8, y), Math.max(8, height - effectiveH - 8));
      return { x: clampedX, y: clampedY, w: clampedW, h: clampedH };
    },
    [getContainerBounds]
  );

  const getDefaultPosition = useCallback(
    (index: number) => {
      const bounds = getContainerBounds() || { width: 640, height: 420 };
      const { width, height } = bounds;
      const cascade = (index % 5) * 26;
      const x = Math.max(12, width - DEFAULT_W - 18 - cascade);
      const y = Math.min(Math.max(12, 14 + cascade), Math.max(12, height - DEFAULT_H - 12));
      return { x, y, w: DEFAULT_W, h: DEFAULT_H };
    },
    [getContainerBounds]
  );

  const getMemoLayout = useCallback(
    (memoId: string, index: number): PostItLayout => {
      const existing = layouts[memoId];
      if (existing) {
        const clamped = clampRect(
          existing.x,
          existing.y,
          existing.w || DEFAULT_W,
          existing.h || DEFAULT_H,
          existing.minimized
        );
        return {
          ...existing,
          ...clamped,
        };
      }
      const pos = getDefaultPosition(index);
      return {
        ...pos,
        color: "yellow",
        minimized: false,
      };
    },
    [layouts, clampRect, getDefaultPosition]
  );

  const updateMemoLayout = useCallback(
    (memoId: string, patch: Partial<PostItLayout>, fallbackIndex = 0) => {
      setLayouts((prev) => {
        const current = prev[memoId] || {
          ...getDefaultPosition(fallbackIndex),
          color: "yellow" as PostItColor,
          minimized: false,
        };
        const merged: PostItLayout = { ...current, ...patch };
        const clamped = clampRect(
          merged.x,
          merged.y,
          merged.w,
          merged.h,
          merged.minimized
        );
        const next = {
          ...prev,
          [memoId]: {
            ...merged,
            ...clamped,
          },
        };
        writeLayoutMap(next);
        return next;
      });
    },
    [clampRect, getDefaultPosition]
  );

  const bringToFront = useCallback((id: string) => {
    setZOrder((prev) => {
      if (prev[prev.length - 1] === id) return prev;
      return [...prev.filter((k) => k !== id), id];
    });
  }, []);

  const spawnDraft = useCallback(() => {
    const idx = memos.length + drafts.length;
    const pos = getDefaultPosition(idx);
    const tempId = `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setDrafts((prev) => [
      ...prev,
      {
        tempId,
        content: "",
        x: pos.x,
        y: pos.y,
        w: pos.w,
        h: pos.h,
        color: "yellow",
        createdPreview: formatNowShort(),
      },
    ]);
    bringToFront(tempId);
  }, [memos.length, drafts.length, getDefaultPosition, bringToFront]);

  // Spawn a new draft Post-it whenever parent increments createTrigger
  useEffect(() => {
    if (createTrigger !== prevCreateTriggerRef.current) {
      prevCreateTriggerRef.current = createTrigger;
      spawnDraft();
    }
  }, [createTrigger, spawnDraft]);

  // Pointer drag / resize handling on window (works smoothly across iframes with shield)
  useEffect(() => {
    if (!interaction) return;

    const onMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - interaction.startClientX;
      const dy = e.clientY - interaction.startClientY;

      if (interaction.kind === "drag") {
        const nextX = interaction.originX + dx;
        const nextY = interaction.originY + dy;
        if (interaction.target === "memo") {
          setLayouts((prev) => {
            const cur = prev[interaction.id] || {
              x: interaction.originX,
              y: interaction.originY,
              w: interaction.originW,
              h: interaction.originH,
              color: "yellow" as PostItColor,
              minimized: false,
            };
            const clamped = clampRect(nextX, nextY, cur.w, cur.h, cur.minimized);
            return {
              ...prev,
              [interaction.id]: { ...cur, ...clamped },
            };
          });
        } else {
          setDrafts((prev) =>
            prev.map((d) => {
              if (d.tempId !== interaction.id) return d;
              const clamped = clampRect(nextX, nextY, d.w, d.h, false);
              return { ...d, x: clamped.x, y: clamped.y };
            })
          );
        }
      } else {
        const nextW = interaction.originW + dx;
        const nextH = interaction.originH + dy;
        if (interaction.target === "memo") {
          setLayouts((prev) => {
            const cur = prev[interaction.id] || {
              x: interaction.originX,
              y: interaction.originY,
              w: interaction.originW,
              h: interaction.originH,
              color: "yellow" as PostItColor,
              minimized: false,
            };
            const clamped = clampRect(cur.x, cur.y, nextW, nextH, false);
            return {
              ...prev,
              [interaction.id]: { ...cur, ...clamped },
            };
          });
        } else {
          setDrafts((prev) =>
            prev.map((d) => {
              if (d.tempId !== interaction.id) return d;
              const clamped = clampRect(d.x, d.y, nextW, nextH, false);
              return { ...d, w: clamped.w, h: clamped.h };
            })
          );
        }
      }
    };

    const onMouseUp = () => {
      if (interaction.target === "memo") {
        setLayouts((prev) => {
          writeLayoutMap(prev);
          return prev;
        });
      }
      setInteraction(null);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [interaction, clampRect]);

  const handleSaveDraft = async (draft: DraftPostIt) => {
    const text = draft.content.trim();
    if (!text || savingId) return;
    setSavingId(draft.tempId);
    try {
      const saved = await adapter.upsertEmailMemo(messageId, text);
      // Persist the draft's dragged position, size, and chosen color onto the new memo ID
      setLayouts((prev) => {
        const next = {
          ...prev,
          [saved.id]: {
            x: draft.x,
            y: draft.y,
            w: draft.w,
            h: draft.h,
            color: draft.color,
            minimized: false,
          },
        };
        writeLayoutMap(next);
        return next;
      });
      setDrafts((prev) => prev.filter((d) => d.tempId !== draft.tempId));
      await onMemosChanged();
      window.dispatchEvent(new CustomEvent("marhhub:email-memos-changed"));
      onToast?.("Post-it memo saved.");
    } catch (err) {
      onToast?.(`Failed to save memo: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveEdit = async (memo: EmailMemoRecord) => {
    const text = editingText.trim();
    if (!text || savingId) return;
    setSavingId(memo.id);
    try {
      await adapter.upsertEmailMemo(memo.messageId, text, memo.id);
      setEditingId(null);
      setEditingText("");
      await onMemosChanged();
      window.dispatchEvent(new CustomEvent("marhhub:email-memos-changed"));
      onToast?.("Post-it memo updated.");
    } catch (err) {
      onToast?.(`Failed to update memo: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteMemo = async (memoId: string) => {
    try {
      await adapter.deleteEmailMemo(memoId);
      setLayouts((prev) => {
        if (!prev[memoId]) return prev;
        const next = { ...prev };
        delete next[memoId];
        writeLayoutMap(next);
        return next;
      });
      if (editingId === memoId) {
        setEditingId(null);
        setEditingText("");
      }
      await onMemosChanged();
      window.dispatchEvent(new CustomEvent("marhhub:email-memos-changed"));
      onToast?.("Post-it memo deleted.");
    } catch (err) {
      onToast?.(`Failed to delete memo: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const totalCount = memos.length + drafts.length;

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
    >
      {/* Drag/Resize shield over iframe so mouse events never get swallowed */}
      {interaction && (
        <div
          className={`pointer-events-auto absolute inset-0 z-50 ${
            interaction.kind === "drag" ? "cursor-grabbing" : "cursor-nwse-resize"
          }`}
        />
      )}

      {/* Compact Floating Pill when Post-its are hidden but memos exist */}
      {!visible && memos.length > 0 && (
        <div className="pointer-events-auto absolute top-2.5 right-3 z-30 flex items-center gap-1 rounded-full bg-amber-300/95 text-stone-900 border border-amber-500/80 shadow-lg px-2.5 py-1 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => onToggleVisible(true)}
            className="inline-flex items-center gap-1.5 cursor-pointer hover:opacity-80"
            title="Show Post-it memos on this email"
          >
            <StickyNote className="w-3.5 h-3.5 text-amber-800 shrink-0" />
            <span>
              {memos.length} Post-it{memos.length > 1 ? "s" : ""}
            </span>
          </button>
          <span className="text-amber-700/60">|</span>
          <button
            type="button"
            onClick={() => {
              onToggleVisible(true);
              spawnDraft();
            }}
            className="p-0.5 rounded-full hover:bg-amber-400/70 cursor-pointer"
            title="New Post-it memo"
          >
            <Plus className="w-3 h-3 text-stone-900" />
          </button>
        </div>
      )}

      {/* Render Saved Memos as Draggable Post-it Notes */}
      {visible &&
        memos.map((memo, index) => {
          const layout = getMemoLayout(memo.id, index);
          const style = COLOR_STYLES[layout.color] || COLOR_STYLES.yellow;
          const isEditing = editingId === memo.id;
          const zIdx = 25 + Math.max(0, zOrder.indexOf(memo.id));

          return (
            <div
              key={memo.id}
              onMouseDown={() => bringToFront(memo.id)}
              style={{
                left: `${layout.x}px`,
                top: `${layout.y}px`,
                width: `${layout.w}px`,
                height: layout.minimized ? "auto" : `${layout.h}px`,
                zIndex: zIdx,
              }}
              className={`pointer-events-auto absolute flex flex-col rounded-md border shadow-xl transition-shadow ${style.bg} ${style.border}`}
            >
              {/* Draggable Post-it Header */}
              <div
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  const target = e.target as HTMLElement;
                  if (target.closest("button")) return;
                  e.preventDefault();
                  bringToFront(memo.id);
                  setInteraction({
                    kind: "drag",
                    target: "memo",
                    id: memo.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    originX: layout.x,
                    originY: layout.y,
                    originW: layout.w,
                    originH: layout.h,
                  });
                }}
                className={`shrink-0 flex items-center justify-between gap-1 px-2 py-1 rounded-t-md select-none cursor-grab active:cursor-grabbing ${style.header}`}
                title="Drag to move Post-it"
              >
                <div className="flex items-center gap-1 min-w-0">
                  <GripHorizontal className="w-3 h-3 opacity-60 shrink-0" />
                  <span className="text-[10px] font-mono font-semibold truncate">
                    {formatIsoShort(memo.createdAt)}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {/* Color Switcher Dots */}
                  {!layout.minimized && (
                    <div className="flex items-center gap-0.5 mr-0.5">
                      {COLOR_ORDER.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateMemoLayout(memo.id, { color: c }, index)}
                          className={`w-2.5 h-2.5 rounded-full border border-stone-700/40 cursor-pointer transition-transform hover:scale-125 ${
                            COLOR_STYLES[c].dot
                          } ${layout.color === c ? "ring-1 ring-stone-900 scale-110" : "opacity-75"}`}
                          title={`Color: ${c}`}
                        />
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      updateMemoLayout(memo.id, { minimized: !layout.minimized }, index)
                    }
                    className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                    title={layout.minimized ? "Expand Post-it" : "Minimize Post-it"}
                  >
                    {layout.minimized ? (
                      <Maximize2 className="w-3 h-3" />
                    ) : (
                      <Minimize2 className="w-3 h-3" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDeleteMemo(memo.id)}
                    className="p-0.5 rounded hover:bg-rose-500/25 text-stone-700 hover:text-rose-800 cursor-pointer"
                    title="Delete Post-it"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Post-it Body */}
              {!layout.minimized ? (
                <div className="relative flex-1 min-h-0 flex flex-col p-2">
                  {isEditing ? (
                    <div className="flex-1 min-h-0 flex flex-col gap-1.5">
                      <textarea
                        autoFocus
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                            e.preventDefault();
                            void handleSaveEdit(memo);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setEditingId(null);
                            setEditingText("");
                          }
                        }}
                        className={`flex-1 min-h-0 w-full rounded border px-1.5 py-1 text-xs leading-relaxed focus:outline-none resize-none ${style.textarea}`}
                      />
                      <div className="shrink-0 flex items-center justify-between gap-1">
                        <span className={`text-[9px] ${style.muted}`}>Ctrl+Enter to save</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditingText("");
                            }}
                            className="px-1.5 py-0.5 rounded bg-black/10 hover:bg-black/15 text-[10px] font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={!editingText.trim() || savingId === memo.id}
                            onClick={() => void handleSaveEdit(memo)}
                            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-stone-900 hover:bg-stone-800 disabled:opacity-40 text-amber-100 text-[10px] font-semibold cursor-pointer"
                          >
                            <Check className="w-2.5 h-2.5" />
                            Save
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => {
                        setEditingId(memo.id);
                        setEditingText(memo.content);
                      }}
                      title="Click to edit memo"
                      className={`flex-1 min-h-0 overflow-y-auto text-xs leading-relaxed whitespace-pre-wrap wrap-break-word cursor-text pr-1 ${style.text}`}
                    >
                      {memo.content}
                    </div>
                  )}

                  {/* Subtle Bottom-Right Resize Handle */}
                  <div
                    onMouseDown={(e) => {
                      if (e.button !== 0) return;
                      e.preventDefault();
                      e.stopPropagation();
                      bringToFront(memo.id);
                      setInteraction({
                        kind: "resize",
                        target: "memo",
                        id: memo.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        originX: layout.x,
                        originY: layout.y,
                        originW: layout.w,
                        originH: layout.h,
                      });
                    }}
                    title="Drag to resize"
                    className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 cursor-nwse-resize opacity-45 hover:opacity-90"
                    style={{
                      background:
                        "linear-gradient(135deg, transparent 50%, rgba(28,25,23,0.45) 50%, rgba(28,25,23,0.45) 65%, transparent 65%, transparent 78%, rgba(28,25,23,0.45) 78%)",
                    }}
                  />
                </div>
              ) : (
                <div
                  onClick={() => updateMemoLayout(memo.id, { minimized: false }, index)}
                  className="px-2 py-1 text-[11px] truncate opacity-85 cursor-pointer"
                  title="Click to expand Post-it"
                >
                  {memo.content}
                </div>
              )}
            </div>
          );
        })}

      {/* Render New Draft Post-it Notes */}
      {visible &&
        drafts.map((draft) => {
          const style = COLOR_STYLES[draft.color] || COLOR_STYLES.yellow;
          const zIdx = 30 + Math.max(0, zOrder.indexOf(draft.tempId));

          return (
            <div
              key={draft.tempId}
              onMouseDown={() => bringToFront(draft.tempId)}
              style={{
                left: `${draft.x}px`,
                top: `${draft.y}px`,
                width: `${draft.w}px`,
                height: `${draft.h}px`,
                zIndex: zIdx,
              }}
              className={`pointer-events-auto absolute flex flex-col rounded-md border-2 shadow-2xl ${style.bg} ${style.border}`}
            >
              {/* Draggable Draft Header */}
              <div
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  const target = e.target as HTMLElement;
                  if (target.closest("button")) return;
                  e.preventDefault();
                  bringToFront(draft.tempId);
                  setInteraction({
                    kind: "drag",
                    target: "draft",
                    id: draft.tempId,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    originX: draft.x,
                    originY: draft.y,
                    originW: draft.w,
                    originH: draft.h,
                  });
                }}
                className={`shrink-0 flex items-center justify-between gap-1 px-2 py-1 rounded-t-sm select-none cursor-grab active:cursor-grabbing ${style.header}`}
                title="Drag to move Post-it"
              >
                <div className="flex items-center gap-1 min-w-0">
                  <GripHorizontal className="w-3 h-3 opacity-60 shrink-0" />
                  <span className="text-[10px] font-mono font-semibold truncate">
                    New · {draft.createdPreview}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <div className="flex items-center gap-0.5 mr-0.5">
                    {COLOR_ORDER.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() =>
                          setDrafts((prev) =>
                            prev.map((d) =>
                              d.tempId === draft.tempId ? { ...d, color: c } : d
                            )
                          )
                        }
                        className={`w-2.5 h-2.5 rounded-full border border-stone-700/40 cursor-pointer transition-transform hover:scale-125 ${
                          COLOR_STYLES[c].dot
                        } ${draft.color === c ? "ring-1 ring-stone-900 scale-110" : "opacity-75"}`}
                        title={`Color: ${c}`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDrafts((prev) => prev.filter((d) => d.tempId !== draft.tempId))
                    }
                    className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                    title="Discard draft"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Draft Textarea */}
              <div className="relative flex-1 min-h-0 flex flex-col p-2 gap-1.5">
                <textarea
                  autoFocus
                  value={draft.content}
                  onChange={(e) =>
                    setDrafts((prev) =>
                      prev.map((d) =>
                        d.tempId === draft.tempId ? { ...d, content: e.target.value } : d
                      )
                    )
                  }
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                      e.preventDefault();
                      void handleSaveDraft(draft);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      setDrafts((prev) => prev.filter((d) => d.tempId !== draft.tempId));
                    }
                  }}
                  placeholder="Write a Post-it memo... (Ctrl+Enter to save)"
                  className={`flex-1 min-h-0 w-full rounded border px-1.5 py-1 text-xs leading-relaxed focus:outline-none resize-none ${style.textarea}`}
                />
                <div className="shrink-0 flex items-center justify-between gap-1">
                  <span className={`text-[9px] ${style.muted}`}>
                    Auto-timestamped
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setDrafts((prev) => prev.filter((d) => d.tempId !== draft.tempId))
                      }
                      className="px-1.5 py-0.5 rounded bg-black/10 hover:bg-black/15 text-[10px] font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!draft.content.trim() || savingId === draft.tempId}
                      onClick={() => void handleSaveDraft(draft)}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-stone-900 hover:bg-stone-800 disabled:opacity-40 text-amber-100 text-[10px] font-semibold cursor-pointer"
                    >
                      <Check className="w-2.5 h-2.5" />
                      {savingId === draft.tempId ? "Saving..." : "Save"}
                    </button>
                  </div>
                </div>

                {/* Resize Handle */}
                <div
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    e.stopPropagation();
                    bringToFront(draft.tempId);
                    setInteraction({
                      kind: "resize",
                      target: "draft",
                      id: draft.tempId,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      originX: draft.x,
                      originY: draft.y,
                      originW: draft.w,
                      originH: draft.h,
                    });
                  }}
                  title="Drag to resize"
                  className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 cursor-nwse-resize opacity-45 hover:opacity-90"
                  style={{
                    background:
                      "linear-gradient(135deg, transparent 50%, rgba(28,25,23,0.45) 50%, rgba(28,25,23,0.45) 65%, transparent 65%, transparent 78%, rgba(28,25,23,0.45) 78%)",
                  }}
                />
              </div>
            </div>
          );
        })}

      {/* Quick "+ Post-it" floating button at bottom-right when Post-its are visible and at least 1 exists */}
      {visible && totalCount > 0 && (
        <div className="pointer-events-auto absolute bottom-2.5 right-3 z-30 flex items-center gap-1">
          <button
            type="button"
            onClick={spawnDraft}
            className="inline-flex items-center gap-1 rounded-full bg-amber-300/95 hover:bg-amber-200 text-stone-900 border border-amber-500/80 shadow-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer"
            title="Add another Post-it memo"
          >
            <Plus className="w-3 h-3" />
            <span>Post-it</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleVisible(false)}
            className="inline-flex items-center gap-1 rounded-full bg-slate-900/85 hover:bg-slate-800 text-slate-200 border border-slate-700 shadow-md px-2 py-1 text-[10px] font-medium transition cursor-pointer"
            title="Hide Post-it memos temporarily"
          >
            Hide
          </button>
        </div>
      )}
    </div>
  );
};
