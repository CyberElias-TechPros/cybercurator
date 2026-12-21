"use client";

import { useState } from "react";

interface ProviderStatus {
  provider: string;
  label: string;
  state: string;
  detail: string;
  ms: number | null;
}

interface ProbeResult {
  activeProvider: string;
  providers: ProviderStatus[];
  probedAt: number;
}

/**
 * The "provider test" panel: pings every configured gateway and shows which
 * are live right now, so an operator can confirm reachability from the host
 * before committing a feed to a run.
 */
export function ProviderTestPanel() {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<ProbeResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setTesting(true);
    setError(null);
    try {
      const res = await fetch("/api/providers");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: ProbeResult = await res.json();
      setResult(json);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const dot: Record<string, string> = {
    live: "bg-emerald-400",
    online: "bg-emerald-400",
    "key-set": "bg-amber-400",
    "token-set": "bg-amber-400",
    anonymous: "bg-sky-400",
    offline: "bg-red-400",
    "not-configured": "bg-zinc-500",
    "no-key": "bg-zinc-500",
    "no-token": "bg-zinc-500",
    configured: "bg-sky-400",
  };

  return (
    <div className="mt-6">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold">Provider reachability</p>
        <button
          onClick={run}
          disabled={testing}
          className="rounded-lg border border-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-2)] transition hover:bg-[var(--accent)]/10 disabled:opacity-40"
        >
          {testing ? "Testing…" : "Test providers"}
        </button>
      </div>

      {error && <p className="mb-2 text-xs text-red-400">{error}</p>}

      {result && (
        <div className="glass divide-y divide-[var(--border)]">
          <p className="px-4 py-2 text-[11px] text-[var(--text-dim)]">
            Active: <span className="font-medium text-[var(--text)]">{result.activeProvider}</span> ·{" "}
            {new Date(result.probedAt).toLocaleTimeString()}
          </p>
          {result.providers.map((p) => (
            <div key={p.provider} className="flex items-center justify-between px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className={`size-2 rounded-full ${dot[p.state] ?? "bg-zinc-500"}`} />
                <span className="font-medium">{p.label}</span>
                {p.ms != null && <span className="text-[10px] text-[var(--text-dim)]">{p.ms}ms</span>}
              </div>
              <div className="text-[var(--text-dim)]">
                {p.state === "offline" ? `offline — ${p.detail}` : p.detail}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
