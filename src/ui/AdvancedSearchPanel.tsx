import React from "react";
import { Paperclip, Plus, RotateCcw, Search, SlidersHorizontal, Star, X } from "lucide-react";

export type AdvancedSearchField =
  | "from"
  | "subject"
  | "body"
  | "attachment"
  | "tag"
  | "account"
  | "any";

export type AdvancedSearchOperator = "contains" | "not_contains";

export interface AdvancedSearchRule {
  id: string;
  field: AdvancedSearchField;
  operator: AdvancedSearchOperator;
  value: string;
}

export interface AdvancedSearchFolderOption {
  id: string;
  label: string;
  isSystem?: boolean;
}

export interface AdvancedSearchState {
  scope: "current" | "selected" | "all";
  folderIds: string[];
  combinator: "AND" | "OR";
  rules: AdvancedSearchRule[];
  hasAttachments: "any" | "yes" | "no";
  readStatus: "any" | "unread" | "read";
  starred: "any" | "yes" | "no";
  dateFrom: string;
  dateTo: string;
}

const FIELD_LABELS: Record<AdvancedSearchField, string> = {
  from: "From",
  subject: "Subject",
  body: "Body",
  attachment: "Attachment",
  tag: "Tag",
  account: "Account",
  any: "Any Field",
};

let ruleCounter = 1;
export function createSearchRule(
  field: AdvancedSearchField = "from"
): AdvancedSearchRule {
  return {
    id: `rule-${Date.now()}-${ruleCounter++}`,
    field,
    operator: "contains",
    value: "",
  };
}

export function createDefaultAdvancedSearch(): AdvancedSearchState {
  return {
    scope: "current",
    folderIds: [],
    combinator: "AND",
    rules: [createSearchRule("from"), createSearchRule("subject")],
    hasAttachments: "any",
    readStatus: "any",
    starred: "any",
    dateFrom: "",
    dateTo: "",
  };
}

export function countActiveAdvancedFilters(adv: AdvancedSearchState): number {
  let count = 0;
  if (adv.scope === "all") count += 1;
  if (adv.scope === "selected" && adv.folderIds.length > 0) count += 1;
  for (const r of adv.rules) {
    if (r.value.trim()) count += 1;
  }
  if (adv.hasAttachments !== "any") count += 1;
  if (adv.readStatus !== "any") count += 1;
  if (adv.starred !== "any") count += 1;
  if (adv.dateFrom.trim()) count += 1;
  if (adv.dateTo.trim()) count += 1;
  return count;
}

export function serializeSearchQuery(
  text: string,
  adv: AdvancedSearchState
): string {
  const activeCount = countActiveAdvancedFilters(adv);
  const trimmedText = text.trim();
  if (activeCount === 0) {
    return trimmedText;
  }
  const payload = {
    text: trimmedText,
    scope: adv.scope,
    folderIds: adv.scope === "selected" ? adv.folderIds : [],
    combinator: adv.combinator,
    rules: adv.rules
      .filter((r) => r.value.trim().length > 0)
      .map((r) => ({
        field: r.field,
        operator: r.operator,
        value: r.value.trim(),
      })),
    hasAttachments: adv.hasAttachments,
    readStatus: adv.readStatus,
    starred: adv.starred,
    dateFrom: adv.dateFrom.trim(),
    dateTo: adv.dateTo.trim(),
  };
  return `__ADV__:${JSON.stringify(payload)}`;
}

export function getActiveFilterChips(
  adv: AdvancedSearchState,
  folderLabelMap?: Map<string, string>
): string[] {
  const chips: string[] = [];
  if (adv.scope === "all") {
    chips.push("All Folders");
  } else if (adv.scope === "selected" && adv.folderIds.length > 0) {
    const names = adv.folderIds.map((id) => folderLabelMap?.get(id) || id);
    if (names.length <= 2) {
      chips.push(`Folders: ${names.join(", ")}`);
    } else {
      chips.push(`Folders: ${names.slice(0, 2).join(", ")} +${names.length - 2}`);
    }
  }
  const activeRules = adv.rules.filter((r) => r.value.trim());
  if (activeRules.length > 0) {
    const ruleTexts = activeRules.map((r) => {
      const prefix = r.operator === "not_contains" ? "NOT " : "";
      return `${prefix}${FIELD_LABELS[r.field]}:${r.value.trim()}`;
    });
    if (ruleTexts.length > 1) {
      chips.push(ruleTexts.join(` ${adv.combinator} `));
    } else {
      chips.push(ruleTexts[0]);
    }
  }
  if (adv.hasAttachments === "yes") chips.push("Has File");
  if (adv.hasAttachments === "no") chips.push("No File");
  if (adv.readStatus === "unread") chips.push("Unread");
  if (adv.readStatus === "read") chips.push("Read");
  if (adv.starred === "yes") chips.push("Important");
  if (adv.starred === "no") chips.push("Normal");
  if (adv.dateFrom || adv.dateTo) {
    chips.push(`${adv.dateFrom || "..."} ~ ${adv.dateTo || "..."}`);
  }
  return chips;
}

