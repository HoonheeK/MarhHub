import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  MailPlus,
  Pencil,
  PlugZap,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useHubStore } from "../core/useHubStore";
import { getPlatformAdapter } from "../adapters";
import { ProviderBadge } from "./ProviderBadge";
import { CopyableErrorBox } from "./CopyableErrorBox";
import {
  ACCOUNT_BADGE_COLOR_PRESETS,
  getAccountBadgeStyle,
  getDefaultProviderBadgeStyle,
  getDefaultProviderLabel,
  removeAccountBadgeStyle,
  saveAccountBadgeStyle,
} from "../core/accountBadgeStyles";
import type { AppErrorRecord } from "../core/errorUtils";
import { formatErrorDetail } from "../core/errorUtils";
import type {
  ConnectedAccount,
  NaverConnectionTestResult,
  NaverServerConfig,
  OutlookLocalAccount,
  ProviderType,
} from "../core/models";

interface MailServerPreset {
  label: string;
  isPopImap: boolean;
  pop3Host: string;
  pop3Port: number;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  loginLabel: string;
  loginPlaceholder: string;
  appPasswordUrl?: string;
  appPasswordHint: string;
}

const PROVIDER_PRESETS: Record<ProviderType, MailServerPreset> = {
  "naver-personal": {
    label: "Naver (POP3 / IMAP SSL)",
    isPopImap: true,
    pop3Host: "pop.naver.com",
    pop3Port: 995,
    imapHost: "imap.naver.com",
    imapPort: 993,
    smtpHost: "smtp.naver.com",
    smtpPort: 465,
    loginLabel: "Naver ID (e.g., k2tek)",
    loginPlaceholder: "k2tek",
    appPasswordUrl: "https://nid.naver.com/user2/help/myInfo?menu=security",
    appPasswordHint: "12-char Naver 2FA App Password",
  },
  google: {
    label: "Gmail (POP3 / IMAP SSL)",
    isPopImap: true,
    pop3Host: "pop.gmail.com",
    pop3Port: 995,
    imapHost: "imap.gmail.com",
    imapPort: 993,
    smtpHost: "smtp.gmail.com",
    smtpPort: 465,
    loginLabel: "Gmail Address",
    loginPlaceholder: "you@gmail.com",
    appPasswordUrl: "https://myaccount.google.com/apppasswords",
    appPasswordHint: "16-char Google App Password (Requires 2FA)",
  },
  yandex: {
    label: "Yandex Mail (POP3 / IMAP SSL)",
    isPopImap: true,
    pop3Host: "pop.yandex.com",
    pop3Port: 995,
    imapHost: "imap.yandex.com",
    imapPort: 993,
    smtpHost: "smtp.yandex.com",
    smtpPort: 465,
    loginLabel: "Yandex Email",
    loginPlaceholder: "you@yandex.com",
    appPasswordUrl: "https://id.yandex.com/security/app-passwords",
    appPasswordHint: "Yandex App Password (Enable POP3/IMAP in Yandex Mail)",
  },
  daum: {
    label: "Daum / Kakao Mail (POP3 / IMAP SSL)",
    isPopImap: true,
    pop3Host: "pop.daum.net",
    pop3Port: 995,
    imapHost: "imap.daum.net",
    imapPort: 993,
    smtpHost: "smtp.daum.net",
    smtpPort: 465,
    loginLabel: "Daum / Kakao Email",
    loginPlaceholder: "you@daum.net",
    appPasswordUrl: "https://accounts.kakao.com/weblogin/account/info",
    appPasswordHint: "Kakao/Daum App Password",
  },
  "custom-mail": {
    label: "Custom POP3 / IMAP Server (Any Provider)",
    isPopImap: true,
    pop3Host: "",
    pop3Port: 995,
    imapHost: "",
    imapPort: 993,
    smtpHost: "",
    smtpPort: 465,
    loginLabel: "Mail Login ID / Email",
    loginPlaceholder: "user@yourdomain.com",
    appPasswordHint: "Mail Password / App Password",
  },
  "outlook-local": {
    label: "Outlook Local (Windows Classic COM — No OAuth)",
    isPopImap: false,
    pop3Host: "",
    pop3Port: 995,
    imapHost: "",
    imapPort: 993,
    smtpHost: "",
    smtpPort: 587,
    loginLabel: "Exchange / Outlook Email",
    loginPlaceholder: "you@company.com",
    appPasswordHint: "Not required (uses signed-in Classic Outlook)",
  },
  "ms-graph": {
    label: "Microsoft 365 (Outlook / Teams OAuth)",
    isPopImap: false,
    pop3Host: "",
    pop3Port: 995,
    imapHost: "",
    imapPort: 993,
    smtpHost: "",
    smtpPort: 465,
    loginLabel: "Microsoft 365 Email",
    loginPlaceholder: "you@company.com",
    appPasswordHint: "Paste Microsoft Graph OAuth Access Token",
  },
  "naver-works": {
    label: "Naver Works (Enterprise REST API)",
    isPopImap: false,
    pop3Host: "",
    pop3Port: 995,
    imapHost: "",
    imapPort: 993,
    smtpHost: "",
    smtpPort: 465,
    loginLabel: "Naver Works Email",
    loginPlaceholder: "you@company.com",
    appPasswordHint: "Paste Naver Works OAuth Access Token",
  },
};

