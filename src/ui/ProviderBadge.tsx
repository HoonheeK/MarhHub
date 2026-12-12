import React, { useEffect, useState } from "react";
import type { ChannelKind, ProviderType } from "../core/models";
import { useHubStore } from "../core/useHubStore";
import {
  getAccountBadgeStyle,
  getDefaultProviderBadgeStyle,
  getDefaultProviderLabel,
  type AccountBadgeStyle,
} from "../core/accountBadgeStyles";

export const ProviderBadge: React.FC<{
  provider: ProviderType;
  kind?: ChannelKind;
  accountId?: string;
  labelOverride?: string;
  styleOverride?: AccountBadgeStyle | null;
}> = ({ provider, kind, accountId, labelOverride, styleOverride }) => {
  const accounts = useHubStore((s) => s.accounts);
  const [, setStyleVersion] = useState(0);

  useEffect(() => {
    const bump = () => setStyleVersion((v) => v + 1);
    window.addEventListener("marhhub:prefs-updated", bump);
    window.addEventListener("storage", bump);
    return () => {
      window.removeEventListener("marhhub:prefs-updated", bump);
      window.removeEventListener("storage", bump);
    };
  }, []);

  const matchedAccount = accountId
    ? accounts.find((a) => a.id === accountId)
    : undefined;

  const defaultLabel = getDefaultProviderLabel(provider, kind);
  const label =
    labelOverride?.trim() ||
    matchedAccount?.displayName?.trim() ||
    defaultLabel;

  const resolvedStyle =
    styleOverride ||
    getAccountBadgeStyle(accountId) ||
    getDefaultProviderBadgeStyle(provider, kind);

  const tooltip = matchedAccount
    ? `${matchedAccount.displayName} (${matchedAccount.email})`
    : label;

  return (
    <span
      title={tooltip}
      style={{
        color: resolvedStyle.textColor,
        backgroundColor: resolvedStyle.bgColor,
        borderColor: resolvedStyle.borderColor,
      }}
      className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold tracking-wide border shrink-0 max-w-32 truncate"
    >
      <span className="truncate">{label}</span>
    </span>
  );
};
