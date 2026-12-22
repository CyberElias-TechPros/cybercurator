// Split SQL file into sub-100KB chunks, breaking at CREATE/INSERT/ DROP boundaries
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const inFile = ".d1-seed-remote.sql";
const outDir = ".d1-chunks";
const maxSize = 95 * 1024; // ~95KB to stay safely under D1's per-file limit after base64 decode overhead
const src = readFileSync(inFile, "utf8");
const lines = src.split("\n");

mkdirSync(outDir, { recursive: true });
let chunk = ["-- cybercurator seed"];
let idx = 0;

for (const line of lines) {
  const would = chunk.concat([line]).join("\n");
  if (line.match(/^(?:DROP|CREATE|INSERT)/) && Buffer.byteLength(would, "utf8") > maxSize) {
    if (chunk.length > 1) {
      writeFileSync(`${outDir}/chunk-${String(idx).padStart(3, "0")}.sql`, chunk.join("\n"));
      chunk = ["-- cybercurator seed"];
      idx++;
    }
  }
  chunk.push(line);
}
if (chunk.length > 1) {
  writeFileSync(`${outDir}/chunk-${String(idx).padStart(3, "0")}.sql`, chunk.join("\n"));
}
console.log(`wrote ${idx + 1} chunks`);