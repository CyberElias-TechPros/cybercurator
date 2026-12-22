import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { seedE2EPost, E2E_SLUG } from "./seed";

test.beforeAll(async ({ page }) => {
  await page.goto("/");
  seedE2EPost();
});

for (const path of ["/", `/post/${E2E_SLUG}`, "/category/games", "/privacy", "/terms"]) {
  test(`a11y: ${path} has no serious/critical violations`, async ({ page }) => {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical"
    );
    expect(blocking.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
}
