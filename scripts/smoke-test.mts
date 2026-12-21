import fs from "node:fs";

const BASE = "http://localhost:3000";
const log = (m: string) => console.log(m);

async function main() {
  const serverLog = fs.readFileSync("smoke-server.log", "utf8");
  const m = serverLog.match(/dev token issued: (dev-[a-f0-9]+)/);
  const token = process.env.CC_TOKEN || (m ? m[1] : "");
  if (!token) {
    log("No token — run a request to /admin first to trigger generation.");
    process.exit(2);
  }
  const cookie = `cc_admin=${token}`;
  const H = { "Content-Type": "application/json", Cookie: cookie };
  log(`TOKEN: ${token}`);

  // 1. Public pages
  for (const path of ["/", "/feed.xml", "/sitemap.xml", "/post/nope-404"]) {
    const r = await fetch(`${BASE}${path}`);
    log(`GET ${path} → ${r.status}`);
  }

  // 2. Provider probe (the new "Test providers" button's backend)
  const prov = await fetch(`${BASE}/api/providers`, { headers: H });
  const provJson = await prov.json();
  log(`GET /api/providers → HTTP ${prov.status}`);
  for (const p of provJson.providers) {
    log(`   ${p.label.padEnd(24)} ${p.state.padEnd(8)} ${p.detail} ${p.ms != null ? `(${p.ms}ms)` : ""}`);
  }

  // 3. Per-feed preferred provider: set the arXiv feed (id 4) to a preferred provider
  const feeds = await (await fetch(`${BASE}/api/feeds`, { headers: H })).json();
  const arxiv = (Array.isArray(feeds) ? feeds : []).find((f: { url?: string }) => f?.url?.includes("arxiv"));
  if (arxiv?.id) {
    const patch = await fetch(`${BASE}/api/feeds/${arxiv.id}`, {
      method: "PATCH",
      headers: H,
      body: JSON.stringify({ preferred_provider: "kilo" }),
    });
    log(`PATCH feed #${arxiv.id} preferred_provider=kilo → HTTP ${patch.status}`);
  }

  // 4. Search endpoint
  const search = await fetch(`${BASE}/?q=ai`, { cache: "no-store" });
  log(`GET /?q=ai → ${search.status} (search on home page)`);

  // 5. One-off ingest (uses the keyless chain)
  const ingest = await fetch(`${BASE}/api/posts`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({ url: "https://en.wikipedia.org/wiki/Artificial_intelligence" }),
  });
  const inj = await ingest.json().catch(() => ({}));
  log(`POST /api/posts (one-off ingest) → HTTP ${ingest.status} status=${inj.status ?? "?"} provider=${inj.llm_provider ?? "?"}`);

  log("\nSMOKE_DONE");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
