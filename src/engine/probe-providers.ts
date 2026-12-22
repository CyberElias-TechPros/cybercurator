import { getSettings, type Provider, AUTO_CHAIN } from "@/lib/settings";
import { safeFetch } from "@/lib/ssrf";

export interface ProviderStatus {
  provider: Provider;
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

function label(p: Provider): string {
  return LABELS[p] ?? p;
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
  const s = getSettings();
  const out: ProviderStatus[] = [];

  const push = (p: Provider, state: string, detail: string, ms: number | null = null) =>
    out.push({ provider: p, label: label(p), state, detail, ms });

  // Active provider resolution
  const active: Provider = s.rewriteProvider;

  if (active === "auto") {
    push("auto", "configured", `chain: ${AUTO_CHAIN.join(" → ")}`);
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

  // Custom / local gateway
  if (s.customBaseUrl) {
    const r = await pingOpenAICompatible(s.customBaseUrl, 10000);
    push("custom", r.ok ? "live" : "offline", r.ok ? s.customModel || "custom" : r.detail, r.ms);
  } else {
    push("custom", "not-configured", "set CUSTOM_LLM_BASE_URL to use a local gateway");
  }

  // Builtin
  push("builtin", "live", "deterministic synonymizer, always available");

  return { activeProvider: active, providers: out, probedAt: Date.now() };
}
