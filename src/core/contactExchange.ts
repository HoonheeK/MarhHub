import type { ContactRecord } from "./models";

export type ContactExportColumnKey =
  | "name"
  | "email"
  | "company"
  | "department"
  | "jobTitle"
  | "phone"
  | "mobile"
  | "address"
  | "website"
  | "groupName"
  | "domain"
  | "tags"
  | "isFavorite"
  | "notes"
  | "emailCount"
  | "lastContactedAt";

export interface ContactExportColumnDef {
  key: ContactExportColumnKey;
  label: string;
  defaultSelected: boolean;
}

export const CONTACT_EXPORT_COLUMNS: ContactExportColumnDef[] = [
  { key: "name", label: "Name", defaultSelected: true },
  { key: "email", label: "Email", defaultSelected: true },
  { key: "company", label: "Company", defaultSelected: true },
  { key: "department", label: "Department", defaultSelected: true },
  { key: "jobTitle", label: "Job Title", defaultSelected: true },
  { key: "phone", label: "Phone (Tel)", defaultSelected: true },
  { key: "mobile", label: "Mobile", defaultSelected: true },
  { key: "address", label: "Address", defaultSelected: true },
  { key: "website", label: "Website", defaultSelected: false },
  { key: "groupName", label: "Folder / Group", defaultSelected: true },
  { key: "domain", label: "Domain", defaultSelected: false },
  { key: "tags", label: "Tags", defaultSelected: false },
  { key: "isFavorite", label: "Favorite", defaultSelected: false },
  { key: "notes", label: "Notes", defaultSelected: true },
  { key: "emailCount", label: "Email Count", defaultSelected: false },
  { key: "lastContactedAt", label: "Last Contacted", defaultSelected: false },
];

export const DEFAULT_EXPORT_COLUMN_KEYS: ContactExportColumnKey[] =
  CONTACT_EXPORT_COLUMNS.filter((c) => c.defaultSelected).map((c) => c.key);

function extractDomain(email: string): string {
  const parts = email.trim().split("@");
  return parts.length === 2 ? parts[1].trim().toLowerCase() : "";
}

export function buildContactTableData(
  contacts: ContactRecord[],
  selectedKeys: ContactExportColumnKey[],
  folderPathMap?: Map<string, string>
): { headers: string[]; rows: string[][] } {
  const colMap = new Map(CONTACT_EXPORT_COLUMNS.map((c) => [c.key, c]));
  const activeCols = selectedKeys
    .map((k) => colMap.get(k))
    .filter((c): c is ContactExportColumnDef => Boolean(c));

  const headers = activeCols.map((c) => c.label);
  const rows = contacts.map((c) =>
    activeCols.map((col) => {
      switch (col.key) {
        case "name":
          return c.name || "";
        case "email":
          return c.email || "";
        case "company":
          return c.company || "";
        case "department":
          return c.department || "";
        case "jobTitle":
          return c.jobTitle || "";
        case "phone":
          return c.phone || "";
        case "mobile":
          return c.mobile || "";
        case "address":
          return c.address || "";
        case "website":
          return c.website || "";
        case "groupName":
          return (
            (c.groupName && folderPathMap?.get(c.groupName)) ||
            c.groupName ||
            ""
          );
        case "domain":
          return c.domain || extractDomain(c.email);
        case "tags":
          return (c.tags || []).join(", ");
        case "isFavorite":
          return c.isFavorite ? "Yes" : "No";
        case "notes":
          return c.notes || "";
        case "emailCount":
          return String(c.emailCount ?? 0);
        case "lastContactedAt":
          return c.lastContactedAt ? c.lastContactedAt.slice(0, 10) : "";
        default:
          return "";
      }
    })
  );

  return { headers, rows };
}

