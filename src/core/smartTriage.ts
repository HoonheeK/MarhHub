import type { UnifiedMessage } from "./models";

export type SmartTriageBucket = "reply" | "updates" | "promo" | "spam";
export type SmartTriageFilter = "all" | SmartTriageBucket;

export interface SmartTriageResult {
  bucket: SmartTriageBucket;
  reason: string;
  isLearned: boolean;
  confidence?: number;
}

export interface SmartTriageOverrides {
  senderOverrides: Record<string, SmartTriageBucket>;
  domainOverrides: Record<string, SmartTriageBucket>;
}

export interface SmartTriageModel {
  version: 1;
  totalTrained: number;
  classDocCounts: Record<SmartTriageBucket, number>;
  classTokenTotals: Record<SmartTriageBucket, number>;
  tokenCounts: Record<string, Record<SmartTriageBucket, number>>;
  updatedAt: string;
}

export interface SmartTriageReviewedRecord {
  bucket: SmartTriageBucket;
  prevBucket?: SmartTriageBucket;
  changed: boolean;
  source: "ai" | "human";
  updatedAt: string;
}

export type SmartTriageReviewedMap = Record<string, SmartTriageReviewedRecord>;

export type SmartTriageCustomKeywords = Record<SmartTriageBucket, string[]>;

export interface SmartTriageExportBundle {
  version: 1;
  exportedAt: string;
  overrides: SmartTriageOverrides;
  model: SmartTriageModel;
  reviewed?: SmartTriageReviewedMap;
  customKeywords?: SmartTriageCustomKeywords;
}

const OVERRIDES_STORAGE_KEY = "marhhub_smart_triage_overrides_v1";
const MODEL_STORAGE_KEY = "marhhub_smart_triage_model_v1";
const REVIEWED_STORAGE_KEY = "marhhub_smart_triage_reviewed_v1";
const CUSTOM_KEYWORDS_STORAGE_KEY = "marhhub_smart_triage_custom_keywords_v1";
const BUCKETS: SmartTriageBucket[] = ["reply", "updates", "promo", "spam"];
const MAX_VOCAB_SIZE = 5000;
const MAX_REVIEWED_ENTRIES = 10000;

export function createEmptySmartTriageModel(): SmartTriageModel {
  return {
    version: 1,
    totalTrained: 0,
    classDocCounts: { reply: 0, updates: 0, promo: 0, spam: 0 },
    classTokenTotals: { reply: 0, updates: 0, promo: 0, spam: 0 },
    tokenCounts: {},
    updatedAt: new Date().toISOString(),
  };
}

export function loadSmartTriageOverrides(): SmartTriageOverrides {
  try {
    const raw = localStorage.getItem(OVERRIDES_STORAGE_KEY);
    if (!raw) return { senderOverrides: {}, domainOverrides: {} };
    const parsed = JSON.parse(raw) as Partial<SmartTriageOverrides>;
    return {
      senderOverrides:
        parsed.senderOverrides && typeof parsed.senderOverrides === "object"
          ? parsed.senderOverrides
          : {},
      domainOverrides:
        parsed.domainOverrides && typeof parsed.domainOverrides === "object"
          ? parsed.domainOverrides
          : {},
    };
  } catch {
    return { senderOverrides: {}, domainOverrides: {} };
  }
}

export function saveSmartTriageOverrides(overrides: SmartTriageOverrides): void {
  try {
    localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // ignore
  }
}

export function setSenderTriageOverride(
  senderAddress: string,
  bucket: SmartTriageBucket | null
): SmartTriageOverrides {
  const email = (senderAddress || "").trim().toLowerCase();
  const current = loadSmartTriageOverrides();
  if (!email) return current;
  const nextSenders = { ...current.senderOverrides };
  if (bucket === null) {
    delete nextSenders[email];
  } else {
    nextSenders[email] = bucket;
  }
  const next: SmartTriageOverrides = {
    ...current,
    senderOverrides: nextSenders,
  };
  saveSmartTriageOverrides(next);
  return next;
}

export function loadSmartTriageModel(): SmartTriageModel {
  try {
    const raw = localStorage.getItem(MODEL_STORAGE_KEY);
    if (!raw) return createEmptySmartTriageModel();
    const parsed = JSON.parse(raw) as Partial<SmartTriageModel>;
    if (!parsed || typeof parsed !== "object") return createEmptySmartTriageModel();
    return {
      version: 1,
      totalTrained: typeof parsed.totalTrained === "number" ? parsed.totalTrained : 0,
      classDocCounts: {
        reply: Number(parsed.classDocCounts?.reply || 0),
        updates: Number(parsed.classDocCounts?.updates || 0),
        promo: Number(parsed.classDocCounts?.promo || 0),
        spam: Number(parsed.classDocCounts?.spam || 0),
      },
      classTokenTotals: {
        reply: Number(parsed.classTokenTotals?.reply || 0),
        updates: Number(parsed.classTokenTotals?.updates || 0),
        promo: Number(parsed.classTokenTotals?.promo || 0),
        spam: Number(parsed.classTokenTotals?.spam || 0),
      },
      tokenCounts:
        parsed.tokenCounts && typeof parsed.tokenCounts === "object" ? parsed.tokenCounts : {},
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createEmptySmartTriageModel();
  }
}

export function saveSmartTriageModel(model: SmartTriageModel): void {
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, JSON.stringify(model));
  } catch {
    // ignore
  }
}

export function loadSmartTriageReviewed(): SmartTriageReviewedMap {
  try {
    const raw = localStorage.getItem(REVIEWED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as SmartTriageReviewedMap) : {};
  } catch {
    return {};
  }
}

export function saveSmartTriageReviewed(map: SmartTriageReviewedMap): void {
  try {
    const keys = Object.keys(map);
    let toSave = map;
    if (keys.length > MAX_REVIEWED_ENTRIES) {
      const sorted = keys
        .map((k) => [k, map[k]] as const)
        .sort((a, b) => (b[1].updatedAt || "").localeCompare(a[1].updatedAt || ""))
        .slice(0, MAX_REVIEWED_ENTRIES);
      toSave = Object.fromEntries(sorted);
    }
    localStorage.setItem(REVIEWED_STORAGE_KEY, JSON.stringify(toSave));
  } catch {
    // ignore
  }
}

