/**
 * Builtin deterministic "synonymizer" — CyberSyn's synonymizer_mode,
 * re-implemented for Node. No AI, no keys: a curated synonym table plus
 * stable hash-based selection so the same input always yields the same
 * output. Guarantees the pipeline works out-of-the-box.
 */

const SYN: Record<string, string[]> = {
  // verbs / intensifiers
  shows: ["reveals", "demonstrates", "highlights", "illustrates"],
  said: ["noted", "stated", "remarked", "explained"],
  new: ["novel", "fresh", "cutting-edge", "next-generation"],
  important: ["crucial", "significant", "critical", "key"],
  significant: ["notable", "meaningful", "considerable", "substantial"],
  major: ["major", "principal", "prominent", "substantial"],
  big: ["large", "major", "considerable", "sizable"],
  small: ["small", "modest", "compact", "limited"],
  fast: ["rapid", "swift", "speedy", "quick"],
  quick: ["rapid", "prompt", "swift", "fast"],
  strong: ["robust", "powerful", "sturdy", "firm"],
  weak: ["fragile", "feeble", "limited", "shaky"],
  help: ["assist", "aid", "support", "bolster"],
  improve: ["enhance", "boost", "elevate", "refine"],
  increase: ["rise", "climb", "grow", "surge"],
  decrease: ["fall", "drop", "dip", "shrink"],
  begin: ["start", "kick off", "open", "launch"],
  start: ["begin", "launch", "commence", "initiate"],
  use: ["employ", "utilize", "leverage", "apply"],
  create: ["build", "forge", "craft", "produce"],
  develop: ["design", "build", "shape", "engineer"],
  release: ["launch", "unveil", "issue", "roll out"],
  announce: ["reveal", "unveil", "declare", "disclose"],
  expect: ["anticipate", "predict", "forecast", "look for"],
  believe: ["hold", "consider", "view", "think"],
  think: ["consider", "reason", "judge", "surmise"],
  allow: ["enable", "permit", "let", "authorize"],
  prevent: ["block", "stop", "keep", "forestall"],
  ensure: ["guarantee", "secure", "verify", "back"],
  reduce: ["cut", "trim", "lower", "ease"],
  support: ["back", "fund", "champion", "endorse"],
  oppose: ["resist", "defy", "reject", "fend"],
  continue: ["persist", "keep", "press on", "carry on"],
  change: ["shift", "transform", "alter", "reshape"],
  grow: ["expand", "flourish", "thrive", "scale"],
  launch: ["debuts", "introduces", "unveils", "rolls out"],
  cut: ["trim", "slash", "reduce", "trim"],
  boost: ["raise", "lift", "push up", "amplify"],
  target: ["aim at", "aim", "go after", "homing in on"],
  offer: ["deliver", "supply", "extend", "provide"],
  provide: ["deliver", "supply", "furnish", "extend"],
  need: ["require", "call for", "demand", "need"],
  pay: ["compensate", "shell out", "fork over", "remunerate"],
  cost: ["price", "expense", "stake", "price tag"],
  gain: ["secure", "grab", "land", "earn"],
  lose: ["shed", "suffer", "give up", "part with"],
  win: ["take", "capture", "clutch", "land"],
  meet: ["encounter", "see", "cross paths", "confront"],
  face: ["confront", "square", "grapple", "tackle"],
  tackle: ["take on", "handle", "attack", "grapple"],
  solve: ["crack", "untangle", "resolve", "iron out"],
  fix: ["repair", "mend", "resolve", "patch"],
  build: ["raise", "construct", "erect", "forge"],
  lead: ["head", "steer", "guide", "command"],
  follow: ["track", "shadow", "chase", "mirror"],
  drive: ["fuel", "push", "propel", "power"],
  push: ["press", "drive", "urge", "push"],
  plan: ["scheme", "blueprint", "roadmap", "scheme"],
  system: ["framework", "arrangement", "scheme", "mechanism"],
  industry: ["sector", "field", "domain", "market"],
  technology: ["tool", "gear", "innovation", "gadgetry"],
  research: ["study", "inquiry", "probe", "digging"],
  study: ["review", "audit", "analysis", "close look"],
  analysis: ["breakdown", "read", "post-mortem", "examination"],
  experts: ["specialists", "professionals", "authorities", "gurus"],
  report: ["document", "outline", "summarize", "detail"],
  reports: ["indicates", "points to", "points at", "signals"],
  claim: ["insist", "assert", "argue", "maintain"],
  admit: ["acknowledge", "concede", "counsel", "recognize"],
  warn: ["caution", "advise", "flag", "counsel"],
  praise: ["lauds", "eulogizes", "applauds", "hail"],
  critic: ["criticizes", "faults", "calls out", "condemns"],
  battle: ["struggle", "fight", "war", "war"],
  conflict: ["dispute", "standoff", "showdown", "row"],
  crisis: ["meltdown", "upheaval", "quagmire", "crunch"],
  breakthrough: ["milestone", "advance", "leap", "turning point"],
  progress: ["forward march", "advance", "development", "step"],
  future: ["tomorrow", "road ahead", "down the line", "coming"],
  past: ["previous", "earlier", "once", "bygone"],
  current: ["present", "latest", "current", "existing"],
  recent: ["latest", "fresh", "new", "most recent"],
  popular: ["popular", "beloved", "acclaimed", "well-loved"],
  successful: ["flourishing", "winning", "thriving", "acclaimed"],
  innovative: ["inventive", "groundbreaking", "novel", "fresh"],
  reliable: ["dependable", "trusty", "reliable", "dependable"],
  advanced: ["state-of-the-art", "advanced", "progressive", "leading-edge"],
  available: ["accessible", "on hand", "in hand", "at hand"],
  announced: ["revealed", "unveiled", "disclosed", "announced"],
};

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "but", "if", "then", "else", "when", "at", "by",
  "for", "with", "about", "against", "between", "into", "through", "during",
  "before", "after", "above", "below", "to", "from", "up", "down", "in", "out",
  "on", "off", "over", "under", "again", "further", "once", "here", "there",
  "all", "any", "both", "each", "few", "more", "most", "other", "some", "such",
  "no", "nor", "not", "only", "own", "same", "so", "than", "too", "very",
  "s", "t", "can", "will", "just", "don", "should", "now", "is", "are", "was",
  "were", "be", "been", "being", "have", "has", "had", "do", "does", "did",
]);

