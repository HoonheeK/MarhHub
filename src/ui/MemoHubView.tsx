import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ExternalLink,
  GitBranch,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import {
  detectEmailLanguage,
  loadAppGeneralPreferences,
  resolveEmailFontStack,
  type AppGeneralPreferences,
} from "../core/generalPreferences";
import type { EmailMemoRecord, ProviderType, UnifiedMessage } from "../core/models";
import { useHubStore } from "../core/useHubStore";
import { EmailBodyViewer } from "./EmailBodyViewer";
import { ProviderBadge } from "./ProviderBadge";

interface MemoHubViewProps {
  isActive: boolean;
}

function formatTs(iso: string): string {
  if (!iso) return "";
  return iso.slice(0, 16).replace("T", " ");
}

function formatFolderName(folderId: string): string {
  const f = (folderId || "inbox").toLowerCase();
  if (f === "inbox") return "Inbox";
  if (f === "sent") return "Sent";
  if (f === "draft") return "Drafts";
  if (f === "archive") return "Archive";
  if (f === "saved") return "Saved";
  if (f === "spam") return "Spam";
  if (f === "trash") return "Trash";
  return folderId;
}

type MemoViewMode = "card" | "list";
type MemoSortField = "memoDate" | "emailDate" | "subject" | "memo" | "sender";
type MemoSortDir = "asc" | "desc";

const VIEW_MODE_STORAGE_KEY = "marhhub.memoHubViewMode.v1";

function loadViewMode(): MemoViewMode {
  try {
    const v = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return v === "list" ? "list" : "card";
  } catch {
    return "card";
  }
}