export function recordSmartTriageReviews(
  entries: Array<{
    msgId: string;
    bucket: SmartTriageBucket;
    prevBucket?: SmartTriageBucket;
    source: "ai" | "human";
  }>,
  base?: SmartTriageReviewedMap
): SmartTriageReviewedMap {
  const next: SmartTriageReviewedMap = { ...(base ?? loadSmartTriageReviewed()) };
  const now = new Date().toISOString();
  for (const e of entries) {
    if (!e.msgId) continue;
    const prev = e.prevBucket ?? next[e.msgId]?.prevBucket;
    const changed = Boolean(prev && prev !== e.bucket);
    next[e.msgId] = {
      bucket: e.bucket,
      prevBucket: prev,
      changed,
      source: e.source,
      updatedAt: now,
    };
  }
  saveSmartTriageReviewed(next);
  return next;
}

export function clearSmartTriageReviewed(): SmartTriageReviewedMap {
  const empty: SmartTriageReviewedMap = {};
  saveSmartTriageReviewed(empty);
  return empty;
}

export function createEmptyCustomKeywords(): SmartTriageCustomKeywords {
  return { reply: [], updates: [], promo: [], spam: [] };
}

export function loadSmartTriageCustomKeywords(): SmartTriageCustomKeywords {
  try {
    const raw = localStorage.getItem(CUSTOM_KEYWORDS_STORAGE_KEY);
    if (!raw) return createEmptyCustomKeywords();
    const parsed = JSON.parse(raw) as Partial<SmartTriageCustomKeywords>;
    return {
      reply: Array.isArray(parsed.reply) ? parsed.reply.filter((s): s is string => typeof s === "string" && s.trim().length > 0) : [],
      updates: Array.isArray(parsed.updates) ? parsed.updates.filter((s): s is string => typeof s === "string" && s.trim().length > 0) : [],
      promo: Array.isArray(parsed.promo) ? parsed.promo.filter((s): s is string => typeof s === "string" && s.trim().length > 0) : [],
      spam: Array.isArray(parsed.spam) ? parsed.spam.filter((s): s is string => typeof s === "string" && s.trim().length > 0) : [],
    };
  } catch {
    return createEmptyCustomKeywords();
  }
}

export function saveSmartTriageCustomKeywords(kw: SmartTriageCustomKeywords): void {
  try {
    localStorage.setItem(CUSTOM_KEYWORDS_STORAGE_KEY, JSON.stringify(kw));
  } catch {
    // ignore
  }
}

export function addSmartTriageCustomKeywords(
  additions: Partial<Record<SmartTriageBucket, string[]>>,
  base?: SmartTriageCustomKeywords
): SmartTriageCustomKeywords {
  const cur = base ?? loadSmartTriageCustomKeywords();
  const next: SmartTriageCustomKeywords = {
    reply: [...cur.reply],
    updates: [...cur.updates],
    promo: [...cur.promo],
    spam: [...(cur.spam || [])],
  };
  for (const b of BUCKETS) {
    const list = additions[b];
    if (!list || list.length === 0) continue;
    const existingLower = new Set(next[b].map((s) => s.toLowerCase()));
    for (const raw of list) {
      const clean = raw.trim();
      if (!clean || existingLower.has(clean.toLowerCase())) continue;
      existingLower.add(clean.toLowerCase());
      next[b].push(clean);
    }
  }
  saveSmartTriageCustomKeywords(next);
  return next;
}

export function removeSmartTriageCustomKeyword(
  bucket: SmartTriageBucket,
  keyword: string,
  base?: SmartTriageCustomKeywords
): SmartTriageCustomKeywords {
  const cur = base ?? loadSmartTriageCustomKeywords();
  const target = keyword.trim().toLowerCase();
  const next: SmartTriageCustomKeywords = {
    ...cur,
    [bucket]: cur[bucket].filter((k) => k.trim().toLowerCase() !== target),
  };
  saveSmartTriageCustomKeywords(next);
  return next;
}

export function resetSmartTriageModel(alsoClearOverrides = false): {
  model: SmartTriageModel;
  overrides: SmartTriageOverrides;
  customKeywords: SmartTriageCustomKeywords;
} {
  const emptyModel = createEmptySmartTriageModel();
  saveSmartTriageModel(emptyModel);
  let overrides = loadSmartTriageOverrides();
  let customKeywords = loadSmartTriageCustomKeywords();
  if (alsoClearOverrides) {
    overrides = { senderOverrides: {}, domainOverrides: {} };
    saveSmartTriageOverrides(overrides);
    customKeywords = createEmptyCustomKeywords();
    saveSmartTriageCustomKeywords(customKeywords);
  }
  return { model: emptyModel, overrides, customKeywords };
}

export function exportSmartTriageBundle(): string {
  const bundle: SmartTriageExportBundle = {
    version: 1,
    exportedAt: new Date().toISOString(),
    overrides: loadSmartTriageOverrides(),
    model: loadSmartTriageModel(),
    reviewed: loadSmartTriageReviewed(),
    customKeywords: loadSmartTriageCustomKeywords(),
  };
  return JSON.stringify(bundle, null, 2);
}

