import { getSettings } from "@/lib/settings";
import { safeFetch } from "@/lib/ssrf";

/**
 * Alerting: notify when a feed run fails or a post errors.
 *
 * - Telegram bot (optional)
 * - Generic JSON webhook (Slack / Discord / ntfy / custom)
 *
 * Best-effort: failures to send an alert are swallowed so the pipeline is
 * never blocked by the alerting path.
 */
export interface AlertContext {
  kind: "run-failed" | "post-failed" | "provider-offline";
  title: string;
  detail?: string;
  feedId?: number;
  feedName?: string;
  provider?: string;
}

export async function sendAlert(ctx: AlertContext): Promise<void> {
  const s = await getSettings();
  const message = formatMessage(ctx);
  const jobs: Promise<void>[] = [];

  if (s.telegramBotToken && s.telegramChatId) {
    jobs.push(sendTelegram(s.telegramBotToken, s.telegramChatId, message));
  }
  if (s.webhookUrl) {
    jobs.push(sendWebhook(s.webhookUrl, message, ctx));
  }

  await Promise.allSettled(jobs);
}

function escapeTelegramHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function formatMessage(ctx: AlertContext): string {
  const ts = new Date().toISOString();
  const title = escapeTelegramHtml(ctx.title);
  const detail = ctx.detail ? `\n${escapeTelegramHtml(ctx.detail)}` : "";
  return `[APK Vault] ${title} (${ts})${detail}`;
}

/** Only http(s) webhook URLs may be used; anything else is ignored. */
function validatedWebhookUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

async function sendTelegram(botToken: string, chatId: string, text: string) {
  const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
  await safeFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
    signal: AbortSignal.timeout(10_000),
    maxBytes: 1_000_000,
  }).catch(() => {});
}

async function sendWebhook(rawUrl: string, text: string, ctx: AlertContext) {
  const url = validatedWebhookUrl(rawUrl);
  if (!url) return;
  await safeFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      kind: ctx.kind,
      feedId: ctx.feedId,
      feedName: ctx.feedName,
      provider: ctx.provider,
      detail: ctx.detail,
    }),
    signal: AbortSignal.timeout(10_000),
    maxBytes: 1_000_000,
  }).catch(() => {});
}
