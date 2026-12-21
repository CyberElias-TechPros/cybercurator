/**
 * Probe the keyless free-LLM endpoints to see which are reachable and usable.
 *   npx tsx scripts/probe-llms.ts
 */

const PROBE_PROMPT = "Reply with exactly: OK";

async function chatOpenAICompatible(
  name: string,
  baseUrl: string,
  model: string,
  extraHeaders: Record<string, string> = {}
): Promise<{ ok: boolean; ms: number; text: string; status?: number; error?: string }> {
  const t0 = Date.now();
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...extraHeaders },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: PROBE_PROMPT }],
        max_tokens: 16,
        temperature: 0,
      }),
      signal: AbortSignal.timeout(45_000),
    });
    const ms = Date.now() - t0;
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return { ok: false, ms, status: res.status, error: text.slice(0, 200) };
    }
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const out = json.choices?.[0]?.message?.content ?? "";
    return { ok: out.length > 0, ms, text: out.slice(0, 80) };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, error: (e as Error).message };
  }
}

async function probeModelList(name: string, url: string): Promise<void> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    const text = await res.text().catch(() => "");
    console.log(`\n[models] ${name} → HTTP ${res.status} (${text.length} bytes)`);
    if (res.ok) {
      try {
        const json = JSON.parse(text) as { data?: { id: string }[]; models?: { id: string }[] };
        const ids = (json.data ?? json.models ?? []).map((m) => m.id);
        console.log(`  ${ids.length} models. Free/:free models:`);
        const free = ids.filter((i) => /free/i.test(i));
        free.slice(0, 25).forEach((i) => console.log("   •", i));
        if (free.length === 0) ids.slice(0, 15).forEach((i) => console.log("   •", i));
      } catch {
        console.log("  (could not parse JSON)", text.slice(0, 150));
      }
    }
  } catch (e) {
    console.log(`\n[models] ${name} → ${(e as Error).message}`);
  }
}

async function main() {
  console.log("══ Probing keyless free LLM endpoints ══\n");

  // 1. Kilo Gateway
  await probeModelList("Kilo Gateway", "https://ai-gateway.kilo.ai/api/v1/models");
  const kilo = await chatOpenAICompatible(
    "Kilo Gateway (kilo-auto/free)",
    "https://ai-gateway.kilo.ai/api/v1",
    "kilo-auto/free"
  );
  console.log(`[chat] Kilo kilo-auto/free → ${kilo.ok ? "OK " + kilo.text : "FAIL " + (kilo.error ?? "")} (${kilo.ms}ms)`);

  const kiloNemotron = await chatOpenAICompatible(
    "Kilo Gateway (nemotron-3-nano-omni-30b-a3b-reasoning:free)",
    "https://ai-gateway.kilo.ai/api/v1",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"
  );
  console.log(`[chat] Kilo nemotron-3-nano:free → ${kiloNemotron.ok ? "OK " + kiloNemotron.text : "FAIL " + (kiloNemotron.error ?? "")} (${kiloNemotron.ms}ms)`);

  // 2. OVHcloud AI Endpoints (gpt-oss / llama free anonymous)
  const ovhModels = "https://ovhcloud-ai-endpoints-ai.ovh.io";
  await probeModelList("OVHcloud", `${ovhModels}/v1/models`);
  for (const model of ["gpt-oss-20b", "Meta-Llama-3_3-70B-Instruct"]) {
    const r = await chatOpenAICompatible(`OVHcloud (${model})`, `${ovhModels}/v1`, model);
    console.log(`[chat] OVH ${model} → ${r.ok ? "OK " + r.text : "FAIL " + (r.error ?? "")} (${r.ms}ms)`);
  }

  // 3. AI Horde (text gen v2)
  try {
    const t0 = Date.now();
    const res = await fetch("https://aihorde.net/api/v2/generate/text/async", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: "0000000000" },
      body: JSON.stringify({
        prompt: PROBE_PROMPT,
        params: { max_length: 16 },
        models: [],
      }),
      signal: AbortSignal.timeout(45_000),
    });
    const json = (await res.json()) as { id?: string; status?: string };
    console.log(
      `[horde] async submit → HTTP ${res.status} id=${json.id} status=${json.status} (${Date.now() - t0}ms)`
    );
    if (json.id) {
      // poll once
      await new Promise((r) => setTimeout(r, 6_000));
      const chk = await fetch(`https://aihorde.net/api/v2/generate/check/${json.id}`, {
        signal: AbortSignal.timeout(30_000),
      });
      const cj = (await chk.json()) as { done?: boolean; responses?: { text?: string }[] };
      console.log(`[horde] check ${json.id} → done=${cj.done} text=${cj.responses?.[0]?.text?.slice(0, 60) ?? "(none)"}`);
    }
  } catch (e) {
    console.log(`[horde] FAIL ${(e as Error).message}`);
  }

  // 4. GrexLabs
  await probeModelList("GrexLabs", "https://www.grexlabs.in/api/v1/models");
  const grex = await chatOpenAICompatible(
    "GrexLabs",
    "https://www.grexlabs.in/api/v1",
    "openai/gpt-oss-20b:free"
  );
  console.log(`[chat] GrexLabs → ${grex.ok ? "OK " + grex.text : "FAIL " + (grex.error ?? "")} (${grex.ms}ms)`);

  console.log("\n══ Done ══");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