export function importSmartTriageBundle(jsonText: string): {
  model: SmartTriageModel;
  overrides: SmartTriageOverrides;
  reviewed: SmartTriageReviewedMap;
  customKeywords: SmartTriageCustomKeywords;
} {
  const parsed = JSON.parse(jsonText) as Partial<SmartTriageExportBundle>;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid Smart Triage backup JSON.");
  }
  const overrides: SmartTriageOverrides = {
    senderOverrides:
      parsed.overrides?.senderOverrides && typeof parsed.overrides.senderOverrides === "object"
        ? parsed.overrides.senderOverrides
        : {},
    domainOverrides:
      parsed.overrides?.domainOverrides && typeof parsed.overrides.domainOverrides === "object"
        ? parsed.overrides.domainOverrides
        : {},
  };
  const m = parsed.model;
  const model: SmartTriageModel = {
    version: 1,
    totalTrained: typeof m?.totalTrained === "number" ? m.totalTrained : 0,
    classDocCounts: {
      reply: Number(m?.classDocCounts?.reply || 0),
      updates: Number(m?.classDocCounts?.updates || 0),
      promo: Number(m?.classDocCounts?.promo || 0),
      spam: Number(m?.classDocCounts?.spam || 0),
    },
    classTokenTotals: {
      reply: Number(m?.classTokenTotals?.reply || 0),
      updates: Number(m?.classTokenTotals?.updates || 0),
      promo: Number(m?.classTokenTotals?.promo || 0),
      spam: Number(m?.classTokenTotals?.spam || 0),
    },
    tokenCounts: m?.tokenCounts && typeof m.tokenCounts === "object" ? m.tokenCounts : {},
    updatedAt: new Date().toISOString(),
  };
  const reviewed: SmartTriageReviewedMap =
    parsed.reviewed && typeof parsed.reviewed === "object" ? parsed.reviewed : loadSmartTriageReviewed();
  const customKeywords: SmartTriageCustomKeywords = parsed.customKeywords
    ? {
        reply: Array.isArray(parsed.customKeywords.reply) ? parsed.customKeywords.reply : [],
        updates: Array.isArray(parsed.customKeywords.updates) ? parsed.customKeywords.updates : [],
        promo: Array.isArray(parsed.customKeywords.promo) ? parsed.customKeywords.promo : [],
        spam: Array.isArray(parsed.customKeywords.spam) ? parsed.customKeywords.spam : [],
      }
    : loadSmartTriageCustomKeywords();
  saveSmartTriageOverrides(overrides);
  saveSmartTriageModel(model);
  saveSmartTriageReviewed(reviewed);
  saveSmartTriageCustomKeywords(customKeywords);
  return { model, overrides, reviewed, customKeywords };
}

const PROMO_SUBJECT_PREFIX =
  /^\s*(\(광고\)|\[광고\]|광고\)|\[AD\]|\[PR\]|\(AD\)|【PR】|［PR］|【広告】|【宣伝】|\[広告\]|【广告】|\[广告\]|【廣告】|\[廣告\]|【推广】|\[推广\]|【促销】|\[Werbung\]|\[Anzeige\])/i;

// Bulk marketing / newsletter sender local-parts
const PROMO_SENDER_LOCAL =
  /^(newsletter|news|marketing|promo|promotions|deals|offers|digest|campaign|editorial|events|webinar|announce|announcements|store|shop|sales|e-?news|mailmag|magazine|hello|hi|team|community|welcome|onboarding|member|membership|rewards|loyalty|vip|partner|partners|growth|press|pr|blog|weekly|daily|monthly|discover|explore|insider|curator|recommend|recommendations|tips|academy|learn|launch|product|studio|brand|official|concierge|feedback|survey|invite|invitations|mail|email|e|info|contact|cs|help|support)/i;

// Marketing / bulk-sending subdomains (e.g. hello@mail.brand.com, news@e.shop.com, hi@em.service.io)
const MARKETING_SUBDOMAIN_REGEX =
  /^(mail|email|e|em|eml|news|newsletter|marketing|mkt|mktg|promo|promotions|campaign|notify|notifications|updates|update|info|comms|comm|msg|message|messages|send|sender|mg|bounce|bounces|crm|edm|mailer|dispatch|digest|go|link|click|track|trk|promo-mail|e-mail|emailing)\./i;

// Well-known bulk email / newsletter ESP domains
const BULK_ESP_DOMAIN_REGEX =
  /(substack\.com|beehiiv\.com|mailchimp\.com|sendgrid\.net|hubspot\.com|klaviyo\.com|brevo\.com|constantcontact\.com|convertkit\.com|medium\.com|linkedin\.com|facebookmail\.com|instagram\.com|pinterest\.com|tiktok\.com|quora\.com|redditmail\.com|meetup\.com|eventbrite\.com|stibee\.com)/i;

const PROMO_BODY_REGEX =
  /(unsubscribe|opt[\s-]?out|manage\s+(?:your\s+)?(?:email\s+)?preferences|view\s+(?:this\s+email\s+)?in\s+(?:your\s+)?browser|수신\s?거부|구독\s?취소|구독\s?해지|광고성\s*정보|이\s*메일은\s*정보통신망|配信停止|配信解除|購読解除|登録解除|配信設定|メルマガ|メールマガジン|退订|退訂|取消订阅|取消訂閱|不再接收|广告邮件|推廣郵件|abbestellen|abmelden|newsletter\s+abbestellen)/i;

