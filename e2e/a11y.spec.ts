import { test, expect } from "./fixtures";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { E2E_SLUG } from "./seed";

// Seeding happens once per worker via the auto `seedOnce` fixture (see fixtures.ts).

const PATHS = ["/", `/post/${E2E_SLUG}`, "/category/games", "/privacy", "/terms"];

async function expectNoSerious(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical"
  );
  const ids = blocking.map((v) => {
    const tgts = v.nodes
      .slice(0, 6)
      .map((n) => n.target?.join(" ") ?? "?")
      .join(" | ");
    return `${v.id} (${v.nodes.length} node(s)): ${tgts}`;
  });
  expect(ids, `Serious/critical axe violations: ${ids.join(" | ") || "none"}`).toEqual([]);
}

for (const path of PATHS) {
  test(`a11y: ${path} has no serious/critical violations`, async ({ page }) => {
    await page.goto(path);
    await expectNoSerious(page);
  });
}

test.describe("dark theme", () => {
  test.use({ colorScheme: "dark" });
  for (const path of PATHS) {
    test(`a11y(dark): ${path} has no serious/critical violations`, async ({ page }) => {
      await page.goto(path);
      await expectNoSerious(page);
    });
  }
});
