import { getSettings, setSetting, parseStoredBool, PROVIDERS, REWRITE_STYLES, MEDIA_STORAGE_OPTIONS, type Settings } from "@/lib/settings";
import { isAuthed, err } from "@/lib/api-helpers";
import { probeProviders } from "@/engine/probe-providers";
import { sync as syncDb } from "@/lib/db-sync";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function wantsProbe(req: Request): boolean {
  return new URL(req.url).searchParams.get("probe") === "1";
}

/** Never echo secrets back to the client in plaintext (bot token, webhook URL). */
function publicSettings(s: Settings) {
  return {
    ...s,
    telegramBotToken: s.telegramBotToken ? "••••••••" : "",
    telegramTokenSet: !!s.telegramBotToken,
    webhookUrl: s.webhookUrl ? "••••••••" : "",
    webhookUrlSet: !!s.webhookUrl,
  };
}

// GET /api/settings — provider probing is opt-in (?probe=1): it pings up to
// six gateways sequentially and slowed every settings load by seconds.
export async function GET(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const payload: Record<string, unknown> = { settings: publicSettings(getSettings()) };
  if (wantsProbe(req)) payload.providerStatus = await probeProviders();
  return NextResponse.json(payload);
}

// PUT /api/settings — PARTIAL update: only keys present in the body are
// written. (The previous implementation rewrote every setting on every PUT,
// which baked resolved env/default values into the DB and clobbered them.)
export async function PUT(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return err(400, "Empty body");

  const str = (k: string) => (body[k] !== undefined ? String(body[k]) : undefined);
  const num = (k: string, min: number, max: number) => {
    if (body[k] === undefined) return undefined;
    const n = parseInt(String(body[k]), 10);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : undefined;
  };

  if (body.rewriteProvider !== undefined) {
    if (!PROVIDERS.includes(body.rewriteProvider)) return err(400, `Invalid rewriteProvider "${body.rewriteProvider}"`);
    setSetting("rewriteProvider", body.rewriteProvider);
  }
  for (const k of [
    "kiloBaseUrl", "kiloModel", "grexBaseUrl", "grexModel", "hordeUrl",
    "ollamaBaseUrl", "ollamaModel", "openrouterModel", "hfModel",
    "customBaseUrl", "customModel", "telegramChatId",
  ] as const) {
    const v = str(k);
    if (v !== undefined) setSetting(k, v);
  }
  // Bot token: only overwrite when a real new value is supplied (the UI
  // sends the redacted mask when unchanged). Empty string clears it.
  if (body.telegramBotToken !== undefined) {
    const v = String(body.telegramBotToken);
    if (v && v !== "••••••••") setSetting("telegramBotToken", v);
    else if (v === "") setSetting("telegramBotToken", "");
  }
  // Webhook URL: same mask protocol as the bot token.
  if (body.webhookUrl !== undefined) {
    const v = String(body.webhookUrl);
    if (v && v !== "••••••••") setSetting("webhookUrl", v);
    else if (v === "") setSetting("webhookUrl", "");
  }
  if (body.rewriteStyle !== undefined) {
    if (!REWRITE_STYLES.includes(body.rewriteStyle)) return err(400, `Invalid rewriteStyle "${body.rewriteStyle}"`);
    setSetting("rewriteStyle", body.rewriteStyle);
  }
  if (body.mediaStorage !== undefined) {
    if (!MEDIA_STORAGE_OPTIONS.includes(body.mediaStorage)) return err(400, `Invalid mediaStorage "${body.mediaStorage}"`);
    setSetting("mediaStorage", body.mediaStorage);
  }
  const bool = (v: unknown, fallback: boolean) =>
    typeof v === "boolean" ? v : parseStoredBool(String(v), fallback);
  if (body.linkToSource !== undefined) setSetting("linkToSource", bool(body.linkToSource, true));
  if (body.canonicalToSource !== undefined) setSetting("canonicalToSource", bool(body.canonicalToSource, true));
  if (body.autoPublish !== undefined) setSetting("autoPublish", bool(body.autoPublish, false));
  const ftw = num("fullTextMinWords", 0, 100_000);
  if (ftw !== undefined) setSetting("fullTextMinWords", ftw);
  const smw = num("spinMinWords", 0, 100_000);
  if (smw !== undefined) setSetting("spinMinWords", smw);

  const payload: Record<string, unknown> = { settings: publicSettings(getSettings()) };
  if (wantsProbe(req)) payload.providerStatus = await probeProviders();
  await syncDb();
  return NextResponse.json(payload);
}

// POST /api/settings — legacy alias: wipes all stored settings (same as
// POST /api/settings/reset). Kept so older clients/scripts keep working.
export async function POST(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const { db } = await import("@/lib/db");
  db().exec(`DELETE FROM settings`);
  await syncDb();
  return NextResponse.json({ settings: publicSettings(getSettings()) });
}