const PROMO_KEYWORD_REGEX =
  /(할인|특가|쿠폰|프로모션|세일|무료\s*체험|이벤트|최대\s*\d+%|%\s*off\b|flash\s+sale|limited\s+time|black\s+friday|cyber\s+monday|special\s+offer|exclusive\s+deal|shop\s+now|register\s+now|webinar|free\s+trial|upgrade\s+now|don'?t\s+miss|last\s+chance|save\s+\$?\d+|new\s+arrivals|best\s+sellers|지금\s*확인|놓치지\s*마세요|한정\s*혜택|초대합니다|웨비나|세미나|뉴스레터|추천\s*상품|신상품|적립금|포인트\s*지급|割引|セール|クーポン|キャンペーン|期間限定|特別価格|無料体験|ウェビナー|セミナー|新着|おすすめ|ポイント|最大\s*\d+%|今すぐチェック|优惠|優惠|折扣|特价|特價|促销|促銷|限时|限時|免费试用|免費試用|优惠券|優惠券|立减|秒杀|满减|新品推荐|推荐商品|推薦商品|rabatt|gutschein|sonderangebot|kostenlos\s+testen)/i;

const PROMO_EMOJI_SUBJECT = /[🔥🎉✨🚀💰🎁⚡📢🛒💥🎊💎🏆🌟⭐]/u;

const AUTOMATED_SENDER_LOCAL =
  /^(no[-_.]?reply|donotreply|do[-_.]?not[-_.]?reply|mailer[-_.]?daemon|postmaster|bounce|notifications?|notify|alerts?|billing|receipts?|invoices?|security|account[-_.]?security|system|automated|bot|updates?|github|gitlab|jira|confluence|slack|notion|calendar[-_.]?notification|drive[-_.]?shares|accounts?|verify|verification|auth|admin|webmaster|post|service|notice)/i;

const UPDATE_SUBJECT_REGEX =
  /(verification\s+code|one[- ]time\s+(?:code|passcode)|security\s+alert|sign[- ]in|login\s+alert|password\s+reset|two[- ]factor|2fa|receipt\s+for|order\s+confirmation|shipping\s+confirmation|your\s+order|monthly\s+statement|billing\s+statement|release\s+notes|introducing\s+|what'?s\s+new|pull\s+request|merged|build\s+(?:failed|passed)|privacy\s+policy|terms\s+of\s+service|약관\s*변경|개인정보|인증\s*번호|인증\s*코드|로그인\s*알림|보안\s*알림|비밀번호|결제\s*완료|결제\s*내역|주문\s*확인|배송\s*안내|영수증|이용\s*내역|명세서|청구서|공지\s*사항|업데이트\s*안내|점검\s*안내|システム通知|認証コード|確認コード|ワンタイム|ログイン通知|セキュリティ通知|パスワード再設定|ご注文確認|発送のお知らせ|領収書|請求書|ご利用明細|利用規約|メンテナンス|お知らせ|アップデート|验证码|驗證碼|安全提醒|登录提醒|登入通知|密码重置|密碼重設|订单确认|訂單確認|发货通知|出貨通知|电子发票|電子發票|账单|帳單|收据|收據|服务条款|隐私政策|系统通知|维护通知|更新通知|bestätigungscode|sicherheitshinweis|passwort\s+zurücksetzen|bestellbestätigung|versandbestätigung|rechnung|quittung)/i;

const REPLY_THREAD_SUBJECT = /^\s*(re|fwd|fw|aw|wg|답장|회신|전달|返信|転送|回复|回覆|转发|轉發)\s*[:：]/i;

const REPLY_ACTION_REGEX =
  /(부탁드립니다|부탁해요|부탁\s*드리|회신\s*부탁|답변\s*부탁|확인\s*부탁|검토\s*부탁|알려\s*주|가능할까|가능하신|일정\s*확인|미팅|회의\s*일정|견적\s*요청|견적서|문의\s*드리|여쭤|질문\s*있|please\s+reply|please\s+let\s+me\s+know|let\s+me\s+know|could\s+you|would\s+you|can\s+you\s+please|please\s+confirm|please\s+review|please\s+advise|waiting\s+for\s+your|follow(?:ing)?\s+up|action\s+required|urgent|asap|deadline|by\s+(?:today|tomorrow|friday|eod)|ご確認|ご返信|ご連絡|お願いいたし|お願いします|いただけますか|でしょうか|お見積|打ち合わせ|日程調整|至急|締切|请回复|請回覆|请确认|請確認|麻烦您|麻煩您|能否|可以吗|可以嗎|报价|報價|会议安排|會議安排|日程确认|尽快|盡快|截止日期|请问|請問|拜托|拜託|bitte\s+antworten|bitte\s+bestätigen|könnten\s+sie|rückmeldung|dringend)/i;

const ENGLISH_STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "your", "you", "are", "have",
  "has", "was", "were", "will", "would", "can", "could", "not", "but", "all", "our",
  "out", "about", "into", "more", "just", "new", "now", "how", "what", "when", "where",
  "who", "why", "here", "there", "their", "them", "they", "been", "being", "than",
  "then", "also", "only", "over", "such", "very", "any", "each", "other", "some",
  "most", "its", "get", "got", "may", "might", "should", "http", "https", "www", "com",
]);

function extractDomain(email: string): string {
  const parts = (email || "").trim().split("@");
  return parts.length === 2 ? parts[1].trim().toLowerCase() : "";
}

function extractRootDomain(domain: string): string {
  const segs = domain.split(".").filter(Boolean);
  if (segs.length <= 2) return domain;
  const lastTwo = `${segs[segs.length - 2]}.${segs[segs.length - 1]}`;
  if (/^(co|or|go|ac|ne|com|net|org)\.[a-z]{2}$/i.test(lastTwo) && segs.length >= 3) {
    return `${segs[segs.length - 3]}.${lastTwo}`;
  }
  return lastTwo;
}

function extractLocalPart(email: string): string {
  const parts = (email || "").trim().split("@");
  return parts[0]?.trim().toLowerCase() || "";
}

function tokenizeText(text: string, maxTokens: number): string[] {
  if (!text) return [];
  const lower = text.toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];

  // Match Latin words (len >= 3), Hangul words (len >= 2), or CJK/Kana runs (len >= 2)
  const matches = lower.match(/[a-z][a-z0-9_-]{2,24}|[\uac00-\ud7a3]{2,14}|[\u3040-\u30ff\u4e00-\u9fff]{2,12}/g);
  if (!matches) return out;

  for (const raw of matches) {
    if (out.length >= maxTokens) break;
    if (ENGLISH_STOP_WORDS.has(raw)) continue;
    if (seen.has(raw)) continue;
    seen.add(raw);
    out.push(`w:${raw}`);
  }
  return out;
}

export function extractTriageFeatures(
  msg: UnifiedMessage,
  knownContactEmails?: Set<string>
): Array<[string, number]> {
  const feats: Array<[string, number]> = [];
  const email = (msg.senderAddress || "").trim().toLowerCase();
  const domain = extractDomain(email);
  const rootDomain = extractRootDomain(domain);
  const local = extractLocalPart(email);

  if (rootDomain) feats.push([`dom:${rootDomain}`, 3]);
  if (domain && domain !== rootDomain) feats.push([`sub:${domain}`, 2]);
  if (local) feats.push([`loc:${local}`, 2]);

  if (msg.hasListUnsubscribe) feats.push(["hdr:unsub", 3]);
  if (msg.isAutoSubmitted) feats.push(["hdr:auto", 3]);
  if (REPLY_THREAD_SUBJECT.test(msg.subject || "")) feats.push(["hdr:re", 2]);
  if ((msg.attachments?.length || 0) > 0) feats.push(["hdr:att", 1]);
  if (/[?？]/.test(msg.subject || "")) feats.push(["hdr:q", 1]);
  if (email && knownContactEmails?.has(email)) feats.push(["hdr:contact", 2]);

  const subjectTokens = tokenizeText(msg.subject || "", 20);
  for (const tok of subjectTokens) {
    feats.push([tok, 2]);
  }
  const snippetTokens = tokenizeText(msg.snippet || "", 24);
  for (const tok of snippetTokens) {
    feats.push([tok, 1]);
  }

  return feats;
}

