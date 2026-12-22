import { test as base, expect } from "@playwright/test";
import { seedE2EPost } from "./seed";

/**
 * Worker-scoped auto fixture: runs once per worker before the first test.
 * Visits the home page so the server creates its schema, then seeds the
 * deterministic e2e post. (`page` cannot be used in beforeAll hooks —
 * it is test-scoped — hence this worker fixture pattern.)
 */
export const test = base.extend<{}, { seedOnce: boolean }>({
  seedOnce: [
    async ({ browser }, use) => {
      const page = await browser.newPage();
      await page.goto("/"); // ensures schema exists before direct DB seeding
      seedE2EPost();
      await page.close();
      await use(true);
    },
    { scope: "worker", auto: true },
  ],
});

export { expect };
