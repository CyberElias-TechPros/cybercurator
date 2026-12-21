"use client";

export function LogoutButton() {
  return (
    <button
      onClick={() =>
        fetch("/api/auth", { method: "DELETE" }).then(() => location.reload())
      }
      className="mt-4 w-full px-3 text-left text-xs text-[var(--text-dim)] transition hover:text-red-400"
    >
      Sign out
    </button>
  );
}
