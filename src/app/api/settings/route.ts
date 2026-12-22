import { db } from "@/lib/db";
import { getSettings, type Settings } from "@/lib/settings";
import { isAuthed, err } from "@/lib/api-helpers";
import { probeProviders } from "@/engine/probe-providers";
import { sync as syncDb } from "@/lib/db-sync";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// GET /api/settings
export async function GET(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const s = getSettings();
  const providerStatus = await probeProviders();
  return NextResponse.json({ settings: s, providerStatus });
}

// PUT /api/settings
export async function PUT(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const body = await req.json().catch(() => null);
  if (!body) return err(400, "Empty body");

  const d = db();
  const upsert = d.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  );

  const s = getSettings();
  const next: Partial<Settings> = { ...s };
  if (body.rewriteProvider !== undefined) next.rewriteProvider = body.rewriteProvider;
  if (body.kiloBaseUrl !== undefined) next.kiloBaseUrl = String(body.kiloBaseUrl);
  if (body.kiloModel !== undefined) next.kiloModel = String(body.kiloModel);
  if (body.grexBaseUrl !== undefined) next.grexBaseUrl = String(body.grexBaseUrl);
  if (body.grexModel !== undefined) next.grexModel = String(body.grexModel);
  if (body.hordeUrl !== undefined) next.hordeUrl = String(body.hordeUrl);
  if (body.ollamaBaseUrl !== undefined) next.ollamaBaseUrl = String(body.ollamaBaseUrl);
  if (body.ollamaModel !== undefined) next.ollamaModel = String(body.ollamaModel);
  if (body.openrouterModel !== undefined) next.openrouterModel = String(body.openrouterModel);
  if (body.hfModel !== undefined) next.hfModel = String(body.hfModel);
  if (body.customBaseUrl !== undefined) next.customBaseUrl = String(body.customBaseUrl);
  if (body.customModel !== undefined) next.customModel = String(body.customModel);
  if (body.telegramBotToken !== undefined) next.telegramBotToken = String(body.telegramBotToken);
  if (body.telegramChatId !== undefined) next.telegramChatId = String(body.telegramChatId);
  if (body.webhookUrl !== undefined) next.webhookUrl = String(body.webhookUrl);
  if (body.rewriteStyle !== undefined) next.rewriteStyle = body.rewriteStyle;
  if (body.linkToSource !== undefined) next.linkToSource = !!body.linkToSource;
  if (body.canonicalToSource !== undefined) next.canonicalToSource = !!body.canonicalToSource;
  if (body.fullTextMinWords !== undefined) next.fullTextMinWords = parseInt(String(body.fullTextMinWords), 10) || 0;
  if (body.spinMinWords !== undefined) next.spinMinWords = parseInt(String(body.spinMinWords), 10) || 0;
  if (body.mediaStorage !== undefined) next.mediaStorage = body.mediaStorage;
  if (body.autoPublish !== undefined) next.autoPublish = !!body.autoPublish;

  for (const [k, v] of Object.entries(next)) {
    upsert.run(k, String(v));
  }

  const updated = getSettings();
  const providerStatus = await probeProviders();
  await syncDb();
  return NextResponse.json({ settings: updated, providerStatus });
}

// POST /api/settings/reset
export async function POST(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  db().exec(`DELETE FROM settings`);
  const s = getSettings();
  await syncDb();
  return NextResponse.json({ settings: s });
}
