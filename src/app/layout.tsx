import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk", display: "swap" });

const SITE_NAME = "CyberCurator";
const SITE_DESCRIPTION =
  "A curation engine that pulls the freshest stories from RSS feeds, rewrites them with AI, and publishes them as a clean, readable blog.";

export const metadata: Metadata = {
  metadataBase: process.env.NEXT_PUBLIC_SITE_URL
    ? new URL(process.env.NEXT_PUBLIC_SITE_URL)
    : undefined,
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
export const siteJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://cybercurator.app/#org",
      name: SITE_NAME,
      url: "https://cybercurator.app/",
      logo: "https://cybercurator.app/icon.svg",
      description: SITE_DESCRIPTION,
      sameAs: [],
    },
    {
      "@type": "WebSite",
      "@id": "https://cybercurator.app/#website",
      url: "https://cybercurator.app/",
      name: SITE_NAME,
      alternateName: "Cyber Curator",
      publisher: { "@id": "https://cybercurator.app/#org" },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: "https://cybercurator.app/?q={search_term_string}",
        },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "Blog",
      "@id": "https://cybercurator.app/#blog",
      name: `${SITE_NAME} — blog`,
      url: "https://cybercurator.app/",
      description: SITE_DESCRIPTION,
      blogPost: [],
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable}`}>
      <head>
        {/* Global schema.org identity for search + AI systems */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd) }}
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
