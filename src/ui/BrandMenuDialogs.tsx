import React, { useEffect, useState } from "react";
import { BookOpen, Download, Info, Loader2, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useHubStore } from "../core/useHubStore";
import { isTauriRuntime } from "../adapters";
import {
  checkForUpdates,
  type UpdateAlertPayload,
  type UpdateConfirmPayload,
} from "../core/updater";

interface ModalBaseProps {
  open: boolean;
  onClose: () => void;
}

interface AboutDialogProps extends ModalBaseProps {
  disableUpdateCheck?: boolean;
  onToggleUpdateCheck?: (disabled: boolean) => void;
}

export const UpdateNoticeModals: React.FC<{
  alertMessage: UpdateAlertPayload | null;
  onCloseAlert: () => void;
  confirmAction: UpdateConfirmPayload | null;
  onCloseConfirm: () => void;
}> = ({ alertMessage, onCloseAlert, confirmAction, onCloseConfirm }) => {
  const [installingStatus, setInstallingStatus] = useState<string | null>(null);

  const handleConfirmInstall = async () => {
    if (!confirmAction || installingStatus) return;
    setInstallingStatus("Downloading update...");
    try {
      await confirmAction.onConfirm((status) => setInstallingStatus(status));
    } finally {
      setInstallingStatus(null);
      onCloseConfirm();
    }
  };

  return (
    <>
      {alertMessage && (
        <div
          className="fixed inset-0 z-70 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onCloseAlert();
          }}
        >
          <div className="w-full max-w-sm rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Info className="w-4 h-4 text-indigo-400" />
                {alertMessage.title}
              </div>
              <button
                type="button"
                onClick={onCloseAlert}
                className="rounded-md p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap wrap-break-word">
                {alertMessage.message}
              </p>
            </div>
            <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/90 flex justify-end">
              <button
                type="button"
                onClick={onCloseAlert}
                className="rounded-md bg-indigo-600 hover:bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmAction && (
        <div
          className="fixed inset-0 z-70 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !installingStatus) onCloseConfirm();
          }}
        >
          <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Download className="w-4 h-4 text-indigo-400" />
                {confirmAction.title}
              </div>
              {!installingStatus && (
                <button
                  type="button"
                  onClick={onCloseConfirm}
                  className="rounded-md p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap wrap-break-word max-h-56 overflow-y-auto">
                {confirmAction.message}
              </p>
              {installingStatus && (
                <div className="flex items-center gap-2 rounded-lg bg-indigo-950/50 border border-indigo-500/30 px-3 py-2 text-xs text-indigo-200">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-indigo-400" />
                  <span>{installingStatus}</span>
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/90 flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(installingStatus)}
                onClick={onCloseConfirm}
                className="rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 px-3.5 py-1.5 text-xs font-medium text-slate-200 cursor-pointer disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(installingStatus)}
                onClick={handleConfirmInstall}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:cursor-not-allowed"
              >
                {installingStatus ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Updating...
                  </>
                ) : (
                  "Install & Restart"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const AboutDialog: React.FC<AboutDialogProps> = ({
  open,
  onClose,
  disableUpdateCheck = false,
  onToggleUpdateCheck,
}) => {
  const { runtimeLabel, dbInfo } = useHubStore();
  const [version, setVersion] = useState<string>("0.1.0");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [alertMessage, setAlertMessage] = useState<UpdateAlertPayload | null>(null);
  const [confirmAction, setConfirmAction] = useState<UpdateConfirmPayload | null>(null);

  useEffect(() => {
    if (!open || !isTauriRuntime()) return;
    import("@tauri-apps/api/app")
      .then(({ getVersion }) => getVersion())
      .then((v) => {
        if (v) setVersion(v);
      })
      .catch(console.error);
  }, [open]);

  if (!open) return null;

  const handleCheckUpdates = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      await checkForUpdates(
        true,
        (title, message) => setAlertMessage({ title, message }),
        (payload) => setConfirmAction(payload)
      );
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <Info className="w-4 h-4 text-indigo-400" />
            About MarhHub
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 flex flex-col items-center text-center space-y-3.5">
          <img
            src="/app-icon.png"
            alt="MarhHub"
            className="w-16 h-16 rounded-2xl shadow-lg"
          />
          <div>
            <h3 className="text-lg font-bold text-white">MarhHub</h3>
            <p className="text-xs text-indigo-300 font-medium">
              Version {version} · MarhNote × MHZipy Collaboration Suite
            </p>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Multi-ecosystem Email & Chat Attachment Desk linking Microsoft 365,
            Google Workspace, and Naver with MHZipy project folders and MarhNote
            knowledge logs.
          </p>

          {/* App Updates Section (modeled after MHZipy) */}
          <div className="w-full rounded-lg bg-slate-950 border border-slate-800 p-3.5 text-left space-y-2.5">
            <div>
              <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 text-indigo-400" />
                App Updates
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Check if a newer version of MarhHub is available.
              </p>
            </div>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={handleCheckUpdates}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 px-3 py-1.5 text-xs font-medium text-white transition cursor-pointer disabled:cursor-not-allowed"
              >
                {checkingUpdate ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Checking...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    Check for Updates
                  </>
                )}
              </button>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={!disableUpdateCheck}
                  onChange={(e) => onToggleUpdateCheck?.(!e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-indigo-500 cursor-pointer"
                />
                <span className="text-xs text-slate-300">Check on Startup</span>
              </label>
            </div>
          </div>

          <div className="w-full rounded-lg bg-slate-950 border border-slate-800 p-3 text-left text-[11px] text-slate-400 space-y-1">
            <div>
              Runtime: <strong className="text-slate-200">{runtimeLabel}</strong>
            </div>
            <div className="truncate">
              Storage: <code className="text-slate-300">{dbInfo || "Local SQLite WAL"}</code>
            </div>
            <div>
              Publisher: <span className="text-slate-200">Marhsoft</span>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/90 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-md bg-indigo-600 hover:bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      <UpdateNoticeModals
        alertMessage={alertMessage}
        onCloseAlert={() => setAlertMessage(null)}
        confirmAction={confirmAction}
        onCloseConfirm={() => setConfirmAction(null)}
      />
    </div>
  );
};

const OPEN_SOURCE_LIBS = [
  { name: "Tauri v2", license: "MIT / Apache-2.0", desc: "Cross-platform desktop runtime & WebView bridge" },
  { name: "React 19", license: "MIT", desc: "Declarative UI component framework" },
  { name: "Zustand", license: "MIT", desc: "Lightweight reactive state management" },
  { name: "Tailwind CSS v4", license: "MIT", desc: "Utility-first CSS styling engine" },
  { name: "Lucide React", license: "ISC", desc: "Crisp open-source icon toolkit" },
  { name: "rusqlite (SQLite WAL)", license: "MIT", desc: "Embedded SQLite database engine for Rust" },
  { name: "ammonia", license: "MIT / Apache-2.0", desc: "Native Rust HTML5 security sanitizer" },
  { name: "html2text", license: "MIT", desc: "Native Rust HTML to clean plain-text converter" },
  { name: "mailparse", license: "0BSD", desc: "RFC-5322 / MIME email & attachment parser" },
  { name: "zip & aes-gcm", license: "MIT / Apache-2.0", desc: "Archive inspection & hardware-bound encrypted vault" },
];

export const OpenSourceDialog: React.FC<ModalBaseProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <BookOpen className="w-4 h-4 text-emerald-400" />
            Open Source Licenses
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto divide-y divide-slate-800/80">
          {OPEN_SOURCE_LIBS.map((lib) => (
            <div key={lib.name} className="py-2.5 flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-100">{lib.name}</div>
                <div className="text-[11px] text-slate-400">{lib.desc}</div>
              </div>
              <span className="shrink-0 rounded bg-slate-800 border border-slate-700 px-2 py-0.5 text-[10px] font-mono text-slate-300">
                {lib.license}
              </span>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/90 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-md bg-slate-800 hover:bg-slate-700 px-4 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export const LicenseDialog: React.FC<ModalBaseProps> = ({ open, onClose }) => {
  const { showToast } = useHubStore();
  const [email, setEmail] = useState("");
  const [key, setKey] = useState("");

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            MarhHub License
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-lg bg-emerald-950/35 border border-emerald-500/30 p-3.5 space-y-1">
            <div className="text-xs font-bold text-emerald-300">
              Developer Preview Edition (Active)
            </div>
            <div className="text-[11px] text-slate-300">
              All local collaboration, provenance tracking, and MarhNote/MHZipy bridge features are unlocked.
            </div>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Registered Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-md bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">License Key</label>
              <input
                type="text"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="MHHB-XXXX-XXXX-XXXX"
                className="w-full rounded-md bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-slate-100 font-mono"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/90 flex items-center justify-between">
          <button
            onClick={onClose}
            className="rounded-md bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs text-slate-300 cursor-pointer"
          >
            Close
          </button>
          <button
            onClick={() => {
              showToast("Developer Preview license is already active.");
              onClose();
            }}
            className="rounded-md bg-emerald-600 hover:bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            Activate
          </button>
        </div>
      </div>
    </div>
  );
};
