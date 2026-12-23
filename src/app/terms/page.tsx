import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import Link from "next/link";

export const metadata = {
  title: "Terms of Use",
  description:
    "The terms for using APK Vault: stories and source links, catalogue listings and hosted downloads, external trademarks, and accuracy notes.",
};

export default function TermsPage() {
  return (
    <>
      <Header statusRight="Legal · Terms" />
      <main id="main-content" className="mx-auto max-w-[1280px] px-4 pb-4 sm:px-6 lg:px-8">
        <p className="mono-label pt-8">
          <Link href="/" className="transition hover:text-[var(--accent)]">Home</Link>
          <span className="mx-1.5 text-[var(--text-faint)]">/</span>
          <span className="!text-[var(--text)]">Terms</span>
        </p>
        <h1 className="font-display mt-4 text-[clamp(2rem,5vw,3.2rem)] font-bold uppercase leading-none">
          Terms of use
        </h1>
        <p className="mono-label mt-3">Last updated: December 2026</p>

        <div className="glass mt-6 p-6 sm:p-9">
          <div className="prose max-w-none">
            <p>
              By reading APK Vault you agree to these terms. They are written to be short, honest, and
              understandable.
            </p>

            <h2>What this site is</h2>
            <p>
              APK Vault publishes stories about Android apps and games — releases, updates, and guides —
              and links to the original publishers. APK Vault also maintains a catalogue of Android apps and games. Some listed versions are hosted on APK Vault after an operator review; others link out to the original publisher or developer page, under their terms.
            </p>

            <h2>External content and trademarks</h2>
            <ul>
              <li>App and game names, logos, and screenshots belong to their respective owners. Mention here does not imply affiliation or endorsement.</li>
              <li>Stories credit their original publishers, and outbound links go to the source.</li>
              <li>External sites are responsible for their own content, downloads, and policies.</li>
            </ul>

            <h2>Downloads &amp; catalogue listings</h2>
            <ul>
              <li>Catalogue listings use app names and details for identification only. All trademarks belong to their owners; listing does not imply affiliation or endorsement.</li>
              <li>Hosted files are provided &ldquo;as is&rdquo;, without warranty. Structural checks (package name, size, and hash where recorded) are not a safety guarantee — review the details on each listing, and only install software from sources you trust.</li>
              <li>Rights holders who believe a listing infringes their rights can contact the site operator for prompt review and removal.</li>
              <li>Availability can change without notice when a version is superseded or withdrawn.</li>
            </ul>

            <h2>Accuracy</h2>
            <p>
              Versions, features, and availability change often. Always confirm the current version and
              device requirements on the publisher page before installing anything, and only install
              software from sources you trust.
            </p>

            <h2>Acceptable use</h2>
            <ul>
              <li>Do not abuse the site or its endpoints (for example, automated hammering that degrades service for others).</li>
              <li>Do not misrepresent APK Vault content as your own original reporting.</li>
              <li>RSS and llms.txt feeds are provided for readers and tools; reasonable personal use is welcome.</li>
            </ul>

            <h2>No warranty</h2>
            <p>
              The site is provided &ldquo;as is&rdquo;, without warranties of any kind. We work to keep information
              accurate and pages fast, but we cannot guarantee uninterrupted availability or error-free content.
            </p>

            <h2>Changes</h2>
            <p>
              These terms may be updated over time. The current version always lives on this page, with its
              last-updated date above.
            </p>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
