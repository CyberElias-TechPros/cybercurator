import type { Metadata } from "next";
import { siteBaseUrl, stringifyJsonLd } from "@/lib/utils";
// Self-hosted variable fonts (Fontsource). Deliberately NOT next/font/google:
// that fetches from Google's CDN at build time, so builds fail without
// network access to fonts.gstatic.com. Fontsource ships the woff2 files in
// node_modules; --font-inter/--font-grotesk are defined in globals.css :root.
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./globals.css";

const SITE_NAME = "CyberCurator";
const SITE_DESCRIPTION =
  "A curation engine that pulls the freshest stories from RSS feeds, rewrites them with AI, and publishes them as a clean, readable blog.";

export const metadata: Metadata = {
  metadataBase: new URL(siteBaseUrl()),
  title: {
    default: `${SITE_NAME} — Curated, Spun, Fresh`,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  formatDetection: { telephone: false, address: false },
  alternates: {
    types: { "application/rss+xml": "/feed.xml" },
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: `${SITE_NAME} — Curated, Spun, Fresh`,
    description: SITE_DESCRIPTION,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — Curated, Spun, Fresh`,
    description: SITE_DESCRIPTION,
    creator: "@" + SITE_NAME.replace(/\s+/g, ""),
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  icons: { icon: "/icon.svg" },
};

/**
 * Site-wide JSON-LD (Organization + WebSite with SearchAction + Blog).
 * Emitted in <head> on every page so Google's rich-result and Knowledge
 * Graph systems, plus AI retrievers, always find a structured identity.
 */
const SITE_URL = siteBaseUrl();

export const siteJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#org`,
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/icon.svg`,
      description: SITE_DESCRIPTION,
      sameAs: [],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: SITE_NAME,
      alternateName: "Cyber Curator",
      publisher: { "@id": `${SITE_URL}/#org` },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${SITE_URL}/?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "Blog",
      "@id": `${SITE_URL}/#blog`,
      name: `${SITE_NAME} — blog`,
      url: `${SITE_URL}/`,
      description: SITE_DESCRIPTION,
      blogPost: [],
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Global schema.org identity for search + AI systems */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: stringifyJsonLd(siteJsonLd) }}
        />
      </head>
      <body
        style={{
          fontFamily: "var(--font-inter)",
        }}
      >
        {children}
      </body>
    </html>
  );
}
