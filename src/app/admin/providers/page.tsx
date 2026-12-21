import { requireAdmin } from "@/lib/admin-guard";
import { formatRelative } from "@/lib/utils";
import { ProvidersClient } from "./providers-client";

export const dynamic = "force-dynamic";

export default async function AdminProviders() {
  await requireAdmin();
  return (
    <>
      <h1 className="mb-2 font-[var(--font-grotesk)] text-2xl font-black">AI Providers</h1>
      <p className="mb-6 text-xs text-[var(--text-dim)]">
        Which gateways actually served recent spins, and their success / rate-limit failure rates.
      </p>
      <ProvidersClient />
    </>
  );
}
