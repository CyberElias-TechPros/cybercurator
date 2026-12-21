export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.SCHEDULER_DISABLED !== "1") {
      // Guard against HMR double-start in dev
      const g = globalThis as { __ccScheduler?: unknown };
      if (!g.__ccScheduler) {
        g.__ccScheduler = true;
        // Use a relative import so the production bundle includes the module.
        // (Path aliases in dynamic import() are not always bundled correctly.)
        const { startScheduler } = await import("./engine/scheduler");
        startScheduler();
      }
    }
  }
}

export function registerEdge() {
  // nothing to do in the edge runtime
}
