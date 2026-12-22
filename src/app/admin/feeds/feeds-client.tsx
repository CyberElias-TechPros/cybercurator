"use client";

import Link from "next/link";
import { useState } from "react";
import { formatRelative } from "@/lib/utils";
import { FeedsActions } from "./actions";

export interface FeedItem {
  id: number;
  name: string;
  url: string;
  category: string;
  interval_minutes: number;
  max_items: number;
  active: number;
  preferred_provider: string | null;
  last_run_at: number | null;
  last_error: string | null;
}

const PROVIDER_OPTIONS = [
  { value: "", label: "Global (auto chain)" },
  { value: "kilo", label: "Kilo (keyless)" },
  { value: "grexlabs", label: "GrexLabs (keyless)" },
  { value: "ai-horde", label: "AI Horde (anon)" },
  { value: "ollama", label: "Ollama (local)" },
  { value: "custom", label: "Custom / local gateway" },
  { value: "openrouter", label: "OpenRouter (key)" },
  { value: "huggingface", label: "Hugging Face" },
  { value: "builtin", label: "Builtin (no AI)" },
];

const STARTER_FEEDS = [
  { name: "9to5Google", url: "https://9to5google.com/feed", category: "Apps" },
  { name: "Android Police", url: "https://www.androidpolice.com/feed/", category: "Apps" },
  { name: "Android Authority", url: "https://www.androidauthority.com/feed", category: "Apps" },
  { name: "XDA Developers", url: "https://www.xda-developers.com/feed", category: "Tech" },
  { name: "TouchArcade", url: "https://toucharcade.com/feed", category: "Games" },
  { name: "Nintendo Life", url: "https://www.nintendolife.com/feed", category: "Games" },
];

/**
 * Client-side portion of the feeds admin page: the add-feed form and the
 * per-feed preferred-provider picker (a server component can't use useState).
 */
export function FeedsClient({ feeds }: { feeds: FeedItem[] }) {
  const categories = [...new Set(feeds.map((f) => f.category).filter(Boolean))] as string[];

  return (
    <>
      <div className="mb-6">
        <AddFeedForm categories={categories} />
      </div>
      <StarterFeeds />

      <div className="glass divide-y divide-[var(--border)]">
        {feeds.length === 0 && (
          <p className="p-5 text-sm text-[var(--text-dim)]">
            No feeds yet. Add your first RSS or Atom feed above.
          </p>
        )}
        {feeds.map((f) => (
          <div key={f.id} className="flex items-start justify-between gap-4 px-5 py-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span
                  className={`size-2 rounded-full ${f.active ? "bg-emerald-400" : "bg-zinc-500"}`}
                  title={f.active ? "active" : "paused"}
                />
                <p className="truncate font-medium">{f.name}</p>
                <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] text-[var(--text-dim)]">
                  {f.category}
                </span>
              </div>
              <p className="mt-1 truncate text-xs text-[var(--text-dim)]">
                {f.url} · every {f.interval_minutes} min · max {f.max_items}
              </p>
              <div className="mt-1.5 flex items-center gap-2 text-xs">
                <span className="text-[var(--text-dim)]">spin:</span>
                <PreferredProvider feedId={f.id} value={f.preferred_provider ?? ""} />
              </div>
              {f.last_error && <p className="mt-1 text-xs text-red-400">{f.last_error}</p>}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2 text-xs">
              <span className="text-[var(--text-dim)]">
                {f.last_run_at ? `last: ${formatRelative(f.last_run_at)}` : "never"}
              </span>
              <Link
                href={`/admin/posts?feedId=${f.id}`}
                className="rounded border border-[var(--border)] px-2 py-1 transition hover:border-[var(--accent)]"
              >
                Posts
              </Link>
              <FeedsActions feedId={f.id} active={!!f.active} name={f.name} />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function StarterFeeds() {
  const [adding, setAdding] = useState<string | null>(null);
  const add = async (f: (typeof STARTER_FEEDS)[number]) => {
    setAdding(f.url);
    try {
      await fetch("/api/feeds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(f),
      });
      window.location.reload();
    } catch {
      setAdding(null);
    }
  };
  return (
    <div className="mb-6">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-dim)]">
        Starter feeds — one-click add
      </p>
      <div className="flex flex-wrap gap-2">
        {STARTER_FEEDS.map((f) => (
          <button
            key={f.url}
            type="button"
            disabled={adding !== null}
            onClick={() => add(f)}
            className="btn btn-outline btn-sm"
          >
            {adding === f.url ? "Adding…" : `+ ${f.name}`}
          </button>
        ))}
      </div>
    </div>
  );
}

function AddFeedForm({ categories }: { categories: string[] }) {
  const [preferred, setPreferred] = useState("");
  return (
    <form method="post" action="/api/feeds" className="flex flex-wrap items-center gap-2">
      <input
        type="url"
        name="url"
        required
        placeholder="https://example.com/feed.xml"
        className="w-56 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
      />
      <input
        type="text"
        name="name"
        placeholder="Name (optional)"
        className="w-40 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
      />
      <input
        type="text"
        name="category"
        placeholder="Category"
        list="cat-list"
        className="w-24 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
      />
      <datalist id="cat-list">
        {categories.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <select
        name="preferred_provider"
        value={preferred}
        onChange={(e) => setPreferred(e.target.value)}
        className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-2 text-xs text-[var(--text-dim)] outline-none focus:border-[var(--accent)]"
      >
        {PROVIDER_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <button
        type="submit"
        className="btn btn-primary"
      >
        Add feed
      </button>
    </form>
  );
}

/**
 * Per-feed preferred-provider picker. Empty value means "use the global
 * auto chain"; any other value pins this feed to that provider.
 */
export function PreferredProvider({ feedId, value }: { feedId: number; value: string }) {
  return (
    <select
      defaultValue={value}
      onChange={(e) =>
        fetch(`/api/feeds/${feedId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ preferred_provider: e.target.value || null }),
        }).then(() => setTimeout(() => location.reload(), 200))
      }
      className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-[11px] text-[var(--text-dim)] outline-none focus:border-[var(--accent)]"
    >
      {PROVIDER_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export { PROVIDER_OPTIONS };