export function serializeContactsToCsv(
  headers: string[],
  rows: string[][]
): string {
  const escapeCell = (val: string) => {
    const s = String(val ?? "");
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [headers, ...rows].map((row) => row.map(escapeCell).join(","));
  // UTF-8 BOM so Microsoft Excel on Windows opens Korean/Japanese cleanly
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

// ============================================================================
// vCard 3.0 / 4.0 Serializer & Parser
// ============================================================================

function vcfEscape(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n/g, "\\n")
    .replace(/\r/g, "\\n")
    .replace(/\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function vcfUnescape(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function vcfFoldLine(line: string): string {
  // RFC 2426: fold lines longer than 75 UTF-8 octets on character boundaries
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > limit && current.length > 0) {
      out.push(current);
      current = " " + ch;
      currentBytes = 1 + chBytes;
      limit = 75;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current) out.push(current);
  return out.join("\r\n");
}

const KOREAN_DOUBLE_SURNAMES = new Set([
  "남궁",
  "제갈",
  "선우",
  "사공",
  "황보",
  "독고",
  "서문",
  "동방",
  "어금",
  "망절",
]);

const ORG_NAME_HINT =
  /(\(주\)|㈜|주식회사|유한회사|株式会社|有限会社|센터|センター|\b(?:Inc|Corp|Ltd|LLC|Co)\b)/i;

function splitStructuredName(fullName: string): {
  family: string;
  given: string;
  nickname: string;
} {
  let base = fullName.trim();
  let nickname = "";

  // Extract parenthesized alias like "김철수 (Chulsoo Kim)"
  const parenMatch = base.match(/^(.+?)\s*[（(]([^()（）]+)[)）]\s*$/);
  if (parenMatch) {
    base = parenMatch[1].trim();
    nickname = parenMatch[2].trim();
  }

  // Don't split organization-like names
  if (ORG_NAME_HINT.test(base) || base.includes("@")) {
    return { family: base, given: "", nickname };
  }

  // Pure Korean 2~4 char name without spaces (e.g., "김철수", "남궁민수")
  if (/^[가-힣]{2,4}$/.test(base)) {
    const first2 = base.slice(0, 2);
    if (base.length >= 3 && KOREAN_DOUBLE_SURNAMES.has(first2)) {
      return { family: first2, given: base.slice(2), nickname };
    }
    return { family: base.slice(0, 1), given: base.slice(1), nickname };
  }

  const parts = base.split(/[\s　]+/).filter(Boolean);
  if (parts.length >= 2) {
    // CJK names with space: "김 철수" / "山田 太郎" -> Family First
    if (/^[가-힣一-龥ぁ-んァ-ヶ]/.test(parts[0])) {
      return { family: parts[0], given: parts.slice(1).join(" "), nickname };
    }
    // Western names: "John Doe" -> Family = Last, Given = First
    return {
      family: parts[parts.length - 1],
      given: parts.slice(0, -1).join(" "),
      nickname,
    };
  }

  return { family: base, given: "", nickname };
}

export function buildVcfFileName(contact: ContactRecord): string {
  const cleanName = (contact.name || "").trim();
  const cleanCompany = (contact.company || "").trim();
  const baseSource =
    cleanName && !cleanName.includes("@")
      ? cleanName
      : cleanCompany || cleanName || contact.email || "contact";
  const safe = baseSource
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64);
  return `${safe || "contact"}.vcf`;
}

function encodeQuotedPrintableUtf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let out = "";
  for (const b of bytes) {
    if (
      (b >= 33 && b <= 60) ||
      (b >= 62 && b <= 126) ||
      b === 32
    ) {
      out += String.fromCharCode(b);
    } else {
      out += "=" + b.toString(16).toUpperCase().padStart(2, "0");
    }
  }
  return out;
}

function formatVcfRev(isoDate?: string): string {
  const d = isoDate ? new Date(isoDate) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

export type VcfVersion = "3.0" | "2.1";

export function serializeContactToVcf(
  contact: ContactRecord,
  folderPathMap?: Map<string, string>,
  version: VcfVersion = "3.0"
): string {
  const fullName = (contact.name || contact.email || "Unnamed").trim();
  const { family, given, nickname } = splitStructuredName(fullName);
  const groupLabel =
    (contact.groupName && folderPathMap?.get(contact.groupName)) ||
    contact.groupName ||
    "";
  const categories = Array.from(
    new Set((contact.tags || []).map((t) => t.trim()).filter(Boolean))
  );
  const rev = formatVcfRev(contact.updatedAt);

  if (version === "2.1") {
    // Classic Windows Outlook compatible vCard 2.1 (UTF-8 + QUOTED-PRINTABLE)
    const qp = (v: string) => encodeQuotedPrintableUtf8(v);
    const lines: string[] = ["BEGIN:VCARD", "VERSION:2.1"];
    lines.push(
      `N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${qp(family)};${qp(given)};;;`
    );
    lines.push(`FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${qp(fullName)}`);
    if (contact.company.trim() || contact.department.trim()) {
      const org = contact.department.trim()
        ? `${qp(contact.company.trim())};${qp(contact.department.trim())}`
        : qp(contact.company.trim());
      lines.push(`ORG;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${org}`);
    }
    if (contact.jobTitle.trim()) {
      lines.push(
        `TITLE;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${qp(contact.jobTitle.trim())}`
      );
    }
    if (contact.phone.trim()) {
      lines.push(`TEL;WORK;VOICE:${contact.phone.trim()}`);
    }
    if (contact.mobile.trim()) {
      lines.push(`TEL;CELL;VOICE:${contact.mobile.trim()}`);
    }
    if (contact.email.trim()) {
      lines.push(`EMAIL;PREF;INTERNET:${contact.email.trim()}`);
    }
    if (contact.address.trim()) {
      lines.push(
        `ADR;WORK;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:;;${qp(contact.address.trim())};;;;`
      );
    }
    if (contact.website.trim()) {
      lines.push(`URL:${contact.website.trim()}`);
    }
    if (categories.length > 0) {
      lines.push(
        `CATEGORIES;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${qp(categories.join(","))}`
      );
    }
    if (groupLabel.trim()) {
      lines.push(
        `X-MARHHUB-GROUP;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${qp(groupLabel.trim())}`
      );
    }
    if (contact.notes.trim()) {
      lines.push(
        `NOTE;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${qp(contact.notes.trim())}`
      );
    }
    if (rev) {
      lines.push(`REV:${rev}`);
    }
    lines.push("END:VCARD");
    return lines.join("\r\n") + "\r\n";
  }

  // Strict RFC 2426 vCard 3.0 (UTF-8 without BOM, NO illegal CHARSET=UTF-8 params,
  // separate TYPE params, UTF-8 byte-safe line folding, compact REV timestamp)
  const lines: string[] = ["BEGIN:VCARD", "VERSION:3.0"];

  lines.push(vcfFoldLine(`N:${vcfEscape(family)};${vcfEscape(given)};;;`));
  lines.push(vcfFoldLine(`FN:${vcfEscape(fullName)}`));
  if (nickname) {
    lines.push(vcfFoldLine(`NICKNAME:${vcfEscape(nickname)}`));
  }

  if (contact.company.trim() || contact.department.trim()) {
    const orgParts = [vcfEscape(contact.company.trim())];
    if (contact.department.trim()) {
      orgParts.push(vcfEscape(contact.department.trim()));
    }
    lines.push(vcfFoldLine(`ORG:${orgParts.join(";")}`));
  }
  if (contact.jobTitle.trim()) {
    lines.push(vcfFoldLine(`TITLE:${vcfEscape(contact.jobTitle.trim())}`));
  }
  if (contact.phone.trim()) {
    lines.push(`TEL;TYPE=WORK;TYPE=VOICE:${contact.phone.trim()}`);
  }
  if (contact.mobile.trim()) {
    lines.push(`TEL;TYPE=CELL;TYPE=VOICE:${contact.mobile.trim()}`);
  }
  if (contact.email.trim()) {
    lines.push(`EMAIL;TYPE=INTERNET:${contact.email.trim()}`);
  }
  if (contact.address.trim()) {
    lines.push(
      vcfFoldLine(`ADR;TYPE=WORK:;;${vcfEscape(contact.address.trim())};;;;`)
    );
  }
  if (contact.website.trim()) {
    lines.push(vcfFoldLine(`URL:${contact.website.trim()}`));
  }
  if (categories.length > 0) {
    lines.push(
      vcfFoldLine(`CATEGORIES:${categories.map(vcfEscape).join(",")}`)
    );
  }
  if (groupLabel.trim()) {
    lines.push(
      vcfFoldLine(`X-MARHHUB-GROUP:${vcfEscape(groupLabel.trim())}`)
    );
  }
  if (contact.notes.trim()) {
    lines.push(vcfFoldLine(`NOTE:${vcfEscape(contact.notes.trim())}`));
  }
  if (rev) {
    lines.push(`REV:${rev}`);
  }

  lines.push("END:VCARD");
  return lines.join("\r\n") + "\r\n";
}

function decodeQuotedPrintable(input: string, charset = "utf-8"): string {
  const joined = input.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < joined.length; i++) {
    if (
      joined[i] === "=" &&
      i + 2 < joined.length &&
      /^[0-9A-Fa-f]{2}$/.test(joined.slice(i + 1, i + 3))
    ) {
      bytes.push(parseInt(joined.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(joined.charCodeAt(i) & 0xff);
    }
  }
  try {
    return new TextDecoder(charset.toLowerCase()).decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  }
}

export function parseVcfText(rawText: string): ContactRecord[] {
  if (!rawText || !rawText.trim()) return [];
  // Normalize CRLF and unfold folded lines (RFC 2425 / 6350)
  const normalized = rawText
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  const rawLines = normalized.split("\n");
  const unfolded: string[] = [];
  for (const line of rawLines) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else if (
      unfolded.length > 0 &&
      /QUOTED-PRINTABLE/i.test(unfolded[unfolded.length - 1]) &&
      unfolded[unfolded.length - 1].endsWith("=")
    ) {
      unfolded[unfolded.length - 1] =
        unfolded[unfolded.length - 1].slice(0, -1) + line;
    } else {
      unfolded.push(line);
    }
  }

  const results: ContactRecord[] = [];
  let current: ContactRecord | null = null;
  let fallbackName = "";
  const nowIso = new Date().toISOString();

  const createBlank = (): ContactRecord => ({
    id: "",
    name: "",
    email: "",
    domain: "",
    company: "",
    department: "",
    jobTitle: "",
    phone: "",
    mobile: "",
    address: "",
    website: "",
    groupName: "",
    tags: [],
    notes: "",
    isFavorite: false,
    sourceMessageId: null,
    emailCount: 0,
    lastContactedAt: null,
    photoDataUrl: "",
    cardImageDataUrl: "",
    updatedAt: nowIso,
  });

  for (const line of unfolded) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^BEGIN:VCARD$/i.test(trimmed)) {
      current = createBlank();
      fallbackName = "";
      continue;
    }
    if (/^END:VCARD$/i.test(trimmed)) {
      if (current) {
        if (!current.name) current.name = fallbackName;
        if (current.email && !current.domain) {
          current.domain = extractDomain(current.email);
        }
        if (current.email.trim()) {
          if (!current.name.trim()) {
            current.name = current.email.split("@")[0] || current.email;
          }
          results.push(current);
        }
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx < 0) continue;
    const headerPart = line.slice(0, colonIdx);
    const rawValue = line.slice(colonIdx + 1);

    const paramParts = headerPart.split(";");
    // Strip optional item group prefix like "item1.EMAIL"
    const propName = (paramParts[0] || "")
      .replace(/^[^.]+\./, "")
      .trim()
      .toUpperCase();
    const paramsUpper = paramParts.slice(1).join(";").toUpperCase();

    const charsetMatch = paramsUpper.match(/CHARSET=([^;]+)/);
    const charset = charsetMatch ? charsetMatch[1].trim() : "utf-8";
    const isQP = /ENCODING=QUOTED-PRINTABLE|QUOTED-PRINTABLE/.test(paramsUpper);

    const decodedValue = isQP
      ? decodeQuotedPrintable(rawValue, charset)
      : rawValue;

    switch (propName) {
      case "FN": {
        const v = vcfUnescape(decodedValue).trim();
        if (v) current.name = v;
        break;
      }
      case "N": {
        const parts = decodedValue
          .split(";")
          .map((p) => vcfUnescape(p).trim())
          .filter(Boolean);
        if (parts.length > 0 && !fallbackName) {
          fallbackName = parts.join(" ");
        }
        break;
      }
      case "EMAIL": {
        const v = decodedValue.trim();
        if (v.includes("@") && !current.email) {
          current.email = v;
          current.domain = extractDomain(v);
        }
        break;
      }
      case "ORG": {
        const parts = decodedValue.split(";").map((p) => vcfUnescape(p).trim());
        if (parts[0] && !current.company) current.company = parts[0];
        if (parts[1] && !current.department) current.department = parts[1];
        break;
      }
      case "TITLE": {
        const v = vcfUnescape(decodedValue).trim();
        if (v && !current.jobTitle) current.jobTitle = v;
        break;
      }
      case "TEL": {
        const v = vcfUnescape(decodedValue).trim();
        if (!v) break;
        const isCell = /CELL|MOBILE|IPHONE/.test(paramsUpper);
        const isFax = /FAX/.test(paramsUpper);
        if (isFax) break;
        if (isCell) {
          if (!current.mobile) current.mobile = v;
        } else if (!current.phone) {
          current.phone = v;
        } else if (!current.mobile) {
          current.mobile = v;
        }
        break;
      }
      case "ADR": {
        const parts = decodedValue
          .split(";")
          .map((p) => vcfUnescape(p).trim())
          .filter(Boolean);
        const joined = parts.join(" ").trim();
        if (joined && !current.address) current.address = joined;
        break;
      }
      case "URL": {
        const v = vcfUnescape(decodedValue).trim();
        if (v && !current.website) current.website = v;
        break;
      }
      case "CATEGORIES": {
        const tags = decodedValue
          .split(",")
          .map((t) => vcfUnescape(t).trim())
          .filter(Boolean);
        if (tags.length > 0) {
          current.tags = Array.from(new Set([...current.tags, ...tags]));
        }
        break;
      }
      case "X-MARHHUB-GROUP": {
        const v = vcfUnescape(decodedValue).trim();
        if (v && !current.groupName) current.groupName = v;
        break;
      }
      case "NOTE": {
        const v = vcfUnescape(decodedValue).trim();
        if (v) {
          current.notes = current.notes ? `${current.notes}\n${v}` : v;
        }
        break;
      }
      case "PHOTO": {
        const v = rawValue.trim();
        if (!v || current.photoDataUrl) break;
        if (v.startsWith("data:image/")) {
          current.photoDataUrl = v;
        } else if (/ENCODING=B|BASE64/.test(paramsUpper)) {
          const mime = /PNG/.test(paramsUpper) ? "image/png" : "image/jpeg";
          current.photoDataUrl = `data:${mime};base64,${v.replace(/\s+/g, "")}`;
        }
        break;
      }
      default:
        break;
    }
  }

  return results;
}
