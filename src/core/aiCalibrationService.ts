import type { UnifiedMessage } from "./models";
import type { SmartTriageBucket, SmartTriageCustomKeywords } from "./smartTriage";

export type AiCalibrationProvider = "google" | "openai" | "claude" | "groq" | "custom";

export interface AiCalibrationConfig {
  enabled: boolean;
  provider: AiCalibrationProvider;
  apiKey: string;
  model: string;
  customUrl: string;
}

export interface AiTriagePrediction {
  id: string;
  bucket: SmartTriageBucket;
  reason: string;
}

const AI_CONFIG_STORAGE_KEY = "marhhub_ai_calibration_config_v1";

export const AI_PROVIDER_DEFAULTS: Record<
  AiCalibrationProvider,
  { label: string; defaultModel: string; placeholderKey: string; defaultUrl?: string }
> = {
  google: {
    label: "Google Gemini",
    defaultModel: "gemini-2.5-flash",
    placeholderKey: "AIza...",
  },
  openai: {
    label: "OpenAI GPT",
    defaultModel: "gpt-4o-mini",
    placeholderKey: "sk-...",
  },
  claude: {
    label: "Anthropic Claude",
    defaultModel: "claude-3-5-haiku-latest",
    placeholderKey: "sk-ant-...",
  },
  groq: {
    label: "Groq (Fast)",
    defaultModel: "llama-3.3-70b-versatile",
    placeholderKey: "gsk_...",
  },
  custom: {
    label: "Custom / Ollama (OpenAI-compatible)",
    defaultModel: "qwen2.5:7b",
    placeholderKey: "Optional API Key",
    defaultUrl: "http://localhost:11434/v1/chat/completions",
  },
};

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
      };
    }
    const parsed = JSON.parse(raw) as Partial<AiCalibrationConfig>;
    const provider: AiCalibrationProvider =
      parsed.provider && parsed.provider in AI_PROVIDER_DEFAULTS
        ? parsed.provider
        : "google";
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
    };
  } catch {
    return {
      enabled: false,
      provider: "google",
      apiKey: "",
      model: AI_PROVIDER_DEFAULTS.google.defaultModel,
      customUrl: AI_PROVIDER_DEFAULTS.custom.defaultUrl || "",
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
- "promo": Marketing, advertisements, newsletters, discounts, coupons, event/webinar invites, product announcements/digests, or mass promotional campaigns.

Return ONLY a valid JSON array with one object per email, matching the input IDs:
[{"id":"<id>","bucket":"reply|updates|promo","reason":"<short 3-8 word reason>"}]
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

function normalizeBucket(raw: unknown): SmartTriageBucket | null {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "reply" || s === "action" || s === "urgent") return "reply";
  if (s === "updates" || s === "update" || s === "info" || s === "notification") return "updates";
  if (s === "promo" || s === "promotion" || s === "promotions" || s === "newsletter" || s === "ad" || s === "spam") {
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
    signal?: AbortSignal;
    chunkSize?: number;
  }
): Promise<{ results: Map<string, AiTriagePrediction>; aborted: boolean }> {
  if (!config.enabled) {
    throw new Error("AI Calibration is OFF. Enable 'AI Calibration' in settings above to run comparison.");
  }
  const results = new Map<string, AiTriagePrediction>();
  const CHUNK_SIZE = Math.max(5, Math.min(40, options?.chunkSize ?? 20));
  let processed = 0;
  let aborted = false;

  for (let i = 0; i < messages.length; i += CHUNK_SIZE) {
    if (options?.signal?.aborted) {
      aborted = true;
      break;
    }
    const chunk = messages.slice(i, i + CHUNK_SIZE);
    const prompt = buildUserPrompt(chunk);
    try {
      const raw = await callProviderRaw(config, prompt, options?.signal);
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
    if (i + CHUNK_SIZE < messages.length && !options?.signal?.aborted) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  return { results, aborted };
}

const KEYWORD_SUGGEST_SYSTEM_PROMPT = `You help build local, zero-AI email triage keyword criteria for a multilingual desktop mail client.
Given a target language or business topic, return high-precision, commonly occurring email subject/body phrases (not overly generic single words) for 3 buckets:
- "reply": phrases indicating a real person expects a reply, confirmation, meeting, quote, or action.
- "updates": phrases indicating automated notifications, receipts, invoices, order/shipping updates, OTP/security alerts, or account notices.
- "promo": phrases indicating advertisements, newsletters, discounts, coupons, webinars, or unsubscribe footers.

Return ONLY a valid JSON object with 3 string arrays (6 to 10 concise phrases per bucket):
{"reply":["..."],"updates":["..."],"promo":["..."]}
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
Suggest 6-10 high-precision email triage phrases for each bucket (reply, updates, promo).`;

  const raw = await callProviderRaw(config, userPrompt, undefined, KEYWORD_SUGGEST_SYSTEM_PROMPT);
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
  };
}
