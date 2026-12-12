import React, { useState } from "react";
import { AlertCircle, Check, Copy, X } from "lucide-react";
import {
  copyTextGuaranteed,
  formatErrorClipboardPayload,
  type AppErrorRecord,
} from "../core/errorUtils";

export const CopyableErrorBox: React.FC<{
  error: AppErrorRecord;
  onDismiss?: () => void;
  className?: string;
}> = ({ error, onDismiss, className = "" }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const payload = formatErrorClipboardPayload(error);
    const ok = await copyTextGuaranteed(payload);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div
      className={`rounded-xl bg-rose-950/90 border border-rose-500/50 p-3.5 text-xs text-rose-100 shadow-2xl space-y-2 select-text ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-1.5 font-bold text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{error.title}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md bg-rose-900/80 hover:bg-rose-800 border border-rose-400/40 px-2.5 py-1 text-[11px] font-semibold text-white transition cursor-pointer"
            title="Copy full error diagnostic to clipboard"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy Error
              </>
            )}
          </button>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-md p-1 text-rose-300 hover:text-white hover:bg-rose-900/60 transition cursor-pointer"
              title="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {error.context && (
        <div className="text-[11px] text-rose-300/90 font-mono break-all">
          Context: {error.context}
        </div>
      )}

      <pre className="rounded-lg bg-slate-950/85 border border-rose-500/25 p-2.5 text-[11px] text-rose-100 font-mono whitespace-pre-wrap break-all max-h-40 overflow-y-auto select-text">
        {error.detail}
      </pre>
    </div>
  );
};
