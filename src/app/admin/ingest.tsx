"use client";

import { useState } from "react";

/**
 * Ingest a one-off article by URL — for a good story that doesn't live in any
 * RSS feed. POSTs to /api/posts, then reloads to show the result in the queue.
 */
export function OneOffIngest() {
  const [url, setUrl] = useState("");
  const [category, setCategory] = useState("Manual");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || busy) return;
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, category }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setMsg(`Ingested → ${j.status ?? "queued"}${j.published_slug ? ` · /post/${j.published_slug}` : ""}`);
      setUrl("");
      setTimeout(() => location.reload(), 1500);
    } else {
      setMsg(`Failed: ${j.error ?? res.status}`);
    }
  };

  return (
    <div className="mt-8">
      <h2 className="mb-3 text-sm font-semibold tracking-widest text-[var(--text-dim)] uppercase">
        Ingest a story by URL
      </h2>
      <form onSubmit={submit} className="glass flex flex-wrap items-center gap-2 p-4">
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          required
          placeholder="https://example.com/article"
          className="min-w-56 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
        />
        <input
          type="text"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Category"
          className="w-28 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-gradient-to-r from-[#7c6cff] to-[#c084fc] px-4 py-2 text-sm font-semibold text-[#0a0a0f] transition hover:opacity-90 disabled:opacity-40"
        >
          {busy ? "Ingesting…" : "Ingest"}
        </button>
      </form>
      {msg && <p className="mt-2 text-xs text-[var(--text-dim)]">{msg}</p>}
      <p className="mt-1 text-[11px] text-[var(--text-dim)]">
        Runs the same full-text extract → AI spin → media pipeline as feeds.
      </p>
    </div>
  );
}
