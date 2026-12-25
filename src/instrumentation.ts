import type { Instrumentation } from "next";
import { db } from "@/lib/db";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Serverless: restore the DB snapshot from R2 before anything opens SQLite.
    const { ensureDbReady } = await import("./lib/db-sync");
    await ensureDbReady();
    // Only start the in-process scheduler if explicitly requested.
    // Default to 'external' for Vercel/Serverless environments.
    if (process.env.SCHEDULER_MODE === "in-process") {
      const g = globalThis as { __ccScheduler?: unknown };
      if (!g.__ccScheduler) {
        g.__ccScheduler = true;
        const { startScheduler } = await import("./engine/scheduler");
        startScheduler();
      }
    }
  }
}

/**
 * Durable server-error capture (backlog item 2 / blocker B4).
 * Next.js invokes this hook for unhandled errors in route handlers,
 * server components and server actions. Events land in `error_events`
 * and surface at /admin/errors. The hook must never throw.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  try {
    const message = error instanceof Error ? error.message : String(error);
    const d = await db();
    await d.prepare("INSERT INTO error_events (created_at, message, path, route) VALUES (?, ?, ?, ?)")
      .run(Date.now(), message.slice(0, 500), request.path.slice(0, 300), context.routePath.slice(0, 300));
    // Retention: keep only the newest 500 events.
    await d.prepare("DELETE FROM error_events WHERE id NOT IN (SELECT id FROM error_events ORDER BY id DESC LIMIT 500)").run();
  } catch {
    // Swallow: error reporting must never mask the original failure.
  }
};
