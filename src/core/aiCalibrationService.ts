import type { UnifiedMessage } from "./models";
import type { SmartTriageBucket, SmartTriageCustomKeywords } from "./smartTriage";

export type AiCalibrationProvider = "google" | "openai" | "claude" | "groq" | "custom";

export interface AiCalibrationConfig {
  enabled: boolean;
  provider: AiCalibrationProvider;
  apiKey: string;
  model: string;
  customUrl: string;
  /** Delay (ms) between chunk requests to prevent 503/429 demand spikes (default 1500ms) */
  batchDelayMs: number;
  /** Automatic retry count on transient 503/429/5xx errors (default 3) */
  maxRetries: number;
}

export interface AiTriagePrediction {
  id: string;
  bucket: SmartTriageBucket;
  reason: string;
}

const AI_CONFIG_STORAGE_KEY = "marhhub_ai_calibration_config_v1";

export const AI_PROVIDER_DEFAULTS: Record<
  AiCalibrationProvider,
  {
    label: string;
    defaultModel: string;
    recommendedModels?: string[];
    placeholderKey: string;
    defaultUrl?: string;
  }
> = {
  google: {
    label: "Google Gemini",
    defaultModel: "gemini-3.5-flash-lite",
    recommendedModels: [
      "gemini-3.5-flash-lite",
      "gemini-3.8-flash",
      "gemini-flash-lite-latest",
      "gemini-3.1-flash-lite",
      "gemini-flash-latest",
      "gemini-2.5-flash-lite",
    ],
    placeholderKey: "AIza...",
  },
  openai: {
    label: "OpenAI GPT",
    defaultModel: "gpt-4o-mini",
    recommendedModels: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4.1-nano"],
    placeholderKey: "sk-...",
  },
  claude: {
    label: "Anthropic Claude",
    defaultModel: "claude-3-5-haiku-latest",
    recommendedModels: ["claude-3-5-haiku-latest", "claude-3-7-sonnet-latest"],
    placeholderKey: "sk-ant-...",
  },
  groq: {
    label: "Groq (Fast)",
    defaultModel: "llama-3.3-70b-versatile",
    recommendedModels: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
    placeholderKey: "gsk_...",
  },
  custom: {
    label: "Custom / Ollama (OpenAI-compatible)",
    defaultModel: "qwen2.5:7b",
    placeholderKey: "Optional API Key",
    defaultUrl: "http://localhost:11434/v1/chat/completions",
  },
};

export const DEFAULT_BATCH_DELAY_MS = 1500;
export const DEFAULT_MAX_RETRIES = 3;

export function loadAiCalibrationConfig(): AiCalibrationConfig {
  try {
    const raw = localStorage.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) {
      return {
        enabled: false,
        provider: "google",
        apiKey: "",
        model: AI_PROVIDER_DEFAULTS.google.defaultModel,
        customUrl: AI_PROVIDER_DEFAULTS.custom.defaultUrl || "",
        batchDelayMs: DEFAULT_BATCH_DELAY_MS,
        maxRetries: DEFAULT_MAX_RETRIES,
      };
    }
    const parsed = JSON.parse(raw) as Partial<AiCalibrationConfig>;
    const provider: AiCalibrationProvider =
      parsed.provider && parsed.provider in AI_PROVIDER_DEFAULTS
        ? parsed.provider
        : "google";
    const rawDelay = Number(parsed.batchDelayMs);
    const batchDelayMs =
      Number.isFinite(rawDelay) && rawDelay >= 0 && rawDelay <= 30000
        ? Math.round(rawDelay)
        : DEFAULT_BATCH_DELAY_MS;
    const rawRetries = Number(parsed.maxRetries);
    const maxRetries =
      Number.isFinite(rawRetries) && rawRetries >= 0 && rawRetries <= 6
        ? Math.round(rawRetries)
        : DEFAULT_MAX_RETRIES;
    return {
      enabled: Boolean(parsed.enabled),
      provider,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      model:
        typeof parsed.model === "string" && parsed.model.trim()
          ? parsed.model
          : AI_PROVIDER_DEFAULTS[provider].defaultModel,
      customUrl:
        typeof parsed.customUrl === "string"
          ? parsed.customUrl
          : AI_PROVIDER_DEFAULTS.custom.defaultUrl || "",
      batchDelayMs,
      maxRetries,
    };
  } catch {
    return {
      enabled: false,
      provider: "google",
      apiKey: "",
      model: AI_PROVIDER_DEFAULTS.google.defaultModel,
      customUrl: AI_PROVIDER_DEFAULTS.custom.defaultUrl || "",
      batchDelayMs: DEFAULT_BATCH_DELAY_MS,
      maxRetries: DEFAULT_MAX_RETRIES,
    };
  }
}