export function trainSmartTriageModel(
  samples: Array<{ msg: UnifiedMessage; bucket: SmartTriageBucket }>,
  knownContactEmails?: Set<string>,
  baseModel?: SmartTriageModel
): SmartTriageModel {
  const model: SmartTriageModel = baseModel
    ? {
        version: 1,
        totalTrained: baseModel.totalTrained,
        classDocCounts: { ...baseModel.classDocCounts },
        classTokenTotals: { ...baseModel.classTokenTotals },
        tokenCounts: { ...baseModel.tokenCounts },
        updatedAt: new Date().toISOString(),
      }
    : loadSmartTriageModel();

  for (const { msg, bucket } of samples) {
    model.totalTrained += 1;
    model.classDocCounts[bucket] = (model.classDocCounts[bucket] || 0) + 1;
    const feats = extractTriageFeatures(msg, knownContactEmails);
    for (const [token, weight] of feats) {
      const existingRaw = model.tokenCounts[token];
      const existing: Record<SmartTriageBucket, number> = existingRaw
        ? {
            reply: existingRaw.reply || 0,
            updates: existingRaw.updates || 0,
            promo: existingRaw.promo || 0,
            spam: existingRaw.spam || 0,
          }
        : { reply: 0, updates: 0, promo: 0, spam: 0 };
      existing[bucket] = (existing[bucket] || 0) + weight;
      model.tokenCounts[token] = existing;
      model.classTokenTotals[bucket] = (model.classTokenTotals[bucket] || 0) + weight;
    }
  }

  // Keep vocabulary bounded so localStorage stays fast & compact
  const vocabKeys = Object.keys(model.tokenCounts);
  if (vocabKeys.length > MAX_VOCAB_SIZE) {
    const scored = vocabKeys.map((k) => {
      const c = model.tokenCounts[k];
      const total = (c.reply || 0) + (c.updates || 0) + (c.promo || 0);
      const isStructural = k.startsWith("dom:") || k.startsWith("sub:") || k.startsWith("loc:") || k.startsWith("hdr:");
      return { k, score: total + (isStructural ? 100 : 0) };
    });
    scored.sort((a, b) => b.score - a.score);
    const keepSet = new Set(scored.slice(0, MAX_VOCAB_SIZE).map((x) => x.k));
    const pruned: Record<string, Record<SmartTriageBucket, number>> = {};
    const newTotals: Record<SmartTriageBucket, number> = { reply: 0, updates: 0, promo: 0, spam: 0 };
    for (const k of keepSet) {
      const c = model.tokenCounts[k];
      pruned[k] = c;
      newTotals.reply += c.reply || 0;
      newTotals.updates += c.updates || 0;
      newTotals.promo += c.promo || 0;
    }
    model.tokenCounts = pruned;
    model.classTokenTotals = newTotals;
  }

  model.updatedAt = new Date().toISOString();
  saveSmartTriageModel(model);
  return model;
}

const vocabSizeCache = new WeakMap<
  Record<string, Record<SmartTriageBucket, number>>,
  number
>();

function getCachedVocabSize(
  tokenCounts: Record<string, Record<SmartTriageBucket, number>>
): number {
  let cached = vocabSizeCache.get(tokenCounts);
  if (cached === undefined) {
    cached = Math.max(1, Object.keys(tokenCounts).length);
    vocabSizeCache.set(tokenCounts, cached);
  }
  return cached;
}

export function predictNaiveBayes(
  msg: UnifiedMessage,
  model: SmartTriageModel,
  knownContactEmails?: Set<string>
): { bucket: SmartTriageBucket; confidence: number; margin: number; matchedFeatures: number } | null {
  if (!model || model.totalTrained < 3) return null;

  const vocabSize = getCachedVocabSize(model.tokenCounts);
  const feats = extractTriageFeatures(msg, knownContactEmails);
  let matchedFeatures = 0;
  for (const [tok] of feats) {
    if (model.tokenCounts[tok]) matchedFeatures += 1;
  }
  if (matchedFeatures === 0) return null;

  const alpha = 1.0;
  const logScores: Record<SmartTriageBucket, number> = { reply: 0, updates: 0, promo: 0, spam: 0 };
  const totalDocs = model.totalTrained + BUCKETS.length;

  for (const b of BUCKETS) {
    const prior = ((model.classDocCounts[b] || 0) + 1) / totalDocs;
    let score = Math.log(prior);
    const denom = (model.classTokenTotals[b] || 0) + alpha * vocabSize;
    for (const [tok, weight] of feats) {
      const counts = model.tokenCounts[tok];
      if (!counts) continue;
      const count = counts[b] || 0;
      score += weight * Math.log((count + alpha) / denom);
    }
    logScores[b] = score;
  }

  // Softmax normalization
  const maxLog = Math.max(logScores.reply, logScores.updates, logScores.promo, logScores.spam);
  const expScores: Record<SmartTriageBucket, number> = {
    reply: Math.exp(logScores.reply - maxLog),
    updates: Math.exp(logScores.updates - maxLog),
    promo: Math.exp(logScores.promo - maxLog),
    spam: Math.exp(logScores.spam - maxLog),
  };
  const sumExp = expScores.reply + expScores.updates + expScores.promo + expScores.spam || 1;
  const probs: Array<{ bucket: SmartTriageBucket; prob: number }> = BUCKETS.map((b) => ({
    bucket: b,
    prob: expScores[b] / sumExp,
  })).sort((a, b) => b.prob - a.prob);

  return {
    bucket: probs[0].bucket,
    confidence: probs[0].prob,
    margin: probs[0].prob - probs[1].prob,
    matchedFeatures,
  };
}

export interface DefaultTriageRuleItem {
  label: string;
  weight: string;
  detail: string;
}

