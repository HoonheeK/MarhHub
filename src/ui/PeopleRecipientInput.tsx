import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Building2,
  Check,
  Search,
  Star,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { ContactRecord } from "../core/models";

interface PeopleRecipientInputProps {
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  contacts: ContactRecord[];
  placeholder?: string;
  autoFocus?: boolean;
}

function splitAddresses(raw: string): string[] {
  return raw
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function normalizeEmailKey(entry: string): string {
  const angleMatch = entry.match(/<([^>]+)>/);
  const email = angleMatch ? angleMatch[1] : entry;
  return email.trim().toLowerCase();
}

function matchesContact(contact: ContactRecord, queryLower: string): boolean {
  if (!queryLower) return true;
  return (
    contact.name.toLowerCase().includes(queryLower) ||
    contact.email.toLowerCase().includes(queryLower) ||
    contact.company.toLowerCase().includes(queryLower) ||
    contact.department.toLowerCase().includes(queryLower) ||
    contact.jobTitle.toLowerCase().includes(queryLower) ||
    contact.groupName.toLowerCase().includes(queryLower) ||
    contact.tags.some((t) => t.toLowerCase().includes(queryLower))
  );
}

function sortContactsForSuggestions(contacts: ContactRecord[]): ContactRecord[] {
  return [...contacts].sort((a, b) => {
    if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
    if (a.emailCount !== b.emailCount) return b.emailCount - a.emailCount;
    return (a.name || a.email).localeCompare(b.name || b.email);
  });
}

export const PeopleRecipientInput: React.FC<PeopleRecipientInputProps> = ({
  label,
  value,
  onChange,
  contacts,
  placeholder = "Type name or email...",
  autoFocus = false,
}) => {
  const [draftInput, setDraftInput] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerGroup, setPickerGroup] = useState("all");
  const [pickerSelectedEmails, setPickerSelectedEmails] = useState<Set<string>>(
    () => new Set()
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [dropdownRect, setDropdownRect] = useState<{
    left: number;
    top: number;
    width: number;
  } | null>(null);

  const recipients = useMemo(() => splitAddresses(value), [value]);
  const recipientKeySet = useMemo(
    () => new Set(recipients.map(normalizeEmailKey)),
    [recipients]
  );

  const validContacts = useMemo(
    () =>
      sortContactsForSuggestions(
        contacts.filter((c) => Boolean(c.email && c.email.trim()))
      ),
    [contacts]
  );

  const contactByEmail = useMemo(() => {
    const map = new Map<string, ContactRecord>();
    for (const c of validContacts) {
      map.set(c.email.trim().toLowerCase(), c);
    }
    return map;
  }, [validContacts]);

  const groupOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of validContacts) {
      if (c.groupName?.trim()) set.add(c.groupName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [validContacts]);

  const suggestions = useMemo(() => {
    const q = draftInput.trim().toLowerCase();
    const filtered = validContacts.filter((c) => matchesContact(c, q));
    return filtered.slice(0, 12);
  }, [validContacts, draftInput]);

  const pickerFilteredContacts = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return validContacts.filter((c) => {
      if (pickerGroup !== "all" && (c.groupName || "").trim() !== pickerGroup) {
        return false;
      }
      return matchesContact(c, q);
    });
  }, [validContacts, pickerQuery, pickerGroup]);

  useEffect(() => {
    setActiveIndex(0);
  }, [draftInput, dropdownOpen]);

  // Keep dropdown anchored to container
  useEffect(() => {
    if (!dropdownOpen) return;
    const updatePos = () => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setDropdownRect({
        left: rect.left,
        top: rect.bottom + 4,
        width: Math.max(rect.width, 300),
      });
    };
    updatePos();
    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    return () => {
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("scroll", updatePos, true);
    };
  }, [dropdownOpen, recipients.length]);

  // Close autocomplete dropdown on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !containerRef.current?.contains(target) &&
        !dropdownRef.current?.contains(target)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [dropdownOpen]);

  const commitAddresses = (entries: string[]) => {
    const next = [...recipients];
    const seen = new Set(recipients.map(normalizeEmailKey));
    let changed = false;
    for (const raw of entries) {
      const cleaned = raw.trim();
      if (!cleaned) continue;
      const key = normalizeEmailKey(cleaned);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      next.push(cleaned);
      changed = true;
    }
    if (changed) {
      onChange(next.join(", "));
    }
  };

  const removeRecipientAt = (idx: number) => {
    const next = recipients.filter((_, i) => i !== idx);
    onChange(next.join(", "));
  };

  const toggleContactEmail = (email: string) => {
    const trimmed = email.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (recipientKeySet.has(key)) {
      const next = recipients.filter((r) => normalizeEmailKey(r) !== key);
      onChange(next.join(", "));
    } else {
      commitAddresses([trimmed]);
    }
  };

  const commitDraftText = () => {
    const trimmed = draftInput.trim();
    if (!trimmed) return;
    commitAddresses(splitAddresses(trimmed));
    setDraftInput("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && dropdownOpen && suggestions.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
      return;
    }
    if (e.key === "ArrowUp" && dropdownOpen && suggestions.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
      return;
    }
    if (e.key === "Escape" && dropdownOpen) {
      e.preventDefault();
      setDropdownOpen(false);
      return;
    }
    if (e.key === "Enter" || e.key === "," || e.key === ";") {
      e.preventDefault();
      if (
        e.key === "Enter" &&
        dropdownOpen &&
        suggestions.length > 0 &&
        draftInput.trim().length > 0 &&
        !draftInput.includes(",") &&
        !draftInput.includes(";")
      ) {
        const picked = suggestions[activeIndex] || suggestions[0];
        if (picked) {
          commitAddresses([picked.email]);
          setDraftInput("");
          return;
        }
      }
      commitDraftText();
      return;
    }
    if (e.key === "Tab" && draftInput.trim().length > 0) {
      commitDraftText();
      setDropdownOpen(false);
      return;
    }
    if (e.key === "Backspace" && draftInput.length === 0 && recipients.length > 0) {
      e.preventDefault();
      removeRecipientAt(recipients.length - 1);
    }
  };

  const openPeoplePicker = () => {
    setDropdownOpen(false);
    setPickerQuery(draftInput.trim());
    setPickerGroup("all");
    setPickerSelectedEmails(new Set(recipientKeySet));
    setPickerOpen(true);
  };

  const applyPickerSelection = () => {
    // Keep manually typed non-People addresses + apply checked People addresses
    const peopleEmailSet = new Set(
      validContacts.map((c) => c.email.trim().toLowerCase())
    );
    const manualOnly = recipients.filter(
      (r) => !peopleEmailSet.has(normalizeEmailKey(r))
    );
    const selectedFromPeople = validContacts
      .filter((c) => pickerSelectedEmails.has(c.email.trim().toLowerCase()))
      .map((c) => c.email.trim());

    const merged: string[] = [];
    const seen = new Set<string>();
    for (const addr of [...manualOnly, ...selectedFromPeople]) {
      const key = normalizeEmailKey(addr);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(addr);
    }
    onChange(merged.join(", "));
    setDraftInput("");
    setPickerOpen(false);
    inputRef.current?.focus();
  };

  return (
    <div className="relative min-w-0 flex-1">
      <div
        ref={containerRef}
        onClick={() => inputRef.current?.focus()}
        className="w-full min-h-7.5 rounded-md bg-slate-950 border border-slate-700 focus-within:border-indigo-500 px-1.5 py-1 flex flex-wrap items-center gap-1 cursor-text transition"
      >
        {recipients.map((addr, idx) => {
          const contact = contactByEmail.get(normalizeEmailKey(addr));
          const displayLabel = contact?.name?.trim()
            ? `${contact.name.trim()} <${contact.email.trim()}>`
            : addr;
          return (
            <span
              key={`${addr}-${idx}`}
              title={displayLabel}
              className="inline-flex items-center gap-1 max-w-55 rounded bg-indigo-500/20 border border-indigo-500/35 px-1.5 py-0.5 text-[11px] text-indigo-100"
            >
              <span className="truncate">
                {contact?.name?.trim() ? contact.name.trim() : addr}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeRecipientAt(idx);
                }}
                className="text-indigo-300 hover:text-rose-300 transition cursor-pointer shrink-0"
                title={`Remove ${addr}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          );
        })}

        <input
          ref={inputRef}
          autoFocus={autoFocus}
          type="text"
          value={draftInput}
          onFocus={() => {
            if (validContacts.length > 0) setDropdownOpen(true);
          }}
          onBlur={() => {
            // Defer commit slightly so dropdown clicks register first
            window.setTimeout(() => {
              if (
                document.activeElement !== inputRef.current &&
                !dropdownRef.current?.contains(document.activeElement)
              ) {
                commitDraftText();
              }
            }, 120);
          }}
          onChange={(e) => {
            const val = e.target.value;
            if (val.includes(",") || val.includes(";")) {
              const parts = val.split(/[;,]/);
              const trailing = parts.pop() ?? "";
              commitAddresses(parts);
              setDraftInput(trailing.trimStart());
            } else {
              setDraftInput(val);
            }
            if (validContacts.length > 0) setDropdownOpen(true);
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (pasted && (pasted.includes(",") || pasted.includes(";") || pasted.includes("\n"))) {
              e.preventDefault();
              commitAddresses(pasted.split(/[;,\r\n]+/));
              setDraftInput("");
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={recipients.length === 0 ? placeholder : "Add more..."}
          className="flex-1 min-w-24 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none px-1 py-0.5"
        />

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openPeoplePicker();
          }}
          title={`Pick multiple contacts from People for ${label}`}
          className="ml-auto shrink-0 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium text-slate-400 hover:text-indigo-200 hover:bg-slate-800 border border-transparent hover:border-slate-700 transition cursor-pointer"
        >
          <Users className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">People</span>
        </button>
      </div>

      {/* Live Autocomplete Dropdown (Supports Multi-Select Toggle) */}
      {dropdownOpen &&
        dropdownRect &&
        suggestions.length > 0 &&
        createPortal(
          <div
            ref={dropdownRef}
            style={{
              left: dropdownRect.left,
              top: dropdownRect.top,
              width: Math.min(dropdownRect.width, window.innerWidth - dropdownRect.left - 12),
            }}
            onMouseDown={(e) => e.preventDefault()}
            className="fixed z-130 rounded-lg border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden text-xs text-slate-200"
          >
            <div className="px-2.5 py-1.5 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between text-[10px] text-slate-400">
              <span>
                People Suggestions ({suggestions.length}) — click to toggle multiple
              </span>
              <button
                type="button"
                onClick={openPeoplePicker}
                className="text-indigo-300 hover:text-indigo-200 font-semibold cursor-pointer"
              >
                Browse All...
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/60">
              {suggestions.map((c, idx) => {
                const emailKey = c.email.trim().toLowerCase();
                const isSelected = recipientKeySet.has(emailKey);
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      toggleContactEmail(c.email);
                      setDraftInput("");
                      inputRef.current?.focus();
                    }}
                    className={`w-full px-2.5 py-1.5 flex items-center gap-2 text-left transition cursor-pointer ${isActive ? "bg-indigo-600/25" : "hover:bg-slate-800/80"
                      }`}
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${isSelected
                        ? "bg-indigo-600 border-indigo-400 text-white"
                        : "border-slate-600 bg-slate-950"
                        }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-slate-100 truncate">
                          {c.name || c.email}
                        </span>
                        {c.isFavorite && (
                          <Star
                            className="w-3 h-3 text-amber-400 shrink-0"
                            fill="currentColor"
                          />
                        )}
                        {c.company && (
                          <span className="text-[10px] text-slate-400 truncate">
                            · {c.company}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-sky-300/90 truncate">
                        {c.email}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}

      {/* Full Multi-Select People Picker Modal */}
      {pickerOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-140 flex items-center justify-center bg-slate-950/75 backdrop-blur-[2px] p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setPickerOpen(false);
            }}
          >
            <div className="w-full max-w-xl rounded-xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
              {/* Header */}
              <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-indigo-400" />
                  <h3 className="text-sm font-semibold text-white">
                    Select Recipients from People ({label})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="rounded p-1 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search & Group Filter */}
              <div className="p-3 border-b border-slate-800 flex flex-wrap items-center gap-2 bg-slate-900">
                <div className="relative flex-1 min-w-50">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
                  <input
                    autoFocus
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Search name, email, company, department, tag..."
                    className="w-full rounded-md bg-slate-950 border border-slate-700 pl-8 pr-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {groupOptions.length > 0 && (
                  <select
                    value={pickerGroup}
                    onChange={(e) => setPickerGroup(e.target.value)}
                    className="rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="all">All Groups</option>
                    {groupOptions.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      const next = new Set(pickerSelectedEmails);
                      for (const c of pickerFilteredContacts) {
                        next.add(c.email.trim().toLowerCase());
                      }
                      setPickerSelectedEmails(next);
                    }}
                    className="rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-slate-200 transition cursor-pointer"
                  >
                    Select Visible
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerSelectedEmails(new Set())}
                    className="rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-slate-300 transition cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {/* Contacts Checklist */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
                {pickerFilteredContacts.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No matching contacts found in People.
                  </div>
                ) : (
                  pickerFilteredContacts.map((c) => {
                    const key = c.email.trim().toLowerCase();
                    const checked = pickerSelectedEmails.has(key);
                    return (
                      <label
                        key={c.id}
                        className={`px-4 py-2 flex items-center gap-3 cursor-pointer transition ${checked ? "bg-indigo-950/40" : "hover:bg-slate-800/50"
                          }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = new Set(pickerSelectedEmails);
                            if (next.has(key)) next.delete(key);
                            else next.add(key);
                            setPickerSelectedEmails(next);
                          }}
                          className="rounded border-slate-600 bg-slate-950 text-indigo-500 cursor-pointer"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-100 truncate">
                              {c.name || c.email}
                            </span>
                            {c.isFavorite && (
                              <Star
                                className="w-3 h-3 text-amber-400 shrink-0"
                                fill="currentColor"
                              />
                            )}
                            {c.groupName && (
                              <span className="rounded bg-slate-800 border border-slate-700 px-1.5 py-0.2 text-[10px] text-slate-300">
                                {c.groupName}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-sky-300/90 truncate">
                            {c.email}
                          </div>
                          {(c.company || c.department || c.jobTitle) && (
                            <div className="flex items-center gap-1 text-[10.5px] text-slate-400 truncate mt-0.5">
                              <Building2 className="w-3 h-3 shrink-0 text-slate-500" />
                              <span className="truncate">
                                {[c.company, c.department, c.jobTitle]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </div>
                          )}
                        </div>
                      </label>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="px-4 py-3 border-t border-slate-800 bg-slate-950/70 flex items-center justify-between">
                <span className="text-xs text-slate-400">
                  <strong className="text-indigo-300">{pickerSelectedEmails.size}</strong>{" "}
                  selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPickerOpen(false)}
                    className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={applyPickerSelection}
                    className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    Apply to {label} ({pickerSelectedEmails.size})
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
