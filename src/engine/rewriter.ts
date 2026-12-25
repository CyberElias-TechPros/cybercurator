import {
  getSettings,
  getCustomProviders,
  customProviderSlug,
  type Provider,
  AUTO_CHAIN,
} from "@/lib/settings";
import { wordCount, sanitizeHtml } from "@/lib/utils";
import { recordProviderStat } from "@/lib/db";
import { readResponseTextCapped, safeFetch } from "@/lib/ssrf";
import { sha256 } from "@/lib/crypto";
import { builtinSpin } from "./synonymizer";

export interface RewriteResult {
  title: string;
  contentHtml: string;
  provider: string;
  model: string;
  /** true when the LLM actually rewrote the content; false when the short
   *  article used the fast builtin synonymizer instead. */
  spun: boolean;
}

/**
 * A rewriter can be asked to honor a per-feed preferred provider. When set,
 * that provider is tried first (with the global chain as fallback), so one
 * feed can always spin locally while others use the keyless gateways.
 */
export interface RewriteOpts {
  preferredProvider?: Provider | null;
}

// ── Per-provider circuit breaker + exact-match spin cache ─────────────────
// Synthesized from llm-cost-gateway / ai-gateway: after N consecutive
// failures a provider is "opened" (skipped) for M seconds, then half-opened
// to probe once; repeated success closes it. This keeps the auto chain from
// hammering a gateway that's rate-limiting us (429s) and lets it recover.
// The exact-match cache re-uses a finished spin when the same article is
// re-spun (a re-run or a republished item) at zero LLM cost.

const BREAKER = new Map<string, { failures: number; openUntil: number }>();
const CACHE_MAX = 500;
const CACHE = new Map<string, { key: string; title: string; html: string; provider: string; model: string }>();
const cacheKey = (title: string, html: string, style: string) =>
  // Full-content SHA-256. The previous 32-bit hash over only the first 2000
  // chars collided easily (birthday bound ~65k entries) and ignored every
  // character after position 2000, so distinct articles could be served
  // another article's cached rewrite.
  sha256(`${style}\u0000${title}\u0000${html.length}\u0000${html}`);

function breakerOpen(provider: string): boolean {
  const b = BREAKER.get(provider);
  return !!b && b.openUntil > Date.now();
}
function breakerFail(provider: string) {
  const b = BREAKER.get(provider) ?? { failures: 0, openUntil: 0 };
  b.failures += 1;
  if (b.failures >= 3) {
    b.openUntil = Date.now() + 10 * 60_000; // open for 10 minutes
    b.failures = 0;
  }
  BREAKER.set(provider, b);
}
function breakerSuccess(provider: string) {
  BREAKER.delete(provider); // any success resets the breaker
}

const STYLE_INSTRUCTIONS: Record<string, string> = {
  editorial:
    "Write like a polished, neutral editor: clear, engaging, no fluff, no clickbait. " +
    "Open with a compelling lede, use H2 section headers where the content naturally splits, " +
    "keep every fact, number, name and direct quote exactly as in the source.",
  casual:
    "Write conversationally, like an informed friend explaining the story. Keep facts, names " +
    "and quotes exact. Use short paragraphs and a warm tone.",
  "news-brief":
    "Write a tight news brief: inverted pyramid, most important first, short paragraphs, " +
    "neutral tone. Keep every fact, number and name exact.",
};

function systemPrompt(style: string): string {
  return (
    "You are a professional content editor curating articles for a blog.\n" +
    `STYLE: ${STYLE_INSTRUCTIONS[style] ?? STYLE_INSTRUCTIONS.editorial}\n` +
    "HARD RULES:\n" +
    "1. Rewrite the article in your own words — do not copy sentences wholesale.\n" +
    "2. Preserve ALL facts: numbers, dates, names, quotes (keep quotes verbatim inside blockquote).\n" +
    "3. Preserve ALL <img> tags EXACTLY as given (URLs must not change), and keep the same <a href> links.\n" +
    "4. Output semantic HTML only: <p>, <h2>, <h3>, <ul>, <ol>, <li>, <blockquote>, <a>, <strong>, <em>, <img>, <br>. No scripts, no style, no divs with classes.\n" +
    "5. End with nothing else — output the rewritten HTML body only, no preamble, no code fences.\n" +
    "6. The rewritten title must be a new, compelling headline (max ~60 chars), still accurate."
  );
}

