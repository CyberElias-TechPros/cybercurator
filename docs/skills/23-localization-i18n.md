# Skill 23 — Localization / i18n

**Purpose:** feeds and readers are global. The blog must support multiple
languages, correct date/number formatting, and RTL.

## Reference repos (techniques synthesized)
- `amannn/next-intl` — App-Router i18n: ICU messages, type-safe keys,
  date/number/relative formatting, localized routing
- `react-i18next` — same catalogs across React + Node
- `i18next` ICU plural / select / rich text
- `next-intl` routing — locale-prefixed paths + translated pathnames (SEO)
- `Intl` / `CLDR` — `Intl.DateTimeFormat`, `Intl.NumberFormat`,
  `Intl.RelativeTimeFormat`
- `css logical properties` — `margin-inline`, `text-align: start` for RTL
- `i18next-browser-languagedetector` — detect + honor user locale
- `next` `locale` metadata + `hreflang`
- `next-intl` middleware — request-scoped locale

## Harmonized techniques
1. **ICU messages, not string concat.** Plurals, selects, interpolation
   (no `t('x') + var`), rich text via `.rich()`.
2. **Locale-aware dates/numbers/relative time.** `format.dateTime`,
   `format.number`, `format.relativeTime` — server and client agree on
   timezone.
3. **Localized routing + `hreflang`.** `/en/...`, `/es/...` with translated
   pathnames for SEO; `hreflang` alternates in metadata.
4. **Locale-aware content.** Feed language detected (`Content-Language` /
   BCP-47); the rewriter can be told the target language; store `lang`
   per post and emit `<html lang>` + `og:locale`.
5. **RTL + logical CSS.** `dir="rtl"` support; use logical properties so
   Arabic/Hebrew render correctly.

## CyberCurator: apply
- Currently English-only. **Add (phased):** `next-intl` for UI strings,
   per-post `lang` detection + `og:locale`, `Intl`-based date/number
   formatting, and `hreflang` when multi-language feeds are enabled.
