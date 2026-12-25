import { getSettings } from "@/lib/settings";
import { requireAdmin } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export default async function AdminSettings() {
  await requireAdmin();
  const s = await getSettings();
  // Redact the Telegram bot token before it reaches the client component:
  // the settings UI must never receive the plaintext secret.
  const initial = {
    ...s,
    telegramBotToken: s.telegramBotToken ? "••••••••" : "",
    webhookUrl: s.webhookUrl ? "••••••••" : "",
  };
  return <SettingsClient initial={initial} />;
}

import { SettingsClient } from "./client";