export const DEFAULT_TRIAGE_CRITERIA: Record<SmartTriageBucket, DefaultTriageRuleItem[]> = {
  reply: [
    {
      label: "Reply / Forward Thread",
      weight: "+5",
      detail: "EN: Re:/Fwd: · KO: 답장:/회신: · JA: 返信:/転送: · ZH: 回复:/转发: · DE: Aw:/Wg:",
    },
    {
      label: "Known Contact",
      weight: "+4",
      detail: "Sender is saved in People Folder (excluding automated/bulk senders)",
    },
    {
      label: "Direct Action / Request (EN/KO/JA/ZH/DE)",
      weight: "+3",
      detail: "EN: please reply/confirm · KO: 부탁드립니다/회신 · JA: ご確認/ご返信/お見積 · ZH: 请回复/请确认/报价 · DE: bitte antworten/dringend",
    },
    {
      label: "Question in Subject",
      weight: "+2",
      detail: "Non-bulk sender with '?' or '？' in the subject",
    },
    {
      label: "File Attachment",
      weight: "+2",
      detail: "Non-bulk email containing one or more attachments",
    },
  ],
  updates: [
    {
      label: "Auto-Submitted / Bulk Header",
      weight: "+4",
      detail: "MIME header Auto-Submitted, Precedence: bulk/list/junk, or X-Auto-Response-Suppress",
    },
    {
      label: "Automated / System Sender",
      weight: "+4",
      detail: "Prefixes like noreply@, alerts@, billing@, security@, github@, jira@, verify@",
    },
    {
      label: "Receipt / Alert Subject (EN/KO/JA/ZH/DE)",
      weight: "+3",
      detail: "EN: 2FA/receipt/order · KO: 인증번호/결제/배송 · JA: 認証コード/ご注文確認/領収書 · ZH: 验证码/订单确认/账单 · DE: Bestätigungscode/Rechnung",
    },
    {
      label: "Default Fallback",
      weight: "Fallback",
      detail: "Unclassified emails with no human reply signals default safely to Info",
    },
  ],
  promo: [
    {
      label: "Ad Subject Tag (EN/KO/JA/ZH/DE)",
      weight: "Immediate",
      detail: "EN: [AD]/[PR] · KO: (광고)/[광고] · JA: 【PR】/【広告】 · ZH: 【广告】/【推广】 · DE: [Werbung]/[Anzeige]",
    },
    {
      label: "List-Unsubscribe Header",
      weight: "+4",
      detail: "MIME header List-Unsubscribe or List-Unsubscribe-Post present",
    },
    {
      label: "Marketing Subdomain / ESP",
      weight: "+3",
      detail: "Subdomains (mail., news., mkt., em., promo.) or ESPs (Substack, Mailchimp, SendGrid, Stibee, etc.)",
    },
    {
      label: "Unsubscribe Footer Text (EN/KO/JA/ZH/DE)",
      weight: "+3",
      detail: "EN: unsubscribe/opt-out · KO: 수신거부/구독취소 · JA: 配信停止/メルマガ · ZH: 退订/取消订阅 · DE: abbestellen/abmelden",
    },
    {
      label: "Promotional Keywords / Emoji (EN/KO/JA/ZH/DE)",
      weight: "+2",
      detail: "EN: sale/coupon · KO: 할인/특가 · JA: 割引/キャンペーン/クーポン · ZH: 优惠/折扣/促销/优惠券 · DE: Rabatt/Gutschein · 🔥/🎉/🎁",
    },
    {
      label: "Marketing Sender Prefix",
      weight: "+2",
      detail: "Prefixes like newsletter@, promo@, deals@, marketing@, shop@, hello@, team@",
    },
  ],
  spam: [
    {
      label: "Spam Subject Tag / Header",
      weight: "Immediate",
      detail: "Subjects tagged [SPAM], ***SPAM***, [JUNK], or [스팸]",
    },
    {
      label: "Phishing / Scam / Junk Keywords",
      weight: "+4",
      detail: "Suspicious lottery, crypto giveaway, urgent account suspension phishing, casino/loan/adult spam",
    },
    {
      label: "Learned Spam Senders & Custom Keywords",
      weight: "+3",
      detail: "Senders or custom keywords you trained as Spam in Triage Lab",
    },
  ],
};

export interface ReadableLearnedFeature {
  feature: string;
  category: "Domain" | "Subdomain" | "Sender Prefix" | "Header" | "Signal" | "Keyword";
  label: string;
  score: number;
  count: number;
  purityPct: number;
  defaultBucket?: SmartTriageBucket;
  changeKind: "added" | "modified" | "reinforced";
}

export function describeTriageFeature(feature: string): {
  category: ReadableLearnedFeature["category"];
  label: string;
  defaultBucket?: SmartTriageBucket;
} {
  if (feature.startsWith("dom:")) {
    const dom = feature.slice(4);
    const defaultBucket: SmartTriageBucket | undefined = BULK_ESP_DOMAIN_REGEX.test(dom)
      ? "promo"
      : undefined;
    return { category: "Domain", label: `@${dom}`, defaultBucket };
  }
  if (feature.startsWith("sub:")) {
    const sub = feature.slice(4);
    const defaultBucket: SmartTriageBucket | undefined =
      MARKETING_SUBDOMAIN_REGEX.test(sub) || BULK_ESP_DOMAIN_REGEX.test(sub)
        ? "promo"
        : undefined;
    return { category: "Subdomain", label: sub, defaultBucket };
  }
  if (feature.startsWith("loc:")) {
    const loc = feature.slice(4);
    const defaultBucket: SmartTriageBucket | undefined = AUTOMATED_SENDER_LOCAL.test(loc)
      ? "updates"
      : PROMO_SENDER_LOCAL.test(loc)
        ? "promo"
        : undefined;
    return { category: "Sender Prefix", label: `${loc}@`, defaultBucket };
  }
  if (feature === "hdr:unsub") {
    return { category: "Header", label: "List-Unsubscribe", defaultBucket: "promo" };
  }
  if (feature === "hdr:auto") {
    return { category: "Header", label: "Auto-Submitted / Bulk", defaultBucket: "updates" };
  }
  if (feature === "hdr:re") {
    return { category: "Signal", label: "Re: / Fwd: Thread", defaultBucket: "reply" };
  }
  if (feature === "hdr:att") {
    return { category: "Signal", label: "Has Attachment", defaultBucket: "reply" };
  }
  if (feature === "hdr:contact") {
    return { category: "Signal", label: "Known Contact", defaultBucket: "reply" };
  }
  if (feature === "hdr:q") {
    return { category: "Signal", label: "Question (?) in Subject", defaultBucket: "reply" };
  }
  if (feature.startsWith("w:")) {
    const word = feature.slice(2);
    const defaultBucket: SmartTriageBucket | undefined = PROMO_KEYWORD_REGEX.test(word)
      ? "promo"
      : UPDATE_SUBJECT_REGEX.test(word)
        ? "updates"
        : REPLY_ACTION_REGEX.test(word)
          ? "reply"
          : undefined;
    return { category: "Keyword", label: `"${word}"`, defaultBucket };
  }
  return { category: "Keyword", label: feature };
}

