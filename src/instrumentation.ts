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

export function registerEdge() {
  // nothing to do in the edge runtime
}
