import React, { useEffect, useState } from "react";
import {
  Check,
  Database,
  FolderCog,
  FolderOpen,
  HardDrive,
  Loader2,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import type { StorageLocationConfig } from "../core/models";

interface StorageLocationPanelProps {
  mode: "onboarding" | "preferences";
  initialConfig?: StorageLocationConfig | null;
  onSaved?: (config: StorageLocationConfig, dataDirChanged: boolean) => void;
  onToast?: (message: string) => void;
}

export const StorageLocationPanel: React.FC<StorageLocationPanelProps> = ({
  mode,
  initialConfig = null,
  onSaved,
  onToast,
}) => {
  const adapter = getPlatformAdapter();
  const isDesktop = adapter.env === "tauri-windows";

  const [config, setConfig] = useState<StorageLocationConfig | null>(initialConfig);
  const [dataDir, setDataDir] = useState(initialConfig?.dataDir || "");
  const [projectVaultDir, setProjectVaultDir] = useState(
    initialConfig?.projectVaultDir || ""
  );
  const [migrateExisting, setMigrateExisting] = useState(true);
  const [loading, setLoading] = useState(!initialConfig);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialConfig) {
      setConfig(initialConfig);
      setDataDir(initialConfig.dataDir);
      setProjectVaultDir(initialConfig.projectVaultDir);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    adapter
      .getStorageLocationConfig()
      .then((cfg) => {
        if (cancelled) return;
        setConfig(cfg);
        setDataDir(cfg.dataDir);
        setProjectVaultDir(cfg.projectVaultDir);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialConfig, adapter]);

  const normalize = (p: string) => p.trim().replace(/\//g, "\\").toLowerCase();
  const dataDirChanged = Boolean(
    config && normalize(dataDir) !== normalize(config.dataDir)
  );
  const vaultDirChanged = Boolean(
    config && normalize(projectVaultDir) !== normalize(config.projectVaultDir)
  );
  const hasChanges = dataDirChanged || vaultDirChanged;
  const isUsingDefaults = Boolean(
    config &&
    normalize(dataDir) === normalize(config.defaultDataDir) &&
    normalize(projectVaultDir) === normalize(config.defaultProjectVaultDir)
  );

  const handleBrowseDataDir = async () => {
    const picked = await adapter.pickDirectory(dataDir || config?.defaultDataDir);
    if (picked) {
      setDataDir(picked);
      setSavedNotice(null);
      setError(null);
    }
  };

  const handleBrowseVaultDir = async () => {
    const picked = await adapter.pickDirectory(
      projectVaultDir || config?.defaultProjectVaultDir
    );
    if (picked) {
      setProjectVaultDir(picked);
      setSavedNotice(null);
      setError(null);
    }
  };

  const handleSave = async (useDefaults = false) => {
    if (!config) return;
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    const nextData = useDefaults ? config.defaultDataDir : dataDir.trim() || config.defaultDataDir;
    const nextVault = useDefaults
      ? config.defaultProjectVaultDir
      : projectVaultDir.trim() || config.defaultProjectVaultDir;
    const willChangeDataDir = normalize(nextData) !== normalize(config.dataDir);
    try {
      const updated = await adapter.saveStorageLocationConfig({
        dataDir: nextData,
        projectVaultDir: nextVault,
        migrateExisting: willChangeDataDir ? migrateExisting : false,
        markSetupCompleted: true,
      });
      setConfig(updated);
      setDataDir(updated.dataDir);
      setProjectVaultDir(updated.projectVaultDir);
      const msg = willChangeDataDir
        ? "Storage folders updated and existing data migrated."
        : "Storage folder settings saved.";
      setSavedNotice(msg);
      onToast?.(msg);
      onSaved?.(updated, willChangeDataDir);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400 py-4">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
        <span>Loading storage folder configuration...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-lg bg-rose-950/50 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {savedNotice && mode === "preferences" && (
        <div className="rounded-lg bg-emerald-950/40 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* 1. Mail & Database Folder */}
      <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <Database className="w-3.5 h-3.5 text-indigo-400" />
              <span>Mail &amp; Database Storage Folder</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Stores synced emails (<code className="text-slate-300">collab.db</code>), chat logs (<code className="text-slate-300">chat.db</code>), and local attachment cache (<code className="text-slate-300">mail_cache</code>).
            </p>
          </div>
          {config && normalize(dataDir) !== normalize(config.defaultDataDir) && (
            <button
              type="button"
              onClick={() => {
                setDataDir(config.defaultDataDir);
                setSavedNotice(null);
              }}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer shrink-0"
              title="Reset to default system folder"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Default</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={dataDir}
            onChange={(e) => {
              setDataDir(e.target.value);
              setSavedNotice(null);
            }}
            className="flex-1 min-w-0 rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
          />
          {isDesktop && (
            <>
              <button
                type="button"
                onClick={() => void handleBrowseDataDir()}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                <span>Browse...</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void adapter
                    .revealInMhzipyOrExplorer(dataDir)
                    .then((m) => onToast?.(m))
                    .catch(() => { })
                }
                title="Open current folder in Explorer"
                className="rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 p-1.5 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
              >
                <HardDrive className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>

        {config && (
          <div className="text-[10.5px] text-slate-500 font-mono truncate">
            Default: {config.defaultDataDir}
          </div>
        )}
      </div>

      {/* 2. Default Project Vault Folder */}
      <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <FolderCog className="w-3.5 h-3.5 text-amber-400" />
              <span>Default Project Vault Folder (Save to Project)</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Default archive root folder used when saving email attachments to project spaces (MHZipy / Provenance).
            </p>
          </div>
          {config &&
            normalize(projectVaultDir) !== normalize(config.defaultProjectVaultDir) && (
              <button
                type="button"
                onClick={() => {
                  setProjectVaultDir(config.defaultProjectVaultDir);
                  setSavedNotice(null);
                }}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer shrink-0"
                title="Reset to default folder"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Default</span>
              </button>
            )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={projectVaultDir}
            onChange={(e) => {
              setProjectVaultDir(e.target.value);
              setSavedNotice(null);
            }}
            className="flex-1 min-w-0 rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
          />
          {isDesktop && (
            <button
              type="button"
              onClick={() => void handleBrowseVaultDir()}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
              <span>Browse...</span>
            </button>
          )}
        </div>

        {config && (
          <div className="text-[10.5px] text-slate-500 font-mono truncate">
            Default: {config.defaultProjectVaultDir}
          </div>
        )}
      </div>

      {/* Data migration checkbox when user changes Mail & DB folder */}
      {dataDirChanged && (
        <label className="flex items-center gap-2.5 rounded-lg border border-indigo-500/35 bg-indigo-950/30 px-3.5 py-2.5 text-xs text-indigo-100 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={migrateExisting}
            onChange={(e) => setMigrateExisting(e.target.checked)}
            className="rounded border-indigo-400 bg-slate-950 text-indigo-500 cursor-pointer"
          />
          <span>
            Copy existing emails, chats, and cached attachments to the new storage folder
          </span>
        </label>
      )}

      {/* Action Buttons */}
      {mode === "onboarding" ? (
        <div className="flex items-center justify-between gap-2 pt-2">
          <span className="text-[11px] text-slate-400">
            You can change these folders anytime in <strong>Preferences → General</strong>.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {!isUsingDefaults && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(true)}
                className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 disabled:opacity-50 transition cursor-pointer"
              >
                Use Default Folders
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {hasChanges
                      ? "Save Custom Folders & Start"
                      : "Keep Default Folders & Start"}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-slate-500">
            Account credentials (<code className="text-slate-400">vault.enc</code>) always remain encrypted in your OS config folder.
          </span>
          <button
            type="button"
            disabled={saving || !hasChanges}
            onClick={() => void handleSave(false)}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer shrink-0"
          >
            {saving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Applying...</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Apply Storage Folders</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};

interface FirstRunStorageSetupModalProps {
  open: boolean;
  config: StorageLocationConfig | null;
  onCompleted: (config: StorageLocationConfig, dataDirChanged: boolean) => void;
  onToast?: (message: string) => void;
}

export const FirstRunStorageSetupModal: React.FC<FirstRunStorageSetupModalProps> = ({
  open,
  config,
  onCompleted,
  onToast,
}) => {
  if (!open || !config) return null;

  return (
    <div className="fixed inset-0 z-150 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Welcome to MarhHub — Storage Folder Setup"
        className="w-full max-w-2xl rounded-xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-linear-to-r from-indigo-950/70 via-slate-900 to-slate-900 flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center text-indigo-300 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              Welcome to MarhHub — Choose Your Storage Folders
            </h2>
            <p className="text-xs text-slate-300/90 mt-1 leading-relaxed">
              MarhHub stores your emails, chat history, attachment cache, and archived project files locally on your PC. Review the default folders below, or choose a different drive/folder before getting started.
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto">
          <StorageLocationPanel
            mode="onboarding"
            initialConfig={config}
            onSaved={onCompleted}
            onToast={onToast}
          />
        </div>
      </div>
    </div>
  );
};
