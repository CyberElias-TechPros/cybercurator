import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

/**
 * Serves locally-stored media from public/media.
 *
 * Why a route instead of relying on Next's public/ serving? In production
 * (`next start`) the public directory is snapshotted at boot, so images
 * localized at runtime returned 404 until the next restart. This handler
 * reads from disk per-request, with strict traversal protection. Media keys
 * are content-addressed (see pipeline.localizeImages), so long-lived cache
 * headers are safe.
 */
const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
};

async function serve(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await ctx.params;
  const clean = segments
    .map((s) => decodeURIComponent(s))
    .filter((s) => s && s !== "." && s !== ".." && !s.includes("/") && !s.includes("\\") && !s.includes("\0"));
  if (clean.length !== segments.length || clean.length === 0) {
    return new Response("Not found", { status: 404 });
  }
  const root = path.resolve(process.cwd(), "public", "media");
  const file = path.resolve(root, ...clean);
  if (file !== root && !file.startsWith(root + path.sep)) {
    return new Response("Not found", { status: 404 });
  }
  let stat: fs.Stats;
  try {
    stat = fs.statSync(file);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (!stat.isFile()) return new Response("Not found", { status: 404 });

  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] ?? "application/octet-stream";
  if (req.method === "HEAD") {
    return new Response(null, {
      headers: { "Content-Type": type, "Content-Length": String(stat.size), "Cache-Control": "public, max-age=31536000, immutable" },
    });
  }
  const body = fs.readFileSync(file);
  return new Response(body, {
    headers: { "Content-Type": type, "Content-Length": String(body.byteLength), "Cache-Control": "public, max-age=31536000, immutable" },
  });
}

export const GET = serve;
export const HEAD = serve;