export function inferDefaultBucketForSender(email: string): SmartTriageBucket | null {
  const clean = (email || "").trim().toLowerCase();
  const domain = extractDomain(clean);
  const local = extractLocalPart(clean);
  if (!domain && !local) return null;
  if (MARKETING_SUBDOMAIN_REGEX.test(domain) || BULK_ESP_DOMAIN_REGEX.test(domain)) {
    return "promo";
  }
  if (AUTOMATED_SENDER_LOCAL.test(local)) {
    return "updates";
  }
  if (PROMO_SENDER_LOCAL.test(local)) {
    return "promo";
  }
  return null;
}

export function getTopLearnedFeatures(
  model: SmartTriageModel,
  bucket: SmartTriageBucket,
  limit = 16
): ReadableLearnedFeature[] {
  const results: ReadableLearnedFeature[] = [];
  for (const [feature, counts] of Object.entries(model.tokenCounts)) {
    const target = counts[bucket] || 0;
    if (target <= 0) continue;
    const total = (counts.reply || 0) + (counts.updates || 0) + (counts.promo || 0);
    const other = total - target;
    const purity = target / (target + other + 1);
    const purityPct = total > 0 ? Math.round((target / total) * 100) : 0;
    // Prefer structural features (domain/prefix/header) slightly over noisy single words
    const isStructural =
      feature.startsWith("dom:") ||
      feature.startsWith("sub:") ||
      feature.startsWith("loc:") ||
      feature.startsWith("hdr:");
    const score = target * purity * (isStructural ? 1.35 : 1);
    const meta = describeTriageFeature(feature);
    const changeKind: ReadableLearnedFeature["changeKind"] = meta.defaultBucket
      ? meta.defaultBucket === bucket
        ? "reinforced"
        : "modified"
      : "added";
    results.push({
      feature,
      category: meta.category,
      label: meta.label,
      score,
      count: target,
      purityPct,
      defaultBucket: meta.defaultBucket,
      changeKind,
    });
  }
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}

