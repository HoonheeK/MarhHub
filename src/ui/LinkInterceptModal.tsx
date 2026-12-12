import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import {
  addTrustedLinkDomain,
  analyzeLinkSecurity,
  type UrlRedirectResolution,
} from "../core/linkSecurity";

export interface LinkInterceptRequest {
  url: string;
  displayText?: string | null;
}

interface LinkInterceptModalProps {
  request: LinkInterceptRequest | null;
  onClose: () => void;
  onProceed: (targetUrl: string) => void;
}

export const LinkInterceptModal: React.FC<LinkInterceptModalProps> = ({
  request,
  onClose,
  onProceed,
}) => {
  const adapter = useMemo(() => getPlatformAdapter(), []);
  const [resolution, setResolution] = useState<UrlRedirectResolution | null>(null);
  const [isResolving, setIsResolving] = useState(false);
  const [trustDomain, setTrustDomain] = useState(false);
  const [copied, setCopied] = useState(false);

  const runResolve = useCallback(
    async (targetUrl: string) => {
      setIsResolving(true);
      try {
        const result = await adapter.resolveUrlRedirects(targetUrl);
        setResolution(result);
      } catch (err) {
        setResolution({
          originalUrl: targetUrl,
          finalUrl: targetUrl,
          hops: [targetUrl],
          redirectCount: 0,
          statusCode: null,
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        setIsResolving(false);
      }
    },
    [adapter]
  );

  // Reset state & auto-resolve shortened URLs when a new link is intercepted
  useEffect(() => {
    if (!request) {
      setResolution(null);
      setIsResolving(false);
      setTrustDomain(false);
      setCopied(false);
      return;
    }

    setResolution(null);
    setTrustDomain(false);
    setCopied(false);

    const initial = analyzeLinkSecurity(request.url, request.displayText, null);
    if (
      initial.isShortened &&
      !initial.isBlocked &&
      (initial.protocol === "http:" || initial.protocol === "https:")
    ) {
      let cancelled = false;
      setIsResolving(true);
      adapter
        .resolveUrlRedirects(request.url)
        .then((res) => {
          if (!cancelled) setResolution(res);
        })
        .catch((err) => {
          if (!cancelled) {
            setResolution({
              originalUrl: request.url,
              finalUrl: request.url,
              hops: [request.url],
              redirectCount: 0,
              statusCode: null,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        })
        .finally(() => {
          if (!cancelled) setIsResolving(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [request, adapter]);

  // Close on Escape
  useEffect(() => {
    if (!request) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [request, onClose]);

  const analysis = useMemo(() => {
    if (!request) return null;
    return analyzeLinkSecurity(request.url, request.displayText, resolution);
  }, [request, resolution]);

  if (!request || !analysis) return null;

  const canTrustDomain =
    !analysis.isBlocked &&
    analysis.riskLevel === "safe" &&
    !analysis.isShortened &&
    analysis.protocol === "https:" &&
    Boolean(analysis.effectiveRegistrableDomain);

  const canResolve =
    !analysis.isBlocked &&
    (analysis.protocol === "http:" || analysis.protocol === "https:");

  const targetUrlToOpen = analysis.effectiveUrl || analysis.rawUrl;

  const handleCopy = async () => {
    try {
      await adapter.copyToClipboard(targetUrlToOpen);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleProceed = () => {
    if (analysis.isBlocked) return;
    if (trustDomain && canTrustDomain && analysis.effectiveRegistrableDomain) {
      addTrustedLinkDomain(analysis.effectiveRegistrableDomain);
    }
    onProceed(targetUrlToOpen);
  };

  const headerStyle =
    analysis.riskLevel === "danger"
      ? {
        bg: "bg-red-950/60 border-red-800/70",
        iconBg: "bg-red-500/20 text-red-400 border-red-500/40",
        title: analysis.isBlocked ? "Dangerous Link Blocked" : "Suspicious or Spoofed Link Detected",
        subtitle: "Carefully verify the actual destination domain and security warnings before proceeding.",
      }
      : analysis.riskLevel === "warning"
        ? {
          bg: "bg-amber-950/50 border-amber-800/60",
          iconBg: "bg-amber-500/20 text-amber-300 border-amber-500/40",
          title: "Verify External Link Before Opening",
          subtitle: "Potential risks were detected. Make sure you trust the sender and destination.",
        }
        : {
          bg: "bg-slate-900 border-slate-800",
          iconBg: "bg-sky-500/15 text-sky-400 border-sky-500/35",
          title: "Opening External Website",
          subtitle: "Confirm that you trust the destination domain below before opening it in your browser.",
        };

  return (
    <div
      className="fixed inset-0 z-120 flex items-center justify-center bg-slate-950/75 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="External Link Security Check"
        className="w-full max-w-lg rounded-xl border border-slate-700/90 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Header */}
        <div className={`px-4 py-3.5 border-b flex items-start gap-3 ${headerStyle.bg}`}>
          <div
            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${headerStyle.iconBg}`}
          >
            {analysis.riskLevel === "danger" ? (
              <ShieldAlert className="w-5 h-5" />
            ) : analysis.riskLevel === "warning" ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <ShieldCheck className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-white leading-snug">
              {headerStyle.title}
            </h3>
            <p className="text-xs text-slate-300/90 mt-0.5 leading-relaxed">
              {headerStyle.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto">
          {/* Primary Destination Domain Card */}
          <div
            className={`rounded-lg border p-3 ${analysis.riskLevel === "danger"
                ? "bg-red-950/30 border-red-500/40"
                : analysis.riskLevel === "warning"
                  ? "bg-amber-950/25 border-amber-500/35"
                  : "bg-slate-950/80 border-slate-800"
              }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                {resolution && resolution.redirectCount > 0
                  ? "Final Destination Domain"
                  : "Destination Domain"}
              </span>
              {analysis.protocol && (
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${analysis.protocol === "https:"
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                    }`}
                >
                  {analysis.protocol.replace(":", "").toUpperCase()}
                </span>
              )}
            </div>

            <div className="text-base font-bold font-mono tracking-tight text-white break-all">
              {analysis.effectiveHostname || "(No Domain)"}
            </div>

            <div className="mt-2 rounded bg-slate-950/90 border border-slate-800/90 px-2.5 py-1.5 text-[11px] font-mono text-slate-300 break-all max-h-24 overflow-y-auto select-all">
              {targetUrlToOpen}
            </div>
          </div>

          {/* Visible Text vs Actual URL Comparison (when display text exists and differs from raw URL) */}
          {analysis.displayText &&
            analysis.displayText.toLowerCase() !== analysis.rawUrl.toLowerCase() && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs">
                <div className="text-[11px] font-medium text-slate-400 mb-0.5">
                  Displayed Link Text
                </div>
                <div className="text-slate-200 break-all font-medium">
                  {analysis.displayText}
                </div>
              </div>
            )}

          {/* Shortened URL / Redirect Resolution Status */}
          {canResolve && (
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Link2 className="w-3.5 h-3.5 text-sky-400" />
                  <span>Redirect Destination Preview</span>
                </div>
                <button
                  type="button"
                  disabled={isResolving}
                  onClick={() => void runResolve(request.url)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-50 transition cursor-pointer"
                >
                  {isResolving ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Resolving...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3 h-3" />
                      {resolution ? "Check Again" : "Preview Destination"}
                    </>
                  )}
                </button>
              </div>

              {isResolving && (
                <div className="flex items-center gap-2 text-xs text-sky-300/90 py-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Tracing redirect chain via background HTTP HEAD request...</span>
                </div>
              )}

              {!isResolving && resolution && (
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex items-center gap-2 text-slate-400">
                    <span>
                      Redirects:{" "}
                      <strong className="text-slate-200">{resolution.redirectCount}</strong>
                    </span>
                    {resolution.statusCode && (
                      <span className="font-mono text-slate-400">
                        (HTTP {resolution.statusCode})
                      </span>
                    )}
                  </div>

                  {resolution.hops.length > 1 && (
                    <div className="space-y-1 pt-1 border-t border-slate-800/80">
                      {resolution.hops.map((hop, idx) => (
                        <div
                          key={`${hop}-${idx}`}
                          className="flex items-start gap-1.5 font-mono text-[10.5px] leading-snug"
                        >
                          <span className="shrink-0 text-slate-500 w-4 text-right">
                            {idx === 0 ? "•" : <ArrowRight className="w-3 h-3 inline text-sky-400" />}
                          </span>
                          <span
                            className={`break-all ${idx === resolution.hops.length - 1
                                ? "text-emerald-300 font-semibold"
                                : "text-slate-400"
                              }`}
                          >
                            {hop}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Security Findings List */}
          {analysis.findings.length > 0 && (
            <div className="space-y-2">
              {analysis.findings.map((finding) => {
                const isDanger = finding.severity === "danger";
                return (
                  <div
                    key={finding.id}
                    className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2.5 ${isDanger
                        ? "bg-red-500/10 border-red-500/40 text-red-200"
                        : "bg-amber-500/10 border-amber-500/35 text-amber-200"
                      }`}
                  >
                    {isDanger ? (
                      <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold">{finding.title}</div>
                      <div className="text-[11px] opacity-90 mt-0.5 leading-relaxed">
                        {finding.detail}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Trust Domain Checkbox (Only for safe, non-shortened HTTPS links) */}
          {canTrustDomain && (
            <label className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-xs text-slate-300 cursor-pointer hover:bg-slate-800/40 transition select-none">
              <input
                type="checkbox"
                checked={trustDomain}
                onChange={(e) => setTrustDomain(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900 text-indigo-500 focus:ring-indigo-500 cursor-pointer"
              />
              <span>
                Always trust{" "}
                <strong className="font-mono text-sky-300">
                  {analysis.effectiveRegistrableDomain}
                </strong>{" "}
                and open without confirmation
              </span>
            </label>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-slate-800 bg-slate-950/70 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy URL
              </>
            )}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3.5 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
            >
              Cancel
            </button>

            {!analysis.isBlocked && (
              <button
                type="button"
                onClick={handleProceed}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${analysis.riskLevel === "danger"
                    ? "bg-red-600 hover:bg-red-500 text-white"
                    : analysis.riskLevel === "warning"
                      ? "bg-amber-600 hover:bg-amber-500 text-white"
                      : "bg-indigo-600 hover:bg-indigo-500 text-white"
                  }`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {analysis.riskLevel === "danger"
                  ? "Proceed Anyway"
                  : "Open in Browser"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
