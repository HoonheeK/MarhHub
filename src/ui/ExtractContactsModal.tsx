import React, { useEffect, useMemo, useState } from "react";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Folder,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Search,
  Smartphone,
  UserPlus,
  X,
} from "lucide-react";
import { getPlatformAdapter } from "../adapters";
import type {
  ContactFolderRecord,
  ContactRecord,
  UnifiedMessage,
} from "../core/models";
import { useHubStore } from "../core/useHubStore";

const PERSONAL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "naver.com",
  "daum.net",
  "hanmail.net",
  "kakao.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.co.jp",
  "yahoo.co.kr",
  "icloud.com",
  "me.com",
  "yandex.com",
  "yandex.ru",
  "proton.me",
  "protonmail.com",
  "nate.com",
]);

const NOREPLY_PATTERN =
  /^(no[-_.]?reply|donotreply|do[-_.]?not[-_.]?reply|mailer[-_.]?daemon|postmaster|bounce|notifications?|alert|system|auto[-_.]?reply|support-noreply)@/i;

const ASSET_EXT_PATTERN = /\.(png|jpe?g|gif|webp|svg|ico|css|js|woff2?|ttf|eot|pdf|zip)$/i;

function extractDomain(email: string): string {
  const parts = email.trim().split("@");
  return parts.length === 2 ? parts[1].trim().toLowerCase() : "";
}

function defaultNameFromEmail(email: string): string {
  const local = email.split("@")[0] || email;
  return local
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function defaultCompanyFromDomain(domain: string): string {
  if (!domain || PERSONAL_DOMAINS.has(domain)) return "";
  const stem = domain.split(".")[0] || "";
  if (!stem) return "";
  return stem.charAt(0).toUpperCase() + stem.slice(1);
}

interface SignatureInfo {
  company: string;
  department: string;
  jobTitle: string;
  phone: string;
  mobile: string;
  website: string;
  address: string;
  snippet: string;
}

const EMPTY_SIG: SignatureInfo = {
  company: "",
  department: "",
  jobTitle: "",
  phone: "",
  mobile: "",
  website: "",
  address: "",
  snippet: "",
};

const PHONE_NUM_REGEX =
  /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{2,4}[\s.-]\d{4}(?:\s*[（(]\s*(?:内線|내선|ext\.?|x)\s*[:：.]?\s*\d{1,6}\s*[）)])?/gi;

const COMPANY_LINE_REGEX =
  /(\(주\)|㈜|주식회사|유한회사|株式会社|有限会社|合同会社|\b(?:Co\.,?\s*Ltd\.?|Inc\.?|Corp\.?|Corporation|Ltd\.?|LLC|GmbH|K\.K\.|Group|Holdings)\b)/i;

const JOB_TITLE_REGEX =
  /(대표이사|부사장|전무이사|전무|상무이사|상무|이사|본부장|실장|센터장|팀장|파트장|부장|차장|과장|대리|주임|사원|수석연구원|책임연구원|선임연구원|연구원|수석|책임|선임|매니저|프로|部長|課長|係長|取締役|代表取締役|\b(?:CEO|CTO|CFO|COO|VP|SVP|EVP|Director|Manager|Senior\s+Manager|General\s+Manager|Team\s+Lead|Principal|Lead\s+Engineer|Senior\s+Engineer|Engineer|Consultant|Specialist|Representative)\b)/i;

const DEPT_REGEX =
  /([가-힣A-Za-z0-9]{1,16}(?:본부|사업부|연구소|센터|팀|파트|부서|실|그룹)|[A-Za-z& ]{2,28}\s+(?:Division|Department|Dept\.?|Team|Group|Lab|Center)|[一-龥ぁ-んァ-ヶー]{1,16}(?:センター|事業部|本部|営業部|開発部|技術部|部|課))/;

function normalizeFullWidthChars(input: string): string {
  return input
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[－‐‑‒–—―ー]/g, "-")
    .replace(/：/g, ":")
    .replace(/　/g, " ");
}

