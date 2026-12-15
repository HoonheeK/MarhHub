import type { UnifiedMessage } from "./models";

export type FlowKind = "origin" | "reply" | "forward";

export interface ExtractedQuote {
  senderName: string;
  senderEmail: string;
  toText: string;
  dateText: string;
  quotedBody: string;
  isMe: boolean;
}

export interface VirtualThreadNode {
  id: string;
  isVirtual: true;
  virtualKind: "missing-ref" | "quoted-sent";
  rfcToken?: string;
  sourceMessageId?: string;
  sourceMessageSubject?: string;
  senderName: string;
  senderAddress: string;
  toRecipients: string;
  dateLabel: string;
  snippet: string;
  bodyText: string;
  isMe: boolean;
}

export interface TreeFlowRow {
  id: string;
  msg?: UnifiedMessage;
  virtualNode?: VirtualThreadNode;
  chronoIdx: number | null;
  depth: number;
  branchColorIdx: number;
  branchBadge: string | null;
  isLastChild: boolean;
  ancestorContinues: boolean[];
  parentId: string | null;
}

export const BRANCH_COLORS = [
  {
    line: "border-indigo-400/60",
    dot: "bg-indigo-500/20 border-indigo-400/60 text-indigo-200",
    badge: "bg-indigo-500/20 text-indigo-200 border-indigo-400/35",
  },
  {
    line: "border-sky-400/60",
    dot: "bg-sky-500/20 border-sky-400/60 text-sky-200",
    badge: "bg-sky-500/20 text-sky-200 border-sky-400/35",
  },
  {
    line: "border-amber-400/60",
    dot: "bg-amber-500/20 border-amber-400/60 text-amber-200",
    badge: "bg-amber-500/20 text-amber-200 border-amber-400/35",
  },
  {
    line: "border-emerald-400/60",
    dot: "bg-emerald-500/20 border-emerald-400/60 text-emerald-200",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-400/35",
  },
  {
    line: "border-violet-400/60",
    dot: "bg-violet-500/20 border-violet-400/60 text-violet-200",
    badge: "bg-violet-500/20 text-violet-200 border-violet-400/35",
  },
  {
    line: "border-rose-400/60",
    dot: "bg-rose-500/20 border-rose-400/60 text-rose-200",
    badge: "bg-rose-500/20 text-rose-200 border-rose-400/35",
  },
];

export function stripThreadPrefixes(raw: string): string {
  let s = (raw || "").trim();
  const re =
    /^(?:\s*(?:\[외부(?:메일)?\]|\[external\]|\[ext\]|re\s*(?:\[\d+\]|\(\d+\))?\s*[:：]|fw[d]?\s*(?:\[\d+\]|\(\d+\))?\s*[:：]|aw\s*[:：]|sv\s*[:：]|회신\s*[:：]|답장\s*[:：]|전달\s*[:：]|回复\s*[:：]|转发\s*[:：]|返信\s*[:：]|転送\s*[:：]))+/i;
  s = s.replace(re, "").trim();
  return s || raw.trim() || "(No Subject)";
}

export function classifyFlowKind(subject: string, indexInChrono: number): FlowKind {
  const cleaned = (subject || "")
    .trim()
    .replace(/^(?:\s*(?:\[외부(?:메일)?\]|\[external\]|\[ext\]))+/i, "")
    .trim();
  if (/^(?:fw[d]?\s*(?:\[\d+\]|\(\d+\))?\s*[:：]|전달\s*[:：]|转发\s*[:：]|転送\s*[:：])/i.test(cleaned)) {
    return "forward";
  }
  if (/^(?:re\s*(?:\[\d+\]|\(\d+\))?\s*[:：]|aw\s*[:：]|sv\s*[:：]|회신\s*[:：]|답장\s*[:：]|回复\s*[:：]|返信\s*[:：])/i.test(cleaned)) {
    return "reply";
  }
  return indexInChrono === 0 ? "origin" : "reply";
}

export function extractRfcIds(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim().replace(/^<+|>+$/g, "").toLowerCase())
    .filter((s) => s.includes("@"));
}

export function extractEmailAddresses(raw?: string): string[] {
  if (!raw) return [];
  const matches = raw.toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g);
  return matches ? Array.from(new Set(matches)) : [];
}