interface AdvancedSearchPanelProps {
  value: AdvancedSearchState;
  folderOptions: AdvancedSearchFolderOption[];
  currentFolderId: string;
  onChange: (next: AdvancedSearchState) => void;
  onSearch: () => void;
  onReset: () => void;
  onClose: () => void;
}

export const AdvancedSearchPanel: React.FC<AdvancedSearchPanelProps> = ({
  value,
  folderOptions,
  currentFolderId,
  onChange,
  onSearch,
  onReset,
  onClose,
}) => {
  const toggleFolderId = (folderId: string) => {
    const exists = value.folderIds.includes(folderId);
    const nextIds = exists
      ? value.folderIds.filter((id) => id !== folderId)
      : [...value.folderIds, folderId];
    onChange({ ...value, scope: "selected", folderIds: nextIds });
  };
  const updateRule = (
    id: string,
    patch: Partial<AdvancedSearchRule>
  ) => {
    onChange({
      ...value,
      rules: value.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const addRule = () => {
    const usedFields = new Set(value.rules.map((r) => r.field));
    const fallbackOrder: AdvancedSearchField[] = [
      "body",
      "attachment",
      "tag",
      "account",
      "from",
      "subject",
      "any",
    ];
    const nextField = fallbackOrder.find((f) => !usedFields.has(f)) || "any";
    onChange({
      ...value,
      rules: [...value.rules, createSearchRule(nextField)],
    });
  };

  const removeRule = (id: string) => {
    if (value.rules.length <= 1) {
      updateRule(id, { value: "" });
      return;
    }
    onChange({
      ...value,
      rules: value.rules.filter((r) => r.id !== id),
    });
  };

  return (
    <div className="rounded-lg bg-slate-950 border border-indigo-500/40 shadow-xl p-2.5 space-y-2.5 text-xs">
      {/* Header + Scope */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-300">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Advanced Search</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="inline-flex rounded bg-slate-900 border border-slate-800 p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => onChange({ ...value, scope: "current" })}
              className={`px-1.5 py-0.5 rounded font-semibold transition cursor-pointer ${
                value.scope === "current"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Search only the current folder"
            >
              Current
            </button>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...value,
                  scope: "selected",
                  folderIds:
                    value.folderIds.length > 0
                      ? value.folderIds
                      : currentFolderId
                        ? [currentFolderId]
                        : [],
                })
              }
              className={`px-1.5 py-0.5 rounded font-semibold transition cursor-pointer ${
                value.scope === "selected"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Choose multiple folders to search"
            >
              Folders{value.scope === "selected" && value.folderIds.length > 0 ? ` (${value.folderIds.length})` : ""}
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...value, scope: "all" })}
              className={`px-1.5 py-0.5 rounded font-semibold transition cursor-pointer ${
                value.scope === "all"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Search across all folders"
            >
              All
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Close Advanced Search"
            className="rounded p-0.5 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Multi-Folder Picker (when scope === "selected") */}
      {value.scope === "selected" && (
        <div className="rounded bg-slate-900/90 border border-slate-800 p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Target Folders ({value.folderIds.length} selected)
            </span>
            <div className="flex items-center gap-2 text-[10px]">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    scope: "selected",
                    folderIds: folderOptions.map((f) => f.id),
                  })
                }
                className="text-indigo-300 hover:text-indigo-200 underline cursor-pointer"
              >
                All
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({ ...value, scope: "selected", folderIds: [] })
                }
                className="text-slate-400 hover:text-slate-200 underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1">
            {folderOptions.map((opt) => {
              const checked = value.folderIds.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleFolderId(opt.id)}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium border transition cursor-pointer ${
                    checked
                      ? "bg-indigo-600/30 border-indigo-400/60 text-indigo-100"
                      : "bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-xs border flex items-center justify-center text-[8px] ${
                      checked
                        ? "bg-indigo-500 border-indigo-400 text-white"
                        : "border-slate-600"
                    }`}
                  >
                    {checked ? "✓" : ""}
                  </span>
                  <span className="truncate max-w-36">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Combinator (AND / OR) + Add Condition */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Match
          </span>
          <div className="inline-flex rounded bg-slate-900 border border-slate-800 p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => onChange({ ...value, combinator: "AND" })}
              className={`px-2 py-0.5 rounded font-bold transition cursor-pointer ${
                value.combinator === "AND"
                  ? "bg-emerald-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="All header/content conditions must match"
            >
              AND
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...value, combinator: "OR" })}
              className={`px-2 py-0.5 rounded font-bold transition cursor-pointer ${
                value.combinator === "OR"
                  ? "bg-amber-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Any header/content condition can match"
            >
              OR
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={addRule}
          className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-indigo-300 transition cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          Add Rule
        </button>
      </div>

      {/* Header / Content Rules */}
      <div className="space-y-1.5">
        {value.rules.map((rule) => (
          <div key={rule.id} className="flex items-center gap-1">
            <select
              value={rule.field}
              onChange={(e) =>
                updateRule(rule.id, {
                  field: e.target.value as AdvancedSearchField,
                })
              }
              className="w-24 shrink-0 rounded bg-slate-900 border border-slate-700 px-1.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="from">From</option>
              <option value="subject">Subject</option>
              <option value="body">Body</option>
              <option value="attachment">Attachment</option>
              <option value="tag">Tag</option>
              <option value="account">Account</option>
              <option value="any">Any Field</option>
            </select>
            <select
              value={rule.operator}
              onChange={(e) =>
                updateRule(rule.id, {
                  operator: e.target.value as AdvancedSearchOperator,
                })
              }
              className="w-18 shrink-0 rounded bg-slate-900 border border-slate-700 px-1 py-1 text-[11px] text-slate-300 focus:outline-none focus:border-indigo-500"
              title="Condition operator"
            >
              <option value="contains">Has</option>
              <option value="not_contains">Not</option>
            </select>
            <input
              type="text"
              value={rule.value}
              onChange={(e) => updateRule(rule.id, { value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onSearch();
                }
              }}
              placeholder={`Filter ${FIELD_LABELS[rule.field]}...`}
              className="flex-1 min-w-0 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={() => removeRule(rule.id)}
              title="Remove condition"
              className="shrink-0 rounded p-1 text-slate-500 hover:text-rose-300 hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>

      {/* Attachment, Read Status, Importance */}
      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-800/80">
        <div>
          <label className="flex items-center gap-1 text-[10px] text-slate-400 mb-0.5">
            <Paperclip className="w-2.5 h-2.5 text-sky-400" />
            Attachments
          </label>
          <select
            value={value.hasAttachments}
            onChange={(e) =>
              onChange({
                ...value,
                hasAttachments: e.target.value as "any" | "yes" | "no",
              })
            }
            className="w-full rounded bg-slate-900 border border-slate-700 px-1.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="any">Any</option>
            <option value="yes">Has File</option>
            <option value="no">No File</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] text-slate-400 mb-0.5">
            Read Status
          </label>
          <select
            value={value.readStatus}
            onChange={(e) =>
              onChange({
                ...value,
                readStatus: e.target.value as "any" | "unread" | "read",
              })
            }
            className="w-full rounded bg-slate-900 border border-slate-700 px-1.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="any">Any</option>
            <option value="unread">Unread</option>
            <option value="read">Read</option>
          </select>
        </div>

        <div>
          <label className="flex items-center gap-1 text-[10px] text-slate-400 mb-0.5">
            <Star className="w-2.5 h-2.5 text-amber-400" />
            Importance
          </label>
          <select
            value={value.starred}
            onChange={(e) =>
              onChange({
                ...value,
                starred: e.target.value as "any" | "yes" | "no",
              })
            }
            className="w-full rounded bg-slate-900 border border-slate-700 px-1.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="any">Any</option>
            <option value="yes">Important</option>
            <option value="no">Normal</option>
          </select>
        </div>
      </div>

      {/* Date Range */}
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label className="block text-[10px] text-slate-400 mb-0.5">
            Date From
          </label>
          <input
            type="date"
            value={value.dateFrom}
            onChange={(e) => onChange({ ...value, dateFrom: e.target.value })}
            className="w-full rounded bg-slate-900 border border-slate-700 px-1.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
          />
        </div>
        <div>
          <label className="block text-[10px] text-slate-400 mb-0.5">
            Date To
          </label>
          <input
            type="date"
            value={value.dateTo}
            onChange={(e) => onChange({ ...value, dateTo: e.target.value })}
            className="w-full rounded bg-slate-900 border border-slate-700 px-1.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800">
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
        <button
          type="button"
          onClick={onSearch}
          className="inline-flex items-center gap-1.5 rounded bg-indigo-600 hover:bg-indigo-500 px-3 py-1 text-[11px] font-semibold text-white transition cursor-pointer"
        >
          <Search className="w-3 h-3" />
          Apply Search
        </button>
      </div>
    </div>
  );
};
