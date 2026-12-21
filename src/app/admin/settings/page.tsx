import { getSettings } from "@/lib/settings";
import { requireAdmin } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export default async function AdminSettings() {
  await requireAdmin();
  const s = getSettings();
  return <SettingsClient initial={s} />;
}

import { SettingsClient } from "./client";
