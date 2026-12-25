import { test, expect } from "./fixtures";
import { E2E_SLUG } from "./seed";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";

// Public-copy invariant (PRs #8/#9): internal mechanics never reach indexable pages.
const LEXICON = [
  "how curation works",
  "spun by",
  "curation engine",
  "readability",
  "provider chain",
  "any spinner",
  "engine ledger",
  "fetch → extract",
];

// Seeding happens once per worker via the auto `seedOnce` fixture (see fixtures.ts).

test("home renders brand + hero with no mechanics leaks", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/APK Vault/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/APKs/i);
  const body = (await page.locator("body").innerText()).toLowerCase();
  for (const term of LEXICON) expect(body, term).not.toContain(term);
});

test("theme toggle flips and persists across reload", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("cc-theme"));
  await page.reload();
  const before = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.getByRole("button", { name: /toggle light and dark/i }).click();
  const after = await page.evaluate(() => document.documentElement.dataset.theme);
  expect(after).not.toBe(before);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
    .toBe(after);
});

test("header search filters stories", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel(/search apps, games and stories/i).fill("e2e seed");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/results for/i);
  await expect(page.getByRole("link", { name: /e2e seed story/i }).first()).toBeVisible();
});

test("post page: self-canonical, breadcrumbs, no provider leaks", async ({ page }) => {
  await page.goto(`/post/${E2E_SLUG}`);
  const href = await page.locator('link[rel="canonical"]').getAttribute("href");
  expect(href).toContain(`/post/${E2E_SLUG}`);
  expect(href).not.toContain("example.com");
  const ld = await page.locator('script[type="application/ld+json"]').allInnerTexts();
  expect(ld.join(" ")).toContain("BreadcrumbList");
  const body = (await page.locator("body").innerText()).toLowerCase();
  expect(body).not.toContain("spun by");
  expect(body).not.toContain("builtin");
});

test("legal pages render", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/privacy/i);
  await page.goto("/terms");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/terms of use/i);
});

test("admin route redirects signed-out visitors to login", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("health endpoint reports ok", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { ok?: boolean };
  expect(body.ok).toBe(true);
});

test("service worker activates and serves cached page offline", async ({ page }) => {
  await page.goto("/");
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration();
          return reg?.active?.state ?? null;
        }),
      { timeout: 15_000 }
    )
    .toBe("activated");
  await page.reload(); // controlled navigation: SW caches the home page
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/APKs/i);
});

test("app catalogue intake: register, quarantine, approve", async ({ request }) => {
  const headers = { Authorization: `Bearer ${process.env.ADMIN_TOKEN ?? ""}` };
  // Unique per execution: desktop + mobile projects share one server/DB.
  const pkg = `e2e.fixture.r${Date.now().toString(36)}`;
  const appRes = await request.post("/api/apps", {
    headers,
    data: { packageName: pkg, title: "E2E Fixture App", category: "Games" },
  });
  expect(appRes.ok()).toBeTruthy();
  const app = (await appRes.json()) as { id: number };
  const verRes = await request.post(`/api/apps/${app.id}/versions`, {
    headers,
    data: { versionCode: 1, versionName: "1.0" },
  });
  expect(verRes.ok()).toBeTruthy();
  const ver = (await verRes.json()) as { id: number; status: string };
  expect(ver.status).toBe("quarantined");
  const patchRes = await request.patch(`/api/apps/versions/${ver.id}`, {
    headers,
    data: { status: "approved" },
  });
  expect(patchRes.ok()).toBeTruthy();
  const listRes = await request.get("/api/apps", { headers });
  expect(listRes.ok()).toBeTruthy();
  const list = (await listRes.json()) as { apps: { package_name: string }[] };
  expect(list.apps.some((a) => a.package_name === pkg)).toBeTruthy();
});

test("health reports db_sync status shape", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as {
    db_sync?: { enabled: unknown; snapshot_host: unknown };
    scheduling?: { cron_secret_set: unknown };
  };
  expect(typeof body.db_sync?.enabled).toBe("boolean");
  expect(body.db_sync?.snapshot_host === null || typeof body.db_sync?.snapshot_host === "string").toBeTruthy();
  expect(typeof body.scheduling?.cron_secret_set).toBe("boolean");
});

test("verticals: homepage cards link to curated games category with seed story", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Android Games/i }).first()).toBeVisible();
  await page.goto("/category/android-games");
  await expect(page.getByRole("heading", { name: /Android Games/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "E2E Seed Story" })).toBeVisible();
});

