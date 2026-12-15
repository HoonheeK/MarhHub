import React, { useCallback, useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import type { ConnectedAccount, MailFolder, UnifiedMessage } from "../core/models";
import { MailThreadFlowModal } from "./MailThreadFlowModal";

interface StandaloneThreadFlowWindowProps {
  initialMsgId?: string | null;
}

export const StandaloneThreadFlowWindow: React.FC<StandaloneThreadFlowWindowProps> = ({
  initialMsgId = null,
}) => {
  const adapter = getPlatformAdapter();
  const [seedMessage, setSeedMessage] = useState<UnifiedMessage | null>(null);
  const [threadMessages, setThreadMessages] = useState<UnifiedMessage[] | undefined>(undefined);
  const [mailFolders, setMailFolders] = useState<MailFolder[]>([]);
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const loadForMessage = useCallback(
    async (msgId?: string | null) => {
      if (!msgId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [msg, threadList, folders, accs] = await Promise.all([
          adapter.getMessageById(msgId),
          adapter.listThreadMessages(msgId),
          adapter.listMailFolders(),
          adapter.listAccounts(),
        ]);
        setSeedMessage(msg);
        setThreadMessages(threadList);
        setMailFolders(folders);
        setAccounts(accs);
      } catch (err) {
        showToast(
          `Failed to load Thread Flow: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        setLoading(false);
      }
    },
    [adapter, showToast]
  );

  useEffect(() => {
    void loadForMessage(initialMsgId);
  }, [initialMsgId, loadForMessage]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    adapter
      .onThreadFlowNavigateEvent(({ messageId }) => {
        if (messageId) {
          void loadForMessage(messageId);
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, [adapter, loadForMessage]);

  if (loading && !seedMessage) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center gap-2 bg-slate-950 text-xs text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
        <span>Loading Thread Flow...</span>
      </div>
    );
  }

  if (!seedMessage) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center gap-3 bg-slate-950 text-xs text-slate-400">
        <span>Message could not be found.</span>
        <button
          type="button"
          onClick={() => void adapter.closeCurrentWindow()}
          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          Close Window
        </button>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden relative bg-slate-900">
      <MailThreadFlowModal
        standalone={true}
        seedMessage={seedMessage}
        initialThreadMessages={threadMessages}
        accounts={accounts}
        mailFolders={mailFolders}
        onClose={() => void adapter.closeCurrentWindow()}
        onJumpToMessage={(m) => {
          void adapter.emitThreadFlowSelectMessage(m.id, m.triageFolder || "inbox");
        }}
        onComposeAction={(mode, m) => {
          const composeMode = mode === "replyAll" ? "reply-all" : mode;
          void adapter.openComposeWindow(composeMode, m.id).catch((err: unknown) => {
            showToast(
              `Failed to open Composer: ${err instanceof Error ? err.message : String(err)}`
            );
          });
        }}
        onOpenViewerWindow={(m) => {
          void adapter.openViewerWindow(m.id, m.subject).catch((err: unknown) => {
            showToast(
              `Failed to open Email Viewer: ${err instanceof Error ? err.message : String(err)}`
            );
          });
        }}
      />
      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-lg bg-slate-950/95 border border-indigo-500/50 text-xs text-slate-100 shadow-xl pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
};
