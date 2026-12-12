import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Folder,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import { loadEmailPreferences } from "../core/emailPreferences";
import {
  createEmptyCondition,
  createEmptyMailRule,
  evaluateRuleOnMessage,
  executeMailRules,
  loadMailRuleConfig,
  MAIL_RULE_FIELD_OPTIONS,
  MAIL_RULE_OPERATOR_OPTIONS,
  ruleHasAction,
  saveMailRuleConfig,
  type MailRule,
  type MailRuleConfig,
  type MailRuleField,
  type MailRuleOperator,
} from "../core/mailRules";
import type { ConnectedAccount, MailFolder, UnifiedMessage } from "../core/models";
import { useHubStore } from "../core/useHubStore";
import {
  getAreaFontStyle,
  useAppGeneralPreferences,
} from "../core/generalPreferences";

interface MailRulesModalProps {
  open: boolean;
  standalone?: boolean;
  onClose: () => void;
  seedMessage?: UnifiedMessage | null;
  mailFolders: MailFolder[];
  folderPathLabels: Map<string, string>;
  accounts: ConnectedAccount[];
  currentFolderId: string;
  onToast?: (msg: string) => void;
}

type RunScope = "inbox" | "current" | "all";

export const MailRulesModal: React.FC<MailRulesModalProps> = ({
  open,
  standalone = false,
  onClose,
  seedMessage,
  mailFolders,
  folderPathLabels,
  accounts,
  currentFolderId,
  onToast,
}) => {
  const generalPrefs = useAppGeneralPreferences();
  const adapter = getPlatformAdapter();
  const { refreshMailWorkspace, showToast: storeShowToast } = useHubStore();
  const showToast = onToast || storeShowToast;
  const [isMaximized, setIsMaximized] = useState(false);

  const [config, setConfig] = useState<MailRuleConfig>(() => loadMailRuleConfig());
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [runScope, setRunScope] = useState<RunScope>("inbox");
  const [runningRuleId, setRunningRuleId] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [inboxPreviewMsgs, setInboxPreviewMsgs] = useState<UnifiedMessage[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Modeless draggable window position (clamped to viewport)
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: Math.max(24, Math.round((window.innerWidth - 920) / 2)),
    y: Math.max(48, Math.round((window.innerHeight - 620) / 2)),
  }));
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input, select, label, a")) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    const onMouseMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const nextX = Math.max(
        -500,
        Math.min(
          window.innerWidth - 160,
          dragRef.current.origX + (ev.clientX - dragRef.current.startX)
        )
      );
      const nextY = Math.max(
        36,
        Math.min(
          window.innerHeight - 64,
          dragRef.current.origY + (ev.clientY - dragRef.current.startY)
        )
      );
      setPos({ x: nextX, y: nextY });
    };
    const onMouseUp = () => {
      dragRef.current = null;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const customTags = useMemo(() => loadEmailPreferences().customTags, [open]);

  const customFolders = useMemo(
    () => mailFolders.filter((f) => !f.isSystem),
    [mailFolders]
  );

  // Reload config & optionally create a seeded rule when opened
  useEffect(() => {
    if (!open) return;
    const loaded = loadMailRuleConfig();
    if (seedMessage) {
      const addr = (seedMessage.senderAddress || "").trim();
      const senderLabel = (seedMessage.senderName || addr || "Sender").trim();
      const seeded = createEmptyMailRule({
        name: `From ${senderLabel.slice(0, 32)}`,
        field: addr.includes("@") ? "senderAddress" : "subject",
        value: addr.includes("@") ? addr : seedMessage.subject || "",
        moveToFolderId: customFolders[0]?.id || "",
      });
      const next: MailRuleConfig = {
        ...loaded,
        rules: [seeded, ...loaded.rules],
      };
      setConfig(next);
      saveMailRuleConfig(next);
      setSelectedRuleId(seeded.id);
    } else {
      setConfig(loaded);
      setSelectedRuleId((prev) =>
        prev && loaded.rules.some((r) => r.id === prev)
          ? prev
          : loaded.rules[0]?.id || null
      );
    }
  }, [open, seedMessage]);

  // Load Inbox messages for live match preview count
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingPreview(true);
    adapter
      .listMessages("inbox")
      .then((list) => {
        if (!cancelled) setInboxPreviewMsgs(list);
      })
      .catch(() => {
        if (!cancelled) setInboxPreviewMsgs([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, adapter]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const activeRule = useMemo(
    () => config.rules.find((r) => r.id === selectedRuleId) || null,
    [config.rules, selectedRuleId]
  );

  const activeRuleInboxMatchCount = useMemo(() => {
    if (!activeRule) return 0;
    return inboxPreviewMsgs.filter((m) => evaluateRuleOnMessage(activeRule, m)).length;
  }, [activeRule, inboxPreviewMsgs]);

  if (!open) return null;

  const persistConfig = (next: MailRuleConfig) => {
    setConfig(next);
    saveMailRuleConfig(next);
  };

  const updateRule = (ruleId: string, patch: Partial<MailRule>) => {
    persistConfig({
      ...config,
      rules: config.rules.map((r) =>
        r.id === ruleId
          ? { ...r, ...patch, updatedAt: new Date().toISOString() }
          : r
      ),
    });
  };

  const handleAddRule = () => {
    const fresh = createEmptyMailRule({
      name: `Rule ${config.rules.length + 1}`,
      moveToFolderId: customFolders[0]?.id || "",
    });
    persistConfig({
      ...config,
      rules: [...config.rules, fresh],
    });
    setSelectedRuleId(fresh.id);
  };

  const handleDeleteRule = (ruleId: string) => {
    const nextRules = config.rules.filter((r) => r.id !== ruleId);
    persistConfig({ ...config, rules: nextRules });
    if (selectedRuleId === ruleId) {
      setSelectedRuleId(nextRules[0]?.id || null);
    }
  };

  const handleMoveRulePriority = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= config.rules.length) return;
    const nextRules = [...config.rules];
    [nextRules[index], nextRules[target]] = [nextRules[target], nextRules[index]];
    persistConfig({ ...config, rules: nextRules });
  };

  const resolveFolderLabel = (folderId: string): string => {
    if (!folderId) return "(Do not move)";
    if (folderId === "archive") return "Archive";
    if (folderId === "spam") return "Spam";
    if (folderId === "trash") return "Trash";
    return folderPathLabels.get(folderId) || mailFolders.find((f) => f.id === folderId)?.name || folderId;
  };

  const fetchScopeMessages = async (scope: RunScope): Promise<UnifiedMessage[]> => {
    if (scope === "inbox") return adapter.listMessages("inbox");
    if (scope === "all") return adapter.listMessages("all");
    return adapter.listMessages(currentFolderId || "inbox");
  };

  const handleRunSingleRule = async (rule: MailRule) => {
    if (runningRuleId || runningAll) return;
    if (!ruleHasAction(rule)) {
      showToast(`Rule "${rule.name}" has no action configured yet.`);
      return;
    }
    setRunningRuleId(rule.id);
    try {
      const msgs = await fetchScopeMessages(runScope);
      // Force-enable just for this explicit manual run of the selected rule
      const summary = await executeMailRules(
        [{ ...rule, enabled: true }],
        msgs,
        adapter
      );
      await refreshMailWorkspace();
      if (standalone) {
        void adapter.emitMailRulesUpdated(true);
      }
      const freshInbox = await adapter.listMessages("inbox");
      setInboxPreviewMsgs(freshInbox);
      showToast(
        summary.matchedCount > 0
          ? `Rule "${rule.name}": matched ${summary.matchedCount} mail(s) (moved ${summary.movedCount}).`
          : `Rule "${rule.name}": 0 matching emails found.`
      );
    } catch (err: unknown) {
      showToast(
        `Rule run failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setRunningRuleId(null);
    }
  };

  const handleRunAllEnabledRules = async () => {
    if (runningRuleId || runningAll) return;
    const enabledCount = config.rules.filter((r) => r.enabled && ruleHasAction(r)).length;
    if (enabledCount === 0) {
      showToast("No enabled rules with actions to run.");
      return;
    }
    setRunningAll(true);
    try {
      const msgs = await fetchScopeMessages(runScope);
      const summary = await executeMailRules(config.rules, msgs, adapter);
      await refreshMailWorkspace();
      if (standalone) {
        void adapter.emitMailRulesUpdated(true);
      }
      const freshInbox = await adapter.listMessages("inbox");
      setInboxPreviewMsgs(freshInbox);
      showToast(
        summary.matchedCount > 0
          ? `Applied ${enabledCount} rule(s): matched ${summary.matchedCount} mail(s), moved ${summary.movedCount}.`
          : `Applied ${enabledCount} rule(s): 0 matching emails found.`
      );
    } catch (err: unknown) {
      showToast(
        `Rules execution failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setRunningAll(false);
    }
  };

  const modalContent = (
    <div
      style={
        standalone
          ? undefined
          : {
              left: `${pos.x}px`,
              top: `${pos.y}px`,
              width: "min(940px, calc(100vw - 32px))",
              height: "min(640px, calc(100vh - 64px))",
            }
      }
      className={
        standalone
          ? "h-screen w-screen bg-slate-900 border border-slate-800/90 flex flex-col overflow-hidden text-slate-100"
          : "fixed z-50 rounded-xl bg-slate-900 border border-indigo-500/50 shadow-[0_24px_64px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden text-slate-100 resize"
      }
    >
      {/* Draggable Modeless Header (Native OS Drag in standalone mode) */}
      <div
        onMouseDown={(e) => {
          if (standalone) {
            if (e.button !== 0) return;
            if ((e.target as HTMLElement).closest("button, input, select, label")) return;
            void adapter.startWindowDragging();
            return;
          }
          handleHeaderMouseDown(e);
        }}
        onDoubleClick={(e) => {
          if (!standalone) return;
          if ((e.target as HTMLElement).closest("button, input, select, label")) return;
          void adapter.toggleMaximizeWindow().then(() => {
            void adapter.isWindowMaximized().then((m) => setIsMaximized(m)).catch(() => {});
          });
        }}
        style={getAreaFontStyle(generalPrefs, "windowHeaders")}
        className="px-4 py-2.5 border-b border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-2.5 shrink-0 cursor-move select-none"
        title="Drag title bar to move Mail Rules window"
      >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-100 truncate">
                Mail Rules — Auto-Classify to My Folders
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Outlook-style conditions &amp; actions · Auto-apply on sync or run manually anytime
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1 text-[11px] text-slate-200 cursor-pointer select-none"
              title="Automatically apply enabled Auto rules to Inbox whenever Mail Sync completes"
            >
              <input
                type="checkbox"
                checked={config.autoApplyGlobal}
                onChange={(e) =>
                  persistConfig({ ...config, autoApplyGlobal: e.target.checked })
                }
                className="rounded border-slate-600 text-indigo-500 cursor-pointer"
              />
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>Auto-apply on Sync</span>
            </label>

            <select
              value={runScope}
              onChange={(e) => setRunScope(e.target.value as RunScope)}
              title="Target folder scope for manual rule execution"
              className="rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="inbox">Scope: Inbox</option>
              <option value="current">Scope: Current Folder</option>
              <option value="all">Scope: All Folders</option>
            </select>

            <button
              type="button"
              disabled={runningAll || runningRuleId !== null || config.rules.length === 0}
              onClick={() => void handleRunAllEnabledRules()}
              title="Manually run all enabled rules right now on the selected scope"
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-3 py-1 text-[11px] font-semibold text-white transition cursor-pointer"
            >
              {runningAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>Run All Rules</span>
            </button>

            {standalone && (
              <>
                <button
                  type="button"
                  onClick={() => void adapter.minimizeWindow()}
                  className="rounded-md p-1 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  title="Minimize"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void adapter.toggleMaximizeWindow().then(() => {
                      void adapter.isWindowMaximized().then((m) => setIsMaximized(m)).catch(() => {});
                    });
                  }}
                  className="rounded-md p-1 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  title={isMaximized ? "Restore" : "Maximize"}
                >
                  {isMaximized ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-slate-400 hover:text-white hover:bg-rose-600 transition cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Left Rules List + Right Rule Editor */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Column: Rules List */}
          <aside className="w-76 shrink-0 border-r border-slate-800 bg-slate-950/60 flex flex-col min-h-0">
            <div className="p-3 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Rules ({config.rules.length})
              </span>
              <button
                type="button"
                onClick={handleAddRule}
                className="inline-flex items-center gap-1 rounded-md bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white transition cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>New Rule</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-800/70">
              {config.rules.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 space-y-2.5">
                  <SlidersHorizontal className="w-7 h-7 text-slate-700 mx-auto" />
                  <div>No mail rules yet.</div>
                  <p className="text-[11px] leading-relaxed">
                    Create a rule to automatically classify emails into your My Folders by
                    sender, domain, subject, body, or attachment.
                  </p>
                  <button
                    type="button"
                    onClick={handleAddRule}
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Create First Rule
                  </button>
                </div>
              ) : (
                config.rules.map((rule, idx) => {
                  const selected = rule.id === selectedRuleId;
                  const targetLabel = resolveFolderLabel(rule.moveToFolderId);
                  return (
                    <div
                      key={rule.id}
                      onClick={() => setSelectedRuleId(rule.id)}
                      className={`group px-3 py-2.5 cursor-pointer transition select-none ${
                        selected
                          ? "bg-indigo-600/20 border-l-2 border-l-indigo-400"
                          : "hover:bg-slate-800/50 border-l-2 border-l-transparent"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <label
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer"
                          title={rule.enabled ? "Rule enabled" : "Rule disabled"}
                        >
                          <input
                            type="checkbox"
                            checked={rule.enabled}
                            onChange={(e) =>
                              updateRule(rule.id, { enabled: e.target.checked })
                            }
                            className="rounded border-slate-600 text-indigo-500 cursor-pointer shrink-0"
                          />
                          <span
                            className={`text-xs font-semibold truncate ${
                              rule.enabled ? "text-slate-100" : "text-slate-500 line-through"
                            }`}
                          >
                            {rule.name}
                          </span>
                        </label>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveRulePriority(idx, -1);
                            }}
                            title="Move Priority Up"
                            className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-slate-400 hover:text-white disabled:opacity-20 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === config.rules.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveRulePriority(idx, 1);
                            }}
                            title="Move Priority Down"
                            className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-slate-400 hover:text-white disabled:opacity-20 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={runningRuleId !== null || runningAll}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRunSingleRule(rule);
                            }}
                            title="Run this rule manually now"
                            className="rounded p-0.5 text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-35 cursor-pointer"
                          >
                            {runningRuleId === rule.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Play className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteRule(rule.id);
                            }}
                            title="Delete rule"
                            className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-1.5 pl-5 flex flex-wrap items-center gap-1 text-[10px]">
                        <span className="inline-flex items-center gap-1 rounded bg-slate-800 border border-slate-700 px-1.5 py-0.2 text-indigo-300 truncate max-w-44">
                          <Folder className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{targetLabel}</span>
                        </span>
                        {rule.autoApplyOnSync && (
                          <span className="rounded bg-amber-500/15 border border-amber-500/35 px-1.5 py-0.2 text-amber-300 font-medium">
                            Auto
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Column: Selected Rule Editor */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            {!activeRule ? (
              <div className="flex-1 flex flex-col items-center justify-center text-xs text-slate-500 gap-2 p-6">
                <SlidersHorizontal className="w-8 h-8 text-slate-700" />
                <div>Select a rule on the left or click &quot;New Rule&quot; to configure conditions.</div>
              </div>
            ) : (
              <>
                <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
                  {/* Rule Name & Toggles */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Rule Name
                        </label>
                        <input
                          type="text"
                          value={activeRule.name}
                          onChange={(e) =>
                            updateRule(activeRule.id, { name: e.target.value })
                          }
                          placeholder="e.g. Move GitHub Notifications to Dev Folder"
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 focus:border-indigo-500 px-3 py-1.5 text-xs font-semibold text-slate-100 focus:outline-none"
                        />
                      </div>

                      {/* Live Inbox Match Preview Pill */}
                      <div className="shrink-0 pt-5">
                        <span
                          className="inline-flex items-center gap-1.5 rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-[11px] font-mono text-sky-300"
                          title="Real-time preview against current Inbox messages"
                        >
                          {loadingPreview ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3 text-emerald-400" />
                          )}
                          <span>
                            Inbox Match: <strong>{activeRuleInboxMatchCount}</strong> /{" "}
                            {inboxPreviewMsgs.length}
                          </span>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeRule.enabled}
                          onChange={(e) =>
                            updateRule(activeRule.id, { enabled: e.target.checked })
                          }
                          className="rounded border-slate-600 text-indigo-500 cursor-pointer"
                        />
                        <span>Rule Enabled</span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeRule.autoApplyOnSync}
                          onChange={(e) =>
                            updateRule(activeRule.id, {
                              autoApplyOnSync: e.target.checked,
                            })
                          }
                          className="rounded border-slate-600 text-indigo-500 cursor-pointer"
                        />
                        <span>Auto-apply on Mail Sync</span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeRule.stopProcessingMoreRules}
                          onChange={(e) =>
                            updateRule(activeRule.id, {
                              stopProcessingMoreRules: e.target.checked,
                            })
                          }
                          className="rounded border-slate-600 text-indigo-500 cursor-pointer"
                        />
                        <span>Stop processing more rules</span>
                      </label>
                    </div>
                  </div>

                  {/* Step 1: Conditions */}
                  <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-100">
                          1. Conditions (When a message arrives that matches)
                        </span>
                        <div className="inline-flex items-center rounded-md bg-slate-900 border border-slate-700 p-0.5 text-[10px]">
                          <button
                            type="button"
                            onClick={() =>
                              updateRule(activeRule.id, { matchMode: "all" })
                            }
                            className={`rounded px-2 py-0.5 font-semibold cursor-pointer transition ${
                              activeRule.matchMode === "all"
                                ? "bg-indigo-600 text-white"
                                : "text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            ALL (AND)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateRule(activeRule.id, { matchMode: "any" })
                            }
                            className={`rounded px-2 py-0.5 font-semibold cursor-pointer transition ${
                              activeRule.matchMode === "any"
                                ? "bg-indigo-600 text-white"
                                : "text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            ANY (OR)
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          updateRule(activeRule.id, {
                            conditions: [...activeRule.conditions, createEmptyCondition()],
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-[11px] font-medium text-indigo-300 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Condition</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {activeRule.conditions.map((cond) => {
                        const fieldMeta =
                          MAIL_RULE_FIELD_OPTIONS.find((f) => f.id === cond.field) ||
                          MAIL_RULE_FIELD_OPTIONS[0];
                        return (
                          <div
                            key={cond.id}
                            className="flex flex-wrap sm:flex-nowrap items-center gap-2"
                          >
                            <select
                              value={cond.field}
                              onChange={(e) => {
                                const nextField = e.target.value as MailRuleField;
                                const nextMeta = MAIL_RULE_FIELD_OPTIONS.find(
                                  (f) => f.id === nextField
                                );
                                updateRule(activeRule.id, {
                                  conditions: activeRule.conditions.map((c) =>
                                    c.id === cond.id
                                      ? {
                                          ...c,
                                          field: nextField,
                                          value:
                                            nextMeta?.kind === "boolean"
                                              ? "yes"
                                              : nextMeta?.kind === "account"
                                                ? accounts[0]?.id || ""
                                                : c.value,
                                        }
                                      : c
                                  ),
                                });
                              }}
                              className="w-44 shrink-0 rounded-md bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                            >
                              {MAIL_RULE_FIELD_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>

                            {fieldMeta.kind === "text" && (
                              <select
                                value={cond.operator}
                                onChange={(e) =>
                                  updateRule(activeRule.id, {
                                    conditions: activeRule.conditions.map((c) =>
                                      c.id === cond.id
                                        ? {
                                            ...c,
                                            operator: e.target.value as MailRuleOperator,
                                          }
                                        : c
                                    ),
                                  })
                                }
                                className="w-36 shrink-0 rounded-md bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                              >
                                {MAIL_RULE_OPERATOR_OPTIONS.map((op) => (
                                  <option key={op.id} value={op.id}>
                                    {op.label}
                                  </option>
                                ))}
                              </select>
                            )}

                            {fieldMeta.kind === "boolean" ? (
                              <select
                                value={cond.value === "no" ? "no" : "yes"}
                                onChange={(e) =>
                                  updateRule(activeRule.id, {
                                    conditions: activeRule.conditions.map((c) =>
                                      c.id === cond.id
                                        ? { ...c, value: e.target.value }
                                        : c
                                    ),
                                  })
                                }
                                className="flex-1 min-w-0 rounded-md bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                              >
                                <option value="yes">Yes (Has attachment)</option>
                                <option value="no">No (No attachment)</option>
                              </select>
                            ) : fieldMeta.kind === "account" ? (
                              <select
                                value={cond.value}
                                onChange={(e) =>
                                  updateRule(activeRule.id, {
                                    conditions: activeRule.conditions.map((c) =>
                                      c.id === cond.id
                                        ? { ...c, value: e.target.value }
                                        : c
                                    ),
                                  })
                                }
                                className="flex-1 min-w-0 rounded-md bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                              >
                                <option value="">Select account...</option>
                                {accounts.map((acc) => (
                                  <option key={acc.id} value={acc.id}>
                                    {acc.email} ({acc.provider})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={cond.value}
                                onChange={(e) =>
                                  updateRule(activeRule.id, {
                                    conditions: activeRule.conditions.map((c) =>
                                      c.id === cond.id
                                        ? { ...c, value: e.target.value }
                                        : c
                                    ),
                                  })
                                }
                                placeholder={
                                  fieldMeta.placeholder ||
                                  "Separate multiple keywords with comma (,)"
                                }
                                className="flex-1 min-w-0 rounded-md bg-slate-900 border border-slate-700 focus:border-indigo-500 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                              />
                            )}

                            <button
                              type="button"
                              disabled={activeRule.conditions.length <= 1}
                              onClick={() =>
                                updateRule(activeRule.id, {
                                  conditions: activeRule.conditions.filter(
                                    (c) => c.id !== cond.id
                                  ),
                                })
                              }
                              title="Remove condition"
                              className="rounded p-1.5 text-slate-500 hover:text-rose-400 hover:bg-slate-800 disabled:opacity-25 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Tip: Separate multiple keywords with a comma (<code>,</code>) or semicolon (<code>;</code>) to match any of them in one condition.
                    </div>
                  </div>

                  {/* Step 2: Actions */}
                  <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-3">
                    <div className="text-xs font-bold text-slate-100">
                      2. Actions (Do the following)
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Move to My Folder / System Folder
                        </label>
                        <select
                          value={activeRule.moveToFolderId}
                          onChange={(e) =>
                            updateRule(activeRule.id, {
                              moveToFolderId: e.target.value,
                            })
                          }
                          className="w-full rounded-md bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                        >
                          <option value="">(Do not move)</option>
                          {customFolders.length > 0 && (
                            <optgroup label="My Folders">
                              {customFolders.map((cf) => (
                                <option key={cf.id} value={cf.id}>
                                  {folderPathLabels.get(cf.id) || cf.name}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          <optgroup label="System Folders">
                            <option value="archive">Archive</option>
                            <option value="spam">Spam</option>
                            <option value="trash">Trash</option>
                          </optgroup>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Add Tag (Optional)
                        </label>
                        <select
                          value={activeRule.addTag}
                          onChange={(e) =>
                            updateRule(activeRule.id, { addTag: e.target.value })
                          }
                          className="w-full rounded-md bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                        >
                          <option value="">(No tag)</option>
                          {customTags.map((t) => (
                            <option key={t.name} value={t.name}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
                      <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeRule.markAsRead}
                          onChange={(e) =>
                            updateRule(activeRule.id, { markAsRead: e.target.checked })
                          }
                          className="rounded border-slate-600 text-indigo-500 cursor-pointer"
                        />
                        <span>Mark as Read</span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeRule.markAsStarred}
                          onChange={(e) =>
                            updateRule(activeRule.id, {
                              markAsStarred: e.target.checked,
                            })
                          }
                          className="rounded border-slate-600 text-indigo-500 cursor-pointer"
                        />
                        <span>Star / Flag as Important</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Editor Footer: Manual Run This Rule + Close */}
                <div className="px-5 py-3 border-t border-slate-800 bg-slate-900 flex items-center justify-between gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={runningRuleId !== null || runningAll || !ruleHasAction(activeRule)}
                    onClick={() => void handleRunSingleRule(activeRule)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    {runningRuleId === activeRule.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>
                      Run This Rule Now ({runScope === "inbox" ? "Inbox" : runScope === "all" ? "All Folders" : "Current Folder"})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-md bg-slate-800 hover:bg-slate-700 px-4 py-1.5 text-xs font-semibold text-slate-200 transition cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
    </div>
  );

  return standalone ? modalContent : createPortal(modalContent, document.body);
};