interface AccountSettingsPanelProps {
  onAccountsChanged?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  registerSaveHandler?: (fn: (() => Promise<void>) | null) => void;
}

export const AccountSettingsPanel: React.FC<AccountSettingsPanelProps> = ({
  onAccountsChanged,
  onDirtyChange,
  registerSaveHandler,
}) => {
  const {
    accounts,
    saveAccountAndSync,
    deleteAccount,
    syncAccountById,
    lastError,
    clearError,
    busy,
    showToast,
  } = useHubStore();

  const adapter = getPlatformAdapter();

  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [loadingEditId, setLoadingEditId] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const formSectionRef = useRef<HTMLDivElement>(null);

  const [accProvider, setAccProvider] = useState<ProviderType>("google");
  const [loginInput, setLoginInput] = useState("");
  const [accName, setAccName] = useState("");
  const [accSecret, setAccSecret] = useState("");

  // Mail list Display Badge appearance (text / background / border colors)
  const initialBadgeStyle = getDefaultProviderBadgeStyle("google");
  const [badgeTextColor, setBadgeTextColor] = useState(initialBadgeStyle.textColor);
  const [badgeBgColor, setBadgeBgColor] = useState(initialBadgeStyle.bgColor);
  const [badgeBorderColor, setBadgeBorderColor] = useState(initialBadgeStyle.borderColor);

  // Mail server configuration (auto-populated from PROVIDER_PRESETS)
  const [mailProtocol, setMailProtocol] = useState<"pop3" | "imap">("pop3");
  const [pop3Host, setPop3Host] = useState(PROVIDER_PRESETS.google.pop3Host);
  const [pop3Port, setPop3Port] = useState(PROVIDER_PRESETS.google.pop3Port);
  const [imapHost, setImapHost] = useState(PROVIDER_PRESETS.google.imapHost);
  const [imapPort, setImapPort] = useState(PROVIDER_PRESETS.google.imapPort);
  const [smtpHost, setSmtpHost] = useState(PROVIDER_PRESETS.google.smtpHost);
  const [smtpPort, setSmtpPort] = useState(PROVIDER_PRESETS.google.smtpPort);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<NaverConnectionTestResult | null>(null);
  const [testError, setTestError] = useState<AppErrorRecord | null>(null);
  const [detectingOutlook, setDetectingOutlook] = useState(false);
  const [detectedOutlookAccounts, setDetectedOutlookAccounts] = useState<OutlookLocalAccount[]>([]);

  const isOutlookLocal = accProvider === "outlook-local";
  const preset = PROVIDER_PRESETS[accProvider];
  const editingAccount = editingAccountId
    ? accounts.find((a) => a.id === editingAccountId) || null
    : null;

  const handleStartEditAccount = async (acc: ConnectedAccount) => {
    setLoadingEditId(acc.id);
    setConfirmDeleteId(null);
    setTestResult(null);
    setTestError(null);
    clearError();
    try {
      const p = PROVIDER_PRESETS[acc.provider] || PROVIDER_PRESETS["custom-mail"];
      const rawSecret = await adapter.getAccountSecret(acc.id);
      let parsedCfg: Partial<NaverServerConfig> | null = null;
      if (rawSecret && rawSecret.trim().startsWith("{")) {
        try {
          parsedCfg = JSON.parse(rawSecret) as Partial<NaverServerConfig>;
        } catch {
          parsedCfg = null;
        }
      }

      setEditingAccountId(acc.id);
      setAccProvider(acc.provider);
      setAccName(acc.displayName || "");
      setLoginInput(parsedCfg?.loginId || acc.email || "");
      setAccSecret(parsedCfg ? parsedCfg.appPassword || "" : rawSecret || "");
      setMailProtocol(parsedCfg?.protocol === "imap" ? "imap" : "pop3");
      setPop3Host(parsedCfg?.pop3Host || p.pop3Host);
      setPop3Port(parsedCfg?.pop3Port || p.pop3Port);
      setImapHost(parsedCfg?.imapHost || p.imapHost);
      setImapPort(parsedCfg?.imapPort || p.imapPort);
      setSmtpHost(parsedCfg?.smtpHost || p.smtpHost);
      setSmtpPort(parsedCfg?.smtpPort || p.smtpPort);
      const savedBadge =
        getAccountBadgeStyle(acc.id) || getDefaultProviderBadgeStyle(acc.provider);
      setBadgeTextColor(savedBadge.textColor);
      setBadgeBgColor(savedBadge.bgColor);
      setBadgeBorderColor(savedBadge.borderColor);
      setShowSecret(false);

      window.setTimeout(() => {
        formSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 30);
    } catch (err: unknown) {
      showToast(`Failed to load account settings: ${formatErrorDetail(err)}`);
    } finally {
      setLoadingEditId(null);
    }
  };

  const handleProviderChange = (next: ProviderType) => {
    const p = PROVIDER_PRESETS[next];
    setAccProvider(next);
    setPop3Host(p.pop3Host);
    setPop3Port(p.pop3Port);
    setImapHost(p.imapHost);
    setImapPort(p.imapPort);
    setSmtpHost(p.smtpHost);
    setSmtpPort(p.smtpPort);
    if (!editingAccountId) {
      setLoginInput("");
      setAccName("");
      setAccSecret("");
      const defBadge = getDefaultProviderBadgeStyle(next);
      setBadgeTextColor(defBadge.textColor);
      setBadgeBgColor(defBadge.bgColor);
      setBadgeBorderColor(defBadge.borderColor);
    }
    setTestResult(null);
    setTestError(null);
    setDetectedOutlookAccounts([]);
  };

  const handleDetectOutlookAccounts = async () => {
    setDetectingOutlook(true);
    setTestError(null);
    clearError();
    try {
      const found = await adapter.detectOutlookLocalAccounts();
      setDetectedOutlookAccounts(found);
      if (found.length === 0) {
        showToast("No signed-in accounts found in Classic Outlook.");
      } else {
        if (!loginInput.trim() && found[0].smtpAddress) {
          setLoginInput(found[0].smtpAddress);
          if (!accName.trim()) {
            setAccName(found[0].displayName || "Outlook");
          }
        }
        showToast(`Detected ${found.length} Classic Outlook account(s).`);
      }
    } catch (err: unknown) {
      setTestError({
        title: "Classic Outlook Detection Failed",
        detail: formatErrorDetail(err),
        context: "Local COM: Outlook.Application",
        timestamp: new Date().toISOString(),
      });
    } finally {
      setDetectingOutlook(false);
    }
  };

  const handleTestOutlookLocal = async () => {
    setTesting(true);
    setTestResult(null);
    setTestError(null);
    clearError();
    try {
      const res = await adapter.testOutlookLocalConnection(loginInput.trim());
      if (!loginInput.trim() && res.smtpAddress) {
        setLoginInput(res.smtpAddress);
      }
      if (!accName.trim() && res.displayName) {
        setAccName(res.displayName);
      }
      setTestResult({
        ok: res.ok,
        protocolUsed: "Outlook Local COM",
        normalizedId: res.smtpAddress || loginInput.trim(),
        messageCount: res.inboxCount,
        totalBytes: 0,
        smtpOk: res.ok,
        detail: res.message,
      });
    } catch (err: unknown) {
      setTestError({
        title: "Classic Outlook COM Connection Test Failed",
        detail: formatErrorDetail(err),
        context: `Email: ${loginInput.trim() || "(Default Profile)"}`,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setTesting(false);
    }
  };

  const buildMailConfig = (): NaverServerConfig => ({
    loginId: loginInput.trim(),
    appPassword: accSecret.trim(),
    protocol: mailProtocol,
    pop3Host: pop3Host.trim(),
    pop3Port: Number(pop3Port) || 995,
    imapHost: imapHost.trim(),
    imapPort: Number(imapPort) || 993,
    smtpHost: smtpHost.trim(),
    smtpPort: Number(smtpPort) || 465,
  });

  const handleTestConnection = async () => {
    if (!loginInput.trim()) {
      showToast(`Please enter your ${preset.loginLabel}.`);
      return;
    }
    if (!accSecret.trim()) {
      showToast("Please enter your App Password.");
      return;
    }
    const cfg = buildMailConfig();
    if (cfg.protocol === "pop3" && !cfg.pop3Host) {
      showToast("Please enter a POP3 server hostname (e.g., pop.gmail.com).");
      return;
    }
    if (cfg.protocol === "imap" && !cfg.imapHost) {
      showToast("Please enter an IMAP server hostname (e.g., imap.gmail.com).");
      return;
    }

    setTesting(true);
    setTestResult(null);
    setTestError(null);
    clearError();
    try {
      const res = await adapter.testNaverConnection(cfg);
      setTestResult(res);
    } catch (err: unknown) {
      const endpoint =
        cfg.protocol === "pop3"
          ? `${cfg.pop3Host}:${cfg.pop3Port} (POP3S)`
          : `${cfg.imapHost}:${cfg.imapPort} (IMAPS)`;
      setTestError({
        title: `${preset.label} Connection Test Failed`,
        detail: formatErrorDetail(err),
        context: `Login: ${cfg.loginId} · Server: ${endpoint}`,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveAccount = async (syncNow: boolean) => {
    if (!loginInput.trim()) {
      showToast(`Please enter your ${preset.loginLabel}.`);
      return;
    }
    if (!isOutlookLocal && !accSecret.trim()) {
      showToast("Please enter an Application Password or OAuth Token.");
      return;
    }

    const normalizedEmail =
      accProvider === "naver-personal" && !loginInput.includes("@")
        ? `${loginInput.trim()}@naver.com`
        : loginInput.trim();

    const cleanIdPart = normalizedEmail
      .split("@")[0]
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 16) || "user";

    const vaultPayload = isOutlookLocal
      ? JSON.stringify({ mode: "outlook-local", email: normalizedEmail })
      : preset.isPopImap
      ? JSON.stringify(buildMailConfig())
      : accSecret.trim();

    const targetId =
      editingAccountId ||
      `acc-${accProvider}-${cleanIdPart}-${Date.now().toString(36).slice(-4)}`;

    saveAccountBadgeStyle(targetId, {
      textColor: badgeTextColor,
      bgColor: badgeBgColor,
      borderColor: badgeBorderColor,
    });
    window.dispatchEvent(new CustomEvent("marhhub:prefs-updated"));

    await saveAccountAndSync(
      {
        id: targetId,
        provider: accProvider,
        email: normalizedEmail,
        displayName: accName.trim() || normalizedEmail,
        status: "active",
        lastSyncedAt:
          syncNow
            ? new Date().toISOString()
            : editingAccount?.lastSyncedAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      vaultPayload,
      syncNow
    );
    onAccountsChanged?.();
    handleResetNewAccountForm();
  };

  const handleResetNewAccountForm = () => {
    setEditingAccountId(null);
    setLoginInput("");
    setAccName("");
    setAccSecret("");
    const defBadge = getDefaultProviderBadgeStyle(accProvider);
    setBadgeTextColor(defBadge.textColor);
    setBadgeBgColor(defBadge.bgColor);
    setBadgeBorderColor(defBadge.borderColor);
    setShowSecret(false);
    setTestResult(null);
    setTestError(null);
    setDetectedOutlookAccounts([]);
  };

  useEffect(() => {
    onDirtyChange?.(Boolean(editingAccountId));
  }, [editingAccountId, onDirtyChange]);

  const saveEditRef = useRef<() => Promise<void>>(async () => {});
  saveEditRef.current = async () => {
    if (editingAccountId) {
      await handleSaveAccount(false);
    }
  };

  useEffect(() => {
    if (!registerSaveHandler) return;
    registerSaveHandler(() => saveEditRef.current());
    return () => registerSaveHandler(null);
  }, [registerSaveHandler]);

  return (
    <div className="space-y-5">
      {lastError && (
        <CopyableErrorBox error={lastError} onDismiss={clearError} />
      )}

          {/* Connected Accounts List */}
          {accounts.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Connected Accounts ({accounts.length})
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Originals Always Preserved on Server
                </span>
              </div>

              <div className="rounded-lg bg-slate-950 border border-slate-800 divide-y divide-slate-800">
                {accounts.map((acc) => {
                  const isEditing = editingAccountId === acc.id;
                  const isConfirmingDelete = confirmDeleteId === acc.id;
                  return (
                    <div
                      key={acc.id}
                      className={`p-3 flex flex-wrap items-center justify-between gap-2.5 transition ${
                        isEditing ? "bg-indigo-950/35 ring-1 ring-inset ring-indigo-500/40" : ""
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <ProviderBadge provider={acc.provider} accountId={acc.id} />
                          <span className="text-xs font-semibold text-slate-100 truncate">
                            {acc.displayName}
                          </span>
                          {isEditing && (
                            <span className="rounded bg-indigo-600/30 border border-indigo-400/40 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200">
                              Editing
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {acc.email}
                          {acc.lastSyncedAt &&
                            ` · Synced ${acc.lastSyncedAt.slice(0, 16).replace("T", " ")}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isConfirmingDelete ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                await deleteAccount(acc.id);
                                removeAccountBadgeStyle(acc.id);
                                window.dispatchEvent(new CustomEvent("marhhub:prefs-updated"));
                                setConfirmDeleteId(null);
                                if (editingAccountId === acc.id) {
                                  handleResetNewAccountForm();
                                }
                                onAccountsChanged?.();
                              }}
                              className="inline-flex items-center gap-1 rounded-md bg-rose-600 hover:bg-rose-500 px-2.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                await syncAccountById(acc);
                                onAccountsChanged?.();
                              }}
                              className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
                              title="Sync this account now"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                              Sync Now
                            </button>
                            <button
                              type="button"
                              disabled={busy || loadingEditId === acc.id}
                              onClick={() =>
                                isEditing
                                  ? handleResetNewAccountForm()
                                  : handleStartEditAccount(acc)
                              }
                              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                                isEditing
                                  ? "bg-indigo-600/25 border-indigo-500/60 text-indigo-200 hover:bg-indigo-600/35"
                                  : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
                              }`}
                              title={isEditing ? "Cancel editing" : "Edit account settings"}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              {isEditing ? "Cancel" : "Edit"}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(acc.id)}
                              className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/40 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-rose-300 transition cursor-pointer"
                              title="Delete this account"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Add / Edit Account Form */}
          <div
            ref={formSectionRef}
            className={`rounded-lg bg-slate-950/80 border p-4 space-y-4 ${
              editingAccountId ? "border-indigo-500/60" : "border-slate-800"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                {editingAccountId ? (
                  <>
                    <Pencil className="w-3.5 h-3.5 text-indigo-400" />
                    Edit Account{editingAccount ? ` — ${editingAccount.displayName}` : ""}
                  </>
                ) : (
                  <>
                    <MailPlus className="w-3.5 h-3.5 text-emerald-400" />
                    Add New Account
                  </>
                )}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetNewAccountForm}
                  className="rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 cursor-pointer"
                >
                  {editingAccountId ? "Cancel Edit" : "Clear Form"}
                </button>
                <span className="text-[11px] text-slate-400">
                  AES-256-GCM Encrypted Vault
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Service Provider</label>
                <select
                  value={accProvider}
                  onChange={(e) => handleProviderChange(e.target.value as ProviderType)}
                  className="w-full rounded-md bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-slate-100"
                >
                  <option value="outlook-local">Outlook Local (Classic Desktop COM — No OAuth)</option>
                  <option value="google">Google Gmail (POP3 / IMAP SSL)</option>
                  <option value="naver-personal">Naver (POP3 / IMAP SSL)</option>
                  <option value="yandex">Yandex Mail (POP3 / IMAP SSL)</option>
                  <option value="daum">Daum / Kakao Mail (POP3 / IMAP SSL)</option>
                  <option value="custom-mail">Custom POP3 / IMAP Server</option>
                  <option value="ms-graph">Microsoft 365 (Outlook / Teams OAuth)</option>
                  <option value="naver-works">Naver Works (Enterprise REST)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Display Label</label>
                <input
                  type="text"
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="e.g., Personal Gmail / Yandex Work"
                  className="w-full rounded-md bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  {preset.loginLabel}
                </label>
                <input
                  type="text"
                  value={loginInput}
                  onChange={(e) => setLoginInput(e.target.value)}
                  placeholder={preset.loginPlaceholder}
                  className="w-full rounded-md bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-slate-100 font-mono"
                />
              </div>

              {isOutlookLocal ? (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Authentication
                  </label>
                  <div className="rounded-md bg-sky-950/35 border border-sky-500/30 px-3 py-2 text-[11px] text-sky-200">
                    Uses local Windows Classic Outlook session (no password or OAuth needed).
                  </div>
                </div>
              ) : (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-slate-400">
                    {preset.isPopImap ? "2FA App Password" : "OAuth Bearer Token"}
                  </label>
                  {preset.appPasswordUrl && (
                    <button
                      type="button"
                      onClick={() => adapter.openExternalUrl(preset.appPasswordUrl!)}
                      className="text-[11px] text-emerald-400 hover:text-emerald-300 underline cursor-pointer"
                    >
                      Generate App Password ↗
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showSecret ? "text" : "password"}
                    value={accSecret}
                    onChange={(e) => setAccSecret(e.target.value)}
                    placeholder={preset.appPasswordHint}
                    className="w-full rounded-md bg-slate-900 border border-slate-700 pl-3 pr-8 py-2 text-xs text-slate-100 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((prev) => !prev)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                    title={showSecret ? "Hide secret" : "Show secret"}
                  >
                    {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              )}
            </div>

            {/* Display Label Badge Appearance (Text, Background & Border Colors for Mail List) */}
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    Mail List Display Badge
                  </span>
                  <ProviderBadge
                    provider={accProvider}
                    labelOverride={
                      accName.trim() || getDefaultProviderLabel(accProvider)
                    }
                    styleOverride={{
                      textColor: badgeTextColor,
                      bgColor: badgeBgColor,
                      borderColor: badgeBorderColor,
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const def = getDefaultProviderBadgeStyle(accProvider);
                    setBadgeTextColor(def.textColor);
                    setBadgeBgColor(def.bgColor);
                    setBadgeBorderColor(def.borderColor);
                  }}
                  className="text-[11px] text-slate-400 hover:text-slate-200 underline cursor-pointer"
                >
                  Reset Default
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {ACCOUNT_BADGE_COLOR_PRESETS.map((p) => {
                  const isSelected =
                    badgeTextColor.toLowerCase() === p.textColor.toLowerCase() &&
                    badgeBgColor.toLowerCase() === p.bgColor.toLowerCase();
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setBadgeTextColor(p.textColor);
                        setBadgeBgColor(p.bgColor);
                        setBadgeBorderColor(p.borderColor);
                      }}
                      title={p.label}
                      style={{
                        color: p.textColor,
                        backgroundColor: p.bgColor,
                        borderColor: p.borderColor,
                      }}
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold border transition cursor-pointer ${
                        isSelected
                          ? "ring-2 ring-indigo-400 ring-offset-1 ring-offset-slate-950"
                          : "opacity-85 hover:opacity-100"
                      }`}
                    >
                      Aa
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-0.5">
                <label className="flex items-center justify-between gap-2 rounded bg-slate-950/90 border border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <span>Text</span>
                  <span className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-slate-400 uppercase">
                      {badgeTextColor}
                    </span>
                    <input
                      type="color"
                      value={badgeTextColor}
                      onChange={(e) => setBadgeTextColor(e.target.value)}
                      className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
                    />
                  </span>
                </label>

                <label className="flex items-center justify-between gap-2 rounded bg-slate-950/90 border border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <span>Background</span>
                  <span className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-slate-400 uppercase">
                      {badgeBgColor}
                    </span>
                    <input
                      type="color"
                      value={badgeBgColor}
                      onChange={(e) => setBadgeBgColor(e.target.value)}
                      className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
                    />
                  </span>
                </label>

                <label className="flex items-center justify-between gap-2 rounded bg-slate-950/90 border border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <span>Border</span>
                  <span className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-slate-400 uppercase">
                      {badgeBorderColor}
                    </span>
                    <input
                      type="color"
                      value={badgeBorderColor}
                      onChange={(e) => setBadgeBorderColor(e.target.value)}
                      className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
                    />
                  </span>
                </label>
              </div>
            </div>

            {/* Windows Classic Outlook Local COM Bridge Panel */}
            {isOutlookLocal && (
              <div className="rounded-lg bg-slate-900/90 border border-sky-500/30 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-sky-300">
                    Windows Classic Outlook Local Bridge (Exchange Online / M365)
                  </span>
                  <button
                    type="button"
                    disabled={detectingOutlook || busy}
                    onClick={handleDetectOutlookAccounts}
                    className="inline-flex items-center gap-1.5 rounded-md bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 px-2.5 py-1 text-[11px] font-semibold text-sky-200 transition cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${detectingOutlook ? "animate-spin" : ""}`} />
                    {detectingOutlook ? "Detecting..." : "Detect Outlook Accounts"}
                  </button>
                </div>

                {detectedOutlookAccounts.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-slate-400">
                      Click a detected Classic Outlook account to auto-fill:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {detectedOutlookAccounts.map((oa, idx) => (
                        <button
                          key={`${oa.smtpAddress}-${idx}`}
                          type="button"
                          onClick={() => {
                            setLoginInput(oa.smtpAddress || oa.displayName);
                            if (!accName.trim()) {
                              setAccName(oa.displayName || "Outlook");
                            }
                          }}
                          className="rounded-md bg-slate-950 hover:bg-sky-950/60 border border-slate-700 hover:border-sky-500/50 px-2.5 py-1.5 text-left text-[11px] text-slate-200 transition cursor-pointer"
                        >
                          <div className="font-semibold text-sky-200">
                            {oa.smtpAddress || oa.displayName}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {oa.accountType} · {oa.storeName || oa.displayName}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="text-[11px] text-slate-400 leading-relaxed">
                  • Connects directly to your signed-in <strong>Classic Outlook (Desktop)</strong> via Windows COM — works even when IT blocks Entra ID / Graph OAuth app approval.
                  <br />• Supports reading Inbox emails, saving attachments to MarhHub cache, and sending emails via Outlook.
                  <br />• Note: Requires Classic Outlook (not the web-based &quot;New Outlook&quot;) running under the same Windows user privilege level as MarhHub.
                </div>

                {testResult && (
                  <div className="rounded-lg bg-emerald-950/40 border border-emerald-500/40 p-3 text-xs text-emerald-200 space-y-1">
                    <div className="font-semibold flex items-center gap-1.5 text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" />
                      Connection Verified — {testResult.protocolUsed} ({testResult.normalizedId})
                    </div>
                    <div className="text-slate-200">{testResult.detail}</div>
                  </div>
                )}

                {testError && (
                  <CopyableErrorBox
                    error={testError}
                    onDismiss={() => setTestError(null)}
                  />
                )}
              </div>
            )}

            {/* Universal POP3 / IMAP SSL Server Settings (Gmail, Naver, Yandex, Daum, Custom) */}
            {preset.isPopImap && (
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-300">
                    POP3 / IMAP Server Configuration (SSL)
                  </span>
                  <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-md border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setMailProtocol("pop3")}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        mailProtocol === "pop3"
                          ? "bg-emerald-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      POP3 (Port 995 SSL)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMailProtocol("imap")}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        mailProtocol === "imap"
                          ? "bg-emerald-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      IMAP (Port 993 SSL)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  {mailProtocol === "pop3" ? (
                    <>
                      <div className="col-span-1 sm:col-span-3">
                        <label className="block text-[11px] text-slate-400 mb-1">
                          POP3 Server (SSL)
                        </label>
                        <input
                          type="text"
                          value={pop3Host}
                          onChange={(e) => setPop3Host(e.target.value)}
                          placeholder="pop.example.com"
                          className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          POP3 Port
                        </label>
                        <input
                          type="number"
                          value={pop3Port}
                          onChange={(e) => setPop3Port(Number(e.target.value))}
                          className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="col-span-1 sm:col-span-3">
                        <label className="block text-[11px] text-slate-400 mb-1">
                          IMAP Server (SSL)
                        </label>
                        <input
                          type="text"
                          value={imapHost}
                          onChange={(e) => setImapHost(e.target.value)}
                          placeholder="imap.example.com"
                          className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          IMAP Port
                        </label>
                        <input
                          type="number"
                          value={imapPort}
                          onChange={(e) => setImapPort(Number(e.target.value))}
                          className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                        />
                      </div>
                    </>
                  )}

                  <div className="col-span-1 sm:col-span-3">
                    <label className="block text-[11px] text-slate-400 mb-1">
                      SMTP Server (SSL)
                    </label>
                    <input
                      type="text"
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      placeholder="smtp.example.com"
                      className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      SMTP Port
                    </label>
                    <input
                      type="number"
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(Number(e.target.value))}
                      className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                    />
                  </div>
                </div>

                <div className="text-[11px] text-slate-400 leading-relaxed">
                  • Read-only safe sync: MarhHub never sends <code>DELE</code>, so original emails always remain intact on your mail server.
                  <br />• Gmail / Naver / Yandex require enabling 2-Step Verification and entering a dedicated <strong>App Password</strong> (regular login passwords are rejected by providers).
                </div>

                {testResult && (
                  <div className="rounded-lg bg-emerald-950/40 border border-emerald-500/40 p-3 text-xs text-emerald-200 space-y-1">
                    <div className="font-semibold flex items-center gap-1.5 text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" />
                      Connection Verified — {testResult.protocolUsed} (ID: {testResult.normalizedId})
                    </div>
                    <div className="text-slate-200">{testResult.detail}</div>
                  </div>
                )}

                {testError && (
                  <CopyableErrorBox
                    error={testError}
                    onDismiss={() => setTestError(null)}
                  />
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {isOutlookLocal && (
                <button
                  type="button"
                  disabled={testing || busy}
                  onClick={handleTestOutlookLocal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 transition cursor-pointer"
                >
                  <PlugZap className="w-3.5 h-3.5 text-sky-400" />
                  {testing ? "Testing COM..." : "Test Outlook COM"}
                </button>
              )}

              {preset.isPopImap && (
                <button
                  type="button"
                  disabled={testing || busy}
                  onClick={handleTestConnection}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 transition cursor-pointer"
                >
                  <PlugZap className="w-3.5 h-3.5 text-amber-400" />
                  {testing ? "Testing SSL..." : "Test Connection"}
                </button>
              )}

              {editingAccountId && (
                <button
                  type="button"
                  disabled={busy || testing}
                  onClick={() => handleSaveAccount(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Changes
                </button>
              )}

              <button
                type="button"
                disabled={busy || testing}
                onClick={() => handleSaveAccount(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
              >
                <MailPlus className="w-3.5 h-3.5" />
                {busy
                  ? "Syncing..."
                  : editingAccountId
                    ? "Save & Sync Mail"
                    : "Save & Sync Mail"}
              </button>
            </div>
          </div>
    </div>
  );
};

export const AccountSettingsModal: React.FC = () => {
  const { isAccountModalOpen, setAccountModalOpen } = useHubStore();

  if (!isAccountModalOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <KeyRound className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Email Account Settings
              </h2>
              <p className="text-xs text-slate-400">
                Connect Gmail, Naver, Yandex, Daum, Custom POP3/IMAP, Outlook, or Teams.
              </p>
            </div>
          </div>
          <button
            onClick={() => setAccountModalOpen(false)}
            className="rounded-md p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto">
          <AccountSettingsPanel />
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/90 flex justify-end">
          <button
            onClick={() => setAccountModalOpen(false)}
            className="rounded-md bg-slate-800 hover:bg-slate-700 px-4 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
