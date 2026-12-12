import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GripHorizontal,
  IdCard,
  X,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import {
  CONTACT_EXPORT_COLUMNS,
  DEFAULT_EXPORT_COLUMN_KEYS,
  buildContactTableData,
  buildVcfFileName,
  serializeContactToVcf,
  serializeContactsToCsv,
  type ContactExportColumnKey,
  type VcfVersion,
} from "../core/contactExchange";
import type { ContactRecord } from "../core/models";
import { useHubStore } from "../core/useHubStore";

export type ContactExportFormat = "vcf-multi" | "vcf-single" | "xlsx" | "csv";

const EXPORT_COLUMNS_STORAGE_KEY = "marhhub_contact_export_columns_v1";

function loadSavedExportColumns(): ContactExportColumnKey[] {
  try {
    const raw = localStorage.getItem(EXPORT_COLUMNS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const validSet = new Set<string>(CONTACT_EXPORT_COLUMNS.map((c) => c.key));
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter(
          (k): k is ContactExportColumnKey => typeof k === "string" && validSet.has(k)
        );
        if (filtered.length > 0) return filtered;
      }
    }
  } catch {
    // ignore
  }
  return [...DEFAULT_EXPORT_COLUMN_KEYS];
}

interface ExportResultInfo {
  formatLabel: string;
  summary: string;
  targetPath: string;
}

interface ExportContactsModalProps {
  contacts: ContactRecord[];
  selectionModeLabel: string;
  folderPathMap: Map<string, string>;
  onClose: () => void;
}

