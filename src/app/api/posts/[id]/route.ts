import { db, now } from "@/lib/db";
import { isAuthed, err } from "@/lib/api-helpers";
import { slugify, uniqueSlug } from "@/lib/utils";
import { processPost, refreshPostMedia } from "../../../../engine/pipeline";
import { sync as syncDb } from "@/lib/db-sync";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// PATCH /api/posts/[id]  { action: "publish" | "discard" | "retry" | "refreshMedia" }
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const { id: idStr } = await ctx.params;
  const id = parseInt(idStr, 10);
  if (!id) return err(400, "Bad post id");

  const body = await req.json().catch(() => null);
  const action = String(body?.action ?? "");
  const d = await db();
  const post = await d.prepare("SELECT * FROM posts WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!post) return err(404, "Post not found");

  switch (action) {
    case "publish": {
      const base = slugify(String(post.title));
      const exists = async (sl: string) => !!(await d.prepare("SELECT 1 FROM posts WHERE published_slug = ? AND id != ?").get(sl, id));
      const slug = await uniqueSlug(base, exists);
      await d.prepare(`UPDATE posts SET published_slug = ?, published_at = ?, status = 'published', updated_at = ? WHERE id = ?`).run(slug, now(), now(), id);
      await syncDb();
      return NextResponse.json({ ok: true, slug });
    }
    case "discard":
      await d.prepare(`UPDATE posts SET status = 'discarded', updated_at = ? WHERE id = ?`).run(now(), id);
      await syncDb();
      return NextResponse.json({ ok: true });
    case "retry": {
      await d.prepare(`UPDATE posts SET status = 'fetched', error = NULL, updated_at = ? WHERE id = ?`).run(now(), id);
      try {
        await processPost(id);
        await syncDb();
        const updated = await d.prepare("SELECT status, published_slug FROM posts WHERE id = ?").get(id) as { status: string; published_slug: string | null };
        return NextResponse.json({ ok: true, ...updated });
      } catch (e) {
        return err(500, (e as Error).message);
      }
    }
    case "refreshMedia": {
      try {
        const r = await refreshPostMedia(id);
        return NextResponse.json({ ok: true, ...r });
      } catch (e) {
        return err(500, (e as Error).message);
      }
    }
    default:
      return err(400, `Unknown action "${action}"`);
  }
}

