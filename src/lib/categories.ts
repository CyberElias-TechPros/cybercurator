/**
 * Vertical taxonomy — the site is tailored for Android games + apps,
 * with a game-blog (editorial) vertical alongside the coverage feeds.
 *
 * Stored post/feed categories remain free-text (publishers and the
 * operator choose them); this module maps any stored category string
 * onto a vertical so the homepage sections, header/footer nav, and
 * curated category pages can present a coherent games/apps/blog
 * structure without a schema migration.
 *
 * Matching order matters: editorial signals (guides, reviews,
 * features) win first, then games, then apps. Examples:
 *   "Android Games" → games    "Android Apps" → apps
 *   "Game Guides"   → blog     "Reviews"      → blog
 *   "Tech"          → general  "News"         → general
 *
 * Pure module (no server/client-only imports) so both server pages
 * and the admin feeds client can use it.
 */
export type VerticalId = "games" | "apps" | "blog";
export type CategoryVertical = VerticalId | "general";

export interface VerticalDef {
  id: VerticalId;
  /** Canonical curated slug: /category/<slug> */
  slug: string;
  name: string;
  tagline: string;
  description: string;
}

export const VERTICALS: VerticalDef[] = [
  {
    id: "games",
    slug: "android-games",
    name: "Android Games",
    tagline: "New releases, updates & mobile gaming news",
    description:
      "Android games coverage — new releases, updates, patches and mobile-gaming stories, published daily with full source credit.",
  },
  {
    id: "apps",
    slug: "android-apps",
    name: "Android Apps",
    tagline: "App releases, updates & Android software news",
    description:
      "Android apps coverage — new releases, updates and software stories, published daily with full source credit.",
  },
  {
    id: "blog",
    slug: "game-blog",
    name: "Game Blog",
    tagline: "Guides, features, reviews & opinion",
    description:
      "From the game blog — guides, features, reviews and opinion on the games and apps people actually play, published daily with full source credit.",
  },
];

/** Legacy short slugs that predate the curated taxonomy still resolve. */
const SLUG_ALIASES: Record<string, VerticalId> = {
  games: "games",
  apps: "apps",
  blog: "blog",
};

const BLOG_RE =
  /\b(guide|guides|walkthrough|how[-\s]?to|tips?|feature|features|opinion|editorial|review|reviews|blog|hands[-\s]?on|preview|previews|interview|interviews)\b/;
const GAMES_RE =
  /game|gaming|arcade|console|nintendo|playstation|xbox|esports|pocket gamer|toucharcade/;
const APPS_RE = /app|software|android|utility|utilities|productivity/;

export function verticalForCategory(
  category: string | null | undefined
): CategoryVertical {
  if (!category) return "general";
  const c = category.toLowerCase();
  if (BLOG_RE.test(c)) return "blog";
  if (GAMES_RE.test(c)) return "games";
  if (APPS_RE.test(c)) return "apps";
  return "general";
}

export function verticalById(id: VerticalId): VerticalDef {
  const found = VERTICALS.find((v) => v.id === id);
  if (!found) throw new Error(`Unknown vertical: ${id}`);
  return found;
}

/** Resolve a /category/<slug> URL slug to a curated vertical, if any. */
export function verticalForSlug(slug: string): VerticalDef | null {
  const direct = VERTICALS.find((v) => v.slug === slug);
  if (direct) return direct;
  const alias = SLUG_ALIASES[slug];
  return alias ? verticalById(alias) : null;
}

export interface CategoryCount {
  category: string;
  c: number;
}

/** Sum stored-category counts per vertical (general is omitted). */
export function verticalCounts(
  rows: CategoryCount[]
): Record<VerticalId, number> {
  const out: Record<VerticalId, number> = { games: 0, apps: 0, blog: 0 };
  for (const r of rows) {
    const v = verticalForCategory(r.category);
    if (v !== "general") out[v] += r.c;
  }
  return out;
}

/** Stored category names that belong to a vertical (for SQL IN (...)). */
export function verticalNames(
  rows: CategoryCount[],
  id: VerticalId
): string[] {
  return rows
    .filter((r) => verticalForCategory(r.category) === id)
    .map((r) => r.category);
}

/** Canonical category names used by starter-feed presets + form hints. */
export const CURATED_CATEGORY_NAMES: string[] = VERTICALS.map((v) =>
  v.id === "blog" ? "Game Blog" : v.name
);
