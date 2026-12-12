import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getPlatformAdapter } from "../adapters";
import type { MailFolder, UnifiedMessage } from "../core/models";
import {
  loadSmartTriageCustomKeywords,
  loadSmartTriageModel,
  loadSmartTriageOverrides,
  loadSmartTriageReviewed,
  type SmartTriageCustomKeywords,
  type SmartTriageModel,
  type SmartTriageOverrides,
  type SmartTriageReviewedMap,
} from "../core/smartTriage";
import { SmartTriageCalibrationModal } from "./SmartTriageCalibrationModal";

interface StandaloneTriageLabWindowProps {
  initialFolderId?: string;
  initialFolderLabel?: string;
}

export const StandaloneTriageLabWindow: React.FC<StandaloneTriageLabWindowProps> = ({
  initialFolderId = "inbox",
  initialFolderLabel = "Inbox",
}) => {
  const adapter = getPlatformAdapter();
  const [folderId, setFolderId] = useState(initialFolderId || "inbox");
  const [folderLabel, setFolderLabel] = useState(initialFolderLabel || "Inbox");
  const [messages, setMessages] = useState<UnifiedMessage[]>([]);
  const [mailFolders, setMailFolders] = useState<MailFolder[]>([]);
  const [knownContactEmails, setKnownContactEmails] = useState<Set<string>>(new Set());
  const [model, setModel] = useState<SmartTriageModel>(() => loadSmartTriageModel());
  const [overrides, setOverrides] = useState<SmartTriageOverrides>(() => loadSmartTriageOverrides());
  const [reviewedMap, setReviewedMap] = useState<SmartTriageReviewedMap>(() =>
    loadSmartTriageReviewed()
  );
  const [customKeywords, setCustomKeywords] = useState<SmartTriageCustomKeywords>(() =>
    loadSmartTriageCustomKeywords()
  );
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const loadData = useCallback(
    async (targetFolderId: string) => {
      try {
        const [msgs, folders, contacts] = await Promise.all([
          adapter.listMessages(targetFolderId, "all", ""),
          adapter.listMailFolders(),
          adapter.listContacts().catch(() => []),
        ]);
        setMessages(msgs);
        setMailFolders(folders);
        setKnownContactEmails(
          new Set(
            contacts
              .map((c) => (c.email || "").trim().toLowerCase())
              .filter((e) => e.includes("@"))
          )
        );
      } catch (err) {
        showToast(
          `Failed to load folder emails: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    },
    [adapter, showToast]
  );

  useEffect(() => {
    void loadData(folderId);
  }, [folderId, loadData]);

  // Listen for navigation events when user clicks Lab / Alt+L on another folder in Main Window
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    adapter
      .onTriageLabNavigateEvent(({ folderId: nextFid, folderLabel: nextLabel }) => {
        const targetFid = nextFid || folderId;
        if (nextFid) setFolderId(nextFid);
        if (nextLabel) setFolderLabel(nextLabel);
        // Always refresh folder messages even if folderId is unchanged (reflects deletions/moves in Main Window)
        void loadData(targetFid);
        // Also reload latest local triage state in case user taught something in Main Window
        setModel(loadSmartTriageModel());
        setOverrides(loadSmartTriageOverrides());
        setReviewedMap(loadSmartTriageReviewed());
        setCustomKeywords(loadSmartTriageCustomKeywords());
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, [adapter, folderId, loadData]);

  // Refresh message list when the Lab window regains focus or Main Window modifies mail
  useEffect(() => {
    const onFocus = () => {
      void loadData(folderId);
    };
    window.addEventListener("focus", onFocus);
    let unlistenMail: (() => void) | null = null;
    adapter
      .onMailSentEvent(() => {
        void loadData(folderId);
      })
      .then((fn) => {
        unlistenMail = fn;
      })
      .catch(() => {});
    return () => {
      window.removeEventListener("focus", onFocus);
      unlistenMail?.();
    };
  }, [adapter, folderId, loadData]);

  // Keep localStorage triage data synced if Main Window updates it
  useEffect(() => {
    const onStorage = () => {
      setModel(loadSmartTriageModel());
      setOverrides(loadSmartTriageOverrides());
      setReviewedMap(loadSmartTriageReviewed());
      setCustomKeywords(loadSmartTriageCustomKeywords());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const folderPathLabels = useMemo(() => {
    const byId = new Map<string, MailFolder>();
    for (const f of mailFolders) byId.set(f.id, f);
    const out = new Map<string, string>();
    for (const f of mailFolders) {
      const parts: string[] = [f.name];
      let cur = f.parentId;
      for (let i = 0; i < 16 && cur; i++) {
        const parent = byId.get(cur);
        if (!parent) break;
        parts.unshift(parent.name);
        cur = parent.parentId;
      }
      out.set(f.id, parts.join(" / "));
    }
    return out;
  }, [mailFolders]);

  return (
    <div className="h-screen w-screen overflow-hidden relative bg-slate-950">
      <SmartTriageCalibrationModal
        open={true}
        standalone={true}
        onClose={() => void adapter.closeCurrentWindow()}
        messages={messages}
        folderLabel={folderLabel}
        currentFolderId={folderId}
        mailFolders={mailFolders}
        folderPathLabels={folderPathLabels}
        knownContactEmails={knownContactEmails}
        model={model}
        overrides={overrides}
        reviewedMap={reviewedMap}
        customKeywords={customKeywords}
        onModelUpdated={(nextModel, nextOverrides, nextReviewed, nextCustomKeywords) => {
          setModel(nextModel);
          setOverrides(nextOverrides);
          setReviewedMap(nextReviewed);
          setCustomKeywords(nextCustomKeywords);
          void adapter.emitTriageLabUpdated(false);
        }}
        onMoveMessages={async (ids, targetFolderId) => {
          await adapter.moveMessagesToFolder(ids, targetFolderId);
          const idSet = new Set(ids);
          setMessages((prev) => prev.filter((m) => !idSet.has(m.id)));
          void adapter.emitTriageLabUpdated(true);
        }}
        onMarkRead={async (ids, isRead) => {
          await adapter.setMessagesRead(ids, isRead);
          const idSet = new Set(ids);
          setMessages((prev) =>
            prev.map((m) => (idSet.has(m.id) ? { ...m, isUnread: !isRead } : m))
          );
          void adapter.emitTriageLabUpdated(true);
        }}
        onOpenMessageWindow={(m) => {
          void adapter.openViewerWindow(m.id, m.subject).catch((err: unknown) => {
            showToast(
              `Failed to open Email Viewer: ${err instanceof Error ? err.message : String(err)}`
            );
          });
        }}
        onToast={showToast}
      />
      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-lg bg-slate-900/95 border border-cyan-500/50 text-xs text-slate-100 shadow-xl pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
};
