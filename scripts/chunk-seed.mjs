// Split a D1-compatible seed file into statement chunks under a byte cap.
// Usage: node scripts/chunk-seed.mjs <in.sql> <outdir> [capBytes]
// Statements are delimited by a line that ends with ";" — safe for this dump
// because each statement is emitted on exactly one line.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const [inPath, outDir, capArg] = process.argv.slice(2);
const cap = capArg ? parseInt(capArg, 10) : 50000;
const src = readFileSync(inPath, "utf8");
const lines = src.split("\n").filter((l) => l.trim().length > 0);

mkdirSync(outDir, { recursive: true });
let cur = [];
let curLen = 0;
let idx = 0;
const chunks = [];
for (const line of lines) {
  const isStatement = line.endsWith(";");
  if (isStatement && curLen + line.length > cap && cur.length > 0) {
    chunks.push(cur.join("\n"));
    cur = [line];
    curLen = line.length;
  } else {
    cur.push(line);
    curLen += line.length + 1;
  }
}
if (cur.length) chunks.push(cur.join("\n"));

for (let i = 0; i < chunks.length; i++) {
  const p = `${outDir}/chunk-${String(i + 1).padStart(3, "0")}.sql`;
  writeFileSync(p, chunks[i], "utf8");
  console.log(`${p}  (${Buffer.byteLength(chunks[i])} bytes)`);
}
console.log(`total chunks: ${chunks.length}`);
