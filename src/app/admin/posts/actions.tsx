"use client";

import { useTransition } from "react";

function postAction(id: number, action: string) {
  fetch(`/api/posts/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
  }).then(() => setTimeout(() => location.reload(), 500));
}

export function PostActions({ postId, status }: { postId: number; status: string }) {
  const [pending, startTransition] = useTransition();

  // Media backfill can take a while (article + image fetches) — await the
  // response before reloading so the operator sees the updated post.
  const refreshMedia = (id: number) =>
    startTransition(async () => {
      try {
        await fetch(`/api/posts/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "refreshMedia" }),
        });
      } catch {
        // fall through to reload so the operator sees the current state
      }
      location.reload();
    });

  return (
    <div className="flex gap-1.5">
      {status === "ready" && (
        <button
          onClick={() => startTransition(() => postAction(postId, "publish"))}
          className="rounded bg-emerald-500/15 px-2.5 py-1 text-xs text-emerald-400 transition hover:bg-emerald-500/25"
        >
          {pending ? "…" : "Publish"}
        </button>
      )}
      {(status === "failed" || status === "ready") && (
        <button
          onClick={() => startTransition(() => postAction(postId, "retry"))}
          className="rounded border border-[var(--border)] px-2.5 py-1 text-xs transition hover:bg-[var(--surface-2)]"
        >
          {pending ? "…" : "Retry"}
        </button>
      )}
      {(status === "published" || status === "ready") && (
        <button
          onClick={() => refreshMedia(postId)}
          className="rounded border border-[var(--accent-2)]/40 px-2.5 py-1 text-xs text-[var(--accent-2)] transition hover:bg-[var(--accent-2)]/10"
        >
          {pending ? "…" : "Add media"}
        </button>
      )}
      {status !== "published" && status !== "discarded" && (
        <button
          onClick={() => postAction(postId, "discard")}
          className="rounded border border-red-400/30 px-2.5 py-1 text-xs text-red-400 transition hover:bg-red-400/10"
        >
          Discard
        </button>
      )}
    </div>
  );
}