export const MemoHubView: React.FC<MemoHubViewProps> = ({ isActive }) => {
  const adapter = getPlatformAdapter();
  const { setCommChannel, setFolderFilter, setSelectedMessageId, showToast } = useHubStore();

  const [memos, setMemos] = useState<EmailMemoRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<MemoViewMode>(() => loadViewMode());
  const [sortField, setSortField] = useState<MemoSortField>("memoDate");
  const [sortDir, setSortDir] = useState<MemoSortDir>("desc");
  const [selectedMemoId, setSelectedMemoId] = useState<string | null>(null);
  const [linkedEmail, setLinkedEmail] = useState<UnifiedMessage | null>(null);
  const [loadingEmail, setLoadingEmail] = useState(false);

  const handleChangeViewMode = (mode: MemoViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  };

  const handleToggleSort = (field: MemoSortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortField(field);
      setSortDir(field === "memoDate" || field === "emailDate" ? "desc" : "asc");
    }
  };

  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState("");
  const [saving, setSaving] = useState(false);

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

  const emailFontByLang = useMemo(
    () => ({
      latin: resolveEmailFontStack(generalPrefs, "latin"),
      ko: resolveEmailFontStack(generalPrefs, "ko"),
      ja: resolveEmailFontStack(generalPrefs, "ja"),
      zh: resolveEmailFontStack(generalPrefs, "zh"),
    }),
    [generalPrefs]
  );

  const loadMemos = useCallback(async () => {
    setLoading(true);
    try {
      const list = await adapter.listEmailMemos();
      setMemos(list);
      setSelectedMemoId((prev) => {
        if (prev && list.some((m) => m.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      showToast(
        `Failed to load memos: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setLoading(false);
    }
  }, [adapter, showToast]);

  useEffect(() => {
    if (isActive) {
      void loadMemos();
    }
  }, [isActive, loadMemos]);

  useEffect(() => {
    const onChanged = () => {
      void loadMemos();
    };
    window.addEventListener("marhhub:email-memos-changed", onChanged);
    return () => window.removeEventListener("marhhub:email-memos-changed", onChanged);
  }, [loadMemos]);

  const filteredMemos = useMemo(() => {
    const terms = searchQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const matched =
      terms.length === 0
        ? memos
        : memos.filter((m) => {
            const haystack = [
              m.content,
              m.messageSubject,
              m.messageSenderName,
              m.messageSenderAddress,
              formatTs(m.createdAt),
              formatTs(m.updatedAt),
              formatTs(m.messageReceivedAt),
              formatFolderName(m.messageTriageFolder),
              m.messageProvider,
            ]
              .join(" ")
              .toLowerCase();
            return terms.every((t) => haystack.includes(t));
          });

    const dir = sortDir === "asc" ? 1 : -1;
    return [...matched].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "memoDate":
          cmp = (a.updatedAt || a.createdAt).localeCompare(b.updatedAt || b.createdAt);
          break;
        case "emailDate":
          cmp = (a.messageReceivedAt || "").localeCompare(b.messageReceivedAt || "");
          break;
        case "subject":
          cmp = (a.messageSubject || "").localeCompare(b.messageSubject || "", undefined, {
            sensitivity: "base",
          });
          break;
        case "memo":
          cmp = (a.content || "").localeCompare(b.content || "", undefined, {
            sensitivity: "base",
          });
          break;
        case "sender":
          cmp = (a.messageSenderName || a.messageSenderAddress || "").localeCompare(
            b.messageSenderName || b.messageSenderAddress || "",
            undefined,
            { sensitivity: "base" }
          );
          break;
      }
      if (cmp !== 0) return cmp * dir;
      return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
    });
  }, [memos, searchQuery, sortField, sortDir]);

  const selectedMemo = useMemo(() => {
    if (!selectedMemoId) return filteredMemos[0] || null;
    return (
      filteredMemos.find((m) => m.id === selectedMemoId) ||
      filteredMemos[0] ||
      null
    );
  }, [filteredMemos, selectedMemoId]);

  useEffect(() => {
    setIsEditing(false);
    setEditText("");
    const msgId = selectedMemo?.messageId;
    if (!msgId) {
      setLinkedEmail(null);
      setLoadingEmail(false);
      return;
    }
    let cancelled = false;
    setLoadingEmail(true);
    adapter
      .getMessageById(msgId)
      .then((msg) => {
        if (!cancelled) setLinkedEmail(msg);
      })
      .catch(() => {
        if (!cancelled) setLinkedEmail(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingEmail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [adapter, selectedMemo?.id, selectedMemo?.messageId]);

  const handleSaveEdit = async () => {
    if (!selectedMemo || !editText.trim() || saving) return;
    setSaving(true);
    try {
      const updated = await adapter.upsertEmailMemo(
        selectedMemo.messageId,
        editText.trim(),
        selectedMemo.id
      );
      setMemos((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setIsEditing(false);
      setEditText("");
      window.dispatchEvent(new CustomEvent("marhhub:email-memos-changed"));
      showToast("Memo updated.");
    } catch (err) {
      showToast(
        `Failed to update memo: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMemo = async (memoId: string) => {
    try {
      await adapter.deleteEmailMemo(memoId);
      setMemos((prev) => prev.filter((m) => m.id !== memoId));
      window.dispatchEvent(new CustomEvent("marhhub:email-memos-changed"));
      showToast("Memo deleted.");
    } catch (err) {
      showToast(
        `Failed to delete memo: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleJumpToEmail = async (memo: EmailMemoRecord) => {
    const targetFolder = linkedEmail?.triageFolder || memo.messageTriageFolder || "inbox";
    setCommChannel("email");
    await setFolderFilter(targetFolder);
    setSelectedMessageId(memo.messageId);
  };

  const renderSortIcon = (field: MemoSortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3 h-3 text-slate-600 shrink-0" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="w-3 h-3 text-amber-400 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-amber-400 shrink-0" />
    );
  };

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden bg-slate-950 text-slate-100">
      {/* Left Pane: Memo List (Card or Sortable Table Mode) */}
      <div
        className={`${
          viewMode === "list" ? "w-150" : "w-105"
        } shrink-0 border-r border-slate-800 bg-slate-900/60 flex flex-col min-h-0 transition-[width] duration-150`}
      >
        <div className="shrink-0 px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <StickyNote className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200 truncate">
              Email Memos
            </h2>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/35 shrink-0">
              {filteredMemos.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Card / List Mode Switch */}
            <div className="inline-flex items-center rounded-lg border border-slate-700/80 bg-slate-950/90 p-0.5">
              <button
                type="button"
                onClick={() => handleChangeViewMode("card")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  viewMode === "card"
                    ? "bg-amber-500/20 text-amber-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
                title="Card view"
              >
                <LayoutGrid className="w-3 h-3" />
                <span>Cards</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode("list")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  viewMode === "list"
                    ? "bg-amber-500/20 text-amber-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
                title="Sortable list view"
              >
                <List className="w-3 h-3" />
                <span>List</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void loadMemos()}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              title="Refresh memos"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Search & Quick Sort Bar */}
        <div className="shrink-0 px-3 py-2 border-b border-slate-800/80 space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search memo, subject, sender, date..."
              className="w-full rounded-lg bg-slate-950 border border-slate-800 pl-8 pr-7 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/70"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {viewMode === "card" && (
            <div className="flex items-center gap-1 flex-wrap text-[10.5px]">
              <span className="text-slate-500 mr-0.5">Sort:</span>
              {(
                [
                  { id: "memoDate", label: "Memo Date" },
                  { id: "emailDate", label: "Email Date" },
                  { id: "subject", label: "Subject" },
                  { id: "sender", label: "Sender" },
                ] as const
              ).map((opt) => {
                const active = sortField === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleToggleSort(opt.id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 border transition cursor-pointer ${
                      active
                        ? "bg-amber-500/15 border-amber-400/50 text-amber-200 font-semibold"
                        : "bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                    }`}
                  >
                    <span>{opt.label}</span>
                    {renderSortIcon(opt.id)}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Sortable Column Header (List Mode) */}
        {viewMode === "list" && (
          <div className="shrink-0 grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.1fr)_6.75rem_6.75rem_1.75rem] items-center gap-2 px-3 py-1.5 border-b border-slate-800 bg-slate-950/80 text-[10.5px] font-semibold text-slate-400 select-none">
            <button
              type="button"
              onClick={() => handleToggleSort("memo")}
              className="flex items-center gap-1 text-left rounded px-1 -mx-1 py-0.5 hover:bg-slate-800/60 hover:text-slate-100 transition cursor-pointer truncate"
            >
              <span className="truncate">Memo</span>
              {renderSortIcon("memo")}
            </button>
            <button
              type="button"
              onClick={() => handleToggleSort("subject")}
              className="flex items-center gap-1 text-left rounded px-1 -mx-1 py-0.5 hover:bg-slate-800/60 hover:text-slate-100 transition cursor-pointer truncate"
            >
              <span className="truncate">Email Subject</span>
              {renderSortIcon("subject")}
            </button>
            <button
              type="button"
              onClick={() => handleToggleSort("memoDate")}
              className="flex items-center gap-1 text-left rounded px-1 -mx-1 py-0.5 hover:bg-slate-800/60 hover:text-slate-100 transition cursor-pointer"
            >
              <span>Memo Date</span>
              {renderSortIcon("memoDate")}
            </button>
            <button
              type="button"
              onClick={() => handleToggleSort("emailDate")}
              className="flex items-center gap-1 text-left rounded px-1 -mx-1 py-0.5 hover:bg-slate-800/60 hover:text-slate-100 transition cursor-pointer"
            >
              <span>Email Date</span>
              {renderSortIcon("emailDate")}
            </button>
            <span />
          </div>
        )}

        {/* Memo Items (Card or List) */}
        <div
          className={`flex-1 overflow-y-auto ${
            viewMode === "card" ? "p-2.5 space-y-2" : "divide-y divide-slate-800/70"
          }`}
        >
          {loading && memos.length === 0 ? (
            <div className="h-40 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              <span>Loading memos...</span>
            </div>
          ) : filteredMemos.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center gap-2 px-6 text-center text-xs text-slate-400">
              <StickyNote className="w-8 h-8 text-slate-600" />
              <div className="font-semibold text-slate-300">
                {searchQuery ? "No matching memos" : "No email memos yet"}
              </div>
              <div className="text-[11px] text-slate-500">
                Open any email in the Email tab and click{" "}
                <span className="text-amber-300 font-semibold">Memo</span> to leave a timestamped note.
              </div>
            </div>
          ) : viewMode === "list" ? (
            filteredMemos.map((memo) => {
              const isSelected = selectedMemo?.id === memo.id;
              const firstLine = memo.content.split(/\r?\n/)[0] || memo.content;
              return (
                <div
                  key={memo.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedMemoId(memo.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setSelectedMemoId(memo.id);
                  }}
                  className={`group grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.1fr)_6.75rem_6.75rem_1.75rem] items-center gap-2 px-3 py-2 text-left text-xs transition cursor-pointer ${
                    isSelected
                      ? "bg-amber-500/15 text-slate-100"
                      : "hover:bg-slate-800/60 text-slate-200"
                  }`}
                >
                  {/* Memo snippet */}
                  <div className="min-w-0">
                    <div
                      className="truncate font-medium text-slate-100"
                      style={{
                        fontFamily: emailFontByLang[detectEmailLanguage(firstLine)],
                      }}
                      title={memo.content}
                    >
                      {firstLine}
                    </div>
                  </div>

                  {/* Email Subject + Sender */}
                  <div className="min-w-0">
                    <div
                      className="truncate text-[11.5px] text-slate-300"
                      style={{
                        fontFamily:
                          emailFontByLang[
                            detectEmailLanguage(
                              `${memo.messageSubject} ${memo.messageSenderName}`
                            )
                          ],
                      }}
                      title={memo.messageSubject || "(No Subject)"}
                    >
                      {memo.messageSubject || "(No Subject)"}
                    </div>
                    {memo.messageSenderName && (
                      <div className="truncate text-[10px] text-slate-500">
                        {memo.messageSenderName}
                      </div>
                    )}
                  </div>

                  {/* Memo Date */}
                  <div className="font-mono text-[10.5px] text-amber-300 font-medium truncate">
                    {formatTs(memo.updatedAt || memo.createdAt)}
                  </div>

                  {/* Linked Email Date */}
                  <div className="font-mono text-[10.5px] text-slate-400 truncate">
                    {formatTs(memo.messageReceivedAt) || "—"}
                  </div>

                  {/* Quick Delete */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteMemo(memo.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-950/60 text-rose-300 transition cursor-pointer justify-self-end"
                    title="Delete memo"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          ) : (
            filteredMemos.map((memo) => {
              const isSelected = selectedMemo?.id === memo.id;
              return (
                <div
                  key={memo.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedMemoId(memo.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setSelectedMemoId(memo.id);
                  }}
                  className={`group rounded-xl border p-2.5 text-left transition cursor-pointer space-y-1.5 ${
                    isSelected
                      ? "bg-amber-500/15 border-amber-400/70 shadow-md"
                      : "bg-slate-900/80 border-slate-800 hover:bg-slate-800/70 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-mono text-amber-300 font-medium">
                      {formatTs(memo.createdAt)}
                      {memo.updatedAt !== memo.createdAt ? " · edited" : ""}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteMemo(memo.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-950/60 text-rose-300 transition cursor-pointer"
                      title="Delete memo"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>

                  <div
                    className="text-xs text-slate-100 whitespace-pre-wrap line-clamp-3 leading-relaxed"
                    style={{
                      fontFamily: emailFontByLang[detectEmailLanguage(memo.content)],
                    }}
                  >
                    {memo.content}
                  </div>

                  <div className="pt-1 border-t border-slate-800/80 flex items-center gap-1.5 min-w-0 text-[11px]">
                    <ProviderBadge
                      provider={memo.messageProvider as ProviderType}
                      kind="email"
                    />
                    <span
                      className="text-slate-300 truncate flex-1 font-medium"
                      style={{
                        fontFamily:
                          emailFontByLang[
                            detectEmailLanguage(
                              `${memo.messageSubject} ${memo.messageSenderName}`
                            )
                          ],
                      }}
                    >
                      {memo.messageSubject || "(No Subject)"}
                    </span>
                    <span className="shrink-0 px-1.5 py-0.2 rounded bg-slate-800 text-[9.5px] text-slate-400">
                      {formatFolderName(memo.messageTriageFolder)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span className="truncate">
                      {memo.messageSenderName
                        ? `From: ${memo.messageSenderName}${
                            memo.messageSenderAddress &&
                            memo.messageSenderAddress !== memo.messageSenderName
                              ? ` <${memo.messageSenderAddress}>`
                              : ""
                          }`
                        : ""}
                    </span>
                    {memo.messageReceivedAt && (
                      <span className="font-mono text-slate-500 shrink-0">
                        {formatTs(memo.messageReceivedAt)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Pane: Selected Memo + Linked Email Viewer */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-slate-950">
        {!selectedMemo ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
            <StickyNote className="w-9 h-9 text-slate-700" />
            <span>Select a memo to inspect its note and linked email.</span>
          </div>
        ) : (
          <>
            {/* Top Memo Card */}
            <div className="shrink-0 px-5 py-3.5 border-b border-slate-800 bg-amber-500/8 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs">
                  <StickyNote className="w-4 h-4 text-amber-400" />
                  <span className="font-bold text-amber-200">Memo</span>
                  <span className="text-[11px] font-mono text-slate-400">
                    Created: {formatTs(selectedMemo.createdAt)}
                  </span>
                  {selectedMemo.updatedAt !== selectedMemo.createdAt && (
                    <span className="text-[11px] font-mono text-slate-500">
                      · Updated: {formatTs(selectedMemo.updatedAt)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditing(true);
                        setEditText(selectedMemo.content);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 flex items-center gap-1 transition cursor-pointer"
                    >
                      <Pencil className="w-3 h-3 text-amber-300" />
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteMemo(selectedMemo.id)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/40 text-xs text-rose-300 flex items-center gap-1 transition cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete
                  </button>
                </div>
              </div>

              {isEditing ? (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                        e.preventDefault();
                        void handleSaveEdit();
                      }
                    }}
                    className="w-full rounded-lg bg-slate-950 border border-amber-400/60 px-3 py-2 text-xs text-slate-100 focus:outline-none resize-y"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditing(false);
                        setEditText("");
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!editText.trim() || saving}
                      onClick={() => void handleSaveEdit()}
                      className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                    >
                      {saving ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className="text-sm text-slate-100 whitespace-pre-wrap wrap-break-word leading-relaxed"
                  style={{
                    fontFamily: emailFontByLang[detectEmailLanguage(selectedMemo.content)],
                  }}
                >
                  {selectedMemo.content}
                </div>
              )}
            </div>

            {/* Linked Email Header & Actions */}
            <div className="shrink-0 px-5 py-3 border-b border-slate-800 bg-slate-900/80 flex items-start justify-between gap-3 flex-wrap">
              <div
                className="min-w-0 flex-1"
                style={{
                  fontFamily:
                    emailFontByLang[
                      detectEmailLanguage(
                        `${linkedEmail?.subject || selectedMemo.messageSubject} ${
                          linkedEmail?.senderName || selectedMemo.messageSenderName
                        }`
                      )
                    ],
                }}
              >
                <div className="text-sm font-bold text-slate-100 wrap-break-word">
                  {linkedEmail?.subject || selectedMemo.messageSubject || "(No Subject)"}
                </div>
                <div className="text-xs text-slate-300 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <span>
                    <span className="text-slate-500">From:</span>{" "}
                    {linkedEmail?.senderName || selectedMemo.messageSenderName}
                    {(linkedEmail?.senderAddress || selectedMemo.messageSenderAddress) && (
                      <span className="text-slate-400">
                        {" "}
                        &lt;
                        {linkedEmail?.senderAddress || selectedMemo.messageSenderAddress}
                        &gt;
                      </span>
                    )}
                  </span>
                  {linkedEmail?.toRecipients && (
                    <span className="truncate max-w-90">
                      <span className="text-slate-500">To:</span>{" "}
                      {linkedEmail.toRecipients}
                    </span>
                  )}
                  <span className="text-slate-400 font-mono text-[11px]">
                    {formatTs(linkedEmail?.receivedAt || selectedMemo.messageReceivedAt)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                {linkedEmail && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void adapter
                          .openViewerWindow(linkedEmail.id, linkedEmail.subject)
                          .catch(() => {})
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open in New Window
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleJumpToEmail(selectedMemo)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5 text-sky-300" />
                      Jump to Email
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void adapter
                          .openThreadFlowWindow(linkedEmail.id, linkedEmail.subject)
                          .catch(() => {})
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <GitBranch className="w-3.5 h-3.5 text-indigo-300" />
                      Thread Flow
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Linked Email Body */}
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {loadingEmail ? (
                <div className="flex-1 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                  <span>Loading linked email...</span>
                </div>
              ) : !linkedEmail ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                  The linked email is no longer available in the local database.
                </div>
              ) : (
                <EmailBodyViewer
                  messageId={linkedEmail.id}
                  bodyText={linkedEmail.bodyText || ""}
                  bodyHtml={linkedEmail.bodyHtml || ""}
                />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