export const ExportContactsModal: React.FC<ExportContactsModalProps> = ({
  contacts,
  selectionModeLabel,
  folderPathMap,
  onClose,
}) => {
  const adapter = getPlatformAdapter();
  const { showToast } = useHubStore();

  const [format, setFormat] = useState<ContactExportFormat>(
    contacts.length > 1 ? "vcf-multi" : "vcf-single"
  );
  const [vcfVersion, setVcfVersion] = useState<VcfVersion>("3.0");
  const [selectedCols, setSelectedCols] = useState<ContactExportColumnKey[]>(() =>
    loadSavedExportColumns()
  );
  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] = useState<ExportResultInfo | null>(null);

  // Modeless draggable position (bottom-right / centered-right floating panel)
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    const w = typeof window !== "undefined" ? window.innerWidth : 1200;
    const h = typeof window !== "undefined" ? window.innerHeight : 800;
    return {
      x: Math.max(24, Math.min(w - 580, Math.round(w - 600))),
      y: Math.max(52, Math.min(h - 540, 76)),
    };
  });
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const handleDragStart = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input, select")) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const maxX = Math.max(12, window.innerWidth - 360);
      const maxY = Math.max(40, window.innerHeight - 120);
      setPos({
        x: Math.max(12, Math.min(maxX, d.origX + (e.clientX - d.startX))),
        y: Math.max(40, Math.min(maxY, d.origY + (e.clientY - d.startY))),
      });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (exportResult) {
          setExportResult(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [exportResult, onClose]);

  const updateSelectedCols = (next: ContactExportColumnKey[]) => {
    setSelectedCols(next);
    try {
      localStorage.setItem(EXPORT_COLUMNS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const toggleColumn = (key: ContactExportColumnKey) => {
    if (selectedCols.includes(key)) {
      updateSelectedCols(selectedCols.filter((k) => k !== key));
    } else {
      const nextSet = new Set([...selectedCols, key]);
      updateSelectedCols(
        CONTACT_EXPORT_COLUMNS.filter((c) => nextSet.has(c.key)).map((c) => c.key)
      );
    }
  };

  const isTabular = format === "xlsx" || format === "csv";
  const dateStamp = new Date().toISOString().slice(0, 10);

  const handleExport = async () => {
    if (contacts.length === 0) {
      showToast("No contacts available to export.");
      return;
    }
    if (isTabular && selectedCols.length === 0) {
      showToast("Please select at least one column to export.");
      return;
    }

    setExporting(true);
    try {
      if (format === "vcf-multi") {
        const files = contacts.map((c) => ({
          fileName: buildVcfFileName(c),
          content: serializeContactToVcf(c, folderPathMap, vcfVersion),
        }));
        const res = await adapter.exportMultipleTextFiles(files);
        if (!res) return;
        setExportResult({
          formatLabel: `Multiple vCard ${vcfVersion} Files (.vcf)`,
          summary: `Exported ${res.savedCount} individual vCard ${vcfVersion} (.vcf) file(s).`,
          targetPath: res.dirPath,
        });
        return;
      }

      if (format === "vcf-single") {
        const combined = contacts
          .map((c) => serializeContactToVcf(c, folderPathMap, vcfVersion))
          .join("");
        const defaultName =
          contacts.length === 1
            ? buildVcfFileName(contacts[0])
            : `MarhHub_Contacts_${dateStamp}.vcf`;
        const savedPath = await adapter.exportTextFile(
          defaultName,
          "vCard File (*.vcf)",
          "vcf",
          combined
        );
        if (!savedPath) return;
        setExportResult({
          formatLabel: `Single Combined vCard ${vcfVersion} (.vcf)`,
          summary: `Exported ${contacts.length} contact(s) into one vCard ${vcfVersion} file.`,
          targetPath: savedPath,
        });
        return;
      }

      const { headers, rows } = buildContactTableData(
        contacts,
        selectedCols,
        folderPathMap
      );

      if (format === "xlsx") {
        const savedPath = await adapter.exportContactsXlsx(
          `MarhHub_Contacts_${dateStamp}.xlsx`,
          headers,
          rows
        );
        if (!savedPath) return;
        setExportResult({
          formatLabel: "Excel Workbook (.xlsx)",
          summary: `Exported ${contacts.length} contact(s) across ${headers.length} column(s).`,
          targetPath: savedPath,
        });
        return;
      }

      const csvText = serializeContactsToCsv(headers, rows);
      const savedPath = await adapter.exportTextFile(
        `MarhHub_Contacts_${dateStamp}.csv`,
        "CSV File (*.csv)",
        "csv",
        csvText
      );
      if (!savedPath) return;
      setExportResult({
        formatLabel: "CSV File (.csv)",
        summary: `Exported ${contacts.length} contact(s) across ${headers.length} column(s).`,
        targetPath: savedPath,
      });
    } catch (err: unknown) {
      showToast(
        `Export failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setExporting(false);
    }
  };

  const formatOptions: Array<{
    id: ContactExportFormat;
    title: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
      {
        id: "vcf-multi",
        title: "Multiple vCard Files (.vcf)",
        desc: "Save each contact as an individual .vcf file in a chosen folder",
        icon: <FolderOpen className="w-4 h-4 text-emerald-400 shrink-0" />,
      },
      {
        id: "vcf-single",
        title: "Single Combined vCard (.vcf)",
        desc: "Save all selected contacts together in one .vcf file",
        icon: <IdCard className="w-4 h-4 text-sky-400 shrink-0" />,
      },
      {
        id: "xlsx",
        title: "Excel Workbook (.xlsx)",
        desc: "Native Excel file with styled header & auto-fit columns",
        icon: <FileSpreadsheet className="w-4 h-4 text-emerald-300 shrink-0" />,
      },
      {
        id: "csv",
        title: "CSV File (.csv)",
        desc: "UTF-8 BOM CSV (opens Korean/Japanese cleanly in Excel)",
        icon: <FileText className="w-4 h-4 text-indigo-300 shrink-0" />,
      },
    ];

  return (
    <>
      {/* Modeless Floating & Draggable Export Dialog */}
      <div
        style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
        className="fixed z-40 w-560px max-w-[calc(100vw-24px)] max-h-[calc(100vh-64px)] rounded-xl bg-slate-900/98 border border-indigo-500/50 shadow-[0_20px_60px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col"
      >
        {/* Draggable Header */}
        <div
          onMouseDown={handleDragStart}
          className="px-4 py-3 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between gap-2 cursor-move select-none"
          title="Drag to move Export window (Modeless — you can select contacts or switch folders while this stays open)"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-indigo-500/15 border border-indigo-500/35 flex items-center justify-center shrink-0">
              <Download className="w-3.5 h-3.5 text-indigo-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold text-slate-100 truncate">
                  Export Contacts ({contacts.length})
                </h3>
                <span className="rounded bg-indigo-500/20 border border-indigo-500/35 px-1.5 py-0.2 text-[10px] font-medium text-indigo-200 shrink-0">
                  {selectionModeLabel}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 truncate">
                Stays open for consecutive exports in multiple formats.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <GripHorizontal className="w-4 h-4 text-slate-500 mr-1" />
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              title="Close Export window (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5">
          {/* Format Selection */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Export Format
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {formatOptions.map((opt) => {
                const active = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    className={`rounded-lg border p-2.5 text-left transition cursor-pointer flex items-start gap-2 ${active
                        ? "bg-indigo-600/20 border-indigo-500 text-white"
                        : "bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-900"
                      }`}
                  >
                    <div className="mt-0.5">{opt.icon}</div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold flex items-center gap-1.5">
                        <span className="truncate">{opt.title}</span>
                        {active && <Check className="w-3 h-3 text-indigo-300 shrink-0" />}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                        {opt.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* vCard Version Option for .vcf formats */}
          {(format === "vcf-multi" || format === "vcf-single") && (
            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                vCard Compatibility Version
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setVcfVersion("3.0")}
                  className={`rounded-lg border px-2.5 py-1.5 text-left transition cursor-pointer ${vcfVersion === "3.0"
                      ? "bg-indigo-600/20 border-indigo-500 text-white"
                      : "bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700"
                    }`}
                >
                  <div className="text-xs font-semibold">vCard 3.0 (Standard)</div>
                  <div className="text-[10px] text-slate-400">
                    RFC 2426 UTF-8 · New Outlook, Google, iOS, Android
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setVcfVersion("2.1")}
                  className={`rounded-lg border px-2.5 py-1.5 text-left transition cursor-pointer ${vcfVersion === "2.1"
                      ? "bg-indigo-600/20 border-indigo-500 text-white"
                      : "bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700"
                    }`}
                >
                  <div className="text-xs font-semibold">vCard 2.1 (Classic Outlook)</div>
                  <div className="text-[10px] text-slate-400">
                    QUOTED-PRINTABLE UTF-8 · Legacy Desktop Outlook
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Column Selection for Excel / CSV */}
          {isTabular && (
            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Columns to Export ({selectedCols.length} / {CONTACT_EXPORT_COLUMNS.length})
                </div>
                <div className="flex items-center gap-2.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => updateSelectedCols([...DEFAULT_EXPORT_COLUMN_KEYS])}
                    className="text-sky-300 hover:text-sky-200 underline cursor-pointer"
                  >
                    Default
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedCols(CONTACT_EXPORT_COLUMNS.map((c) => c.key))
                    }
                    className="text-indigo-300 hover:text-indigo-200 underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSelectedCols([])}
                    className="text-slate-400 hover:text-slate-200 underline cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 rounded-lg bg-slate-950/70 border border-slate-800 p-2">
                {CONTACT_EXPORT_COLUMNS.map((col) => {
                  const checked = selectedCols.includes(col.key);
                  return (
                    <label
                      key={col.key}
                      className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] transition cursor-pointer select-none ${checked
                          ? "bg-indigo-600/15 text-slate-100"
                          : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                        }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleColumn(col.key)}
                        className="rounded border-slate-600 text-indigo-500 cursor-pointer shrink-0"
                      />
                      <span className="truncate">{col.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-slate-800 bg-slate-950/70 flex items-center justify-between gap-2">
          <div className="text-[10px] text-slate-400">
            {contacts.length === 0
              ? "Select contacts or a folder to export."
              : "You can export again in another format after saving."}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={
                exporting ||
                contacts.length === 0 ||
                (isTabular && selectedCols.length === 0)
              }
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {exporting
                  ? "Exporting..."
                  : format === "vcf-multi"
                    ? `Export ${contacts.length} .vcf`
                    : format === "vcf-single"
                      ? "Export .vcf"
                      : format === "xlsx"
                        ? "Export Excel"
                        : "Export CSV"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Export Result Confirmation Dialog with Open Folder button */}
      {exportResult && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setExportResult(null);
          }}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-slate-900 border border-emerald-500/40 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <h4 className="text-sm font-bold text-slate-100">
                  Export Complete
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setExportResult(null)}
                className="rounded p-1 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Format</span>
                <span className="font-semibold text-indigo-300">
                  {exportResult.formatLabel}
                </span>
              </div>
              <div className="text-slate-200">{exportResult.summary}</div>
              <div className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-[11px] font-mono text-sky-300 break-all select-text">
                {exportResult.targetPath}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const msg = await adapter.revealInMhzipyOrExplorer(
                      exportResult.targetPath
                    );
                    showToast(msg);
                  } catch (err: unknown) {
                    showToast(
                      `Failed to open folder: ${err instanceof Error ? err.message : String(err)}`
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Open Folder</span>
              </button>
              <button
                type="button"
                onClick={() => setExportResult(null)}
                className="rounded-md bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
