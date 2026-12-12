import React, { useEffect, useRef } from "react";
import { ArrowDown, ArrowUp, Search, X } from "lucide-react";

export interface FindReplaceBarProps {
  open: boolean;
  query: string;
  onQueryChange: (q: string) => void;
  matchCase: boolean;
  onToggleMatchCase: () => void;
  matchCount: number;
  currentIndex: number;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
  allowReplace?: boolean;
  replaceText?: string;
  onReplaceTextChange?: (text: string) => void;
  onReplace?: (replaceText: string) => void;
  onReplaceAll?: (replaceText: string) => void;
  focusTrigger?: number;
}

export function parseSearchEscapeSequences(str: string): string {
  if (!str) return str;
  return str
    .replace(/\\\\/g, "\u0000")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\u0000/g, "\\");
}

export const FindReplaceBar: React.FC<FindReplaceBarProps> = ({
  open,
  query,
  onQueryChange,
  matchCase,
  onToggleMatchCase,
  matchCount,
  currentIndex,
  onNext,
  onPrev,
  onClose,
  allowReplace = false,
  replaceText = "",
  onReplaceTextChange,
  onReplace,
  onReplaceAll,
  focusTrigger = 0,
}) => {
  const findInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => {
        findInputRef.current?.focus();
        findInputRef.current?.select();
      });
    }
  }, [open, focusTrigger]);

  if (!open) return null;

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute top-2 right-3 z-30 w-80 sm:w-96 rounded-lg bg-slate-900/95 border border-slate-700 shadow-2xl p-2 flex flex-col gap-1.5 backdrop-blur-sm"
    >
      {/* Row 1: Find */}
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={findInputRef}
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (e.shiftKey) onPrev();
                else onNext();
              } else if (e.key === "F3") {
                e.preventDefault();
                if (e.shiftKey) onPrev();
                else onNext();
              } else if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Find..."
            className="w-full rounded bg-slate-950 border border-slate-700 pl-7 pr-6 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
          />
          {query && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => onQueryChange("")}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:text-slate-200 transition cursor-pointer"
              title="Clear"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap min-w-10 text-center">
          {matchCount > 0 ? `${currentIndex + 1}/${matchCount}` : "0/0"}
        </span>

        <button
          type="button"
          onClick={onToggleMatchCase}
          className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold border transition cursor-pointer ${
            matchCase
              ? "bg-indigo-600 border-indigo-500 text-white"
              : "bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200"
          }`}
          title="Match Case"
        >
          Aa
        </button>

        <button
          type="button"
          onClick={onPrev}
          disabled={matchCount === 0}
          className="p-1 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 transition cursor-pointer"
          title="Previous Match (Shift+Enter)"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={matchCount === 0}
          className="p-1 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 transition cursor-pointer"
          title="Next Match (Enter)"
        >
          <ArrowDown className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          title="Close (Esc)"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Row 2: Replace (Composer only, matching MarhNote MDToolbar) */}
      {allowReplace && (
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <input
              type="text"
              value={replaceText}
              onChange={(e) => onReplaceTextChange?.(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (e.shiftKey || e.ctrlKey) {
                    const target = e.currentTarget;
                    const start = target.selectionStart ?? replaceText.length;
                    const end = target.selectionEnd ?? replaceText.length;
                    const updated =
                      replaceText.substring(0, start) + "\\n" + replaceText.substring(end);
                    onReplaceTextChange?.(updated);
                    setTimeout(() => {
                      target.selectionStart = target.selectionEnd = start + 2;
                    }, 0);
                  } else {
                    onReplace?.(replaceText);
                  }
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  onClose();
                }
              }}
              placeholder="Replace... (\n newline, \t tab)"
              title="Replace text. Supports \n for newline, \t for tab. Press Shift+Enter to insert \n"
              className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 pr-6 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
            {replaceText && (
              <button
                type="button"
                tabIndex={-1}
                onClick={() => onReplaceTextChange?.("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:text-slate-200 transition cursor-pointer"
                title="Clear"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={matchCount === 0}
            onClick={() => onReplace?.(replaceText)}
            className="px-2 py-1 rounded text-[11px] font-medium bg-slate-800 hover:bg-indigo-600 border border-slate-700 hover:border-indigo-500 text-slate-200 hover:text-white disabled:opacity-35 whitespace-nowrap transition cursor-pointer"
            title="Replace current match (Enter)"
          >
            Replace
          </button>
          <button
            type="button"
            disabled={matchCount === 0}
            onClick={() => onReplaceAll?.(replaceText)}
            className="px-2 py-1 rounded text-[11px] font-medium bg-slate-800 hover:bg-indigo-600 border border-slate-700 hover:border-indigo-500 text-slate-200 hover:text-white disabled:opacity-35 whitespace-nowrap transition cursor-pointer"
            title="Replace all matches"
          >
            All
          </button>
        </div>
      )}
    </div>
  );
};