test("verticals: empty curated vertical renders an empty state, not a 404", async ({ page }) => {
  // The seed only publishes a Games story, so Android Apps has no
  // mapped categories yet — nav links there must not 404.
  const res = await page.goto("/category/android-apps");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: /Android Apps/i })).toBeVisible();
  await expect(page.getByText("Nothing here yet")).toBeVisible();
});

test("category: unknown slug still 404s", async ({ page }) => {
  const res = await page.goto("/category/definitely-not-a-real-category");
  expect(res?.status()).toBe(404);
});

test("post page resolves a published post by numeric id", async ({ page }) => {
  const dataDir = process.env.DATA_DIR;
  expect(dataDir).toBeTruthy();
  const db = new DatabaseSync(path.join(dataDir as string, "cybercurator.db"));
  const row = db.prepare("SELECT id FROM posts WHERE published_slug = ?").get(E2E_SLUG) as { id: number };
  db.close();
  const res = await page.goto(`/post/${row.id}`);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "E2E Seed Story" })).toBeVisible();
});

test("admin feeds page renders with a feed present (starter presets visible)", async ({ page }) => {
  await page.request.post("/api/auth", { data: { token: process.env.ADMIN_TOKEN ?? "" } });
  await page.goto("/admin/feeds");
  await expect(page.getByRole("heading", { name: "Feeds" })).toBeVisible();
  await expect(page.getByText("Nintendo Life")).toBeVisible();
  await expect(page.getByText("Rock Paper Shotgun")).toBeVisible();
});

test("cron fallback route: auth required, admin bearer runs due feeds", async ({ request }) => {
  const noAuth = await request.get("/api/cron/run");
  expect(noAuth.status()).toBe(401);
  const headers = { Authorization: `Bearer ${process.env.ADMIN_TOKEN ?? ""}` };
  const res = await request.get("/api/cron/run", { headers });
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { ok: boolean; runs: number };
  expect(body.ok).toBeTruthy();
  expect(typeof body.runs).toBe("number");
});

test("ads.txt publishes the AdSense seller line; home loads AdSense", async ({ page, request }) => {
  const res = await request.get("/ads.txt");
  expect(res.ok()).toBeTruthy();
  expect(await res.text()).toContain(
    "google.com, pub-9117572925263537, DIRECT, f08c47fec0942fa0"
  );
  await page.goto("/");
  const html = await page.content();
  expect(html).toContain(
    "pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9117572925263537"
  );
});

test("privacy page discloses advertising", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: /advertising/i })).toBeVisible();
  await expect(page.getByText(/adsense/i).first()).toBeVisible();
});

test("public catalogue: approved app listed; quarantine hidden; download gated", async ({
  page,
  request,
}) => {
  const headers = { Authorization: `Bearer ${process.env.ADMIN_TOKEN ?? ""}` };
  const pkg = `e2e.public.r${Date.now().toString(36)}`;
  const appRes = await request.post("/api/apps", {
    headers,
    data: { packageName: pkg, title: "E2E Public App", developer: "E2E Studio", category: "Games" },
  });
  expect(appRes.ok()).toBeTruthy();
  const app = (await appRes.json()) as { id: number };
  const v1 = (await (
    await request.post(`/api/apps/${app.id}/versions`, {
      headers,
      data: { versionCode: 1, versionName: "1.0" },
    })
  ).json()) as { id: number };
  const v2 = (await (
    await request.post(`/api/apps/${app.id}/versions`, {
      headers,
      data: { versionCode: 2, versionName: "2.0" },
    })
  ).json()) as { id: number };

  // Quarantined versions are never downloadable, approved or not.
  const quarantinedDl = await request.get(`/api/apps/${app.id}/versions/${v2.id}/download`);
  expect(quarantinedDl.status()).toBe(404);

  const patchRes = await request.patch(`/api/apps/versions/${v1.id}`, {
    headers,
    data: { status: "approved" },
  });
  expect(patchRes.ok()).toBeTruthy();

  // Approved but no binary attached yet → still no hosted download.
  const noBinaryDl = await request.get(`/api/apps/${app.id}/versions/${v1.id}/download`);
  expect(noBinaryDl.status()).toBe(404);

  await page.goto("/apps");
  await expect(page.getByRole("link", { name: /E2E Public App/i }).first()).toBeVisible();

  await page.goto(`/apps/${pkg}`);
  await expect(page.getByRole("heading", { name: "E2E Public App" })).toBeVisible();
  await expect(page.getByText("1.0").first()).toBeVisible();
  // The still-quarantined v2 must not appear in the public version history.
  await expect(page.getByText("2.0")).toHaveCount(0);
});

test("no horizontal overflow at mobile width", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const ok = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1
  );
  expect(ok).toBeTruthy();
});