function htmlToPlainLines(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:div|p|tr|li|blockquote|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/\r\n/g, "\n");
}

function stripQuoteMarkers(text: string): string {
  return text
    .split("\n")
    .map((l) => l.replace(/^(?:\s*>)+ ?/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Layer 2: Extracts the top-level quoted reply (e.g. Outlook "From:/Sent:/To:",
 * Gmail "On ... wrote:", Korean "...님이 작성:", Japanese "...さんのメール:")
 * from a received message body so missing Sent messages can be reconstructed.
 */
export function extractTopQuotedReply(
  msg: UnifiedMessage,
  myEmailSet: Set<string>,
  myNameSet: Set<string>
): ExtractedQuote | null {
  const rawText =
    msg.bodyText && msg.bodyText.trim().length > 0
      ? msg.bodyText.replace(/\r\n/g, "\n")
      : msg.bodyHtml
      ? htmlToPlainLines(msg.bodyHtml)
      : "";
  if (!rawText || rawText.length < 20) return null;

  const lines = rawText.split("\n");
  const isMyIdentity = (email: string, name: string): boolean => {
    if (email && myEmailSet.has(email.toLowerCase())) return true;
    const cleanName = name.trim().toLowerCase();
    if (cleanName && myNameSet.has(cleanName)) return true;
    return false;
  };

  // Pattern A: Outlook / Naver / Corporate block header ("From: ... \n Sent/Date: ... \n To: ...")
  const fromLineRe =
    /^(?:\s*>)*\s*(?:from|보낸\s*사람|발신인?|差出人)\s*[:：]\s*(.+)$/i;
  const dateLineRe =
    /^(?:\s*>)*\s*(?:sent|date|보낸\s*날짜|날짜|일시|送信日時|日時)\s*[:：]\s*(.+)$/i;
  const toLineRe =
    /^(?:\s*>)*\s*(?:to|받는\s*사람|수신인?|宛先)\s*[:：]\s*(.+)$/i;
  const subjLineRe =
    /^(?:\s*>)*\s*(?:subject|제목|件名)\s*[:：]\s*(.+)$/i;

  for (let i = 0; i < lines.length; i++) {
    const fm = lines[i].match(fromLineRe);
    if (!fm) continue;

    // Verify at least one of Sent/Date/To/Subject follows within 5 lines
    let dateText = "";
    let toText = "";
    let headerEnd = i;
    let matchedMeta = 0;

    for (let j = i + 1; j < Math.min(lines.length, i + 7); j++) {
      const l = lines[j];
      const dm = l.match(dateLineRe);
      if (dm) {
        dateText = dm[1].trim();
        headerEnd = j;
        matchedMeta++;
        continue;
      }
      const tm = l.match(toLineRe);
      if (tm) {
        toText = tm[1].trim();
        headerEnd = j;
        matchedMeta++;
        continue;
      }
      if (subjLineRe.test(l) || /^(?:\s*>)*\s*(?:cc|참조)\s*[:：]/i.test(l)) {
        headerEnd = j;
        matchedMeta++;
        continue;
      }
      if (l.trim() === "") continue;
      if (matchedMeta > 0) break;
    }

    if (matchedMeta === 0) continue;

    const fromRaw = fm[1].trim();
    const senderEmail = extractEmailAddresses(fromRaw)[0] || "";
    const senderName =
      fromRaw
        .replace(/<[^>]+>/g, "")
        .replace(/\[mailto:[^\]]+\]/gi, "")
        .replace(/["']/g, "")
        .trim() || senderEmail;

    // Collect quoted body up to the next nested quote marker (max 45 lines)
    const bodyLines: string[] = [];
    for (let k = headerEnd + 1; k < Math.min(lines.length, headerEnd + 46); k++) {
      const l = lines[k];
      if (
        bodyLines.length > 2 &&
        (/^-+\s*(?:original message|원본 메시지|forwarded message)/i.test(l.trim()) ||
          fromLineRe.test(l))
      ) {
        break;
      }
      bodyLines.push(l);
    }

    const quotedBody = stripQuoteMarkers(bodyLines.join("\n"));
    if (!quotedBody && !senderEmail) continue;

    return {
      senderName: senderName || "Unknown",
      senderEmail,
      toText,
      dateText,
      quotedBody: quotedBody || "(Quoted reply content)",
      isMe: isMyIdentity(senderEmail, senderName),
    };
  }

  // Pattern B: Gmail / Apple Mail / Korean / Japanese single-line attribution
  // e.g. "On Dec 10, 2026, Hoonhee Kim <me@gmail.com> wrote:"
  // e.g. "2026년 12월 10일 (목) 오후 3:10, 홍길동 <me@gmail.com>님이 작성:"
  // e.g. "2026年12月10日(木) 15:10 山田太郎 <me@example.com>:"
  const attrPatterns: RegExp[] = [
    /^(?:\s*>)*\s*On\s+(.{6,80}?),\s*(.+?)\s+wrote\s*:\s*$/i,
    /^(?:\s*>)*\s*(20\d{2}[./-년].{4,45}?)[,\s]+(.+?)(?:님이\s*작성|님이\s*보낸\s*메시지)\s*[:：]?\s*$/i,
    /^(?:\s*>)*\s*(20\d{2}[./-年].{4,45}?)\s+(.+?)\s*[:：]\s*$/i,
  ];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.length < 12 || line.length > 220) continue;

    for (const pat of attrPatterns) {
      const m = line.match(pat);
      if (!m) continue;
      const dateText = m[1].trim();
      const authorRaw = m[2].trim();
      const senderEmail = extractEmailAddresses(authorRaw)[0] || "";
      const senderName =
        authorRaw
          .replace(/<[^>]+>/g, "")
          .replace(/["']/g, "")
          .trim() || senderEmail;
      if (!senderEmail && !senderName) continue;

      const bodyLines: string[] = [];
      for (let k = i + 1; k < Math.min(lines.length, i + 40); k++) {
        const l = lines[k];
        if (bodyLines.length > 2 && attrPatterns.some((p) => p.test(l.trim()))) {
          break;
        }
        bodyLines.push(l);
      }

      const quotedBody = stripQuoteMarkers(bodyLines.join("\n"));
      if (!quotedBody) continue;

      return {
        senderName,
        senderEmail,
        toText: msg.senderName || msg.senderAddress || "",
        dateText,
        quotedBody,
        isMe: isMyIdentity(senderEmail, senderName),
      };
    }
  }

  return null;
}

/**
 * Builds the combined 3-layer Conversation Branch Tree:
 *  - Layer 1: Exact RFC In-Reply-To / References chain + virtual nodes for missing intermediate refs
 *  - Layer 2: Reconstructed Quoted Sent cards from received message bodies (when Sent is missing)
 *  - Layer 3: Counterparty cluster (From + To + CC) branching when RFC headers are absent
 */
export function buildThreadTreeRows(
  chronoMessages: UnifiedMessage[],
  myEmailSet: Set<string>,
  quotedByMsgId: Map<string, ExtractedQuote>,
  showInferredNodes: boolean
): {
  rows: TreeFlowRow[];
  branchCount: number;
  inferredCount: number;
  virtualNodesById: Map<string, VirtualThreadNode>;
} {
  const virtualNodesById = new Map<string, VirtualThreadNode>();
  if (chronoMessages.length === 0) {
    return { rows: [], branchCount: 0, inferredCount: 0, virtualNodesById };
  }

  const byId = new Map<string, UnifiedMessage>();
  const byRfcId = new Map<string, string>();
  const indexById = new Map<string, number>();

  chronoMessages.forEach((m, idx) => {
    byId.set(m.id, m);
    indexById.set(m.id, idx);
    for (const tok of extractRfcIds(m.rfcMessageId)) {
      if (!byRfcId.has(tok)) byRfcId.set(tok, m.id);
    }
  });

  const isOutgoingMsg = (m: UnifiedMessage) => {
    if ((m.triageFolder || "").toLowerCase() === "sent") return true;
    const addr = (m.senderAddress || "").trim().toLowerCase();
    return Boolean(addr && myEmailSet.has(addr));
  };

  // Layer 3: Counterparty cluster keys (sorted non-self emails in From + To + CC,
  // enriched with quoted-reply recipient when To is empty on older synced Sent messages)
  const counterpartiesById = new Map<string, Set<string>>();
  const clusterKeyById = new Map<string, string>();
  for (const m of chronoMessages) {
    const all = [
      ...extractEmailAddresses(m.senderAddress),
      ...extractEmailAddresses(m.toRecipients),
      ...extractEmailAddresses(m.ccRecipients),
    ];
    let others = Array.from(new Set(all.filter((e) => !myEmailSet.has(e)))).sort();
    // If this is an older Sent message with no To/CC stored, try extracting counterparty from its quoted reply
    if (others.length === 0 && isOutgoingMsg(m)) {
      const q = quotedByMsgId.get(m.id);
      if (q && q.senderEmail && !myEmailSet.has(q.senderEmail.toLowerCase())) {
        others = [q.senderEmail.toLowerCase()];
      }
    }
    counterpartiesById.set(m.id, new Set(others));
    clusterKeyById.set(m.id, others.join("|"));
  }

  // Layer 1 pre-scan: count how many messages reference each missing RFC token
  const missingRefCounts = new Map<string, number>();
  for (const m of chronoMessages) {
    const irt = extractRfcIds(m.inReplyTo)[0];
    if (irt && !byRfcId.has(irt)) {
      missingRefCounts.set(irt, (missingRefCounts.get(irt) || 0) + 1);
    }
  }

  const parentById = new Map<string, string | null>();
  const childrenById = new Map<string, string[]>();
  const ensureNode = (id: string) => {
    if (!childrenById.has(id)) childrenById.set(id, []);
  };
  for (const m of chronoMessages) {
    ensureNode(m.id);
  }

  const createsCycle = (childId: string, candidateParentId: string): boolean => {
    let cur: string | null | undefined = candidateParentId;
    let guard = 0;
    while (cur && guard < 150) {
      if (cur === childId) return true;
      cur = parentById.get(cur);
      guard++;
    }
    return false;
  };

  const linkChild = (parentId: string | null, childId: string) => {
    parentById.set(childId, parentId);
    if (parentId) {
      ensureNode(parentId);
      const list = childrenById.get(parentId)!;
      if (!list.includes(childId)) list.push(childId);
    }
  };

  // Check if a quote duplicates an already-present real message (so we never double-show Sent!)
  const quoteMatchesRealMessage = (quote: ExtractedQuote, childMsg: UnifiedMessage): boolean => {
    const qBodyNorm = quote.quotedBody.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 60);
    const qEmail = quote.senderEmail.toLowerCase();
    const childTs = Date.parse(childMsg.receivedAt) || 0;

    for (const m of chronoMessages) {
      if (m.id === childMsg.id) continue;
      const mTs = Date.parse(m.receivedAt) || 0;
      if (childTs > 0 && mTs > childTs) continue;
      const sameAuthor =
        (quote.isMe && isOutgoingMsg(m)) ||
        (qEmail && (m.senderAddress || "").toLowerCase() === qEmail);
      if (!sameAuthor) continue;
      const mSnippet = (m.snippet || m.bodyText || "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase()
        .slice(0, 60);
      if (qBodyNorm.length >= 16 && mSnippet.length >= 16 && (mSnippet.includes(qBodyNorm.slice(0, 24)) || qBodyNorm.includes(mSnippet.slice(0, 24)))) {
        return true;
      }
      if (quote.isMe && isOutgoingMsg(m) && childTs > 0 && mTs > 0 && childTs - mTs < 7 * 86400 * 1000) {
        // Check if same counterparty
        const cOthers = counterpartiesById.get(childMsg.id) || new Set();
        const mOthers = counterpartiesById.get(m.id) || new Set();
        for (const e of cOthers) {
          if (mOthers.has(e)) return true;
        }
      }
    }
    return false;
  };

  for (let i = 0; i < chronoMessages.length; i++) {
    const m = chronoMessages[i];
    if (i === 0) {
      linkChild(null, m.id);
      continue;
    }

    let resolvedParent: string | null = null;
    let usedLayer1Virtual = false;

    // --- Layer 1: Exact RFC In-Reply-To / References + Missing Intermediate Ref Node ---
    const irtTokens = extractRfcIds(m.inReplyTo);
    const refTokens = extractRfcIds(m.referencesHeader);

    for (const tok of irtTokens) {
      const pid = byRfcId.get(tok);
      if (pid && pid !== m.id && !createsCycle(m.id, pid)) {
        resolvedParent = pid;
        break;
      }
    }

    if (!resolvedParent && irtTokens.length > 0 && showInferredNodes) {
      const missingTok = irtTokens[0];
      // Find closest existing ancestor in References
      let ancestorId: string | null = null;
      for (let r = refTokens.length - 1; r >= 0; r--) {
        const aid = byRfcId.get(refTokens[r]);
        if (aid && aid !== m.id && !createsCycle(m.id, aid)) {
          ancestorId = aid;
          break;
        }
      }
      const sharedSplit = (missingRefCounts.get(missingTok) || 0) >= 2;
      if (ancestorId || sharedSplit) {
        const vId = `virtual-rfc:${missingTok}`;
        if (!virtualNodesById.has(vId)) {
          const quote = quotedByMsgId.get(m.id);
          const canUseQuote = Boolean(quote && !quoteMatchesRealMessage(quote, m));
          const vNode: VirtualThreadNode = {
            id: vId,
            isVirtual: true,
            virtualKind: canUseQuote && quote!.isMe ? "quoted-sent" : "missing-ref",
            rfcToken: missingTok,
            sourceMessageId: m.id,
            sourceMessageSubject: m.subject,
            senderName: canUseQuote ? (quote!.isMe ? "Me" : quote!.senderName) : "Me (Unsynced Reply)",
            senderAddress: canUseQuote ? quote!.senderEmail : "",
            toRecipients: canUseQuote
              ? quote!.toText || m.senderName || m.senderAddress
              : m.senderName || m.senderAddress || "",
            dateLabel: canUseQuote && quote!.dateText ? quote!.dateText : "Inferred via References",
            snippet: canUseQuote
              ? quote!.quotedBody.replace(/\s+/g, " ").slice(0, 140)
              : "Missing intermediate message referenced by In-Reply-To / References header.",
            bodyText: canUseQuote
              ? quote!.quotedBody
              : `This intermediate message (<${missingTok}>) is referenced by replies in this thread, but is not stored in local folders (e.g. Sent mail on a POP3 account or unsynced folder).`,
            isMe: canUseQuote ? quote!.isMe : true,
          };
          virtualNodesById.set(vId, vNode);
          ensureNode(vId);
          linkChild(ancestorId || chronoMessages[0].id, vId);
        }
        resolvedParent = vId;
        usedLayer1Virtual = true;
      }
    }

    // Fallback to closest existing ancestor in References (when inferred nodes disabled or no irt)
    if (!resolvedParent) {
      for (let r = refTokens.length - 1; r >= 0; r--) {
        const pid = byRfcId.get(refTokens[r]);
        if (pid && pid !== m.id && !createsCycle(m.id, pid)) {
          resolvedParent = pid;
          break;
        }
      }
    }

    // --- Layer 3: Participant-Cluster Branching (keeps Sent <-> Received chained!) ---
    if (!resolvedParent) {
      const kind = classifyFlowKind(m.subject, i);
      const myCluster = clusterKeyById.get(m.id) || "";
      const myOthers = counterpartiesById.get(m.id) || new Set<string>();
      const senderEmail = extractEmailAddresses(m.senderAddress)[0] || "";

      if (kind === "forward") {
        // Attach forwards to the latest earlier message involving the forwarder, or previous message
        for (let j = i - 1; j >= 0; j--) {
          const prev = chronoMessages[j];
          const prevAll = [
            ...extractEmailAddresses(prev.senderAddress),
            ...extractEmailAddresses(prev.toRecipients),
            ...extractEmailAddresses(prev.ccRecipients),
          ];
          if (senderEmail && prevAll.includes(senderEmail)) {
            resolvedParent = prev.id;
            break;
          }
        }
        if (!resolvedParent) {
          resolvedParent = chronoMessages[0].id;
        }
      } else if (myOthers.size === 0) {
        // Older Sent message without To/CC metadata: chain onto the immediately preceding message
        // and inherit its counterparty cluster so the next Received reply chains right under this Sent!
        const prev = chronoMessages[i - 1];
        resolvedParent = prev.id;
        const inherited = counterpartiesById.get(prev.id);
        if (inherited && inherited.size > 0) {
          counterpartiesById.set(m.id, new Set(inherited));
          clusterKeyById.set(m.id, Array.from(inherited).sort().join("|"));
        }
      } else {
        // 3a: Exact same participant cluster (matches both Received and Sent/inherited-Sent in the same branch!)
        for (let j = i - 1; j >= 0; j--) {
          const prev = chronoMessages[j];
          if (clusterKeyById.get(prev.id) === myCluster) {
            resolvedParent = prev.id;
            break;
          }
        }
        // 3b: Overlap match (e.g. 1-on-1 reply to a group email, or Sent/Received with extra CC)
        if (!resolvedParent) {
          for (let j = i - 1; j >= 0; j--) {
            const prev = chronoMessages[j];
            const prevOthers = counterpartiesById.get(prev.id) || new Set<string>();
            let overlap = false;
            for (const e of myOthers) {
              if (prevOthers.has(e)) {
                overlap = true;
                break;
              }
            }
            if (overlap) {
              resolvedParent = prev.id;
              break;
            }
          }
        }
        // 3c: Genuine new counterparty (different person/group) -> branch off root!
        if (!resolvedParent) {
          resolvedParent = chronoMessages[0].id;
        }
      }
    }

    // --- Layer 2: Quoted Sent Reconstruction (for POP3 / missing Sent) ---
    if (showInferredNodes && !usedLayer1Virtual && !isOutgoingMsg(m)) {
      const quote = quotedByMsgId.get(m.id);
      const parentMsg = resolvedParent ? byId.get(resolvedParent) : null;
      const parentAlreadyMySent = Boolean(parentMsg && isOutgoingMsg(parentMsg));
      if (
        quote &&
        quote.isMe &&
        !parentAlreadyMySent &&
        !quoteMatchesRealMessage(quote, m)
      ) {
        const vId = `virtual-quote:${m.id}`;
        const vNode: VirtualThreadNode = {
          id: vId,
          isVirtual: true,
          virtualKind: "quoted-sent",
          sourceMessageId: m.id,
          sourceMessageSubject: m.subject,
          senderName: "Me",
          senderAddress: quote.senderEmail,
          toRecipients: quote.toText || m.senderName || m.senderAddress || "",
          dateLabel: quote.dateText || "Quoted Reply",
          snippet: quote.quotedBody.replace(/\s+/g, " ").slice(0, 140),
          bodyText: quote.quotedBody,
          isMe: true,
        };
        virtualNodesById.set(vId, vNode);
        ensureNode(vId);
        linkChild(resolvedParent, vId);
        resolvedParent = vId;
      }
    }

    linkChild(resolvedParent, m.id);
  }

  // Collect roots (preserve chronological order)
  const roots = chronoMessages
    .filter((m) => !parentById.get(m.id))
    .map((m) => m.id);

  const rows: TreeFlowRow[] = [];
  let nextBranchColor = 1;
  let splitBranchesTotal = 0;

  const walk = (
    id: string,
    depth: number,
    branchColorIdx: number,
    branchBadge: string | null,
    isLastChild: boolean,
    ancestorContinues: boolean[]
  ) => {
    const msg = byId.get(id);
    const vNode = virtualNodesById.get(id);
    if (!msg && !vNode) return;

    rows.push({
      id,
      msg,
      virtualNode: vNode,
      chronoIdx: msg ? (indexById.get(id) ?? 0) : null,
      depth,
      branchColorIdx,
      branchBadge,
      isLastChild,
      ancestorContinues,
      parentId: parentById.get(id) ?? null,
    });

    const kids = childrenById.get(id) || [];
    const isSplit = kids.length > 1;
    if (isSplit) {
      splitBranchesTotal += kids.length;
    }

    kids.forEach((kidId, kIdx) => {
      const kidIsLast = kIdx === kids.length - 1;
      const kidColor = isSplit
        ? (nextBranchColor++ % (BRANCH_COLORS.length - 1)) + 1
        : branchColorIdx;
      const kidBadge = isSplit
        ? `Branch ${String.fromCharCode(65 + (kIdx % 26))}`
        : null;
      const nextAncestors = depth === 0 ? [] : [...ancestorContinues, !isLastChild];
      walk(kidId, depth + 1, kidColor, kidBadge, kidIsLast, nextAncestors);
    });
  };

  roots.forEach((rootId, rIdx) => {
    walk(rootId, 0, 0, null, rIdx === roots.length - 1, []);
  });

  return {
    rows,
    branchCount: splitBranchesTotal,
    inferredCount: virtualNodesById.size,
    virtualNodesById,
  };
}