function userPrompt(title: string, contentHtml: string, sourceUrl: string | null): string {
  const body = contentHtml.slice(0, 24_000); // protect context window
  return (
    `HEADLINE: ${title}\n` +
    (sourceUrl ? `SOURCE URL: ${sourceUrl}\n` : "") +
    `ARTICLE HTML TO REWRITE:\n${body}`
  );
}

// ── Provider call helpers ────────────────────────────────────────────────

interface ChatOut {
  title: string;
  html: string;
}

/** Normalise an OpenAI-compatible chat response. Some gateways put the reply
 *  in `reasoning` when `content` is null (reasoning models). */
function parseChatResponse(raw: unknown): ChatOut {
  const json = raw as {
    choices?: { message?: { content?: string | null; reasoning?: string | null } }[];
  };
  const msg = json.choices?.[0]?.message;
  const text = (msg?.content ?? msg?.reasoning ?? "").trim();
  if (!text) throw new Error("Empty completion");
  return parseChatReply(text);
}

/** LLMs sometimes wrap the article in a TITLE: line or markdown fences — normalise. */
function parseChatReply(raw: string): ChatOut {
  let text = raw.trim();
  text = text.replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/, "");

  let title = "";
  const titleMatch = text.match(/^(?:HEADLINE|TITLE)\s*:\s*(.{4,120})\s*$/im);
  if (titleMatch) {
    title = titleMatch[1].replace(/^["'\u201c]|\u201d["'\u201d]$/g, "").trim();
    text = text.slice(0, titleMatch.index) + text.slice((titleMatch.index ?? 0) + titleMatch[0].length);
  }
  const html = text.trim();
  if (!html || wordCount(html) < 20) {
    throw new Error("LLM returned too little content");
  }
  return { title, html };
}

/** Call any OpenAI-compatible /chat/completions endpoint. */
async function chatOpenAICompatible(
  name: string,
  baseUrl: string,
  model: string,
  system: string,
  user: string,
  opts: { headers?: Record<string, string>; timeoutMs?: number; allowLoopback?: boolean } = {}
): Promise<ChatOut> {
  const res = await safeFetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(opts.headers ?? {}) },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0.4,
      stream: false,
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
    // A local/self-hosted gateway (Ollama, OmniRoute, a tunnel) is allowed
    // to be loopback; public gateways are not.
    ssrf: { allowLoopback: opts.allowLoopback ?? (name === "Ollama" || name === "Custom") },
    maxBytes: 5_000_000,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${name} HTTP ${res.status}: ${text.slice(0, 160)}`);
  }
  const json = JSON.parse(await readResponseTextCapped(res, 5_000_000)) as unknown;
  return parseChatResponse(json);
}

// ── Keyless providers ────────────────────────────────────────────────────

async function chatKilo(base: string, model: string, system: string, user: string): Promise<ChatOut> {
  return chatOpenAICompatible("Kilo", base, model, system, user, { timeoutMs: 120_000 });
}

async function chatGrex(base: string, model: string, system: string, user: string): Promise<ChatOut> {
  // GrexLabs keyless routes can be slow (shared anonymous capacity) —
  // capped at 120s so one provider can't eat the whole platform budget.
  return chatOpenAICompatible("GrexLabs", base, model, system, user, { timeoutMs: 120_000 });
}

/** AI Horde: anonymous key, async polling. Slow but fully free. */
async function chatHorde(base: string, system: string, user: string): Promise<ChatOut> {
  const apiKey = "0000000000"; // anonymous
  const prompt = `${system}\n\n${user}`;

  const submit = await safeFetch(`${base}/api/v2/generate/text/async`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: apiKey },
    body: JSON.stringify({
      prompt,
      params: { max_length: 4096, temperature: 0.4, frequency_penalty: 1.15 },
      models: [],
      nsfw: false,
    }),
    signal: AbortSignal.timeout(30_000),
    maxBytes: 1_000_000,
  });
  if (!submit.ok) throw new Error(`AI Horde submit HTTP ${submit.status}`);
  const sub = JSON.parse(await readResponseTextCapped(submit, 1_000_000)) as { id?: string };
  if (!sub.id) throw new Error("AI Horde: no job id");

  // Poll for up to ~2 minutes (24 × 5s). AI Horde anonymous jobs routinely
  // take longer than any serverless function allows; two minutes is the
  // practical ceiling and the chain falls through to faster providers
  // instead of burning the whole request budget here.
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 5_000));
    const chk = await safeFetch(`${base}/api/v2/generate/check/${sub.id}`, {
      signal: AbortSignal.timeout(20_000),
      maxBytes: 1_000_000,
    });
    const cj = JSON.parse(await readResponseTextCapped(chk, 1_000_000)) as {
      done?: boolean;
      responses?: { text?: string }[];
      status?: string;
    };
    if (cj.done && cj.responses?.[0]?.text) {
      const text = cj.responses[0].text;
      // horde may wrap in its own markdown; strip a leading "model name:" line
      const cleaned = text.replace(/^.*?(?=\n)/, "").trim() || text;
      return parseChatReply(cleaned);
    }
    if (cj.status === "cancelled" || cj.status === "failed") {
      throw new Error(`AI Horde job ${cj.status}`);
    }
  }
  throw new Error("AI Horde: timed out waiting for workers");
}

// ── Local / key-based providers ──────────────────────────────────────────

async function chatOllama(base: string, model: string, system: string, user: string): Promise<ChatOut> {
  return chatOpenAICompatible("Ollama", base, model, system, user, { timeoutMs: 180_000 });
}

async function chatOpenRouter(key: string, model: string, system: string, user: string): Promise<ChatOut> {
  if (!key) throw new Error("OPENROUTER_API_KEY not set");
  return chatOpenAICompatible("OpenRouter", "https://openrouter.ai/api/v1", model, system, user, {
    headers: {
      Authorization: `Bearer ${key}`,
      "HTTP-Referer": "https://github.com/cybercurator",
      "X-Title": "APK Vault",
    },
    timeoutMs: 120_000,
  });
}

async function chatCustom(
  base: string,
  model: string,
  apiKey: string,
  system: string,
  user: string
): Promise<ChatOut> {
  // A local/self-hosted OpenAI-compatible gateway (Ollama, OmniRoute, a
  // tunnel to a home box, etc.). No key needed unless the gateway demands one.
  if (!base) throw new Error("custom gateway base URL not set");
  const key = apiKey || process.env.CUSTOM_LLM_API_KEY || "";
  return chatOpenAICompatible("Custom", base, model || "gpt-4o-mini", system, user, {
    headers: key ? { Authorization: `Bearer ${key}` } : {},
    timeoutMs: 180_000,
  });
}

async function chatHuggingFace(token: string, model: string, system: string, user: string): Promise<ChatOut> {
  if (!token) throw new Error("HF_API_TOKEN not set");
  const res = await safeFetch(`https://api-inference.huggingface.co/models/${encodeURIComponent(model)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      inputs: [[{ role: "system", content: system }, { role: "user", content: user }]],
      parameters: { temperature: 0.4, max_new_tokens: 4096, do_sample: true },
    }),
    signal: AbortSignal.timeout(120_000),
    maxBytes: 5_000_000,
  });
  if (!res.ok) throw new Error(`HuggingFace HTTP ${res.status}`);
  const json = JSON.parse(await readResponseTextCapped(res, 5_000_000)) as { [k: string]: { [k: string]: string }[] };
  const text = String(Object.values(json)[0]?.[0] ?? "");
  return parseChatReply(text);
}

