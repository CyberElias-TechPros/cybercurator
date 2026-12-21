import fs from "node:fs";

const BASE = "http://localhost:3000";
const log = (m: string) => console.log(m);

async function main() {
  const serverLog = fs.readFileSync("final-server.log", "utf8");
  const m = serverLog.match(/dev token issued: (dev-[a-f0-9]+)/);
  if (!m) process.exit(1);
  const cookie = `cc_admin=${m[1]}`;
  const headers = { "Content-Type": "application/json", Cookie: cookie };

  // Ensure the keyless auto chain + forced LLM path
  await fetch(`${BASE}/api/settings`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ rewriteProvider: "auto", spinMinWords: 0 }),
  });

  // Add a reliable, live feed with full-text items (arXiv CS.AI)
  const feedsRes = await fetch(`${BASE}/api/feeds`, { headers });
  const feeds = await feedsRes.json().catch(() => []);
  const allFeeds: { id?: number; url?: string }[] = Array.isArray(feeds) ? feeds : [];

  let feedId: number | undefined = allFeeds.find((f) => f.url?.includes("arxiv"))?.id;

  if (feedId) {
    // Ensure it points at the https mirror (avoid the http redirect loop)
    const arxiv = allFeeds.find((f) => f.url?.includes("arxiv"));
    if (arxiv?.url && !arxiv.url.startsWith("https://rss.arxiv.org")) {
      await fetch(`${BASE}/api/feeds/${arxiv.id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ url: "https://rss.arxiv.org/rss/cs.AI" }),
      });
      log(`Updated feed #${arxiv.id} URL to https mirror`);
    }
  }

  if (!feedId) {
    const feedRes = await fetch(`${BASE}/api/feeds`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        url: "https://rss.arxiv.org/rss/cs.AI",
        name: "arXiv AI",
        category: "Science",
        interval_minutes: 120,
        max_items: 1,
      }),
    });
    log(`ADD FEED: HTTP ${feedRes.status}`);
    // Re-list to find the new feed's id
    const feedsRes2 = await fetch(`${BASE}/api/feeds`, { headers });
    const feeds2 = await feedsRes2.json().catch(() => []);
    const all2: { id?: number; url?: string }[] = Array.isArray(feeds2) ? feeds2 : [];
    feedId = all2.find((f) => f.url?.includes("arxiv"))?.id;
    log(`arXiv feed id = ${feedId ?? "(none)"}`);
  }
  if (!feedId) {
    log("No feed id resolved.");
    return;
  }

  log(`RUNNING FEED #${feedId} through the keyless auto chain…`);
  const t0 = Date.now();
  const runRes = await fetch(`${BASE}/api/feeds/${feedId}/run`, { method: "POST", headers });
  const runJson = await runRes.json().catch(() => ({}));
  log(`RUN: HTTP ${runRes.status} in ${Math.round((Date.now() - t0) / 1000)}s`);
  for (const line of (runJson.log ?? []).slice(0, 14)) log("  " + line);

  const postsRes = await fetch(`${BASE}/api/posts?limit=2`, { headers });
  const posts = (await postsRes.json()) as {
    id: number;
    status: string;
    llm_provider: string;
    word_count: number;
    title: string;
  }[];
  log("NEWEST POSTS:");
  for (const p of posts) {
    log(`#${p.id} ${p.status} provider=${p.llm_provider} words=${p.word_count} | ${p.title.slice(0, 60)}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
