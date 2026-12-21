"use client";

import { useTransition } from "react";

export function FeedsActions({ feedId, active, name }: { feedId: number; active: boolean; name: string }) {
  const [pending, startTransition] = useTransition();

  const runNow = () => {
    startTransition(async () => {
      try {
        await fetch(`/api/feeds/${feedId}/run`, { method: "POST" });
      } finally {
        setTimeout(() => location.reload(), 1500);
      }
    });
  };

  const toggleActive = () => {
    startTransition(() => {
      fetch(`/api/feeds/${feedId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !active }),
      }).then(() => setTimeout(() => location.reload(), 300));
    });
  };

  const del = () => {
    if (confirm(`Delete feed "${name}" and all its posts?`)) {
      fetch(`/api/feeds/${feedId}`, { method: "DELETE" }).then(() => location.reload());
    }
  };

  return (
    <>
      <button
        onClick={runNow}
        className="rounded border border-[var(--accent)] px-2.5 py-1 text-[var(--accent-2)] transition hover:bg-[var(--accent)]/10"
      >
        {pending ? "Running…" : "Run now"}
      </button>
      <button
        onClick={toggleActive}
        className="rounded border border-[var(--border)] px-2 py-1 transition hover:bg-[var(--surface-2)]"
      >
        {active ? "Pause" : "Resume"}
      </button>
      <button
        onClick={del}
        className="rounded border border-red-400/30 px-2 py-1 text-red-400 transition hover:bg-red-400/10"
      >
        Delete
      </button>
    </>
  );
}
