"use client";

import { useState } from "react";
import type { Settings } from "@/lib/settings";
import { ProviderTestPanel } from "@/components/ProviderTestPanel";

export function SettingsClient({ initial }: { initial: Settings }) {
  const [s, setS] = useState<Settings>(initial);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const patch = (k: keyof Settings, v: string | number | boolean) => {
    setS((prev) => ({ ...prev, [k]: v }));
  };

  const save = async () => {
    setPending(true);
    setMessage(null);
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...s }),
    });
    setPending(false);
    if (!res.ok) {
      setMessage("Failed to save settings");
      return;
    }
    const j = await res.json().catch(() => null);
    if (j?.settings) setS(j.settings);
    setMessage("Saved ✓");
    setTimeout(() => setMessage(null), 2000);
  };

  const field =
    "w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]";
  const label = "text-xs text-[var(--text-dim)] mb-1 block";

  return (
    <div className="max-w-2xl">
      <h1 className="mb-2 font-[var(--font-grotesk)] text-2xl font-black">Settings</h1>
      <p className="mb-6 text-xs text-[var(--text-dim)]">
        <code className="rounded bg-[var(--surface-2)] px-1.5 py-0.5">auto</code> tries the free, keyless chain in order and
        uses the first provider that responds. No keys, no signup.
      </p>

      <div className="glass space-y-5 p-5">
        <div>
          <label className={label}>Rewrite provider</label>
          <select
            className={field}
            value={s.rewriteProvider}
            onChange={(e) => patch("rewriteProvider", e.target.value as Settings["rewriteProvider"])}
          >
            <option value="auto">Auto (free keyless chain, best resource use)</option>
            <option value="kilo">Kilo Gateway (keyless)</option>
            <option value="grexlabs">GrexLabs (keyless)</option>
            <option value="ai-horde">AI Horde (anonymous)</option>
            <option value="ollama">Ollama (local, keyless)</option>
            <option value="custom">Custom / local gateway (tunnel)</option>
            <option value="openrouter">OpenRouter (key)</option>
            <option value="huggingface">Hugging Face (token)</option>
            <option value="builtin">Builtin synonymizer (no AI)</option>
          </select>
        </div>

        {(s.rewriteProvider === "auto" || s.rewriteProvider === "kilo") && (
          <>
            <div>
              <label className={label}>Kilo base URL</label>
              <input className={field} value={s.kiloBaseUrl} onChange={(e) => patch("kiloBaseUrl", e.target.value)} />
            </div>
            <div>
              <label className={label}>Kilo model (use a :free route)</label>
              <input className={field} value={s.kiloModel} onChange={(e) => patch("kiloModel", e.target.value)} />
            </div>
          </>
        )}

        {(s.rewriteProvider === "auto" || s.rewriteProvider === "grexlabs") && (
          <>
            <div>
              <label className={label}>GrexLabs base URL</label>
              <input className={field} value={s.grexBaseUrl} onChange={(e) => patch("grexBaseUrl", e.target.value)} />
            </div>
            <div>
              <label className={label}>GrexLabs model</label>
              <input className={field} value={s.grexModel} onChange={(e) => patch("grexModel", e.target.value)} />
            </div>
          </>
        )}

        {s.rewriteProvider === "ollama" && (
          <>
            <div>
              <label className={label}>Ollama base URL</label>
              <input className={field} value={s.ollamaBaseUrl} onChange={(e) => patch("ollamaBaseUrl", e.target.value)} />
            </div>
            <div>
              <label className={label}>Ollama model</label>
              <input className={field} value={s.ollamaModel} onChange={(e) => patch("ollamaModel", e.target.value)} />
            </div>
          </>
        )}
        {s.rewriteProvider === "openrouter" && (
          <div>
            <label className={label}>OpenRouter model</label>
            <input className={field} value={s.openrouterModel} onChange={(e) => patch("openrouterModel", e.target.value)} />
          </div>
        )}
        {s.rewriteProvider === "huggingface" && (
          <div>
            <label className={label}>HF model</label>
            <input className={field} value={s.hfModel} onChange={(e) => patch("hfModel", e.target.value)} />
          </div>
        )}

        {/* Local / custom gateway — any OpenAI-compatible endpoint (Ollama,
            OmniRoute, a tunnel to your home box, etc.) */}
        <div className="rounded-xl border border-dashed border-[var(--border)] p-4">
          <p className="mb-3 text-xs font-semibold text-[var(--text-dim)]">
            Local / custom gateway (OpenAI-compatible)
          </p>
          {(s.rewriteProvider === "custom" || s.rewriteProvider === "auto") && (
            <div className="space-y-3">
              <div>
                <label className={label}>Base URL (e.g. http://192.168.1.50:11434/v1 or a Cloudflare Tunnel URL)</label>
                <input className={field} value={s.customBaseUrl} onChange={(e) => patch("customBaseUrl", e.target.value)} />
              </div>
              <div>
                <label className={label}>Model</label>
                <input className={field} value={s.customModel} onChange={(e) => patch("customModel", e.target.value)} />
              </div>
            </div>
          )}
          <p className="mt-2 text-[11px] text-[var(--text-dim)]">
            Set <code className="rounded bg-[var(--surface-2)] px-1">CUSTOM_LLM_BASE_URL</code> +{" "}
            <code className="rounded bg-[var(--surface-2)] px-1">CUSTOM_LLM_MODEL</code> (and optionally{" "}
            <code className="rounded bg-[var(--surface-2)] px-1">CUSTOM_LLM_API_KEY</code>) for a single gateway — or set{" "}
            <code className="rounded bg-[var(--surface-2)] px-1">CUSTOM_LLM_PROVIDERS</code> to a JSON array of endpoints
            (each with name, baseUrl, model, and optional apiKey) to chain several gateways. A tunnel URL works even
            when the app is hosted.
          </p>
        </div>

        <ProviderTestPanel />

        <div>
          <label className={label}>Rewrite style</label>
          <select
            className={field}
            value={s.rewriteStyle}
            onChange={(e) => patch("rewriteStyle", e.target.value as Settings["rewriteStyle"])}
          >
            <option value="editorial">Editorial</option>
            <option value="casual">Casual</option>
            <option value="news-brief">News brief</option>
          </select>
        </div>

        <div>
          <label className={label}>Full-text extraction threshold (words)</label>
          <input
            type="number"
            min={0}
            className={field}
            value={s.fullTextMinWords}
            onChange={(e) => patch("fullTextMinWords", parseInt(e.target.value, 10) || 0)}
          />
          <p className="mt-1 text-xs text-[var(--text-dim)]">
            Fetch + Readability-extract the linked article when the feed item is under this many words. 0 disables.
          </p>
        </div>

        <div>
          <label className={label}>Skip AI spin under (words)</label>
          <input
            type="number"
            min={0}
            className={field}
            value={s.spinMinWords}
            onChange={(e) => patch("spinMinWords", parseInt(e.target.value, 10) || 0)}
          />
          <p className="mt-1 text-xs text-[var(--text-dim)]">
            Saves tokens: articles shorter than this use the fast builtin synonymizer instead of an LLM call.
          </p>
        </div>

        <div>
          <label className={label}>Media storage</label>
          <select
            className={field}
            value={s.mediaStorage}
            onChange={(e) => patch("mediaStorage", e.target.value as Settings["mediaStorage"])}
          >
            <option value="local">Local (public/media)</option>
            <option value="r2">Cloudflare R2</option>
          </select>
        </div>

        <div className="flex gap-6">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.linkToSource} onChange={(e) => patch("linkToSource", e.target.checked)} className="size-4 accent-[var(--accent)]" />
            Credit source
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.canonicalToSource} onChange={(e) => patch("canonicalToSource", e.target.checked)} className="size-4 accent-[var(--accent)]" />
            Canonical to source
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.autoPublish} onChange={(e) => patch("autoPublish", e.target.checked)} className="size-4 accent-[var(--accent)]" />
            Auto-publish
          </label>
        </div>

        {/* Alerting — notify when a feed run fails. */}
        <div className="rounded-xl border border-dashed border-[var(--border)] p-4">
          <p className="mb-3 text-xs font-semibold text-[var(--text-dim)]">
            Alerting (notify on failed runs)
          </p>
          <div className="space-y-3">
            <div>
              <label className={label}>Telegram bot token (optional)</label>
              <input
                className={field}
                type="password"
                autoComplete="off"
                placeholder={s.telegramBotToken ? "•••••••• (stored — type to replace)" : "123456:ABC…"}
                value={s.telegramBotToken === "••••••••" ? "" : s.telegramBotToken}
                onChange={(e) => patch("telegramBotToken", e.target.value)}
              />
            </div>
            <div>
              <label className={label}>Telegram chat ID (optional)</label>
              <input className={field} value={s.telegramChatId} onChange={(e) => patch("telegramChatId", e.target.value)} />
            </div>
            <div>
              <label className={label}>Generic alert webhook (Slack/Discord/ntfy, optional)</label>
              <input
                className={field}
                type="password"
                autoComplete="off"
                value={s.webhookUrl === "••••••••" ? "" : s.webhookUrl}
                onChange={(e) => patch("webhookUrl", e.target.value)}
                placeholder={s.webhookUrl === "••••••••" ? "•••••••• (stored — type to replace)" : "https://example.com/hooks/alert"}
              />
            </div>
          </div>
          <p className="mt-2 text-[11px] text-[var(--text-dim)]">
            Set Telegram + chat ID for a push alert, or a webhook URL that accepts a JSON POST.
            Both can be empty — failures are still logged to the run history.
          </p>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-3">
        <button
          onClick={save}
          disabled={pending}
          className="btn btn-primary"
        >
          {pending ? "Saving…" : "Save settings"}
        </button>
        {message && <span className="text-sm text-emerald-400">{message}</span>}
      </div>
    </div>
  );
}
