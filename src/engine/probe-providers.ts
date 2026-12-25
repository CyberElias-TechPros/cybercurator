import {
  getSettings,
  getCustomProviders,
  customProviderSlug,
  autoChainDisplay,
  type Provider,
} from "@/lib/settings";
import { safeFetch } from "@/lib/ssrf";

export interface ProviderStatus {
  /** Base provider id; custom endpoints use `custom:<slug>` so each gets its own row. */
  provider: string;
  label: string;
  /** live | offline | not-configured | anonymous | n/a */
  state: string;
  detail: string;
  ms: number | null;
}

const LABELS: Record<Provider, string> = {
  auto: "Auto (keyless chain)",
  kilo: "Kilo Gateway (keyless)",
  grexlabs: "GrexLabs (keyless)",
  "ai-horde": "AI Horde (anonymous)",
  ollama: "Ollama (local)",
  openrouter: "OpenRouter (key)",
  huggingface: "Hugging Face (token)",
  custom: "Custom / local gateway",
  builtin: "Builtin synonymizer",
};

function label(p: string): string {
  return LABELS[p as Provider] ?? p;
}

/** Lightweight reachability probe — no content generation, just GET /models. */
async function pingOpenAICompatible(base: string, timeoutMs = 8000): Promise<{ ok: boolean; ms: number; detail: string }> {
  const t0 = Date.now();
  try {
    // Base URLs are settings (admin-controlled) but may point anywhere;
    // go through the SSRF guard like every other outbound call. Loopback
    // stays allowed: a local Ollama/custom gateway is a legitimate target.
    const res = await safeFetch(`${base.replace(/\/$/, "")}/models`, {
      signal: AbortSignal.timeout(timeoutMs),
      ssrf: { allowLoopback: true },
      maxBytes: 1_000_000,
    });
    const ms = Date.now() - t0;
    if (res.ok) return { ok: true, ms, detail: "online" };
    return { ok: false, ms, detail: `HTTP ${res.status}` };
  } catch (e) {
    console.warn(`[probe] ${base} unreachable: ${(e as Error).message.slice(0, 200)}`);
    // Don't forward raw upstream/DNS error text (can embed URLs/keys) to the UI.
    return { ok: false, ms: Date.now() - t0, detail: "unreachable" };
  }
}

export interface ProbeResult {
  activeProvider: Provider;
  providers: ProviderStatus[];
  probedAt: number;
}

/**
 * Probe every configured provider and report which gateways are live right
 * now. The admin "Test providers" button calls this so an operator can see
 * reachability from the host before committing a feed to a run.
 */
export async function probeProviders(): Promise<ProbeResult> {
  const s = await getSettings();
  const out: ProviderStatus[] = [];

  const push = (p: string, state: string, detail: string, ms: number | null = null, lbl?: string) =>
    out.push({ provider: p, label: lbl ?? label(p), state, detail, ms });

  // Active provider resolution
  const active: Provider = s.rewriteProvider;

  if (active === "auto") {
    push("auto", "configured", `chain: ${autoChainDisplay(s)}`);
  } else {
    push(active, "configured", "active provider");
  }

  // Kilo
  if (s.kiloBaseUrl) {
    const r = await pingOpenAICompatible(s.kiloBaseUrl);
    push("kilo", r.ok ? "live" : "offline", r.detail, r.ms);
  } else push("kilo", "not-configured", "no base URL");

  // GrexLabs
  if (s.grexBaseUrl) {
    const r = await pingOpenAICompatible(s.grexBaseUrl, 12000);
    push("grexlabs", r.ok ? "live" : "offline", r.detail, r.ms);
  } else push("grexlabs", "not-configured", "no base URL");

  // AI Horde
  push("ai-horde", "anonymous", "always available (queued)");

  // Ollama
  if (s.ollamaBaseUrl) {
    const r = await pingOpenAICompatible(s.ollamaBaseUrl);
    push("ollama", r.ok ? "live" : "offline", r.ok ? `${s.ollamaModel}` : r.detail, r.ms);
  } else push("ollama", "not-configured", "no base URL");

  // OpenRouter
  if (process.env.OPENROUTER_API_KEY) {
    push("openrouter", "key-set", s.openrouterModel);
  } else {
    push("openrouter", "no-key", "OPENROUTER_API_KEY not set");
  }

  // HuggingFace
  if (process.env.HF_API_TOKEN) {
    push("huggingface", "token-set", s.hfModel);
  } else {
    push("huggingface", "no-token", "HF_API_TOKEN not set");
  }

  // Custom gateways: the CUSTOM_LLM_PROVIDERS chain (in order), then the
  // single legacy gateway. Each endpoint gets its own probe row.
  const customs = getCustomProviders(s);
  if (customs.length === 0) {
    push("custom", "not-configured", "set CUSTOM_LLM_BASE_URL or CUSTOM_LLM_PROVIDERS");
  } else {
    for (const cp of customs) {
      const r = await pingOpenAICompatible(cp.baseUrl, 10000);
      push(
        `custom:${customProviderSlug(cp.name)}`,
        r.ok ? "live" : "offline",
        r.ok ? cp.model || "custom" : r.detail,
        r.ms,
        `Custom · ${cp.name}`
      );
    }
  }

  // Builtin
  push("builtin", "live", "deterministic synonymizer, always available");

  return { activeProvider: active, providers: out, probedAt: Date.now() };
}
