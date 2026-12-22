// One-shot: dump a local SQLite file to a D1-compatible .sql seed file.
// Usage: node scripts/dump-sql.mjs <db-file> <out.sql>
// The dump is idempotent (DROP IF EXISTS before each CREATE, single transaction).
import { DatabaseSync } from "node:sqlite";
import { writeFileSync } from "node:fs";

const [dbPath, outPath] = process.argv.slice(2);
if (!dbPath || !outPath) {
  console.error("usage: node scripts/dump-sql.mjs <db-file> <out.sql>");
  process.exit(1);
}

const db = new DatabaseSync(dbPath, { readOnly: true });
const lines = [];
lines.push("-- cybercurator seed dump");
lines.push("PRAGMA foreign_keys=OFF;");
lines.push("BEGIN TRANSACTION;");

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
  .all()
  .map((r) => r.name);

for (const table of tables) {
  const ddlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?")
    .get(table);
  lines.push(`DROP TABLE IF EXISTS "${table.replace(/"/g, '""')}";`);
  lines.push(ddlRow.sql + ";");

  // indexes for this table (skip auto-indexes + ones D1 auto-creates)
  const indexes = db
    .prepare("SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name=? AND sql IS NOT NULL")
    .all(table);
  for (const idx of indexes) {
    const qname = `"${idx.name.replace(/"/g, '""')}"`;
    lines.push(`DROP INDEX IF EXISTS ${qname};`);
    lines.push(idx.sql + ";");
  }

  const rows = db.prepare(`SELECT * FROM "${table}"`).all();
  if (rows.length > 0) {
    // get real column list via pragma to preserve order
    const colInfo = db.prepare(`PRAGMA table_info("${table}")`).all();
    const colNames = colInfo.map((c) => c.name);
    const qcol = (n) => `"${n.replace(/"/g, '""')}"`;
    const qtable = `"${table.replace(/"/g, '""')}"`;
    for (const row of rows) {
      const vals = colNames.map((c) => {
        const v = row[c];
        if (v === null || v === undefined) return "NULL";
        if (typeof v === "number") return String(v);
        if (typeof v === "string") return "'" + v.replace(/\\/g, "\\\\").replace(/'/g, "''") + "'";
        if (v instanceof Uint8Array) return "x'" + Buffer.from(v).toString("hex") + "'";
        if (typeof v === "boolean") return v ? "1" : "0";
        return "'" + String(v).replace(/'/g, "''") + "'";
      });
      lines.push(`INSERT INTO ${qtable} (${colNames.map(qcol).join(", ")}) VALUES (${vals.join(", ")});`);
    }
  }
}

lines.push("COMMIT;");
lines.push("VACUUM;");
writeFileSync(outPath, lines.join("\n"), "utf8");
console.log(`dumped ${tables.length} tables (${tables.join(", ")}) -> ${outPath} (${lines.length} lines)`);