function cleanPhoneNumber(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function isLikelyMobileNumber(num: string): boolean {
  const digits = num.replace(/\D/g, "");
  // Korea mobile: 010/011/016/017/018/019 or +82-10...
  if (/^(01[016789]|821[016789])/.test(digits)) return true;
  // Japan mobile: 070/080/090 or +81-70/80/90
  if (/^(0[789]0|81[789]0)/.test(digits)) return true;
  return false;
}

function extractSignatureInfo(
  bodyText: string,
  emailLower: string,
  isSender: boolean
): SignatureInfo {
  if (!bodyText || !bodyText.trim()) return { ...EMPTY_SIG };

  const allLines = bodyText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim());

  // Remove trailing empty lines
  let endIdx = allLines.length;
  while (endIdx > 0 && !allLines[endIdx - 1]) endIdx--;
  const lines = allLines.slice(0, endIdx);
  if (lines.length === 0) return { ...EMPTY_SIG };

  // Find lines around the target email address if present in body
  let anchorLineIdx = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].toLowerCase().includes(emailLower)) {
      anchorLineIdx = i;
      break;
    }
  }

  let candidateLines: string[] = [];
  if (anchorLineIdx >= 0) {
    // Take surrounding signature block around where the email appears
    const start = Math.max(0, anchorLineIdx - 7);
    const stop = Math.min(lines.length, anchorLineIdx + 7);
    candidateLines = lines.slice(start, stop);
  } else if (isSender) {
    // Look for a signature delimiter near the bottom of the email.
    // IMPORTANT: Ignore closing separator lines (e.g. a trailing "--------" box border with no content after it).
    const isSeparatorLine = (l: string) => /^[-_=*─━═~～]{3,}$/.test(l);
    const isGreetingSignoff = (l: string) =>
      /^(best\s+regards|regards|sincerely|thanks|thank\s+you|cheers|감사합니다|수고하세요|よろしくお願いいたします|宜しくお願いいたします)/i.test(
        l
      );

    // Trim any trailing pure-separator lines at the very end so enclosed box signatures work cleanly
    let effectiveEnd = lines.length;
    while (effectiveEnd > 0 && (!lines[effectiveEnd - 1] || isSeparatorLine(lines[effectiveEnd - 1]))) {
      effectiveEnd--;
    }

    let sigStart = Math.max(0, effectiveEnd - 18);
    for (let i = Math.max(0, effectiveEnd - 28); i < effectiveEnd; i++) {
      const l = lines[i];
      if (!l) continue;
      if (isSeparatorLine(l) || isGreetingSignoff(l)) {
        // Only treat as opening signature delimiter if there is at least 1 real content line after it
        const remainingContent = lines
          .slice(i + 1, effectiveEnd)
          .filter((x) => x.length > 0 && !isSeparatorLine(x));
        if (remainingContent.length >= 1) {
          sigStart = isSeparatorLine(l) ? i + 1 : i;
        }
      }
    }
    candidateLines = lines.slice(sigStart, effectiveEnd);
  } else {
    return { ...EMPTY_SIG };
  }

  // Trim blank/separator lines and cap at 14 non-empty lines
  const nonEmpty = candidateLines.filter(
    (l) => l.length > 0 && !/^[-_=*─━═~～]{3,}$/.test(l)
  );
  if (nonEmpty.length === 0) return { ...EMPTY_SIG };

  const info: SignatureInfo = { ...EMPTY_SIG };
  const snippetLines = nonEmpty.slice(0, 14);
  info.snippet = snippetLines.join("\n");

  for (const line of snippetLines) {
    const normLine = normalizeFullWidthChars(line);
    // Skip quoted reply headers like "On Mon, ... wrote:" or "From: ..."
    if (/^(>|from:|to:|cc:|sent:|date:|subject:|보낸\s*사람:|받는\s*사람:|제목:)/i.test(normLine)) {
      continue;
    }

    // Website
    if (!info.website) {
      const webMatch = normLine.match(/\b((?:https?:\/\/|www\.)[^\s<>()]+)\b/i);
      if (webMatch && !webMatch[1].includes("@")) {
        info.website = webMatch[1].replace(/[.,;)]+$/, "");
      }
    }

    // Phone / Mobile (skip Fax-only segments)
    const faxOnly =
      /\b(?:fax|f\.)\b|팩스/i.test(normLine) &&
      !/\b(?:tel|t\.|phone|mobile|m\.|hp|h\.p|cell)\b|전화|휴대폰|핸드폰|携帯/i.test(normLine);
    if (!faxOnly) {
      // Split by common separators like | or / so "Tel: 02-123-4567 | Mobile: 010-1234-5678 | Fax: ..." parses accurately
      const segments = normLine.split(/[|｜/／]/);
      for (const seg of segments) {
        if (/\b(?:fax)\b|팩스/i.test(seg) || /^\s*f\s*[:.]/i.test(seg)) continue;
        const isExplicitMobile =
          /\b(?:mobile|cell|h\.?p\.?|cp)\b|휴대폰|핸드폰|모바일|携帯/i.test(seg) ||
          /^\s*m\s*[:.]/i.test(seg);
        const isExplicitTel =
          /\b(?:tel|phone|direct|office)\b|전화|직통|대표/i.test(seg) ||
          /^\s*t\s*[:.]/i.test(seg);

        PHONE_NUM_REGEX.lastIndex = 0;
        let pm: RegExpExecArray | null;
        while ((pm = PHONE_NUM_REGEX.exec(seg)) !== null) {
          const num = cleanPhoneNumber(pm[0]);
          const mainPart = num.split(/[（(]/)[0] || num;
          const digits = mainPart.replace(/\D/g, "");
          if (digits.length < 9 || digits.length > 15) continue;
          // Exclude date-like patterns such as 2026-12-06
          if (/^(19|20)\d{2}[-./]\d{2}[-./]\d{2}$/.test(mainPart.trim())) continue;

          if (isExplicitMobile || isLikelyMobileNumber(mainPart)) {
            if (!info.mobile) info.mobile = num;
          } else if (isExplicitTel || !info.phone) {
            if (!info.phone) info.phone = num;
          }
        }
      }
    }

    // Company
    if (!info.company && COMPANY_LINE_REGEX.test(line) && line.length <= 80) {
      const cleanedCompany = line
        .replace(/^(company|org|회사|소속)\s*[:：]\s*/i, "")
        .split(/[|｜]/)[0]
        .replace(/[\s　]+\d+\s*(?:階|층|F)\b.*$/i, "")
        .trim();
      if (cleanedCompany && !cleanedCompany.includes("@") && !/^https?:\/\//i.test(cleanedCompany)) {
        info.company = cleanedCompany;
      }
    }

    // Job Title
    if (!info.jobTitle) {
      const titleMatch = line.match(JOB_TITLE_REGEX);
      if (titleMatch) {
        info.jobTitle = titleMatch[1].trim();
      }
    }

    // Department
    if (!info.department && !line.includes("@") && !/^https?:\/\//i.test(normLine)) {
      const deptMatch = line.match(DEPT_REGEX);
      if (deptMatch) {
        info.department = deptMatch[1].trim();
      }
    }

    // Address
    if (
      !info.address &&
      line.length >= 10 &&
      line.length <= 140 &&
      !line.includes("@") &&
      (/^(?:address|addr\.?|주소|소재지)\s*[:：]/i.test(normLine) ||
        /^〒\s*\d{3}-?\d{4}/.test(normLine) ||
        /(?:특별시|광역시|경기도|충청|전라|경상|강원|제주).{2,}(?:시|구|군|로|길)/.test(line) ||
        /(?:東京都|大阪府|神奈川県|愛知県|京都府|福岡県|北海道|兵庫県|埼玉県|千葉県)/.test(line))
    ) {
      info.address = line.replace(/^(?:address|addr\.?|주소|소재지)\s*[:：]\s*/i, "").trim();
    }
  }

  // Only keep snippet if it actually looks like signature/contact info (has phone, company, address, website, title, or came from anchor)
  const hasStructuredSig = Boolean(
    info.phone ||
      info.mobile ||
      info.company ||
      info.jobTitle ||
      info.department ||
      info.website ||
      info.address
  );
  if (!hasStructuredSig && anchorLineIdx < 0) {
    // Still keep the last ~8 lines as context for sender so user can inspect signature manually
    info.snippet = nonEmpty.slice(-8).join("\n");
  }

  return info;
}

