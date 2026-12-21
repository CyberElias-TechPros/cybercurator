import { execSync } from "node:child_process";

const cookie = process.argv[2];
if (!cookie) {
  console.error("Usage: npx tsx scripts/publish-ready.ts <cookie>");
  process.exit(1);
}

const raw = execSync(
  `curl.exe -s "http://localhost:3000/api/posts?status=ready&limit=100" -H "Cookie: ${cookie}"`
).toString();
let posts: { id: number; title: string }[] = [];
try {
  posts = JSON.parse(raw);
} catch {
  console.log("Could not parse ready list. Raw:", raw.slice(0, 200));
  process.exit(0);
}
console.log(`Publishing ${posts.length} ready posts…`);

for (const p of posts) {
  const out = execSync(
    `curl.exe -s -X PATCH "http://localhost:3000/api/posts/${p.id}" -H "Cookie: ${cookie}" -H "Content-Type: application/json" -Body "{\\"action\\":\\"publish\\"}"`
  ).toString();
  console.log(`  #${p.id} "${p.title}" → ${out}`);
}
console.log("Done.");
