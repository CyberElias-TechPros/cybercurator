"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]";

async function postJson(url: string, data: Record<string, unknown>): Promise<string | null> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => null)) as { error?: string } | null;
    return j?.error ?? `Request failed (${res.status})`;
  }
  return null;
}

export function AddAppForm() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [packageName, setPackageName] = useState("");
  const [title, setTitle] = useState("");
  const [developer, setDeveloper] = useState("");
  const [category, setCategory] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const errMsg = await postJson("/api/apps", { packageName, title, developer, category });
      if (errMsg) {
        setError(errMsg);
        return;
      }
      setError(null);
      setPackageName("");
      setTitle("");
      setDeveloper("");
      setCategory("");
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="glass grid gap-3 p-5 sm:grid-cols-2">
      <input className={inputCls} placeholder="Package (com.example.app)" value={packageName} onChange={(e) => setPackageName(e.target.value)} required />
      <input className={inputCls} placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
      <input className={inputCls} placeholder="Developer (optional)" value={developer} onChange={(e) => setDeveloper(e.target.value)} />
      <input className={inputCls} placeholder="Category (optional)" value={category} onChange={(e) => setCategory(e.target.value)} />
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className="btn btn-primary btn-pill btn-sm">
          {pending ? "Registering…" : "Register app"}
        </button>
        {error && <span className="text-sm text-red-400">{error}</span>}
      </div>
    </form>
  );
}

export function AddVersionForm({ appId }: { appId: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [versionName, setVersionName] = useState("");
  const [versionCode, setVersionCode] = useState("");
  const [sha256, setSha256] = useState("");
  const [sizeBytes, setSizeBytes] = useState("");
  const [minSdk, setMinSdk] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [notes, setNotes] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const errMsg = await postJson(`/api/apps/${appId}/versions`, {
        versionName,
        versionCode: Number(versionCode),
        sha256,
        sizeBytes: sizeBytes ? Number(sizeBytes) : undefined,
        minSdk: minSdk ? Number(minSdk) : undefined,
        sourceUrl,
        notes,
      });
      if (errMsg) {
        setError(errMsg);
        return;
      }
      setError(null);
      setVersionName("");
      setVersionCode("");
      setSha256("");
      setSizeBytes("");
      setMinSdk("");
      setSourceUrl("");
      setNotes("");
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="glass grid gap-3 p-5 sm:grid-cols-2">
      <input className={inputCls} placeholder="Version name (e.g. 1.2.3)" value={versionName} onChange={(e) => setVersionName(e.target.value)} />
      <input className={inputCls} placeholder="Version code (integer, required)" inputMode="numeric" value={versionCode} onChange={(e) => setVersionCode(e.target.value)} required />
      <input className={inputCls} placeholder="SHA-256 (64 hex, optional in phase 1)" value={sha256} onChange={(e) => setSha256(e.target.value)} />
      <input className={inputCls} placeholder="Size bytes (optional)" inputMode="numeric" value={sizeBytes} onChange={(e) => setSizeBytes(e.target.value)} />
      <input className={inputCls} placeholder="Min SDK (optional)" inputMode="numeric" value={minSdk} onChange={(e) => setMinSdk(e.target.value)} />
      <input className={inputCls} placeholder="Source URL (optional)" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} />
      <input className={inputCls} placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className="btn btn-primary btn-pill btn-sm">
          {pending ? "Registering…" : "Register version (quarantine)"}
        </button>
        {error && <span className="text-sm text-red-400">{error}</span>}
      </div>
    </form>
  );
}

export function VersionActions({ versionId, status }: { versionId: number; status: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (status !== "quarantined") return null;

  const decide = (next: "approved" | "rejected") =>
    start(async () => {
      const res = await fetch(`/api/apps/versions/${versionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(j?.error ?? `Request failed (${res.status})`);
        return;
      }
      setError(null);
      router.refresh();
    });

  return (
    <span className="flex items-center gap-2">
      <button
        onClick={() => decide("approved")}
        disabled={pending}
        className="rounded bg-emerald-500/15 px-2.5 py-1 text-xs text-emerald-400 transition hover:bg-emerald-500/25 disabled:opacity-50"
      >
        Approve
      </button>
      <button
        onClick={() => decide("rejected")}
        disabled={pending}
        className="rounded bg-red-500/15 px-2.5 py-1 text-xs text-red-400 transition hover:bg-red-500/25 disabled:opacity-50"
      >
        Reject
      </button>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </span>
  );
}