export function saveAiCalibrationConfig(config: AiCalibrationConfig): void {
  try {
    localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

const SYSTEM_PROMPT = `You are an email triage classifier helping calibrate a local zero-AI classifier.
Classify each email into EXACTLY ONE bucket:
- "reply": Personal or direct work email from a real human that genuinely expects a reply, decision, scheduling, or action from the recipient.
- "updates": Automated notifications, receipts, invoices, order/shipping updates, security/OTP codes, account/policy notices, GitHub/Jira/system alerts, or informational updates that do NOT need a reply.
- "promo": Legitimate marketing, advertisements, newsletters, discounts, coupons, event/webinar invites, product announcements/digests, or mass promotional campaigns.
- "spam": Unsolicited junk mail, phishing, scams, suspicious cold spam, gambling/loan/adult spam, or malicious/abusive bulk mail that should go to Junk/Spam.

Return ONLY a valid JSON array with one object per email, matching the input IDs:
[{"id":"<id>","bucket":"reply|updates|promo|spam","reason":"<short 3-8 word reason>"}]
Do not include any markdown, commentary, or extra keys.`;

function buildUserPrompt(messages: UnifiedMessage[]): string {
  const payload = messages.map((m) => ({
    id: m.id,
    from: `${m.senderName || ""} <${m.senderAddress || ""}>`.trim(),
    subject: (m.subject || "").slice(0, 140),
    snippet: (m.snippet || "").replace(/\s+/g, " ").trim().slice(0, 200),
    hasUnsub: Boolean(m.hasListUnsubscribe),
    isAuto: Boolean(m.isAutoSubmitted),
    hasAtt: (m.attachments?.length || 0) > 0,
  }));
  return `Classify these ${payload.length} emails:\n${JSON.stringify(payload)}`;
}

async function callProviderRaw(
  config: AiCalibrationConfig,
  userPrompt: string,
  signal?: AbortSignal,
  systemPrompt: string = SYSTEM_PROMPT
): Promise<string> {
  const { provider, apiKey, model, customUrl } = config;
  const trimmedKey = apiKey.trim();
  const effectiveModel = model.trim() || AI_PROVIDER_DEFAULTS[provider].defaultModel;

  if (provider !== "custom" && !trimmedKey) {
    throw new Error(`${AI_PROVIDER_DEFAULTS[provider].label} API Key is required.`);
  }

  if (provider === "google") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      effectiveModel
    )}:generateContent?key=${encodeURIComponent(trimmedKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("Gemini API returned an empty response.");
    return String(text);
  }

  if (provider === "claude") {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": trimmedKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: effectiveModel,
        max_tokens: 4096,
        temperature: 0.1,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Claude API error (${res.status}): ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    const text = data?.content?.[0]?.text;
    if (!text) throw new Error("Claude API returned an empty response.");
    return String(text);
  }

  // OpenAI, Groq, or Custom OpenAI-compatible endpoint
  const endpoint =
    provider === "openai"
      ? "https://api.openai.com/v1/chat/completions"
      : provider === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : customUrl.trim() || AI_PROVIDER_DEFAULTS.custom.defaultUrl || "";

  if (!endpoint) {
    throw new Error("Please enter a Custom AI Endpoint URL.");
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (trimmedKey) {
    headers["Authorization"] = `Bearer ${trimmedKey}`;
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      model: effectiveModel,
      temperature: 0.1,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`${AI_PROVIDER_DEFAULTS[provider].label} API error (${res.status}): ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error("Could not read content from AI response.");
  return String(text);
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function isRetryableAiError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === "AbortError") return false;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("(503)") ||
    msg.includes("(429)") ||
    msg.includes("(500)") ||
    msg.includes("(502)") ||
    msg.includes("(504)") ||
    msg.includes("unavailable") ||
    msg.includes("high demand") ||
    msg.includes("rate limit") ||
    msg.includes("resource_exhausted") ||
    msg.includes("overloaded") ||
    msg.includes("failed to fetch")
  );
}

const GEMINI_FALLBACK_ORDER = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.1-flash-lite",
];

async function callProviderWithRetry(
  config: AiCalibrationConfig,
  userPrompt: string,
  signal?: AbortSignal,
  systemPrompt: string = SYSTEM_PROMPT,
  onStatus?: (status: string) => void
): Promise<string> {
  const maxRetries = Math.max(0, Math.min(6, config.maxRetries ?? DEFAULT_MAX_RETRIES));
  const primaryModel = config.model.trim() || AI_PROVIDER_DEFAULTS[config.provider].defaultModel;

  const modelsToTry: string[] = [primaryModel];
  if (config.provider === "google" && maxRetries > 0) {
    for (const fb of GEMINI_FALLBACK_ORDER) {
      if (fb !== primaryModel && !modelsToTry.includes(fb)) {
        modelsToTry.push(fb);
      }
    }
  }

  let lastErr: unknown = null;
  for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
    const activeModel = modelsToTry[mIdx];
    const activeConfig: AiCalibrationConfig = { ...config, model: activeModel };
    const attemptsForModel = mIdx === 0 ? maxRetries + 1 : 2;

    if (mIdx > 0) {
      onStatus?.(`Primary model busy (503/429) — falling back to ${activeModel}...`);
    }

    for (let attempt = 1; attempt <= attemptsForModel; attempt++) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      try {
        return await callProviderRaw(activeConfig, userPrompt, signal, systemPrompt);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          throw err;
        }
        lastErr = err;
        if (!isRetryableAiError(err)) {
          throw err;
        }
        if (attempt < attemptsForModel) {
          const baseMs = Math.min(16000, 2000 * Math.pow(2, attempt - 1));
          const jitterMs = Math.floor(Math.random() * 600);
          const waitMs = baseMs + jitterMs;
          onStatus?.(
            `API busy (${activeModel}) — retrying in ${(waitMs / 1000).toFixed(1)}s (${attempt}/${attemptsForModel - 1})...`
          );
          await sleepWithAbort(waitMs, signal);
        }
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr || "AI request failed."));
}

function normalizeBucket(raw: unknown): SmartTriageBucket | null {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "reply" || s === "action" || s === "urgent") return "reply";
  if (s === "updates" || s === "update" || s === "info" || s === "notification") return "updates";
  if (s === "spam" || s === "junk" || s === "phishing" || s === "scam") return "spam";
  if (s === "promo" || s === "promotion" || s === "promotions" || s === "newsletter" || s === "ad") {
    return "promo";
  }
  return null;
}

function parseAiPredictions(rawText: string): AiTriagePrediction[] {
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  const firstBracket = cleaned.indexOf("[");
  const lastBracket = cleaned.lastIndexOf("]");
  if (firstBracket >= 0 && lastBracket > firstBracket) {
    cleaned = cleaned.slice(firstBracket, lastBracket + 1);
  }
  const parsed = JSON.parse(cleaned);
  const arr: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { results?: unknown[] })?.results)
      ? (parsed as { results: unknown[] }).results
      : Array.isArray((parsed as { items?: unknown[] })?.items)
        ? (parsed as { items: unknown[] }).items
        : [];

  const out: AiTriagePrediction[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = String(obj.id || "").trim();
    const bucket = normalizeBucket(obj.bucket);
    const reason = String(obj.reason || "").trim().slice(0, 120) || "AI classified";
    if (id && bucket) {
      out.push({ id, bucket, reason });
    }
  }
  return out;
}

export async function classifyBatchWithAi(
  messages: UnifiedMessage[],
  config: AiCalibrationConfig,
  options?: {
    onProgress?: (done: number, total: number) => void;
    onChunkResult?: (chunkPreds: AiTriagePrediction[]) => void;
    onStatus?: (status: string) => void;
    signal?: AbortSignal;
    chunkSize?: number;
  }
): Promise<{ results: Map<string, AiTriagePrediction>; aborted: boolean }> {
  if (!config.enabled) {
    throw new Error("AI Calibration is OFF. Enable 'AI Calibration' in settings above to run comparison.");
  }
  const results = new Map<string, AiTriagePrediction>();
  const CHUNK_SIZE = Math.max(5, Math.min(40, options?.chunkSize ?? 20));
  const batchDelayMs = Math.max(0, Math.min(30000, config.batchDelayMs ?? DEFAULT_BATCH_DELAY_MS));
  let processed = 0;
  let aborted = false;

  for (let i = 0; i < messages.length; i += CHUNK_SIZE) {
    if (options?.signal?.aborted) {
      aborted = true;
      break;
    }
    const chunk = messages.slice(i, i + CHUNK_SIZE);
    const prompt = buildUserPrompt(chunk);
    const batchNum = Math.floor(i / CHUNK_SIZE) + 1;
    const totalBatches = Math.ceil(messages.length / CHUNK_SIZE);
    options?.onStatus?.(`Classifying batch ${batchNum}/${totalBatches} (${config.model})...`);
    try {
      const raw = await callProviderWithRetry(
        config,
        prompt,
        options?.signal,
        SYSTEM_PROMPT,
        options?.onStatus
      );
      const preds = parseAiPredictions(raw);
      for (const p of preds) {
        results.set(p.id, p);
      }
      options?.onChunkResult?.(preds);
    } catch (err) {
      if (options?.signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        aborted = true;
        break;
      }
      throw err;
    }
    processed += chunk.length;
    options?.onProgress?.(Math.min(processed, messages.length), messages.length);
    if (i + CHUNK_SIZE < messages.length && !options?.signal?.aborted && batchDelayMs > 0) {
      const jitter = Math.floor(Math.random() * 250);
      const waitMs = batchDelayMs + jitter;
      options?.onStatus?.(
        `Anti-spike pause ${(waitMs / 1000).toFixed(1)}s before next batch...`
      );
      try {
        await sleepWithAbort(waitMs, options?.signal);
      } catch (err) {
        if (options?.signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
          aborted = true;
          break;
        }
        throw err;
      }
    }
  }

  options?.onStatus?.("");
  return { results, aborted };
}

const KEYWORD_SUGGEST_SYSTEM_PROMPT = `You help build local, zero-AI email triage keyword criteria for a multilingual desktop mail client.
Given a target language or business topic, return high-precision, commonly occurring email subject/body phrases (not overly generic single words) for 3 buckets:
- "reply": phrases indicating a real person expects a reply, confirmation, meeting, quote, or action.
- "updates": phrases indicating automated notifications, receipts, invoices, order/shipping updates, OTP/security alerts, or account notices.
- "promo": phrases indicating advertisements, newsletters, discounts, coupons, webinars, or unsubscribe footers.
- "spam": phrases indicating phishing, scams, unsolicited junk mail, gambling/loan/crypto spam, or suspicious urgent threats.

Return ONLY a valid JSON object with 4 string arrays (6 to 10 concise phrases per bucket):
{"reply":["..."],"updates":["..."],"promo":["..."],"spam":["..."]}
No markdown fences, no commentary.`;

export async function suggestCriteriaKeywordsWithAi(
  languageOrTopic: string,
  existing: SmartTriageCustomKeywords,
  config: AiCalibrationConfig
): Promise<SmartTriageCustomKeywords> {
  if (!config.enabled) {
    throw new Error("AI Calibration is OFF. Enable 'AI Calibration' in AI Compare & Train settings first.");
  }
  const target = languageOrTopic.trim();
  if (!target) {
    throw new Error("Please select or enter a language / topic.");
  }
  const userPrompt = `Target language or domain topic: ${target}
Already added custom keywords (do NOT repeat these):
${JSON.stringify(existing)}
Suggest 6-10 high-precision email triage phrases for each bucket (reply, updates, promo, spam).`;

  const raw = await callProviderWithRetry(
    config,
    userPrompt,
    undefined,
    KEYWORD_SUGGEST_SYSTEM_PROMPT
  );
  let cleaned = raw.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  const parsed = JSON.parse(cleaned) as Partial<Record<SmartTriageBucket, unknown>>;
  const cleanList = (arr: unknown): string[] =>
    Array.isArray(arr)
      ? Array.from(
          new Set(
            arr
              .map((v) => String(v || "").trim())
              .filter((s) => s.length >= 2 && s.length <= 48)
          )
        ).slice(0, 12)
      : [];

  return {
    reply: cleanList(parsed.reply),
    updates: cleanList(parsed.updates),
    promo: cleanList(parsed.promo),
    spam: cleanList(parsed.spam),
  };
}
