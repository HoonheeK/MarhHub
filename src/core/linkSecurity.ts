export type LinkRiskLevel = "safe" | "warning" | "danger";

export interface LinkSecurityFinding {
  id:
    | "dangerous-scheme"
    | "link-mismatch"
    | "credential-userinfo"
    | "punycode-idn"
    | "ip-address"
    | "shortened-url"
    | "insecure-http"
    | "non-standard-port"
    | "redirect-domain-change"
    | "redirect-error";
  severity: LinkRiskLevel;
  title: string;
  detail: string;
}

export interface UrlRedirectResolution {
  originalUrl: string;
  finalUrl: string;
  hops: string[];
  redirectCount: number;
  statusCode?: number | null;
  error?: string | null;
}

export interface LinkSecurityAnalysis {
  rawUrl: string;
  displayText: string | null;
  parsedUrl: URL | null;
  protocol: string;
  hostname: string;
  registrableDomain: string;
  isShortened: boolean;
  isBlocked: boolean;
  riskLevel: LinkRiskLevel;
  findings: LinkSecurityFinding[];
  effectiveUrl: string;
  effectiveHostname: string;
  effectiveRegistrableDomain: string;
}

const TRUSTED_DOMAINS_STORAGE_KEY = "marhhub_trusted_link_domains_v1";

/** Common URL shortener hostnames */
const SHORTENER_DOMAINS = new Set([
  "bit.ly",
  "bitly.com",
  "tinyurl.com",
  "t.co",
  "goo.gl",
  "ow.ly",
  "is.gd",
  "v.gd",
  "buff.ly",
  "rebrand.ly",
  "cutt.ly",
  "shorturl.at",
  "tiny.cc",
  "rb.gy",
  "s.id",
  "bl.ink",
  "lnkd.in",
  "db.tt",
  "qr.ae",
  "adf.ly",
  "bc.vc",
  "po.st",
  "soo.gd",
  "clk.im",
  "han.gl",
  "me2.do",
  "vo.la",
  "url.kr",
  "buly.kr",
  "litt.ly",
  "naver.me",
  "kko.to",
  "kko.kakao.com",
  "youtu.be",
  "amzn.to",
  "aka.ms",
  "g.co",
  "forms.gle",
  "goo.su",
  "short.io",
  "t.ly",
  "x.co",
]);

/** Common multi-part public suffixes for pragmatic eTLD+1 extraction */
const MULTI_PART_TLDS = new Set([
  "co.kr",
  "or.kr",
  "go.kr",
  "ac.kr",
  "ne.kr",
  "re.kr",
  "pe.kr",
  "co.jp",
  "or.jp",
  "ne.jp",
  "ac.jp",
  "go.jp",
  "co.uk",
  "org.uk",
  "gov.uk",
  "ac.uk",
  "com.au",
  "net.au",
  "org.au",
  "com.cn",
  "net.cn",
  "org.cn",
  "com.tw",
  "com.hk",
  "com.sg",
  "com.br",
  "com.mx",
]);

export function extractRegistrableDomain(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host || isIpAddressHost(host)) return host;
  const parts = host.split(".").filter(Boolean);
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join(".");
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return lastTwo;
}

export function isIpAddressHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "");
  // IPv4
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) return true;
  // IPv6
  if (host.includes(":") && /^[0-9a-f:]+$/i.test(host)) return true;
  // Decimal/hex single-integer IP trick (e.g. http://2130706433)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return true;
  return false;
}

export function isShortenedDomain(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^www\./, "");
  return SHORTENER_DOMAINS.has(lower);
}

/**
 * Extracts a claimed hostname if the anchor's visible display text looks like a URL or domain.
 * Returns null for ordinary prose labels like "View Invoice" or "Click here".
 */
