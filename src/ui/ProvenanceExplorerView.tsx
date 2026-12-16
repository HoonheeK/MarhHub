import React, { useMemo } from "react";
import {
  AlertTriangle,
  Copy,
  ExternalLink,
  Fingerprint,
  FolderOpen,
  NotebookPen,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useHubStore } from "../core/useHubStore";
import { getPlatformAdapter } from "../adapters";
import { ProviderBadge } from "./ProviderBadge";

export const ProvenanceExplorerView: React.FC = () => {
  const {
    intakeRecords,
    selectedProvenanceId,
    setSelectedProvenanceId,
    provenanceQuery,
    provenanceProjectFilter,
    refreshProvenance,
    inspectLocalFileProvenance,
    projectSpaces,
    showToast,
  } = useHubStore();

  const adapter = getPlatformAdapter();

  const selectedRecord = useMemo(
    () =>
      intakeRecords.find((r) => r.id === selectedProvenanceId) ||
      intakeRecords[0] ||
      null,
    [intakeRecords, selectedProvenanceId]
  );

  const buildMarhNoteLink = () => {
    if (!selectedRecord) return "";
    const wsFolder = selectedRecord.marhnoteWsDbPath
      ? selectedRecord.marhnoteWsDbPath.replace(/[\\/][^\\/]+$/, "")
      : "";
    const params = new URLSearchParams();
    if (wsFolder) params.set("folder", wsFolder);
    params.set("file", "workspace.db");
    params.set("project", selectedRecord.marhnoteProjectId);
    params.set("page", selectedRecord.marhnotePageId);
    params.set("comp", "MarkdownComp");
    return `marhnote://open?${params.toString()}`;
  };

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden">
      {/* Left List: Organized Project Files */}
      <div className="w-107.5 shrink-0 border-r border-slate-800 bg-slate-900/60 flex flex-col">
        <div className="p-3.5 border-b border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              File Provenance Ledger ({intakeRecords.length})
            </span>
            <button
              onClick={inspectLocalFileProvenance}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1 text-xs font-semibold text-white transition cursor-pointer"
              title="Pick any file on disk — matches even if renamed via SHA-256 hash!"
            >
              <Fingerprint className="w-3.5 h-3.5" />
              Trace Any File
            </button>
          </div>

          <div className="flex gap-2">
            <select
              value={provenanceProjectFilter}
              onChange={(e) => refreshProvenance(e.target.value, provenanceQuery)}
              className="rounded-md bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="all">All Projects</option>
              {projectSpaces.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  [{sp.code}] {sp.name}
                </option>
              ))}
            </select>

            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
              <input
                type="text"
                value={provenanceQuery}
                onChange={(e) => refreshProvenance(provenanceProjectFilter, e.target.value)}
                placeholder="Filter file, sender, memo, SHA-256..."
                className="w-full rounded-md bg-slate-950 border border-slate-800 pl-8 pr-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
          {intakeRecords.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <div className="text-xs font-medium text-slate-400">
                No intake records yet.
              </div>
              <div className="text-[11px] text-slate-500">
                Go to the <strong>Inbox & Intake</strong> tab and click{" "}
                <em>Save to Project</em> on any message to see automatic folder organization and provenance tracking in action.
              </div>
            </div>
          ) : (
            intakeRecords.map((rec) => {
              const active = selectedRecord?.id === rec.id;
              const savedBase = rec.savedFilePath.split(/[\\/]/).pop() || rec.originalFileName;
              return (
                <button
                  key={rec.id}
                  onClick={() => setSelectedProvenanceId(rec.id)}
                  className={`w-full text-left p-3.5 transition cursor-pointer ${
                    active
                      ? "bg-indigo-950/45 border-l-2 border-l-indigo-400"
                      : "hover:bg-slate-800/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] font-semibold text-indigo-300">
                      {rec.projectName}
                    </span>
                    <ProviderBadge provider={rec.provider} kind={rec.kind} />
                  </div>
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {savedBase}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5 truncate">
                    From {rec.senderName} ({rec.senderOrg})
                  </div>
                  {rec.reviewMemo && (
                    <div className="mt-1.5 text-[11px] text-emerald-300/90 bg-emerald-950/30 border border-emerald-500/20 rounded px-2 py-0.5 truncate">
                      Memo: {rec.reviewMemo}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Inspector: 3-Pillar Provenance Card */}
      <div className="flex-1 overflow-y-auto p-6 bg-slate-950">
        {!selectedRecord ? (
          <div className="h-full flex items-center justify-center text-sm text-slate-500">
            Select an ingested file or click "Trace Any File" to view its full origin history.
          </div>
        ) : (
          <div className="max-w-3xl space-y-5">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                Full Provenance Chain
              </div>
              <h2 className="text-xl font-bold text-slate-100 mt-1 break-all">
                {selectedRecord.savedFilePath.split(/[\\/]/).pop() ||
                  selectedRecord.originalFileName}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Ingested at {selectedRecord.ingestedAt.slice(0, 19).replace("T", " ")} · Original Filename:{" "}
                <code className="text-slate-300">{selectedRecord.originalFileName}</code>
              </p>
            </div>

            {/* Pillar 1: MHZipy Local File Asset */}
            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  1. File Asset & Security Inspection (MHZipy)
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  SHA-256 Verified
                </span>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="text-slate-400">
                  Saved Path:{" "}
                  <code className="text-slate-200 break-all">
                    {selectedRecord.savedFilePath}
                  </code>
                </div>
                <div className="text-slate-400">
                  SHA-256 Fingerprint:{" "}
                  <code className="text-slate-300 break-all">
                    {selectedRecord.sha256Hash}
                  </code>
                </div>
                <div className="text-slate-400">
                  Size: <span className="text-slate-200">{selectedRecord.sizeBytes} bytes</span>
                </div>
              </div>

              {selectedRecord.safetyWarning && (
                <div className="flex items-start gap-2 rounded-lg bg-amber-950/40 border border-amber-500/40 p-2.5 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>{selectedRecord.safetyWarning}</span>
                </div>
              )}

              {selectedRecord.zipEntries.length > 0 && (
                <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5">
                  <div className="text-[11px] font-semibold text-slate-400 mb-1">
                    Archive Contents ({selectedRecord.zipEntries.length} entries):
                  </div>
                  <ul className="text-xs text-slate-300 space-y-0.5 max-h-28 overflow-y-auto font-mono">
                    {selectedRecord.zipEntries.map((entry, idx) => (
                      <li key={idx}>{entry}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  onClick={async () => {
                    try {
                      const msg = await adapter.openInMhzipy(selectedRecord.savedFilePath);
                      showToast(msg);
                    } catch (err: unknown) {
                      showToast(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in MHZipy
                </button>
                <button
                  onClick={async () => {
                    const msg = await adapter.revealInMhzipyOrExplorer(
                      selectedRecord.savedFilePath
                    );
                    showToast(msg);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Reveal in MHZipy / Explorer
                </button>
                <button
                  onClick={async () => {
                    await adapter.copyToClipboard(selectedRecord.savedFilePath);
                    showToast("Copied file path to clipboard.");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs text-slate-200 transition cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Path
                </button>
              </div>
            </div>

            {/* Pillar 2: Communication Source */}
            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-sky-300">
                  2. Communication Origin (Who, When, Why)
                </span>
                <ProviderBadge
                  provider={selectedRecord.provider}
                  kind={selectedRecord.kind}
                />
              </div>

              <div className="space-y-1 text-xs">
                <div className="text-sm font-semibold text-slate-100">
                  {selectedRecord.subject}
                </div>
                <div className="text-slate-300">
                  Sender: <strong>{selectedRecord.senderName}</strong> &lt;
                  {selectedRecord.senderAddress}&gt; · {selectedRecord.senderOrg}
                </div>
                <div className="text-slate-400">
                  Message Received:{" "}
                  {selectedRecord.messageReceivedAt.slice(0, 19).replace("T", " ")}
                </div>
              </div>

              {selectedRecord.messageDeepLink && (
                <button
                  onClick={() => adapter.openExternalUrl(selectedRecord.messageDeepLink)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-medium text-sky-300 transition cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Jump to Original Email / Chat Thread
                </button>
              )}
            </div>

            {/* Pillar 3: MarhNote Knowledge Binding */}
            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                  3. Linked Knowledge Page (MarhNote SQLite WAL)
                </span>
                <span className="text-[11px] text-slate-400">
                  Project: <code>{selectedRecord.marhnoteProjectId}</code>
                </span>
              </div>

              {selectedRecord.reviewMemo ? (
                <div className="rounded-lg bg-indigo-950/40 border border-indigo-500/30 p-3 text-xs text-indigo-100">
                  <span className="font-semibold text-indigo-300">Review Memo: </span>
                  {selectedRecord.reviewMemo}
                </div>
              ) : (
                <div className="text-xs text-slate-500 italic">
                  No custom review memo entered during intake.
                </div>
              )}

              <div className="text-xs text-slate-400 space-y-1">
                <div>
                  Workspace DB:{" "}
                  <code className="text-slate-300 break-all">
                    {selectedRecord.marhnoteWsDbPath || "(Not configured)"}
                  </code>
                </div>
                <div>
                  Target Markdown Page ID:{" "}
                  <code className="text-slate-300">{selectedRecord.marhnotePageId}</code>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  onClick={async () => {
                    const link = buildMarhNoteLink();
                    const wsFolder = selectedRecord.marhnoteWsDbPath
                      ? selectedRecord.marhnoteWsDbPath.replace(/[\\/][^\\/]+$/, "")
                      : undefined;
                    const msg = await adapter.openMarhNoteLink(link, wsFolder);
                    showToast(msg);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                >
                  <NotebookPen className="w-3.5 h-3.5" />
                  Open Page in MarhNote
                </button>
                <button
                  onClick={async () => {
                    const link = buildMarhNoteLink();
                    await adapter.copyToClipboard(link);
                    showToast("Copied marhnote:// deep-link to clipboard!");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs text-slate-200 transition cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy marhnote:// Link
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