interface ExtractedCandidate {
  key: string;
  selected: boolean;
  name: string;
  email: string;
  company: string;
  department: string;
  jobTitle: string;
  phone: string;
  mobile: string;
  website: string;
  address: string;
  signatureSnippet: string;
  hasAutoExtractedSig: boolean;
  source: "sender" | "body";
  sourceMessageId: string | null;
  lastContactedAt: string | null;
  occurrences: number;
  isNoReply: boolean;
  existingContact: ContactRecord | null;
}

interface ExtractContactsModalProps {
  messages: UnifiedMessage[];
  onClose: () => void;
}

export const ExtractContactsModal: React.FC<ExtractContactsModalProps> = ({
  messages,
  onClose,
}) => {
  const adapter = getPlatformAdapter();
  const { showToast, pushUndoAction } = useHubStore();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [candidates, setCandidates] = useState<ExtractedCandidate[]>([]);
  const [existingContacts, setExistingContacts] = useState<ContactRecord[]>([]);
  const [folders, setFolders] = useState<ContactFolderRecord[]>([]);
  const [search, setSearch] = useState("");
  const [hideRegistered, setHideRegistered] = useState(true);
  const [hideNoReply, setHideNoReply] = useState(true);
  const [targetFolder, setTargetFolder] = useState<string>("");
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    const scan = async () => {
      setLoading(true);
      try {
        const [dbContacts, dbFolders] = await Promise.all([
          adapter.listContacts().catch(() => [] as ContactRecord[]),
          adapter.listContactFolders().catch(() => [] as ContactFolderRecord[]),
        ]);
        if (!active) return;
        setExistingContacts(dbContacts);
        setFolders(dbFolders);

        const existingByEmail = new Map<string, ContactRecord>();
        for (const c of dbContacts) {
          existingByEmail.set(c.email.trim().toLowerCase(), c);
        }

        // Load full bodyText for selected messages that only have header metadata
        const fullMessages: UnifiedMessage[] = [];
        const batchSize = 10;
        for (let i = 0; i < messages.length; i += batchSize) {
          const slice = messages.slice(i, i + batchSize);
          const loaded = await Promise.all(
            slice.map(async (m) => {
              if (m.bodyText && m.bodyText.trim().length > 0) return m;
              try {
                const detail = await adapter.getMessageById(m.id);
                return detail ?? m;
              } catch {
                return m;
              }
            })
          );
          fullMessages.push(...loaded);
        }
        if (!active) return;

        const map = new Map<string, ExtractedCandidate>();

        const addOrMerge = (
          rawEmail: string,
          rawName: string,
          rawCompany: string,
          source: "sender" | "body",
          msg: UnifiedMessage
        ) => {
          const email = rawEmail.trim().replace(/^[<("']+|[>)"'.,;:]+$/g, "");
          const lower = email.toLowerCase();
          if (
            !email ||
            !email.includes("@") ||
            email.length > 180 ||
            ASSET_EXT_PATTERN.test(lower)
          ) {
            return;
          }
          const domain = extractDomain(email);
          if (!domain || !domain.includes(".")) return;

          const cleanName = rawName.trim().replace(/^["']+|["']+$/g, "").trim();
          const existing = existingByEmail.get(lower) || null;
          const isNoReply = NOREPLY_PATTERN.test(lower);
          const sig = extractSignatureInfo(
            msg.bodyText || msg.snippet || "",
            lower,
            source === "sender"
          );
          const hasAutoExtractedSig = Boolean(
            sig.phone ||
              sig.mobile ||
              sig.company ||
              sig.jobTitle ||
              sig.department ||
              sig.website ||
              sig.address
          );

          const prev = map.get(lower);
          if (prev) {
            prev.occurrences += 1;
            if (source === "sender" && prev.source !== "sender") {
              prev.source = "sender";
              if (!existing && cleanName && cleanName.toLowerCase() !== lower) {
                prev.name = cleanName;
              }
            }
            if (!prev.phone && sig.phone) prev.phone = sig.phone;
            if (!prev.mobile && sig.mobile) prev.mobile = sig.mobile;
            if (!prev.department && sig.department) prev.department = sig.department;
            if (!prev.jobTitle && sig.jobTitle) prev.jobTitle = sig.jobTitle;
            if (!prev.website && sig.website) prev.website = sig.website;
            if (!prev.address && sig.address) prev.address = sig.address;
            if (
              !existing?.company &&
              sig.company &&
              (!prev.company ||
                prev.company.toLowerCase() === defaultCompanyFromDomain(domain).toLowerCase())
            ) {
              prev.company = sig.company;
            } else if (!prev.company && rawCompany.trim()) {
              prev.company = rawCompany.trim();
            }
            if (hasAutoExtractedSig && !prev.hasAutoExtractedSig) {
              prev.hasAutoExtractedSig = true;
              prev.signatureSnippet = sig.snippet;
            } else if (!prev.signatureSnippet && sig.snippet) {
              prev.signatureSnippet = sig.snippet;
            }
            return;
          }

          const inferredName =
            existing?.name ||
            (cleanName && cleanName.toLowerCase() !== lower
              ? cleanName
              : defaultNameFromEmail(email));
          const inferredCompany =
            existing?.company ||
            sig.company ||
            rawCompany.trim() ||
            defaultCompanyFromDomain(domain);

          map.set(lower, {
            key: lower,
            selected: !existing && !isNoReply,
            name: inferredName,
            email,
            company: inferredCompany,
            department: existing?.department || sig.department,
            jobTitle: existing?.jobTitle || sig.jobTitle,
            phone: existing?.phone || sig.phone,
            mobile: existing?.mobile || sig.mobile,
            website: existing?.website || sig.website,
            address: existing?.address || sig.address,
            signatureSnippet: sig.snippet,
            hasAutoExtractedSig,
            source,
            sourceMessageId: msg.id,
            lastContactedAt: msg.receivedAt || null,
            occurrences: 1,
            isNoReply,
            existingContact: existing,
          });
        };

        const namedEmailRegex =
          /([^\r\n<>@,;:()"]{1,60}?)\s*<\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24})\s*>/g;
        const bareEmailRegex =
          /\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24})\b/g;

        for (const msg of fullMessages) {
          if (msg.senderAddress) {
            addOrMerge(
              msg.senderAddress,
              msg.senderName || "",
              msg.senderOrg || "",
              "sender",
              msg
            );
          }

          const bodySource = [msg.bodyText || "", msg.snippet || ""].join("\n");
          if (bodySource.trim()) {
            namedEmailRegex.lastIndex = 0;
            let match: RegExpExecArray | null;
            while ((match = namedEmailRegex.exec(bodySource)) !== null) {
              const candidateName = (match[1] || "")
                .replace(/^(from|to|cc|bcc|보낸\s*사람|받는\s*사람|참조)\s*[:：]\s*/i, "")
                .trim();
              addOrMerge(match[2], candidateName, "", "body", msg);
            }

            bareEmailRegex.lastIndex = 0;
            while ((match = bareEmailRegex.exec(bodySource)) !== null) {
              addOrMerge(match[1], "", "", "body", msg);
            }
          }
        }

        const list = Array.from(map.values()).sort((a, b) => {
          const aReg = a.existingContact ? 1 : 0;
          const bReg = b.existingContact ? 1 : 0;
          if (aReg !== bReg) return aReg - bReg;
          const aSrc = a.source === "sender" ? 0 : 1;
          const bSrc = b.source === "sender" ? 0 : 1;
          if (aSrc !== bSrc) return aSrc - bSrc;
          return b.occurrences - a.occurrences || a.email.localeCompare(b.email);
        });

        setCandidates(list);

        // If only 1–2 candidates have signatures, auto-expand them for instant review
        const withSig = list.filter((c) => !c.existingContact && c.signatureSnippet);
        if (withSig.length > 0 && withSig.length <= 2) {
          setExpandedKeys(new Set(withSig.map((c) => c.key)));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void scan();
    return () => {
      active = false;
    };
  }, [adapter, messages]);

  const folderPathMap = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const out = new Map<string, string>();
    for (const f of folders) {
      const parts = [f.name];
      let pId = f.parentId ?? null;
      let guard = 0;
      while (pId && guard < 12) {
        const parent = byId.get(pId);
        if (!parent) break;
        parts.unshift(parent.name);
        pId = parent.parentId ?? null;
        guard++;
      }
      out.set(f.id, parts.join(" / "));
    }
    return out;
  }, [folders]);

  const sortedFolders = useMemo(
    () =>
      folders
        .map((f) => ({ ...f, pathLabel: folderPathMap.get(f.id) || f.name }))
        .sort((a, b) => a.pathLabel.localeCompare(b.pathLabel)),
    [folders, folderPathMap]
  );

  // Smart domain-to-folder inference from existing contacts
  const inferredDomainFolderMap = useMemo(() => {
    const folderIdSet = new Set(folders.map((f) => f.id));
    const counts = new Map<string, Map<string, number>>();
    for (const c of existingContacts) {
      const d = (c.domain || extractDomain(c.email)).toLowerCase();
      const g = (c.groupName || "").trim();
      if (!d || PERSONAL_DOMAINS.has(d) || !folderIdSet.has(g)) continue;
      let fMap = counts.get(d);
      if (!fMap) {
        fMap = new Map<string, number>();
        counts.set(d, fMap);
      }
      fMap.set(g, (fMap.get(g) || 0) + 1);
    }
    const result = new Map<string, string>();
    for (const [d, fMap] of counts.entries()) {
      let bestId = "";
      let bestCount = -1;
      for (const [fId, cnt] of fMap.entries()) {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestId = fId;
        }
      }
      if (bestId) result.set(d, bestId);
    }
    return result;
  }, [existingContacts, folders]);

  const visibleCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return candidates.filter((c) => {
      if (hideRegistered && c.existingContact) return false;
      if (hideNoReply && c.isNoReply) return false;
      if (!q) return true;
      return `${c.name} ${c.email} ${c.company} ${c.department} ${c.jobTitle} ${c.phone} ${c.mobile}`
        .toLowerCase()
        .includes(q);
    });
  }, [candidates, hideRegistered, hideNoReply, search]);

  const selectedVisible = useMemo(
    () => visibleCandidates.filter((c) => c.selected),
    [visibleCandidates]
  );

  const registeredCount = useMemo(
    () => candidates.filter((c) => Boolean(c.existingContact)).length,
    [candidates]
  );

  const allVisibleExpanded =
    visibleCandidates.length > 0 &&
    visibleCandidates.every((c) => expandedKeys.has(c.key));

  const toggleExpandKey = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const updateCandidate = (
    key: string,
    patch: Partial<ExtractedCandidate>
  ) => {
    setCandidates((prev) =>
      prev.map((c) => (c.key === key ? { ...c, ...patch } : c))
    );
  };

  const handleConfirmRegister = async () => {
    const chosen = visibleCandidates.filter(
      (c) => c.selected && c.email.trim().includes("@")
    );
    if (chosen.length === 0) {
      showToast("Please select at least one valid email address to register.");
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      let autoMatchedCount = 0;
      const prevExistingSnapshots: ContactRecord[] = [];
      const prevIdSet = new Set(existingContacts.map((c) => c.id));

      const recordsToSave: ContactRecord[] = chosen.map((item) => {
        const cleanEmail = item.email.trim();
        const domain = extractDomain(cleanEmail);
        const existing = item.existingContact;
        if (existing) {
          prevExistingSnapshots.push({ ...existing, tags: [...(existing.tags || [])] });
        }

        let groupName = existing?.groupName || "";
        if (targetFolder === "__unassigned__") {
          groupName = PERSONAL_DOMAINS.has(domain) ? "Personal" : domain || "General";
        } else if (targetFolder) {
          groupName = targetFolder;
        } else if (!groupName) {
          const inferred = inferredDomainFolderMap.get(domain);
          if (inferred) {
            groupName = inferred;
            autoMatchedCount++;
          } else {
            groupName = PERSONAL_DOMAINS.has(domain) ? "Personal" : domain || "General";
          }
        }

        return {
          id: existing?.id || "",
          name: item.name.trim() || defaultNameFromEmail(cleanEmail),
          email: cleanEmail,
          domain,
          company: item.company.trim(),
          department: item.department.trim(),
          jobTitle: item.jobTitle.trim(),
          phone: item.phone.trim(),
          mobile: item.mobile.trim(),
          address: item.address.trim(),
          website: item.website.trim(),
          groupName,
          tags: existing?.tags ? [...existing.tags] : [],
          notes: existing?.notes || "",
          isFavorite: existing?.isFavorite ?? false,
          sourceMessageId: existing?.sourceMessageId ?? item.sourceMessageId,
          emailCount: Math.max(existing?.emailCount ?? 0, item.occurrences),
          lastContactedAt: existing?.lastContactedAt ?? item.lastContactedAt,
          photoDataUrl: existing?.photoDataUrl || "",
          cardImageDataUrl: existing?.cardImageDataUrl || "",
          updatedAt: nowIso,
        };
      });

      const savedCount = await adapter.upsertContactsBatch(recordsToSave);
      const afterContacts = await adapter.listContacts().catch(() => [] as ContactRecord[]);
      const newlyAdded = afterContacts.filter((c) => !prevIdSet.has(c.id));
      const savedEmailsLower = new Set(
        recordsToSave.map((r) => r.email.trim().toLowerCase())
      );
      const finalSavedSnapshots = afterContacts
        .filter((c) => savedEmailsLower.has(c.email.trim().toLowerCase()))
        .map((c) => ({ ...c, tags: [...(c.tags || [])] }));

      window.dispatchEvent(new CustomEvent("marhhub:contacts-updated"));

      if (newlyAdded.length > 0 || prevExistingSnapshots.length > 0) {
        const addedIds = newlyAdded.map((c) => c.id);
        pushUndoAction({
          label: `Register ${savedCount} contact(s) from email`,
          undo: async () => {
            if (addedIds.length > 0) {
              await adapter.deleteContacts(addedIds);
            }
            if (prevExistingSnapshots.length > 0) {
              await adapter.upsertContactsBatch(prevExistingSnapshots);
            }
            window.dispatchEvent(new CustomEvent("marhhub:contacts-updated"));
          },
          redo: async () => {
            if (finalSavedSnapshots.length > 0) {
              await adapter.upsertContactsBatch(finalSavedSnapshots);
            }
            window.dispatchEvent(new CustomEvent("marhhub:contacts-updated"));
          },
        });
      }

      showToast(
        autoMatchedCount > 0
          ? `Registered ${savedCount} contact(s) to People & Contacts (${autoMatchedCount} auto-classified into folders).`
          : `Registered ${savedCount} contact(s) to People & Contacts.`
      );
      onClose();
    } catch (err: unknown) {
      showToast(
        `Failed to register contacts: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-5xl max-h-[88vh] rounded-xl bg-slate-900 border border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-100 truncate">
                Extract &amp; Register Contacts from {messages.length} Selected Email
                {messages.length === 1 ? "" : "s"}
              </h3>
              <p className="text-[11px] text-slate-400">
                Auto-scans email headers &amp; signature blocks (Company, Phone, Mobile, Title, Address). Expand any row to inspect the original signature.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter & Options Bar */}
        <div className="px-5 py-2.5 border-b border-slate-800 bg-slate-950/60 space-y-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-44">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter extracted contacts..."
                className="w-full rounded-md bg-slate-900 border border-slate-700 pl-8 pr-3 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={hideRegistered}
                onChange={(e) => setHideRegistered(e.target.checked)}
                className="rounded border-slate-600 text-emerald-500 cursor-pointer"
              />
              <span>Hide registered ({registeredCount})</span>
            </label>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={hideNoReply}
                onChange={(e) => setHideNoReply(e.target.checked)}
                className="rounded border-slate-600 text-emerald-500 cursor-pointer"
              />
              <span>Hide no-reply</span>
            </label>

            {sortedFolders.length > 0 && (
              <select
                value={targetFolder}
                onChange={(e) => setTargetFolder(e.target.value)}
                className="rounded-md bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-indigo-200 focus:outline-none focus:border-indigo-500"
                title="Target folder in People & Contacts"
              >
                <option value="">Auto: Match Existing Folder / Domain</option>
                <option value="__unassigned__">Unassigned (Domain only)</option>
                {sortedFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    Folder: {f.pathLabel}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>
              Extracted{" "}
              <strong className="text-slate-200">{visibleCandidates.length}</strong>{" "}
              address(es) ·{" "}
              <strong className="text-emerald-300">{selectedVisible.length}</strong>{" "}
              selected
            </span>
            <div className="flex items-center gap-3">
              {visibleCandidates.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (allVisibleExpanded) {
                      setExpandedKeys(new Set());
                    } else {
                      setExpandedKeys(new Set(visibleCandidates.map((c) => c.key)));
                    }
                  }}
                  className="text-sky-300 hover:text-sky-200 underline cursor-pointer"
                >
                  {allVisibleExpanded ? "Collapse Signatures" : "Expand All Signatures"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const visibleKeys = new Set(visibleCandidates.map((c) => c.key));
                  setCandidates((prev) =>
                    prev.map((c) =>
                      visibleKeys.has(c.key) ? { ...c, selected: true } : c
                    )
                  );
                }}
                className="text-indigo-300 hover:text-indigo-200 underline cursor-pointer"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => {
                  const visibleKeys = new Set(visibleCandidates.map((c) => c.key));
                  setCandidates((prev) =>
                    prev.map((c) =>
                      visibleKeys.has(c.key) ? { ...c, selected: false } : c
                    )
                  );
                }}
                className="text-slate-400 hover:text-slate-200 underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        </div>

        {/* Column Headers */}
        <div className="px-5 py-1.5 border-b border-slate-800 bg-slate-900/90 grid grid-cols-[24px_minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,1.05fr)_minmax(0,0.95fr)_84px] gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 shrink-0">
          <div />
          <div>Name</div>
          <div>Email Address</div>
          <div>Company</div>
          <div>Phone / Mobile</div>
          <div className="text-right">Signature</div>
        </div>

        {/* Editable Candidate Rows */}
        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-800/70">
          {loading ? (
            <div className="p-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
              <span>Scanning selected emails &amp; signature blocks...</span>
            </div>
          ) : visibleCandidates.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400 space-y-1.5">
              <div>No matching email addresses to display.</div>
              {hideRegistered && registeredCount > 0 && (
                <button
                  type="button"
                  onClick={() => setHideRegistered(false)}
                  className="text-indigo-300 hover:text-indigo-200 underline cursor-pointer"
                >
                  Show {registeredCount} already registered contact(s)
                </button>
              )}
            </div>
          ) : (
            visibleCandidates.map((c) => {
              const domain = extractDomain(c.email);
              const isExpanded = expandedKeys.has(c.key);
              const inferredFolderId =
                targetFolder === "" && !c.existingContact?.groupName
                  ? inferredDomainFolderMap.get(domain)
                  : undefined;
              const inferredFolderLabel = inferredFolderId
                ? folderPathMap.get(inferredFolderId) || inferredFolderId
                : null;
              const primaryPhoneDisplay = c.mobile || c.phone;

              return (
                <div
                  key={c.key}
                  className={`px-5 py-2 space-y-1.5 transition ${
                    c.selected ? "bg-emerald-950/15" : "opacity-65 hover:opacity-100"
                  }`}
                >
                  {/* Primary Row */}
                  <div className="grid grid-cols-[24px_minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,1.05fr)_minmax(0,0.95fr)_84px] gap-2 items-center">
                    <input
                      type="checkbox"
                      checked={c.selected}
                      onChange={(e) =>
                        updateCandidate(c.key, { selected: e.target.checked })
                      }
                      className="rounded border-slate-600 text-emerald-500 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={c.name}
                      onChange={(e) =>
                        updateCandidate(c.key, {
                          name: e.target.value,
                          selected: true,
                        })
                      }
                      placeholder="Name"
                      className="w-full min-w-0 rounded bg-slate-950 border border-slate-700/80 focus:border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                    />
                    <input
                      type="email"
                      value={c.email}
                      onChange={(e) =>
                        updateCandidate(c.key, {
                          email: e.target.value,
                          selected: true,
                        })
                      }
                      placeholder="email@example.com"
                      className="w-full min-w-0 rounded bg-slate-950 border border-slate-700/80 focus:border-indigo-500 px-2 py-1 text-xs font-mono text-sky-300 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={c.company}
                      onChange={(e) =>
                        updateCandidate(c.key, {
                          company: e.target.value,
                          selected: true,
                        })
                      }
                      placeholder="Company"
                      className="w-full min-w-0 rounded bg-slate-950 border border-slate-700/80 focus:border-indigo-500 px-2 py-1 text-xs text-slate-200 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={primaryPhoneDisplay}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (c.mobile || isLikelyMobileNumber(val)) {
                          updateCandidate(c.key, { mobile: val, selected: true });
                        } else {
                          updateCandidate(c.key, { phone: val, selected: true });
                        }
                      }}
                      placeholder="Phone / Mobile"
                      className="w-full min-w-0 rounded bg-slate-950 border border-slate-700/80 focus:border-indigo-500 px-2 py-1 text-xs text-slate-200 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => toggleExpandKey(c.key)}
                      title="Inspect original email signature & edit full details (Tel, Mobile, Dept, Title, Website, Address)"
                      className={`inline-flex items-center justify-end gap-1 rounded px-2 py-1 text-[11px] font-medium border transition cursor-pointer ${
                        isExpanded
                          ? "bg-indigo-600/25 border-indigo-500/60 text-indigo-200"
                          : c.hasAutoExtractedSig
                            ? "bg-emerald-600/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/25"
                            : "bg-slate-800/80 border-slate-700 text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                      }`}
                    >
                      <FileText className="w-3 h-3 shrink-0" />
                      <span>Details</span>
                      {isExpanded ? (
                        <ChevronDown className="w-3 h-3 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3 h-3 shrink-0" />
                      )}
                    </button>
                  </div>

                  {/* Metadata Badges */}
                  <div className="pl-8 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.2 ${
                        c.source === "sender"
                          ? "bg-sky-500/15 text-sky-300 border border-sky-500/30"
                          : "bg-slate-800 text-slate-400 border border-slate-700"
                      }`}
                    >
                      <Mail className="w-2.5 h-2.5" />
                      {c.source === "sender" ? "Sender" : "In Body"}
                    </span>
                    {domain && (
                      <span className="inline-flex items-center gap-1 rounded bg-slate-800/80 px-1.5 py-0.2 text-slate-400">
                        <Building2 className="w-2.5 h-2.5 text-emerald-400/80" />
                        {domain}
                      </span>
                    )}
                    {c.phone && (
                      <span className="inline-flex items-center gap-1 rounded bg-slate-800/90 border border-slate-700 px-1.5 py-0.2 text-slate-300">
                        <Phone className="w-2.5 h-2.5 text-sky-400" />
                        {c.phone}
                      </span>
                    )}
                    {c.mobile && (
                      <span className="inline-flex items-center gap-1 rounded bg-slate-800/90 border border-slate-700 px-1.5 py-0.2 text-slate-300">
                        <Smartphone className="w-2.5 h-2.5 text-emerald-400" />
                        {c.mobile}
                      </span>
                    )}
                    {(c.department || c.jobTitle) && (
                      <span className="rounded bg-slate-800/80 px-1.5 py-0.2 text-slate-300">
                        {[c.department, c.jobTitle].filter(Boolean).join(" · ")}
                      </span>
                    )}
                    {c.existingContact && (
                      <span className="rounded bg-amber-500/15 border border-amber-500/35 px-1.5 py-0.2 text-amber-300">
                        Already Registered (will update)
                      </span>
                    )}
                    {inferredFolderLabel && (
                      <span
                        className="inline-flex items-center gap-1 rounded bg-indigo-500/20 border border-indigo-500/40 px-1.5 py-0.2 text-indigo-200"
                        title={`Auto-classified to "${inferredFolderLabel}"`}
                      >
                        <Folder className="w-2.5 h-2.5 text-indigo-300" />
                        {inferredFolderLabel}
                      </span>
                    )}
                    {c.occurrences > 1 && (
                      <span className="text-slate-500">
                        Found {c.occurrences}×
                      </span>
                    )}
                  </div>

                  {/* Expandable Signature Preview + Full Contact Details Editor */}
                  {isExpanded && (
                    <div className="ml-8 mt-1.5 rounded-lg border border-slate-700/80 bg-slate-950/80 p-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                      {/* Left: Full Editable Fields */}
                      <div className="space-y-2">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Additional Contact Details
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="flex items-center gap-1 text-[10px] text-slate-400 mb-0.5">
                              <Phone className="w-2.5 h-2.5 text-sky-400" />
                              Phone (Tel)
                            </label>
                            <input
                              type="text"
                              value={c.phone}
                              onChange={(e) =>
                                updateCandidate(c.key, {
                                  phone: e.target.value,
                                  selected: true,
                                })
                              }
                              placeholder="02-0000-0000"
                              className="w-full rounded bg-slate-900 border border-slate-700 focus:border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="flex items-center gap-1 text-[10px] text-slate-400 mb-0.5">
                              <Smartphone className="w-2.5 h-2.5 text-emerald-400" />
                              Mobile
                            </label>
                            <input
                              type="text"
                              value={c.mobile}
                              onChange={(e) =>
                                updateCandidate(c.key, {
                                  mobile: e.target.value,
                                  selected: true,
                                })
                              }
                              placeholder="010-0000-0000"
                              className="w-full rounded bg-slate-900 border border-slate-700 focus:border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-0.5">
                              Department
                            </label>
                            <input
                              type="text"
                              value={c.department}
                              onChange={(e) =>
                                updateCandidate(c.key, {
                                  department: e.target.value,
                                  selected: true,
                                })
                              }
                              placeholder="Department / Team"
                              className="w-full rounded bg-slate-900 border border-slate-700 focus:border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-0.5">
                              Job Title
                            </label>
                            <input
                              type="text"
                              value={c.jobTitle}
                              onChange={(e) =>
                                updateCandidate(c.key, {
                                  jobTitle: e.target.value,
                                  selected: true,
                                })
                              }
                              placeholder="Title / Role"
                              className="w-full rounded bg-slate-900 border border-slate-700 focus:border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="flex items-center gap-1 text-[10px] text-slate-400 mb-0.5">
                            <Globe className="w-2.5 h-2.5 text-indigo-400" />
                            Website
                          </label>
                          <input
                            type="text"
                            value={c.website}
                            onChange={(e) =>
                              updateCandidate(c.key, {
                                website: e.target.value,
                                selected: true,
                              })
                            }
                            placeholder="https://company.com"
                            className="w-full rounded bg-slate-900 border border-slate-700 focus:border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="flex items-center gap-1 text-[10px] text-slate-400 mb-0.5">
                            <MapPin className="w-2.5 h-2.5 text-amber-400" />
                            Address
                          </label>
                          <input
                            type="text"
                            value={c.address}
                            onChange={(e) =>
                              updateCandidate(c.key, {
                                address: e.target.value,
                                selected: true,
                              })
                            }
                            placeholder="Office address"
                            className="w-full rounded bg-slate-900 border border-slate-700 focus:border-indigo-500 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Right: Original Email Signature / Context Preview */}
                      <div className="flex flex-col min-h-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between gap-2">
                          <span>Email Signature / Context Preview</span>
                          <div className="flex items-center gap-1.5">
                            {c.hasAutoExtractedSig && (
                              <span className="text-emerald-400 normal-case font-medium">
                                Auto-parsed
                              </span>
                            )}
                            {c.sourceMessageId && (
                              <button
                                type="button"
                                onClick={() => {
                                  const msgId = c.sourceMessageId;
                                  if (!msgId) return;
                                  adapter
                                    .openViewerWindow(msgId, c.name || c.email)
                                    .catch((err) =>
                                      showToast(
                                        `Failed to open viewer: ${err instanceof Error ? err.message : String(err)}`
                                      )
                                    );
                                }}
                                title="Open source email in Standalone Email Viewer"
                                className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-indigo-600/35 border border-slate-700 hover:border-indigo-500/60 px-2 py-0.5 text-[10px] font-semibold normal-case text-indigo-300 hover:text-white transition cursor-pointer"
                              >
                                <ExternalLink className="w-2.5 h-2.5" />
                                <span>Open Viewer</span>
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="flex-1 min-h-28 max-h-48 overflow-y-auto rounded-md bg-slate-900 border border-slate-800 p-2.5 text-[11px] font-mono text-slate-300 whitespace-pre-wrap wrap-break-word select-text leading-relaxed">
                          {c.signatureSnippet
                            ? c.signatureSnippet
                            : "(No signature or body text found for this email.)"}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-900 flex items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-400">
            {selectedVisible.length > 0
              ? `Ready to register ${selectedVisible.length} contact(s) into People & Contacts.`
              : "Check one or more contacts to register."}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || loading || selectedVisible.length === 0}
              onClick={() => void handleConfirmRegister()}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-4 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? "Registering..."
                  : `Register to Contacts (${selectedVisible.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
