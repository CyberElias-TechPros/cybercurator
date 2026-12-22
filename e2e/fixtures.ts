import { test as base, expect } from "@playwright/test";
import { seedE2EPost } from "./seed";

/**
 * Worker-scoped auto fixture: runs once per worker before the first test.
 * Visits the home page so the server creates its schema, then seeds the
 * deterministic e2e post. (`page` cannot be used in beforeAll hooks —
 * it is test-scoped — hence this worker fixture pattern.)
 */
export const test = base.extend<Record<never, never>, { seedOnce: boolean }>({
  seedOnce: [
    async ({}, use) => {
      // Trigger server-side schema init with a plain request, then seed.
      // (A raw browser.newPage() context has no baseURL, so goto("/") would throw.)
      const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
      await fetch(`${base}/`).catch(() => undefined);
      seedE2EPost();
      await use(true);
    },
    { scope: "worker", auto: true },
  ],
});

export { expect };