export function classifyEmailSmartTriage(
  msg: UnifiedMessage,
  ctx: {
    knownContactEmails: Set<string>;
    overrides: SmartTriageOverrides;
    model?: SmartTriageModel;
    customKeywords?: SmartTriageCustomKeywords;
  }
): SmartTriageResult {
  const email = (msg.senderAddress || "").trim().toLowerCase();
  const domain = extractDomain(email);
  const local = extractLocalPart(email);

  // 1. User learned exact overrides ALWAYS win
  if (email && ctx.overrides.senderOverrides[email]) {
    const b = ctx.overrides.senderOverrides[email];
    return {
      bucket: b,
      reason: `Learned (${email})`,
      isLearned: true,
      confidence: 1,
    };
  }
  if (domain && ctx.overrides.domainOverrides[domain]) {
    const b = ctx.overrides.domainOverrides[domain];
    return {
      bucket: b,
      reason: `Learned (@${domain})`,
      isLearned: true,
      confidence: 1,
    };
  }

  const subject = msg.subject || "";
  const preview = `${msg.snippet || ""}\n${(msg.bodyText || "").slice(0, 1800)}`;
  const combined = `${subject}\n${preview}`;

  const isAutomatedSender = AUTOMATED_SENDER_LOCAL.test(local);
  const isPromoSender = PROMO_SENDER_LOCAL.test(local);
  const isMarketingSubdomain = MARKETING_SUBDOMAIN_REGEX.test(domain);
  const isBulkEsp = BULK_ESP_DOMAIN_REGEX.test(domain);
  const isReplyThread = REPLY_THREAD_SUBJECT.test(subject);
  const hasUnsubHeader = Boolean(msg.hasListUnsubscribe);
  const isAutoHeader = Boolean(msg.isAutoSubmitted);

  const isKnownContact = Boolean(
    email &&
      ctx.knownContactEmails.has(email) &&
      !isAutomatedSender &&
      !isPromoSender &&
      !isMarketingSubdomain &&
      !isBulkEsp &&
      !hasUnsubHeader &&
      !isAutoHeader
  );

  // 2. Hard Promo / Ad markers (immediate promo unless it's an active Re: thread)
  if (!isReplyThread && PROMO_SUBJECT_PREFIX.test(subject)) {
    return { bucket: "promo", reason: "Ad Subject Tag", isLearned: false };
  }

  // 3. Local Online Naive Bayes prediction (zero-AI, trained from human / AI-calibration feedback)
  const nb = ctx.model ? predictNaiveBayes(msg, ctx.model, ctx.knownContactEmails) : null;
  if (nb && nb.confidence >= 0.64 && nb.margin >= 0.22) {
    // Allow Re: thread with known contact to still win over NB unless NB explicitly predicts reply
    if (!(isReplyThread && isKnownContact && nb.bucket !== "reply")) {
      return {
        bucket: nb.bucket,
        reason: `Learned Model (${Math.round(nb.confidence * 100)}%)`,
        isLearned: true,
        confidence: nb.confidence,
      };
    }
  }

  // 4. Score each bucket strictly (Reply requires positive human/action evidence!)
  const SPAM_SUBJECT_TAG = /^\s*(\[SPAM\]|\*{2,3}\s*SPAM\s*\*{2,3}|\[JUNK\]|\[스팸\])/i;
  const SPAM_KEYWORD_REGEX =
    /(you\s+have\s+won|claim\s+your\s+prize|nigerian\s+prince|wire\s+transfer\s+urgent|verify\s+your\s+account\s+immediately|suspended\s+unless\s+you|bitcoin\s+giveaway|crypto\s+doubler|online\s+casino|slot\s+machine|대출\s*승인|최저\s*금리\s*대출|바카라|카지노|토토\s*사이트|성인\s*광고|당첨\s*축하|계정\s*정지\s*예정)/i;

  if (SPAM_SUBJECT_TAG.test(subject)) {
    return { bucket: "spam", reason: "Spam Subject Tag", isLearned: false };
  }

  let promoScore = 0;
  let updateScore = 0;
  let replyScore = 0;
  let spamScore = 0;
  const replyReasons: string[] = [];
  let matchedCustomPromo: string | null = null;
  let matchedCustomUpdate: string | null = null;
  let matchedCustomSpam: string | null = null;

  // User-added / AI-generated multilingual custom keyword criteria (100% Zero-AI local check)
  if (ctx.customKeywords) {
    const lowerCombined = combined.toLowerCase();
    for (const kw of ctx.customKeywords.spam || []) {
      const k = kw.trim().toLowerCase();
      if (k && lowerCombined.includes(k)) {
        spamScore += 4;
        matchedCustomSpam = kw.trim();
        break;
      }
    }
    for (const kw of ctx.customKeywords.promo || []) {
      const k = kw.trim().toLowerCase();
      if (k && lowerCombined.includes(k)) {
        promoScore += 3;
        matchedCustomPromo = kw.trim();
        break;
      }
    }
    for (const kw of ctx.customKeywords.updates || []) {
      const k = kw.trim().toLowerCase();
      if (k && lowerCombined.includes(k)) {
        updateScore += 3;
        matchedCustomUpdate = kw.trim();
        break;
      }
    }
    for (const kw of ctx.customKeywords.reply || []) {
      const k = kw.trim().toLowerCase();
      if (k && lowerCombined.includes(k)) {
        replyScore += 3;
        replyReasons.push(`Custom ("${kw.trim()}")`);
        break;
      }
    }
  }

  if (SPAM_KEYWORD_REGEX.test(combined)) {
    spamScore += 4;
  }

  // Mild NB blend when moderately confident
  if (nb && nb.confidence >= 0.48 && nb.margin >= 0.12) {
    if (nb.bucket === "spam") spamScore += 3;
    else if (nb.bucket === "promo") promoScore += 2;
    else if (nb.bucket === "updates") updateScore += 2;
    else if (nb.bucket === "reply") {
      replyScore += 2;
      replyReasons.push(`Model (${Math.round(nb.confidence * 100)}%)`);
    }
  }

  if (hasUnsubHeader) promoScore += 4;
  if (isMarketingSubdomain) promoScore += 3;
  if (isBulkEsp) promoScore += 3;
  if (isPromoSender) promoScore += 2;
  if (PROMO_BODY_REGEX.test(preview)) promoScore += 3;
  if (PROMO_KEYWORD_REGEX.test(combined)) promoScore += 2;
  if (PROMO_EMOJI_SUBJECT.test(subject)) promoScore += 2;

  if (isAutoHeader) updateScore += 4;
  if (isAutomatedSender) updateScore += 4;
  if (UPDATE_SUBJECT_REGEX.test(subject)) updateScore += 3;

  // Positive Reply Needed signals (strict — bulk/marketing/automated senders cannot earn Reply easily)
  const isBulkLike =
    isAutomatedSender ||
    isPromoSender ||
    isMarketingSubdomain ||
    isBulkEsp ||
    hasUnsubHeader ||
    isAutoHeader;

  if (isReplyThread) {
    replyScore += 5;
    replyReasons.push("Re: Thread");
  }
  if (isKnownContact) {
    replyScore += 4;
    replyReasons.push("Known Contact");
  }
  if (!isBulkLike && REPLY_ACTION_REGEX.test(combined)) {
    replyScore += 3;
    replyReasons.push("Action / Request");
  }
  if (!isBulkLike && /[?？]/.test(subject)) {
    replyScore += 2;
    replyReasons.push("Question in Subject");
  }
  if (!isBulkLike && (msg.attachments?.length || 0) > 0) {
    replyScore += 2;
    replyReasons.push("Attachment");
  }

  // 5. Decision priority:
  if (spamScore >= 3) {
    return {
      bucket: "spam",
      reason: matchedCustomSpam
        ? `Custom Keyword ("${matchedCustomSpam}")`
        : SPAM_KEYWORD_REGEX.test(combined)
          ? "Spam / Phishing Pattern"
          : "Learned Spam Model",
      isLearned: Boolean(matchedCustomSpam) || nb?.bucket === "spam",
    };
  }

  if (replyScore >= 4 && promoScore < 4) {
    return {
      bucket: "reply",
      reason: replyReasons.slice(0, 2).join(" · "),
      isLearned: false,
    };
  }

  if (promoScore >= 2 && promoScore >= updateScore) {
    const reason = matchedCustomPromo
      ? `Custom Keyword ("${matchedCustomPromo}")`
      : hasUnsubHeader
        ? "List-Unsubscribe Header"
        : isMarketingSubdomain
          ? `Marketing Subdomain (${domain})`
          : isBulkEsp
            ? `Newsletter / Platform (${domain})`
            : PROMO_KEYWORD_REGEX.test(combined) || PROMO_EMOJI_SUBJECT.test(subject)
              ? "Promotional Content"
              : isPromoSender
                ? `Bulk Sender (${local}@)`
                : "Newsletter / Unsubscribe";
    return { bucket: "promo", reason, isLearned: Boolean(matchedCustomPromo) };
  }

  if (updateScore >= 3) {
    return {
      bucket: "updates",
      reason: matchedCustomUpdate
        ? `Custom Keyword ("${matchedCustomUpdate}")`
        : isAutoHeader
          ? "Auto-Submitted Header"
          : isAutomatedSender
            ? "Automated / No-Reply"
            : "Notification / Update",
      isLearned: Boolean(matchedCustomUpdate),
    };
  }

  if (replyScore >= 2 && !isBulkLike) {
    return {
      bucket: "reply",
      reason: replyReasons.slice(0, 2).join(" · "),
      isLearned: false,
    };
  }

  return {
    bucket: "updates",
    reason: "General / Unclassified Info",
    isLearned: false,
  };
}