// ── Provider chain ───────────────────────────────────────────────────────

/**
 * Ordered list of providers to try. "auto" walks the free/keyless chain
 * first (least resource, no cost, no keys), then local Ollama, then the
 * key-based gateways, and finally the deterministic builtin synonymizer.
 * A per-feed preferred provider is tried before the rest of the chain.
 */
function providerChain(
  provider: Provider,
  preferred: Provider | null | undefined
): Provider[] {
  let chain: Provider[];
  switch (provider) {
    case "kilo":
      chain = ["kilo", ...AUTO_CHAIN.filter((p) => p !== "kilo")];
      break;
    case "grexlabs":
      chain = ["grexlabs", ...AUTO_CHAIN.filter((p) => p !== "grexlabs")];
      break;
    case "ai-horde":
      chain = ["ai-horde", ...AUTO_CHAIN.filter((p) => p !== "ai-horde")];
      break;
    case "ollama":
      chain = ["ollama", ...AUTO_CHAIN.filter((p) => p !== "ollama")];
      break;
    case "openrouter":
      chain = ["openrouter", ...AUTO_CHAIN.filter((p) => p !== "openrouter")];
      break;
    case "huggingface":
      chain = ["huggingface", ...AUTO_CHAIN.filter((p) => p !== "huggingface")];
      break;
    case "custom":
      chain = ["custom", ...AUTO_CHAIN.filter((p) => p !== "custom")];
      break;
    case "builtin":
      chain = ["builtin"];
      break;
    case "auto":
    default:
      chain = [...AUTO_CHAIN];
  }
  // A per-feed preferred provider leads the chain (unless it is the same as
  // the first entry, or the chain is pinned to builtin only).
  if (preferred && preferred !== "builtin" && chain[0] !== preferred && chain.length > 1) {
    chain = [preferred, ...chain.filter((p) => p !== preferred)];
  }
  return chain;
}

