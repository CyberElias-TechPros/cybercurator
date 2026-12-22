"use client";

import { useEffect, useState } from "react";
import { ProviderTestPanel } from "@/components/ProviderTestPanel";
import { formatRelative } from "@/lib/utils";

interface ProviderRow {
  provider: string;
  total: number;
  ok: number;
  errors: number;
  successRate: number | null;
  avgMs: number | null;
  lastUsed: number | null;
}

interface Stats {
  windowMinutes: number;
  providers: ProviderRow[];
  recentFailures: { provider: string; detail: string | null; created_at: number }[];
}

export function ProvidersClient() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [windowMin, setWindowMin] = useState(60);
  const [loading, setLoading] = useState(false);

  const load = async (w: number) => {
    setLoading(true);
    const res = await fetch(`/api/providers/stats?window=${w}`);
    if (res.ok) setStats(await res.json());
    setLoading(false);
  };

  useEffect(() => {
    // Window-filtered reload: fetching when windowMin changes is the
    // intended sync with the stats API (load is re-created per render).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(windowMin);
  }, [windowMin]);

  const rateColor = (r: number | null) =>
    r == null ? "text-[var(--text-dim)]" : r >= 90 ? "text-emerald-400" : r >= 60 ? "text-amber-400" : "text-red-400";

  return (
    <div className="space-y-6">
      {/* Reachability (live ping of each gateway) */}
      <section className="glass p-5">
        <h2 className="mb-3 text-sm font-semibold tracking-widest text-[var(--text-dim)] uppercase">
          Gateway reachability
        </h2>
        <ProviderTestPanel />
      </section>

      {/* Success / failure dashboard */}
      <section className="glass p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-widest text-[var(--text-dim)] uppercase">
            Spin delivery by provider
          </h2>
          <div className="flex gap-1 text-xs">
            {([
              { label: "1h", min: 60 },
              { label: "6h", min: 360 },
              { label: "24h", min: 1440 },
              { label: "30d", min: 43200 },
            ] as const).map(({ label, min: h }) => (
              <button
                key={h}
                onClick={() => setWindowMin(h)}
                className={`rounded border px-2 py-1 transition ${
                  windowMin === h
                    ? "border-[var(--accent)] text-[var(--accent-2)]"
                    : "border-[var(--border)] text-[var(--text-dim)] hover:border-[var(--accent)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading && <p className="py-6 text-center text-sm text-[var(--text-dim)]">Loading…</p>}

        {!loading && stats && stats.providers.length === 0 && (
          <p className="py-6 text-center text-sm text-[var(--text-dim)]">
            No spins recorded in this window yet. Run a feed to populate the dashboard.
          </p>
        )}

        {!loading && stats && stats.providers.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-xs text-[var(--text-dim)]">
                <th className="py-2 text-left font-medium">Provider</th>
                <th className="py-2 text-right font-medium">Spins</th>
                <th className="py-2 text-right font-medium">Success</th>
                <th className="py-2 text-right font-medium">Rate</th>
                <th className="py-2 text-right font-medium">Avg ms</th>
                <th className="py-2 text-right font-medium">Last used</th>
              </tr>
            </thead>
            <tbody>
              {stats.providers.map((p) => (
                <tr key={p.provider} className="border-b border-[var(--border)]/40">
                  <td className="py-2.5 font-medium">{p.provider}</td>
                  <td className="py-2.5 text-right text-[var(--text-dim)]">{p.total}</td>
                  <td className="py-2.5 text-right">
                    <span className="text-emerald-400">{p.ok}</span>
                    {p.errors > 0 && <span className="ml-1 text-red-400">/{p.errors}✗</span>}
                  </td>
                  <td className={`py-2.5 text-right font-semibold ${rateColor(p.successRate)}`}>
                    {p.successRate != null ? `${p.successRate}%` : "—"}
                  </td>
                  <td className="py-2.5 text-right text-[var(--text-dim)]">
                    {p.avgMs != null ? `${p.avgMs}` : "—"}
                  </td>
                  <td className="py-2.5 text-right text-xs text-[var(--text-dim)]">
                    {p.lastUsed ? formatRelative(p.lastUsed) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Recent failures */}
        {stats && stats.recentFailures.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-semibold tracking-widest text-[var(--text-dim)] uppercase">
              Recent failures
            </p>
            <ul className="space-y-1.5 text-xs text-[var(--text-dim)]">
              {stats.recentFailures.map((f, i) => (
                <li key={i} className="flex items-center justify-between gap-3">
                  <span className="truncate">
                    <span className="font-medium text-[var(--text)]">{f.provider}</span> —{" "}
                    {f.detail ?? "unknown error"}
                  </span>
                  <span className="shrink-0 text-[10px]">{f.created_at ? formatRelative(f.created_at) : ""}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
