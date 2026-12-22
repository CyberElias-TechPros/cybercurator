import { NextResponse } from "next/server";
import { db, now } from "@/lib/db";
import { isAuthed, err } from "@/lib/api-helpers";
import { sync as syncDb } from "@/lib/db-sync";

export const dynamic = "force-dynamic";

// PATCH /api/feeds/[id]  (admin)
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const { id: idStr } = await ctx.params;
  const id = parseInt(idStr, 10);
  if (!id) return err(400, "Bad feed id");

  const body = await req.json().catch(() => null);
  if (!body) return err(400, "Empty body");

  const d = db();
  const existing = d.prepare("SELECT * FROM feeds WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!existing) return err(404, "Feed not found");

  const sets: string[] = [];
  const values: (string | number | null)[] = [];

  const map: Record<string, string> = {
    name: "name",
    url: "url",
    category: "category",
    interval_minutes: "interval_minutes",
    max_items: "max_items",
    preferred_provider: "preferred_provider",
  };
  for (const [k, col] of Object.entries(map)) {
    if (k in body) {
      // preferred_provider: empty string → NULL (use global auto chain)
      const v = (body as Record<string, unknown>)[k];
      if (k === "preferred_provider") {
        sets.push(`${col} = ?`);
        values.push(v ? String(v) : null);
      } else {
        sets.push(`${col} = ?`);
        values.push(String(v));
      }
    }
  }
  if ("active" in body) {
    sets.push("active = ?");
    values.push(body.active ? 1 : 0);
  }

  if (sets.length) {
    d.prepare(`UPDATE feeds SET ${sets.join(", ")} WHERE id = ?`).run(...values, id);
  }

  const updated = d.prepare("SELECT * FROM feeds WHERE id = ?").get(id);
  await syncDb();
  return NextResponse.json(updated);
}

// DELETE /api/feeds/[id]  (admin)
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const { id: idStr } = await ctx.params;
  const id = parseInt(idStr, 10);
  if (!id) return err(400, "Bad feed id");

  const d = db();
  const existing = d.prepare("SELECT id FROM feeds WHERE id = ?").get(id);
  if (!existing) return err(404, "Feed not found");

  // cascade deletes posts + runs
  d.prepare("DELETE FROM feeds WHERE id = ?").run(id);
  await syncDb();
  return NextResponse.json({ ok: true });
}