/**
 * The rewrite stage of the curation pipeline.
 *
 * "auto" mode walks the chain and uses the first provider that succeeds —
 * this is the "most free, least resource" default: Kilo's `:free` routes
 * are anonymous and need no key, GrexLabs `auto:free` is keyless, AI Horde
 * is anonymous, and Ollama is free local inference. The builtin synonymizer
 * guarantees the pipeline never blocks on AI.
 */
export async function rewrite(
  title: string,
  contentHtml: string,
  sourceUrl: string | null,
  opts: RewriteOpts = {}
): Promise<RewriteResult> {
  const s = await getSettings();
  const system = systemPrompt(s.rewriteStyle);
  const user = userPrompt(title, contentHtml, sourceUrl);

  // Resource saving: skip the AI entirely for very short articles.
  const words = wordCount(contentHtml);
  if (s.spinMinWords > 0 && words < s.spinMinWords) {
    const spun = builtinSpin({ title, contentHtml, guid: title + sourceUrl });
    return { title: spun.title, contentHtml: sanitizeHtml(spun.contentHtml), provider: "builtin", model: "synonymizer", spun: false };
  }

  const chain = providerChain(s.rewriteProvider, opts.preferredProvider);
  const attempts: string[] = [];

  // Exact-match spin cache: if we already spun this same article (style +
  // title + body), serve it at zero LLM cost. A big free-tier saver.
  const cKey = cacheKey(title, contentHtml, s.rewriteStyle);
  const cached = CACHE.get(cKey);
  if (cached) {
    await recordProviderStat(cached.provider, cached.model, "ok");
    return { title: cached.title, contentHtml: cached.html, provider: cached.provider + " (cached)", model: cached.model, spun: true };
  }

  for (const p of chain) {
    if (breakerOpen(p) && p !== "builtin") {
      attempts.push(`${p}: cooling down`);
      continue; // skip a provider currently in its breaker-open window
    }
    const providerStartedAt = Date.now();
    try {
      let out!: ChatOut;
      let customHit: { name: string; slug: string; model: string } | null = null;
      switch (p) {
        case "kilo":
          out = await chatKilo(s.kiloBaseUrl, s.kiloModel, system, user);
          break;
        case "grexlabs":
          out = await chatGrex(s.grexBaseUrl, s.grexModel, system, user);
          break;
        case "ai-horde":
          out = await chatHorde(s.hordeUrl, system, user);
          break;
        case "ollama":
          out = await chatOllama(s.ollamaBaseUrl, s.ollamaModel, system, user);
          break;
        case "custom": {
          // Sub-chain: every configured custom gateway, in order, until one
          // answers. The legacy single gateway (if any) is the last entry.
          const customs = getCustomProviders(s);
          if (customs.length === 0) {
            throw new Error(
              "no custom gateway configured (set CUSTOM_LLM_BASE_URL or CUSTOM_LLM_PROVIDERS)"
            );
          }
          let lastErr: Error | null = null;
          for (const cp of customs) {
            try {
              out = await chatCustom(cp.baseUrl, cp.model, cp.apiKey, system, user);
              customHit = {
                name: cp.name,
                slug: customProviderSlug(cp.name),
                model: cp.model || "gpt-4o-mini",
              };
              lastErr = null;
              break;
            } catch (e) {
              lastErr = e as Error;
              attempts.push(
                `custom:${customProviderSlug(cp.name)}: ${lastErr.message.slice(0, 100)}`
              );
            }
          }
          if (lastErr) throw lastErr;
          break;
        }
        case "openrouter":
          out = await chatOpenRouter(process.env.OPENROUTER_API_KEY ?? "", s.openrouterModel, system, user);
          break;
        case "huggingface":
          out = await chatHuggingFace(process.env.HF_API_TOKEN ?? "", s.hfModel, system, user);
          break;
        case "builtin": {
          const spun = builtinSpin({ title, contentHtml, guid: title + sourceUrl });
          return { title: spun.title, contentHtml: sanitizeHtml(spun.contentHtml), provider: "builtin", model: "synonymizer", spun: true };
        }
        default:
          continue;
      }
      const modelName: Record<string, string> = {
        kilo: s.kiloModel,
        grexlabs: s.grexModel,
        "ai-horde": "anonymous",
        ollama: s.ollamaModel,
        openrouter: s.openrouterModel,
        huggingface: s.hfModel,
        custom: s.customModel || "custom",
      };
      const model =
        p === "custom" && customHit ? customHit.model : modelName[p] ?? p;
      const statProvider =
        p === "custom" && customHit ? `custom:${customHit.slug}` : p;
      await recordProviderStat(statProvider, model, "ok", Date.now() - providerStartedAt);
      const result: RewriteResult = {
        title: out.title || title,
        contentHtml: sanitizeHtml(out.html),
        provider: p === "custom" && customHit ? `Custom (${customHit.name})` : p,
        model,
        spun: true,
      };
      breakerSuccess(p);
      CACHE.set(cKey, { key: cKey, title: result.title, html: result.contentHtml, provider: result.provider, model });
      if (CACHE.size > CACHE_MAX) {
        // simple FIFO eviction of the oldest entries
        const first = CACHE.keys().next().value;
        if (first !== undefined) CACHE.delete(first);
      }
      return result;
    } catch (e) {
      const errMsg = (e as Error).message.slice(0, 120);
      attempts.push(`${p}: ${errMsg}`);
      console.warn(`[rewrite] ${p} failed → ${attempts[attempts.length - 1]}`);
      await recordProviderStat(p, null, "error", Date.now() - providerStartedAt, errMsg);
      breakerFail(p);
      continue;
    }
  }

  // Everything failed — always land on the builtin synonymizer so the post
  // is never blocked on AI. NOTE: `provider` is shown publicly on the post
  // page, so upstream error text goes to the server log only, never into
  // the stored/public string.
  console.warn(`[rewrite] all LLM providers failed (${attempts.join("; ")}) → builtin fallback`);
  const spun = builtinSpin({ title, contentHtml, guid: title + sourceUrl });
  return {
    title: spun.title,
    contentHtml: sanitizeHtml(spun.contentHtml),
    provider: "builtin (fallback)",
    model: "synonymizer",
    spun: true,
  };
}

export { wordCount };
