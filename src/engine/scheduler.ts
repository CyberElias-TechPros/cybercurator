import { runDueFeeds } from "./pipeline";

/**
 * In-process feed scheduler. CyberSyn ran on WordPress's pseudo-cron; here
 * we tick inside the server process (Vercel/Node self-host) and pull every
 * due feed. Vercel Cron (or any external cron) can instead POST /api/run.
 */
let running = false;

export function startScheduler() {
  const tickSec = Math.max(10, parseInt(process.env.SCHEDULER_TICK_SECONDS ?? "30", 10));
  console.log(`[scheduler] in-process feed scheduler ticking every ${tickSec}s`);

  const tick = async () => {
    if (running) return; // one run at a time, avoid pile-ups
    running = true;
    try {
      const summaries = await runDueFeeds();
      for (const s of summaries) {
        console.log(`[scheduler] feed ${s.feedId}: ${s.fetched} fetched, ${s.published} published, ${s.failed} failed`);
      }
    } catch (e) {
      console.error("[scheduler] tick failed:", e);
    } finally {
      running = false;
    }
  };

  // run once on boot, then on interval
  void tick();
  const iv = setInterval(() => void tick(), tickSec * 1000);
  iv.unref?.();
}
