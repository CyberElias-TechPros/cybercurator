import { test } from "node:test";
import assert from "node:assert/strict";
import {
  verticalForCategory,
  verticalForSlug,
  verticalCounts,
  verticalNames,
} from "../src/lib/categories.ts";

test("verticalForCategory maps games categories to games", () => {
  for (const c of ["Android Games", "Games", "Mobile Gaming", "Nintendo", "Arcade"]) {
    assert.equal(verticalForCategory(c), "games", c);
  }
});

test("verticalForCategory maps apps categories to apps", () => {
  for (const c of ["Android Apps", "Apps", "Software", "Android", "Productivity"]) {
    assert.equal(verticalForCategory(c), "apps", c);
  }
});

test("verticalForCategory maps editorial categories to blog (wins over games/apps)", () => {
  for (const c of ["Guides", "Game Guides", "Reviews", "App Reviews", "Features", "How-To", "Opinion", "Game Blog"]) {
    assert.equal(verticalForCategory(c), "blog", c);
  }
});

test("verticalForCategory falls back to general", () => {
  for (const c of ["Tech", "News", "Deals", "", null, undefined]) {
    assert.equal(verticalForCategory(c), "general", String(c));
  }
});

test("verticalForSlug resolves canonical and legacy slugs only", () => {
  assert.equal(verticalForSlug("android-games")?.id, "games");
  assert.equal(verticalForSlug("games")?.id, "games");
  assert.equal(verticalForSlug("android-apps")?.id, "apps");
  assert.equal(verticalForSlug("apps")?.id, "apps");
  assert.equal(verticalForSlug("game-blog")?.id, "blog");
  assert.equal(verticalForSlug("blog")?.id, "blog");
  assert.equal(verticalForSlug("tech"), null);
  assert.equal(verticalForSlug("guides"), null);
});

test("verticalCounts and verticalNames aggregate stored categories", () => {
  const rows = [
    { category: "Android Games", c: 12 },
    { category: "Games", c: 3 },
    { category: "Apps", c: 7 },
    { category: "Guides", c: 5 },
    { category: "Tech", c: 100 },
  ];
  assert.deepEqual(verticalCounts(rows), { games: 15, apps: 7, blog: 5 });
  assert.deepEqual(verticalNames(rows, "games"), ["Android Games", "Games"]);
  assert.deepEqual(verticalNames(rows, "blog"), ["Guides"]);
});
