import { parseStoredBool } from "./utils";
import { db, now } from "./db";

// Settings are stored in the DB (admin-editable) with env-var fallbacks,
// mirroring CyberSyn's "global options vs per-feed options" split.

export type Provider =
  | "auto" // try the free/keyless chain, then fall back
  | "kilo"
  | "grexlabs"
  | "ai-horde"
  | "ollama"
  | "openrouter"
  | "huggingface"
  | "custom" // any OpenAI-compatible endpoint (local gateway, tunnel, etc.)
  | "builtin";

// The ordered fallback chain used by "auto". Keyless/anonymous first, then
// local, then keyed gateways; builtin synonymizer is always the last resort.
export const AUTO_CHAIN: Provider[] = [
  "kilo",
  "grexlabs",
  "ai-horde",
  "ollama",
  "openrouter",
  "huggingface",
  "custom",
  "builtin",
];

export const PROVIDERS: Provider[] = [
  "auto", "kilo", "grexlabs", "ai-horde", "ollama", "openrouter", "huggingface", "custom", "builtin",
];
export const REWRITE_STYLES: Settings["rewriteStyle"][] = ["editorial", "casual", "news-brief"];
export const MEDIA_STORAGE_OPTIONS: Settings["mediaStorage"][] = ["local", "r2"];

export interface Settings {
  rewriteProvider: Provider;
  // Kilo Gateway (keyless)
  kiloBaseUrl: string;
  kiloModel: string;
  // GrexLabs (keyless)
  grexBaseUrl: string;
  grexModel: string;
  // AI Horde (anonymous)
  hordeUrl: string;
  // Ollama (local, keyless when on same host)
  ollamaBaseUrl: string;
  ollamaModel: string;
  // Key-based (optional fallbacks)
  openrouterModel: string;
  hfModel: string;
  // Custom / local gateway: any OpenAI-compatible base URL + model id. This is
  // where a home machine's Ollama/OmniRoute/FreeLLM behind a tunnel plugs in.
  customBaseUrl: string;
  customModel: string;
  rewriteStyle: "editorial" | "casual" | "news-brief";
  linkToSource: boolean;
  canonicalToSource: boolean;
  fullTextMinWords: number;
  mediaStorage: "local" | "r2";
  autoPublish: boolean;
  // Resource saving: skip the AI spin when the article is already short
  spinMinWords: number;
  // Alerting: notify when a feed run fails. Any of these can be set.
  telegramBotToken: string;
  telegramChatId: string;
  webhookUrl: string; // generic JSON webhook (Slack, Discord, ntfy, etc.)
}

const DEFAULTS: Record<string, string> = {
  rewriteProvider: "auto",
  kiloBaseUrl: "https://ai-gateway.kilo.ai/api/v1",
  kiloModel: "kilo-auto/free",
  grexBaseUrl: "https://www.grexlabs.in/api/v1",
  grexModel: "auto:free",
  hordeUrl: "https://aihorde.net",
  ollamaBaseUrl: "http://localhost:11434/v1",
  ollamaModel: "qwen2.5:7b",
  openrouterModel: "meta-llama/llama-3.3-70b-instruct:free",
  hfModel: "mistralai/Mistral-7B-Instruct-v0.3",
  customBaseUrl: "",
  customModel: "",
  rewriteStyle: "editorial",
  linkToSource: "1",
  canonicalToSource: "1",
  fullTextMinWords: "250",
  mediaStorage: "local",
  autoPublish: "0",
  spinMinWords: "120",
  telegramBotToken: "",
  telegramChatId: "",
  webhookUrl: "",
};

const ENV_KEYS: Record<string, string> = {
  rewriteProvider: "REWRITE_PROVIDER",
  kiloBaseUrl: "KILO_BASE_URL",
  kiloModel: "KILO_MODEL",
  grexBaseUrl: "GREX_BASE_URL",
  grexModel: "GREX_MODEL",
  hordeUrl: "AIHORDE_URL",
  ollamaBaseUrl: "OLLAMA_BASE_URL",
  ollamaModel: "OLLAMA_MODEL",
  openrouterModel: "OPENROUTER_MODEL",
  hfModel: "HF_MODEL",
  customBaseUrl: "CUSTOM_LLM_BASE_URL",
  customModel: "CUSTOM_LLM_MODEL",
  rewriteStyle: "REWRITE_STYLE",
  linkToSource: "LINK_TO_SOURCE",
  canonicalToSource: "CANONICAL_TO_SOURCE",
  fullTextMinWords: "FULLTEXT_MIN_WORDS",
  mediaStorage: "MEDIA_STORAGE",
  autoPublish: "AUTO_PUBLISH",
  spinMinWords: "SPIN_MIN_WORDS",
  telegramBotToken: "TELEGRAM_BOT_TOKEN",
  telegramChatId: "TELEGRAM_CHAT_ID",
  webhookUrl: "ALERT_WEBHOOK_URL",
};

function envFor(key: string): string | undefined {
  const name = ENV_KEYS[key];
  if (!name) return undefined;
  const value = process.env[name];
  // Deployment platforms often inject empty-string variables; treat them as
  // unset rather than letting "" clobber defaults or stored values.
  return value && value.trim() ? value.trim() : undefined;
}

