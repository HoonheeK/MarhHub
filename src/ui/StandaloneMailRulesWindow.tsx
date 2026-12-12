import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getPlatformAdapter } from "../adapters";
import type { ConnectedAccount, MailFolder, UnifiedMessage } from "../core/models";
import { MailRulesModal } from "./MailRulesModal";

interface StandaloneMailRulesWindowProps {
  initialFolderId?: string;
  initialSeedMsgId?: string | null;
}

export const StandaloneMailRulesWindow: React.FC<StandaloneMailRulesWindowProps> = ({
  initialFolderId = "inbox",
  initialSeedMsgId = null,
}) => {
  const adapter = getPlatformAdapter();
  const [folderId, setFolderId] = useState(initialFolderId || "inbox");
  const [seedMessage, setSeedMessage] = useState<UnifiedMessage | null>(null);
  const [mailFolders, setMailFolders] = useState<MailFolder[]>([]);
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const loadMeta = useCallback(
    async (seedId?: string | null) => {
      try {
        const [folders, accs, seed] = await Promise.all([
          adapter.listMailFolders(),
          adapter.listAccounts(),
          seedId ? adapter.getMessageById(seedId).catch(() => null) : Promise.resolve(null),
        ]);
        setMailFolders(folders);
        setAccounts(accs);
        if (seedId !== undefined) {
          setSeedMessage(seed);
        }
      } catch (err) {
        showToast(
          `Failed to load Mail Rules data: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    },
    [adapter, showToast]
  );

  useEffect(() => {
    void loadMeta(initialSeedMsgId);
  }, [initialSeedMsgId, loadMeta]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    adapter
      .onMailRulesNavigateEvent(({ folderId: nextFid, seedMessageId }) => {
        if (nextFid) setFolderId(nextFid);
        void loadMeta(seedMessageId ?? null);
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, [adapter, loadMeta]);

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
    <div className="h-screen w-screen overflow-hidden relative bg-slate-900">
      <MailRulesModal
        open={true}
        standalone={true}
        onClose={() => void adapter.closeCurrentWindow()}
        seedMessage={seedMessage}
        mailFolders={mailFolders}
        folderPathLabels={folderPathLabels}
        accounts={accounts}
        currentFolderId={folderId}
        onToast={showToast}
      />
      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-lg bg-slate-950/95 border border-indigo-500/50 text-xs text-slate-100 shadow-xl pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
};
