import { saveSetting } from "../src/lib/settings";
import { rewrite } from "../src/engine/rewriter";

const sample = {
  title: "Big Tech Faces New AI Regulators",
  contentHtml:
    "<p>Major technology companies are preparing for a new wave of artificial intelligence oversight after regulators announced sweeping rules on algorithmic transparency and model safety. The new framework, expected to take effect next quarter, will require firms to disclose how their systems make decisions and to conduct independent audits. Executives described the move as both a compliance burden and a chance to build consumer trust in a market where trust is scarce.</p>" +
    "<p>Industry groups said the rules would raise the cost of running frontier models, but argued that clear standards ultimately benefit smaller competitors who can no longer match the compute budgets of the largest labs. Independent safety researchers welcomed the audit requirement as a first step toward verifiable claims about model behavior.</p>",
};

async function main() {
  const which = process.argv[2] ?? "auto";
  saveSetting("rewriteProvider", which);
  saveSetting("spinMinWords", "0"); // force the LLM path for this test

  const t0 = Date.now();
  const out = await rewrite(sample.title, sample.contentHtml, "https://example.com/story");
  const ms = Date.now() - t0;

  console.log(`\nprovider = ${out.provider} / ${out.model}   (${ms}ms)   spun=${out.spun}\n`);
  console.log("NEW TITLE:", out.title);
  console.log("\nNEW HTML (first 600 chars):\n", out.contentHtml.slice(0, 600));
}

main().catch((e) => {
  console.error("REWRITE FAILED:", e);
  process.exit(1);
});
