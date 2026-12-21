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
