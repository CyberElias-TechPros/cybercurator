import { test, expect } from "./fixtures";
import AxeBuilder from "@axe-core/playwright";
import { E2E_SLUG } from "./seed";

// Seeding happens once per worker via the auto `seedOnce` fixture (see fixtures.ts).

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