const BOOL_KEYS = new Set(["linkToSource", "canonicalToSource", "autoPublish"]);
const NUMERIC_KEYS = new Set(["fullTextMinWords", "spinMinWords"]);

export { parseStoredBool } from "./utils";

export function getSettings(): Settings {
  const d = db();
  const rows = d.prepare("SELECT key, value FROM settings").all() as {
    key: string;
    value: string;
  }[];
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));

  const raw: Record<string, string> = {};
  for (const key of Object.keys(DEFAULTS)) {
    let value = stored[key] ?? envFor(key) ?? DEFAULTS[key];
    if (value === "" && (BOOL_KEYS.has(key) || NUMERIC_KEYS.has(key))) value = DEFAULTS[key];
    raw[key] = value;
  }

  const rewriteProvider = PROVIDERS.includes(raw.rewriteProvider as Provider)
    ? (raw.rewriteProvider as Provider)
    : "auto";
  const rewriteStyle = REWRITE_STYLES.includes(raw.rewriteStyle as Settings["rewriteStyle"])
    ? (raw.rewriteStyle as Settings["rewriteStyle"])
    : "editorial";

  return {
    rewriteProvider,
    kiloBaseUrl: raw.kiloBaseUrl,
    kiloModel: raw.kiloModel,
    grexBaseUrl: raw.grexBaseUrl,
    grexModel: raw.grexModel,
    hordeUrl: raw.hordeUrl,
    ollamaBaseUrl: raw.ollamaBaseUrl,
    ollamaModel: raw.ollamaModel,
    openrouterModel: raw.openrouterModel,
    hfModel: raw.hfModel,
    customBaseUrl: raw.customBaseUrl,
    customModel: raw.customModel,
    rewriteStyle,
    linkToSource: parseStoredBool(raw.linkToSource, true),
    canonicalToSource: parseStoredBool(raw.canonicalToSource, true),
    fullTextMinWords: Math.max(0, parseInt(raw.fullTextMinWords, 10) || 0),
    mediaStorage: raw.mediaStorage === "r2" ? "r2" : "local",
    autoPublish: parseStoredBool(raw.autoPublish, false),
    spinMinWords: Math.max(0, parseInt(raw.spinMinWords, 10) || 0),
    telegramBotToken: raw.telegramBotToken,
    telegramChatId: raw.telegramChatId,
    webhookUrl: raw.webhookUrl,
  };
}

// ── Custom gateway chain ──────────────────────────────────────────────────
// Multiple OpenAI-compatible endpoints can be chained at the "custom" step
// of the auto chain via the CUSTOM_LLM_PROVIDERS env var (a JSON array):
//   [{"name":"Main PC","baseUrl":"https://...","model":"llama3.1","apiKey":"sk-..."}]
// Entries are tried in order; a per-entry apiKey is optional (falls back to
// CUSTOM_LLM_API_KEY, then keyless). The single legacy gateway
// (customBaseUrl/customModel from settings or CUSTOM_LLM_*) runs last.
export interface CustomProvider {
  name: string;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export function customProviderSlug(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "custom";
}

export function getCustomProviders(s: Settings): CustomProvider[] {
  const out: CustomProvider[] = [];
  const raw = process.env.CUSTOM_LLM_PROVIDERS?.trim();
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (!entry || typeof entry !== "object") continue;
          const e = entry as Record<string, unknown>;
          const baseUrl = typeof e.baseUrl === "string" ? e.baseUrl.trim() : "";
          if (!baseUrl) continue;
          out.push({
            name:
              typeof e.name === "string" && e.name.trim()
                ? e.name.trim()
                : `Custom ${out.length + 1}`,
            baseUrl,
            model: typeof e.model === "string" ? e.model.trim() : "",
            apiKey:
              (typeof e.apiKey === "string" ? e.apiKey : "") ||
              process.env.CUSTOM_LLM_API_KEY ||
              "",
          });
        }
      } else {
        console.warn("[settings] CUSTOM_LLM_PROVIDERS must be a JSON array — ignoring");
      }
    } catch {
      console.warn("[settings] CUSTOM_LLM_PROVIDERS is not valid JSON — ignoring");
    }
  }
  if (s.customBaseUrl.trim()) {
    out.push({
      name: "Custom",
      baseUrl: s.customBaseUrl.trim(),
      model: s.customModel,
      apiKey: process.env.CUSTOM_LLM_API_KEY || "",
    });
  }
  return out;
}

/** Human-readable auto-chain for the admin probes, with the custom step expanded to endpoint names. */
export function autoChainDisplay(s: Settings): string {
  const customs = getCustomProviders(s);
  return AUTO_CHAIN.map((p) =>
    p === "custom"
      ? customs.length > 0
        ? customs.map((c) => c.name).join(" → ")
        : "custom (not set)"
      : p
  ).join(" → ");
}

export function saveSetting(key: string, value: string) {
  const d = db();
  d
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(key, String(value));
}

export function setSetting(key: string, value: string | number | boolean) {
  saveSetting(key, typeof value === "boolean" ? (value ? "1" : "0") : String(value));
}

export function resetSettings() {
  db().exec(`DELETE FROM settings`);
}

export { now };
