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

function envFor(key: string): string | undefined {
  const e = process.env;
  switch (key) {
    case "rewriteProvider":
      return e.REWRITE_PROVIDER;
    case "kiloBaseUrl":
      return e.KILO_BASE_URL;
    case "kiloModel":
      return e.KILO_MODEL;
    case "grexBaseUrl":
      return e.GREX_BASE_URL;
    case "grexModel":
      return e.GREX_MODEL;
    case "hordeUrl":
      return e.AIHORDE_URL;
    case "ollamaBaseUrl":
      return e.OLLAMA_BASE_URL;
    case "ollamaModel":
      return e.OLLAMA_MODEL;
    case "openrouterModel":
      return e.OPENROUTER_MODEL;
    case "hfModel":
      return e.HF_MODEL;
    case "customBaseUrl":
      return e.CUSTOM_LLM_BASE_URL;
    case "customModel":
      return e.CUSTOM_LLM_MODEL;
    case "rewriteStyle":
      return e.REWRITE_STYLE;
    case "linkToSource":
      return e.LINK_TO_SOURCE;
    case "canonicalToSource":
      return e.CANONICAL_TO_SOURCE;
    case "fullTextMinWords":
      return e.FULLTEXT_MIN_WORDS;
    case "mediaStorage":
      return e.MEDIA_STORAGE;
    case "autoPublish":
      return e.AUTO_PUBLISH;
    case "spinMinWords":
      return e.SPIN_MIN_WORDS;
    case "telegramBotToken":
      return e.TELEGRAM_BOT_TOKEN;
    case "telegramChatId":
      return e.TELEGRAM_CHAT_ID;
    case "webhookUrl":
      return e.ALERT_WEBHOOK_URL;
  }
  return undefined;
}

export function getSettings(): Settings {
  const d = db();
  const rows = d.prepare("SELECT key, value FROM settings").all() as {
    key: string;
    value: string;
  }[];
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));

  const raw: Record<string, string> = {};
  for (const key of Object.keys(DEFAULTS)) {
    raw[key] = stored[key] ?? envFor(key) ?? DEFAULTS[key];
  }

  return {
    rewriteProvider: (raw.rewriteProvider as Provider) || "auto",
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
    rewriteStyle: (raw.rewriteStyle as Settings["rewriteStyle"]) || "editorial",
    linkToSource: raw.linkToSource !== "0",
    canonicalToSource: raw.canonicalToSource !== "0",
    fullTextMinWords: Math.max(0, parseInt(raw.fullTextMinWords, 10) || 0),
    mediaStorage: raw.mediaStorage === "r2" ? "r2" : "local",
    autoPublish: raw.autoPublish === "1",
    spinMinWords: Math.max(0, parseInt(raw.spinMinWords, 10) || 0),
    telegramBotToken: raw.telegramBotToken,
    telegramChatId: raw.telegramChatId,
    webhookUrl: raw.webhookUrl,
  };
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
  saveSetting(key, String(value));
}

export function resetSettings() {
  db().exec(`DELETE FROM settings`);
}

export { now };
