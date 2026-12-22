"use client";

import { useState, useTransition } from "react";

export function ClearErrorsButton() {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);

  const clear = () =>
    startTransition(async () => {
      await fetch("/api/errors", { method: "DELETE" });
      setDone(true);
      setTimeout(() => location.reload(), 400);
    });

  return (
    <button
      onClick={clear}
      disabled={pending}
      className="rounded bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-400 transition hover:bg-red-500/25 disabled:opacity-50"
    >
      {pending ? "Clearing…" : done ? "Cleared" : "Clear all errors"}
    </button>
  );
}