export function extractUrlHostFromDisplayText(displayText?: string | null): string | null {
  if (!displayText) return null;
  const trimmed = displayText.trim();
  if (!trimmed || trimmed.length > 300) return null;

  // Explicit http(s):// URL in visible text
  const explicitMatch = trimmed.match(/https?:\/\/[^\s<>"')\]}]+/i);
  if (explicitMatch) {
    try {
      return new URL(explicitMatch[0]).hostname.toLowerCase();
    } catch {
      return null;
    }
  }

  // Bare domain-looking visible text (e.g. "www.bank.com/login" or "login.naver.com")
  // Must not contain spaces and must look like a hostname with a valid-ish TLD.
  if (!/\s/.test(trimmed)) {
    const cleaned = trimmed.replace(/^[(\["']+|[)\]"'.,;:!?]+$/g, "");
    const domainMatch = cleaned.match(
      /^((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})(?:[:/?#].*)?$/i
    );
    if (domainMatch && !cleaned.includes("@")) {
      return domainMatch[1].toLowerCase();
    }
  }

  return null;
}

function hasPunycodeOrNonAsciiHost(hostname: string, rawUrl: string): boolean {
  if (hostname.toLowerCase().split(".").some((label) => label.startsWith("xn--"))) {
    return true;
  }
  // Check if raw URL host part contained non-ASCII characters (homograph risk)
  const hostMatch = rawUrl.match(/^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i);
  if (hostMatch && /[^\x00-\x7F]/.test(hostMatch[1])) {
    return true;
  }
  return false;
}

function hasCredentialUserInfo(parsed: URL, rawUrl: string): boolean {
  if (parsed.username || parsed.password) return true;
  const authorityMatch = rawUrl.match(/^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i);
  return Boolean(authorityMatch && authorityMatch[1].includes("@"));
}

function maxRisk(a: LinkRiskLevel, b: LinkRiskLevel): LinkRiskLevel {
  const rank: Record<LinkRiskLevel, number> = { safe: 0, warning: 1, danger: 2 };
  return rank[a] >= rank[b] ? a : b;
}

export function analyzeLinkSecurity(
  rawUrl: string,
  displayText?: string | null,
  resolution?: UrlRedirectResolution | null
): LinkSecurityAnalysis {
  const trimmedUrl = rawUrl.trim();
  const findings: LinkSecurityFinding[] = [];
  let isBlocked = false;

  let parsed: URL | null = null;
  try {
    parsed = new URL(trimmedUrl);
  } catch {
    parsed = null;
  }

  const protocol = (parsed?.protocol || "").toLowerCase();
  const hostname = (parsed?.hostname || "").toLowerCase();
  const registrableDomain = extractRegistrableDomain(hostname);
  const isShortened = Boolean(hostname && isShortenedDomain(hostname));

  // 1. Dangerous / unsupported schemes
  const cleanedLower = trimmedUrl.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  if (
    cleanedLower.startsWith("javascript:") ||
    cleanedLower.startsWith("vbscript:") ||
    cleanedLower.startsWith("data:") ||
    cleanedLower.startsWith("file:")
  ) {
    isBlocked = true;
    findings.push({
      id: "dangerous-scheme",
      severity: "danger",
      title: "Dangerous Protocol Blocked",
      detail: `The scheme (${protocol || "unknown"}) is blocked for security reasons and cannot be opened externally.`,
    });
  }

  // Evaluate effective destination (resolved final URL if available, else original URL)
  let effectiveUrl = trimmedUrl;
  let effectiveParsed = parsed;
  if (resolution?.finalUrl) {
    try {
      effectiveParsed = new URL(resolution.finalUrl);
      effectiveUrl = resolution.finalUrl;
    } catch {
      // keep original parsed
    }
  }

  const effectiveProtocol = (effectiveParsed?.protocol || protocol).toLowerCase();
  const effectiveHostname = (effectiveParsed?.hostname || hostname).toLowerCase();
  const effectiveRegistrableDomain = extractRegistrableDomain(effectiveHostname);

  // 2. Link Mismatch (display text URL vs actual href / final destination)
  const displayedHost = extractUrlHostFromDisplayText(displayText);
  if (displayedHost && effectiveHostname) {
    const displayedReg = extractRegistrableDomain(displayedHost);
    if (displayedReg !== effectiveRegistrableDomain && displayedHost !== effectiveHostname) {
      findings.push({
        id: "link-mismatch",
        severity: "danger",
        title: "Link Destination Mismatch (Possible Phishing)",
        detail: `The displayed domain (${displayedHost}) does not match the actual destination domain (${effectiveHostname}).`,
      });
    }
  }

  // 3. @ Userinfo spoofing (e.g. https://bank.com@evil.com)
  if (
    (parsed && hasCredentialUserInfo(parsed, trimmedUrl)) ||
    (effectiveParsed && hasCredentialUserInfo(effectiveParsed, effectiveUrl))
  ) {
    findings.push({
      id: "credential-userinfo",
      severity: "danger",
      title: "Suspicious '@' Domain Spoofing",
      detail:
        "This URL contains userinfo (@), a common phishing technique used to disguise the real destination host.",
    });
  }

  // 4. Punycode / IDN homograph risk
  if (
    (hostname && hasPunycodeOrNonAsciiHost(hostname, trimmedUrl)) ||
    (effectiveHostname && hasPunycodeOrNonAsciiHost(effectiveHostname, effectiveUrl))
  ) {
    findings.push({
      id: "punycode-idn",
      severity: "danger",
      title: "Punycode / IDN Homograph Warning",
      detail: `The domain (${effectiveHostname || hostname}) uses Punycode (xn--) or non-ASCII characters, which may imitate a legitimate brand domain.`,
    });
  }

  // 5. Direct IP address host
  if (
    (hostname && isIpAddressHost(hostname)) ||
    (effectiveHostname && isIpAddressHost(effectiveHostname))
  ) {
    findings.push({
      id: "ip-address",
      severity: "warning",
      title: "Direct IP Address Link",
      detail: `This link points directly to an IP address (${effectiveHostname || hostname}) instead of a registered domain name.`,
    });
  }

  // 6. Shortened URL
  if (isShortened) {
    findings.push({
      id: "shortened-url",
      severity: "warning",
      title: "Shortened URL Detected",
      detail: resolution?.finalUrl && resolution.finalUrl !== trimmedUrl
        ? `Shortened link (${hostname}) resolves to ${effectiveHostname}. Verify the final domain before opening.`
        : `Shortened link (${hostname}) can obscure the real destination. Check the resolved destination below.`,
    });
  }

  // 7. Redirect changed domain significantly (for non-shortener links)
  if (
    !isShortened &&
    resolution &&
    resolution.redirectCount > 0 &&
    hostname &&
    effectiveHostname &&
    registrableDomain !== effectiveRegistrableDomain
  ) {
    findings.push({
      id: "redirect-domain-change",
      severity: "warning",
      title: "Domain Changed During Redirect",
      detail: `Redirects ${resolution.redirectCount} time(s) from ${hostname} to a different domain (${effectiveHostname}).`,
    });
  }

  // 8. Insecure HTTP
  if (effectiveProtocol === "http:") {
    findings.push({
      id: "insecure-http",
      severity: "warning",
      title: "Unencrypted HTTP Connection",
      detail: "This site uses plain HTTP instead of HTTPS. Avoid entering passwords or sensitive information.",
    });
  }

  // 9. Non-standard port
  if (
    effectiveParsed?.port &&
    effectiveParsed.port !== "80" &&
    effectiveParsed.port !== "443"
  ) {
    findings.push({
      id: "non-standard-port",
      severity: "warning",
      title: `Non-Standard Port (:${effectiveParsed.port})`,
      detail: "This link connects to a non-standard port rather than the usual web ports (80/443).",
    });
  }

  // 10. Redirect resolution error notice
  if (resolution?.error) {
    findings.push({
      id: "redirect-error",
      severity: "warning",
      title: "Could Not Verify Final Destination",
      detail: resolution.error,
    });
  }

  let riskLevel: LinkRiskLevel = "safe";
  for (const f of findings) {
    riskLevel = maxRisk(riskLevel, f.severity);
  }

  return {
    rawUrl: trimmedUrl,
    displayText: displayText?.trim() || null,
    parsedUrl: parsed,
    protocol,
    hostname,
    registrableDomain,
    isShortened,
    isBlocked,
    riskLevel,
    findings,
    effectiveUrl,
    effectiveHostname,
    effectiveRegistrableDomain,
  };
}

export function loadTrustedLinkDomains(): string[] {
  try {
    const raw = localStorage.getItem(TRUSTED_DOMAINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .map((d) => d.trim().toLowerCase());
  } catch {
    return [];
  }
}

export function addTrustedLinkDomain(domain: string): string[] {
  const normalized = extractRegistrableDomain(domain.trim().toLowerCase());
  if (!normalized || isIpAddressHost(normalized) || isShortenedDomain(normalized)) {
    return loadTrustedLinkDomains();
  }
  const existing = new Set(loadTrustedLinkDomains());
  existing.add(normalized);
  const next = Array.from(existing).sort();
  try {
    localStorage.setItem(TRUSTED_DOMAINS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function removeTrustedLinkDomain(domain: string): string[] {
  const target = domain.trim().toLowerCase();
  const next = loadTrustedLinkDomains().filter((d) => d !== target);
  try {
    localStorage.setItem(TRUSTED_DOMAINS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function isTrustedLinkDomain(hostname: string): boolean {
  if (!hostname) return false;
  const reg = extractRegistrableDomain(hostname);
  const trusted = loadTrustedLinkDomains();
  return trusted.includes(reg) || trusted.includes(hostname.toLowerCase());
}

/**
 * Returns true if the link can bypass the intercept modal:
 * ONLY when there are zero warnings/dangers, not shortened, HTTPS, and the domain is explicitly trusted by the user.
 */
export function shouldBypassLinkIntercept(analysis: LinkSecurityAnalysis): boolean {
  if (analysis.isBlocked) return false;
  if (analysis.riskLevel !== "safe") return false;
  if (analysis.isShortened) return false;
  if (analysis.protocol !== "https:") return false;
  return isTrustedLinkDomain(analysis.hostname);
}
