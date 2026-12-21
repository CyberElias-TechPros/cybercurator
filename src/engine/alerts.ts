import { getSettings } from "@/lib/settings";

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
  const s = getSettings();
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

function formatMessage(ctx: AlertContext): string {
  const ts = new Date().toISOString();
  return `[CyberCurator] ${ctx.title} (${ts})${ctx.detail ? `\n${ctx.detail}` : ""}`;
}

async function sendTelegram(botToken: string, chatId: string, text: string) {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {});
}

async function sendWebhook(url: string, text: string, ctx: AlertContext) {
  await fetch(url, {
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
  }).catch(() => {});
}