function hashPick(input: string, options: string[]): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return options[Math.abs(h) % options.length];
}

function spinText(text: string): string {
  return text.replace(/[A-Za-z][A-Za-z'-]{2,}/g, (word, offset: number, whole: string) => {
    const lower = word.toLowerCase();
    if (STOP_WORDS.has(lower)) return word;
    const options = SYN[lower];
    if (!options || options.length < 2) return word;
    const stable = hashPick(lower + offset.toString(36), options);
    // preserve casing of the first letter
    return /^[a-z]/.test(word) ? stable : stable.charAt(0).toUpperCase() + stable.slice(1);
  });
}

/** Spin only text nodes; every tag and attribute is preserved verbatim. */
export function builtinSpin(input: {
  title: string;
  contentHtml: string;
  guid?: string;
}): { title: string; contentHtml: string } {
  const content = input.contentHtml.replace(/(<[^>]*>)/g, "\u0000$1\u0000");
  const parts = content.split("\u0000");
  const spunParts = parts.map((part, i) => {
    if (i % 2 === 1) return part; // it's a tag
    return spinText(part);
  });
  const newContent = spunParts.join("");

  const spunTitle = spinText(input.title.trim());
  const seeds = ["a", "b", "c"];
  const pick = seeds[hashPick(input.guid ?? spunTitle, seeds).charCodeAt(0) % seeds.length];
  let title: string;
  if (pick === "a") title = spunTitle;
  else if (pick === "b") title = `${spunTitle.replace(/\.$/, "")} — What's Actually Happening`;
  else title = `Beyond ${spunTitle.replace(/\.$/, "")}`;
  title = title.slice(0, 110);

  return { title, contentHtml: newContent };
}

