import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import Link from "next/link";

export const metadata = {
  title: "Privacy Policy",
  description:
    "How APK Vault handles visitor data: no accounts, Google AdSense advertising disclosure, anonymous aggregate read counts, and full source credit.",
};

export default function PrivacyPage() {
  return (
    <>
      <Header statusRight="Legal · Privacy" />
      <main id="main-content" className="mx-auto max-w-[1280px] px-4 pb-4 sm:px-6 lg:px-8">
        <p className="mono-label pt-8">
          <Link href="/" className="transition hover:text-[var(--accent)]">Home</Link>
          <span className="mx-1.5 text-[var(--text-faint)]">/</span>
          <span className="!text-[var(--text)]">Privacy</span>
        </p>
        <h1 className="font-display mt-4 text-[clamp(2rem,5vw,3.2rem)] font-bold uppercase leading-none">
          Privacy policy
        </h1>
        <p className="mono-label mt-3">Last updated: December 2026</p>

        <div className="glass mt-6 p-6 sm:p-9">
          <div className="prose max-w-none">
            <p>
              APK Vault is a free reading site about Android apps and games. This policy explains,
              in plain language, what data exists when you read it — and what does not.
            </p>

            <h2>Readers: no accounts</h2>
            <ul>
              <li>You do not need an account to read APK Vault, and we do not ask for your name or email address.</li>
              <li>We set no first-party tracking cookies of our own. Advertising is served by Google AdSense — see the next section.</li>
              <li>Your light/dark theme choice is stored only in your own browser (local storage) and is never sent to us.</li>
              <li>We keep anonymous, aggregate read counts per story (for example, to show what is popular). These counts store no IP addresses, device identifiers, or user profiles.</li>
            </ul>

            <h2>Service logs</h2>
            <p>
              Our hosting provider processes standard operational logs (such as request timestamps and
              status codes) to run and secure the service. We use these logs to diagnose errors and abuse,
              not to build visitor profiles. We also use Cloudflare Web Analytics, which collects
              aggregate, cookieless performance data (such as page views and load times) without
              identifying individual visitors.
            </p>

            <h2>Operator sign-in</h2>
            <p>
              The site operator signs in to a private admin area using a strictly-necessary session cookie.
              Reader browsers never receive this cookie, and there is no public registration.
            </p>

            <h2>Advertising &amp; cookies (Google AdSense)</h2>
            <p>
              APK Vault runs advertisements served by Google AdSense to keep the site free. When an ad
              loads, Google and its partners may set cookies or use similar technologies (such as web
              beacons and device identifiers) to serve ads based on your prior visits to this and other
              websites, measure ad performance, and — where required by law — only with your consent.
            </p>
            <ul>
              <li>Google uses advertising cookies to serve personalized ads based on your visits to this site and other sites on the internet.</li>
              <li>You can opt out of personalized advertising at <a href="https://www.google.com/settings/ads" rel="noopener">google.com/settings/ads</a>, or learn how Google and its partners use data at <a href="https://policies.google.com/technologies/ads" rel="noopener">policies.google.com/technologies/ads</a>.</li>
              <li>Visitors in regions that require it (such as the EEA and UK) are shown a consent prompt before personalized ads load, and can change their choice at any time.</li>
              <li>We hold no reader identities and sell none. Ad partners receive only the technical data their systems collect during ad delivery, under Google&apos;s policies.</li>
            </ul>

            <h2>External publishers</h2>
            <p>
              Stories link out to the original publishers, developers, and other external sites. Those
              sites have their own privacy practices, which we do not control. Check their policies before
              submitting any personal information there.
            </p>

            <h2>Content and attribution</h2>
            <p>
              Stories on APK Vault credit their original publishers, and outbound links point to the source.
              Rights holders who want a story corrected or removed can contact the site operator, and we
              will review the request promptly.
            </p>

            <h2>Your choices</h2>
            <ul>
              <li>Read without an account — always.</li>
              <li>Clear your browser storage at any time to reset your theme choice.</li>
              <li>Block or clear third-party cookies in your browser settings to stop ad personalization.</li>
              <li>Because we hold no reader accounts or profiles, there is no reader data to export or delete.</li>
            </ul>

            <h2>Changes</h2>
            <p>
              If this policy changes materially, the new version will be posted on this page with an updated
              date. Continued use of the site after changes means you accept the updated policy.
            </p>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
