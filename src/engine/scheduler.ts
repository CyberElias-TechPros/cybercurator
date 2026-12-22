import { runDueFeeds } from "./pipeline";

/**
 * In-process feed scheduler. CyberSyn ran on WordPress's pseudo-cron; here
 * we tick inside the server process (Vercel/Node self-host) and pull every
 * due feed. External schedulers (e.g. GitHub Actions) can instead POST /api/run.
 *
 * Timing (Skill 18): a self-correcting setTimeout loop — the next delay is
 * `interval - lastRunCost` so a slow tick can't compound drift, and due
 * feeds catch up in one bounded pass instead of re-firing per missed slot.
 */
let running = false;

export function startScheduler() {
  const tickMs = Math.max(10_000, parseInt(process.env.SCHEDULER_TICK_SECONDS ?? "30", 10) * 1000);
  console.log(`[scheduler] in-process feed scheduler ticking every ${Math.round(tickMs / 1000)}s`);

  const tick = async () => {
    const t0 = Date.now();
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
      // self-correct: wait only long enough to hit the target cadence.
      const cost = Date.now() - t0;
      const delay = Math.max(0, tickMs - cost);
      setTimeout(() => void tick(), delay).unref?.();
    }
  };

  // run once on boot, then self-correct on every tick
  void tick();
}
