import fs from "node:fs";

const BASE = "http://localhost:3000";
const log = (m: string) => console.log(m);

async function main() {
  const serverLog = fs.readFileSync("final-server.log", "utf8");
  const m = serverLog.match(/dev token issued: (dev-[a-f0-9]+)/);
  if (!m) process.exit(1);
  const cookie = `cc_admin=${m[1]}`;
  const headers = { "Content-Type": "application/json", Cookie: cookie };

  // Publish the keyless-spun post
  const postRes = await fetch(`${BASE}/api/posts/10`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ action: "publish" }),
  });
  const postJson = await postRes.json().catch(() => ({}));
  log(`PUBLISH #10: HTTP ${postRes.status} → ${JSON.stringify(postJson)}`);

  // Verify it renders on the blog
  const slug = postJson.slug;
  if (slug) {
    const pageRes = await fetch(`${BASE}/post/${slug}`);
    log(`GET /post/${slug}: HTTP ${pageRes.status}`);
    const html = await pageRes.text();
    const hasKiloBadge = html.includes("spun by kilo");
    const hasSourceCredit = html.includes("source-credit");
    const hasH1 = /<h1[^>]*>/i.test(html);
    log(`  badge "spun by kilo": ${hasKiloBadge}, source credit: ${hasSourceCredit}, has <h1>: ${hasH1}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
