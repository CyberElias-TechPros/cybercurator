async function probe(name: string, url: string, model: string, headers: Record<string, string> = {}) {
  const t0 = Date.now();
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Say OK" }],
        max_tokens: 8,
        temperature: 0,
      }),
      signal: AbortSignal.timeout(90_000),
    });
    const ms = Date.now() - t0;
    const text = await res.text().catch(() => "");
    let summary = text.slice(0, 300);
    if (res.ok) {
      try {
        const j = JSON.parse(text);
        summary = j.choices?.[0]?.message?.content ?? text.slice(0, 200);
      } catch { /* keep raw */ }
    }
    console.log(`[${name}] ${model}\n  HTTP ${res.status} (${ms}ms): ${summary}\n`);
  } catch (e) {
    console.log(`[${name}] ${model}\n  ${(e as Error).message}\n`);
  }
}

async function main() {
  // Kilo — try a few free models, check the actual response body
  await probe("Kilo", "https://ai-gateway.kilo.ai/api/v1", "openrouter/free");
  await probe("Kilo", "https://ai-gateway.kilo.ai/api/v1", "kilo-auto/free");
  await probe("Kilo", "https://ai-gateway.kilo.ai/api/v1", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free");

  // GrexLabs — use the model name they explicitly suggested
  await probe("GrexLabs", "https://www.grexlabs.in/api/v1", "auto:free");

  // GrexLabs — try openrouter-style free model
  await probe("GrexLabs", "https://www.grexlabs.in/api/v1", "openrouter/free");

  // OVHcloud — try alternate host patterns
  for (const host of [
    "https://ovhcloud-ai-endpoints-ai.ovh.io",
    "https://endpoints.ovh.io",
    "https://ai-endpoints.ovh.io",
  ]) {
    try {
      const res = await fetch(`${host}/v1/models`, { signal: AbortSignal.timeout(10_000) });
      const t = await res.text().catch(() => "");
      console.log(`[OVH] ${host}/v1/models → HTTP ${res.status} (${t.length}b)\n`);
    } catch (e) {
      console.log(`[OVH] ${host} → ${(e as Error).message}\n`);
    }
  }
}

main();
