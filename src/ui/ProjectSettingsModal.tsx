import React, { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  CloudCog,
  FolderCog,
  FolderSearch,
  Plus,
  Save,
  X,
} from "lucide-react";
import { useHubStore } from "../core/useHubStore";
import { getPlatformAdapter } from "../adapters";
import type {
  FolderNamingRule,
  MarhNoteProjectSummary,
  ProjectSpace,
} from "../core/models";

export const ProjectRoutingSettingsPanel: React.FC<{
  onSaved?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  registerSaveHandler?: (fn: (() => Promise<void>) | null) => void;
  hideInlineSaveButton?: boolean;
  initialRegisterFolder?: { folderPath: string; suggestedName?: string | null } | null;
  onConsumedRegisterFolder?: () => void;
}> = ({
  onSaved,
  onDirtyChange,
  registerSaveHandler,
  hideInlineSaveButton = false,
  initialRegisterFolder = null,
  onConsumedRegisterFolder,
}) => {
  const {
    projectSpaces,
    selectedProjectSpaceId,
    saveProjectSpace,
    outbox,
    runtimeLabel,
    dbInfo,
    showToast,
  } = useHubStore();

  const adapter = getPlatformAdapter();

  const [editingSpace, setEditingSpace] = useState<ProjectSpace | null>(null);
  const [discoveredProjects, setDiscoveredProjects] = useState<MarhNoteProjectSummary[]>([]);
  const [showAdvancedSync, setShowAdvancedSync] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const updateEditingSpace = (
    updater: ProjectSpace | ((prev: ProjectSpace | null) => ProjectSpace | null)
  ) => {
    setEditingSpace(updater);
    setIsDirty(true);
    onDirtyChange?.(true);
  };

  useEffect(() => {
    if (!initialRegisterFolder?.folderPath) return;
    const rawFolder = initialRegisterFolder.folderPath.trim();
    if (!rawFolder) return;
    const existing = projectSpaces.find(
      (s) => s.mhzipyRootFolder.trim().toLowerCase() === rawFolder.toLowerCase()
    );
    if (existing) {
      setEditingSpace({ ...existing });
      showToast(`Folder is already registered under project "${existing.name}".`);
    } else {
      const folderLeaf =
        initialRegisterFolder.suggestedName?.trim() ||
        rawFolder.replace(/\\+$/, "").split(/[\\/]/).pop() ||
        `Project ${projectSpaces.length + 1}`;
      const code = folderLeaf
        .replace(/[^A-Za-z0-9]/g, "")
        .toUpperCase()
        .slice(0, 8) || `PRJ-${projectSpaces.length + 1}`;
      updateEditingSpace({
        id: `019395a0-${Math.floor(Math.random() * 9000 + 1000)}-7000-8000-${Date.now()
          .toString(16)
          .padStart(12, "0")
          .slice(-12)}`,
        name: folderLeaf,
        code,
        mhzipyRootFolder: rawFolder,
        folderNamingRule: "date_sender",
        autoExtractZip: true,
        marhnoteWsDbPath: projectSpaces[0]?.marhnoteWsDbPath || "",
        marhnoteProjectId: "default",
        marhnoteProjectName: folderLeaf,
        marhnoteIntakePageId: "",
        updatedAt: new Date().toISOString(),
      });
      showToast(`Pre-filled new project folder from MHZipy. Click "Save Project Settings" to confirm.`);
    }
    onConsumedRegisterFolder?.();
  }, [initialRegisterFolder, projectSpaces]);

  useEffect(() => {
    const current =
      projectSpaces.find((s) => s.id === selectedProjectSpaceId) ||
      projectSpaces[0] ||
      null;
    if (current && !initialRegisterFolder) {
      setEditingSpace((prev) => (prev && prev.id === current.id ? prev : { ...current }));
    }
  }, [selectedProjectSpaceId, projectSpaces, initialRegisterFolder]);

  const handleSave = async () => {
    if (!editingSpace) return;
    await saveProjectSpace({
      ...editingSpace,
      updatedAt: new Date().toISOString(),
    });
    setIsDirty(false);
    onDirtyChange?.(false);
    await adapter.emitPreferencesUpdated();
    onSaved?.();
  };

  useEffect(() => {
    if (!registerSaveHandler) return;
    registerSaveHandler(isDirty ? handleSave : null);
    return () => registerSaveHandler(null);
  }, [registerSaveHandler, isDirty, editingSpace]);

  if (!editingSpace) {
    return (
      <div className="p-6 text-xs text-slate-400">
        Loading project spaces...
      </div>
    );
  }

  const handleLoadMarhNoteDb = async (dbPath: string) => {
    if (!dbPath.trim()) return;
    const list = await adapter.listMarhNoteProjects(dbPath.trim());
    setDiscoveredProjects(list);
    if (list.length > 0) {
      updateEditingSpace((prev) =>
        prev
          ? {
              ...prev,
              marhnoteWsDbPath: dbPath.trim(),
              marhnoteProjectId: list[0].id,
              marhnoteProjectName: list[0].name,
            }
          : null
      );
      showToast(`Found ${list.length} project(s) in MarhNote database!`);
    } else {
      showToast("Database path set (will initialize automatically on first save).");
    }
  };

  const handleCreateNewSpace = () => {
    const code = `PRJ-${projectSpaces.length + 1}`;
    updateEditingSpace({
      id: `019395a0-${Math.floor(Math.random() * 9000 + 1000)}-7000-8000-${Date.now()
        .toString(16)
        .padStart(12, "0")
        .slice(-12)}`,
      name: `New Project ${projectSpaces.length + 1}`,
      code,
      mhzipyRootFolder: `C:\\START\\09_ProgDrill\\Tauri\\MarhHub\\ProjectVault\\${code}`,
      folderNamingRule: "date_sender",
      autoExtractZip: true,
      marhnoteWsDbPath: projectSpaces[0]?.marhnoteWsDbPath || "",
      marhnoteProjectId: `proj-${code.toLowerCase()}`,
      marhnoteProjectName: `New Project ${projectSpaces.length + 1}`,
      marhnoteIntakePageId: `page-intake-${code.toLowerCase()}`,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-4">
      {/* Project Selector Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {projectSpaces.map((sp) => (
            <button
              key={sp.id}
              onClick={() => setEditingSpace({ ...sp })}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                editingSpace.id === sp.id
                  ? "bg-indigo-600/25 border-indigo-500 text-indigo-200"
                  : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              [{sp.code}] {sp.name}
            </button>
          ))}
        </div>
        <button
          onClick={handleCreateNewSpace}
          className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Project
        </button>
      </div>

      {/* Form Fields */}
      <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label className="block text-xs text-slate-400 mb-1">Project Code</label>
          <input
            type="text"
            value={editingSpace.code}
            onChange={(e) =>
              updateEditingSpace({ ...editingSpace, code: e.target.value })
            }
            className="w-full rounded-md bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">Project Name</label>
          <input
            type="text"
            value={editingSpace.name}
            onChange={(e) =>
              updateEditingSpace({ ...editingSpace, name: e.target.value })
            }
            className="w-full rounded-md bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs text-slate-400 mb-1">
            Attachment Save Folder (MHZipy Project Folder)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={editingSpace.mhzipyRootFolder}
              onChange={(e) =>
                updateEditingSpace({
                  ...editingSpace,
                  mhzipyRootFolder: e.target.value,
                })
              }
              className="flex-1 rounded-md bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100 font-mono"
            />
            <button
              onClick={async () => {
                const dir = await adapter.pickDirectory(editingSpace.mhzipyRootFolder);
                if (dir) {
                  updateEditingSpace({ ...editingSpace, mhzipyRootFolder: dir });
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs text-slate-200 cursor-pointer"
            >
              <FolderSearch className="w-3.5 h-3.5" />
              Browse
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">Subfolder Naming Rule</label>
          <select
            value={editingSpace.folderNamingRule}
            onChange={(e) =>
              updateEditingSpace({
                ...editingSpace,
                folderNamingRule: e.target.value as FolderNamingRule,
              })
            }
            className="w-full rounded-md bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100"
          >
            <option value="date_sender">YYYY-MM-DD_Sender (Recommended)</option>
            <option value="sender_date">Sender / YYYY-MM-DD</option>
            <option value="flat">Save directly in Project Folder</option>
          </select>
        </div>

        <div className="flex items-center pt-5">
          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={editingSpace.autoExtractZip}
              onChange={(e) =>
                updateEditingSpace({
                  ...editingSpace,
                  autoExtractZip: e.target.checked,
                })
              }
            />
            Scan & auto-extract safe `.zip` files
          </label>
        </div>

        <div className="sm:col-span-2 pt-1 border-t border-slate-800/80">
          <label className="block text-xs text-slate-400 mb-1">
            Linked MarhNote Database (`workspace.db`)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={editingSpace.marhnoteWsDbPath}
              onChange={(e) =>
                updateEditingSpace({
                  ...editingSpace,
                  marhnoteWsDbPath: e.target.value,
                })
              }
              className="flex-1 rounded-md bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100 font-mono"
            />
            <button
              onClick={async () => {
                const picked = await adapter.pickFile([
                  { name: "MarhNote DB", extensions: ["db", "sqlite", "marhdb"] },
                ]);
                if (picked) await handleLoadMarhNoteDb(picked);
              }}
              className="rounded-md bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs text-slate-200 cursor-pointer"
            >
              Select DB
            </button>
            <button
              onClick={() => handleLoadMarhNoteDb(editingSpace.marhnoteWsDbPath)}
              className="rounded-md bg-indigo-950/70 hover:bg-indigo-900 border border-indigo-500/30 px-3 py-1.5 text-xs text-indigo-200 cursor-pointer"
            >
              Load Projects
            </button>
          </div>
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs text-slate-400 mb-1">
            Target MarhNote Project
          </label>
          {discoveredProjects.length > 0 ? (
            <select
              value={editingSpace.marhnoteProjectId}
              onChange={(e) => {
                const found = discoveredProjects.find((p) => p.id === e.target.value);
                updateEditingSpace({
                  ...editingSpace,
                  marhnoteProjectId: e.target.value,
                  marhnoteProjectName: found?.name || e.target.value,
                });
              }}
              className="w-full rounded-md bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100"
            >
              {discoveredProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.id})
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={editingSpace.marhnoteProjectId}
              onChange={(e) =>
                updateEditingSpace({
                  ...editingSpace,
                  marhnoteProjectId: e.target.value,
                })
              }
              className="w-full rounded-md bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100 font-mono"
            />
          )}
        </div>
      </div>

      {/* Collapsible Advanced Cloud/Server Sync Info */}
      <div className="rounded-lg border border-slate-800 bg-slate-950/50">
        <button
          onClick={() => setShowAdvancedSync((v) => !v)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <CloudCog className="w-3.5 h-3.5 text-sky-400" />
            Advanced: Runtime & Server Sync Outbox ({outbox.pendingCount} pending)
          </span>
          {showAdvancedSync ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </button>
        {showAdvancedSync && (
          <div className="px-3.5 pb-3 pt-1 border-t border-slate-800/80 text-[11px] text-slate-400 space-y-1">
            <div>
              Active Platform Adapter: <strong className="text-sky-300">{runtimeLabel}</strong>
            </div>
            <div className="break-all">
              Local Storage: <code className="text-slate-300">{dbInfo}</code>
            </div>
            <div>
              Queued Outbox Events for Web/Server Sync:{" "}
              <strong className="text-amber-300">{outbox.pendingCount}</strong> / {outbox.totalCount}
            </div>
          </div>
        )}
      </div>

      {!hideInlineSaveButton && (
        <div className="flex justify-end pt-1">
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Project Settings
          </button>
        </div>
      )}
    </div>
  );
};

export const ProjectSettingsModal: React.FC<{
  initialRegisterFolder?: { folderPath: string; suggestedName?: string | null } | null;
  onConsumedRegisterFolder?: () => void;
}> = ({ initialRegisterFolder = null, onConsumedRegisterFolder }) => {
  const { isProjectModalOpen, setProjectModalOpen } = useHubStore();

  if (!isProjectModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setProjectModalOpen(false);
      }}
    >
      <div className="w-full max-w-2xl rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
              <FolderCog className="w-4 h-4 text-indigo-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Project Routing & Storage Settings
              </h2>
              <p className="text-xs text-slate-400">
                Configure target MHZipy folders and linked MarhNote projects for each workspace.
              </p>
            </div>
          </div>
          <button
            onClick={() => setProjectModalOpen(false)}
            className="rounded-md p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto">
          <ProjectRoutingSettingsPanel
            initialRegisterFolder={initialRegisterFolder}
            onConsumedRegisterFolder={onConsumedRegisterFolder}
          />
        </div>
      </div>
    </div>
  );
};
