import Link from "next/link";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

export default function NotFound() {
  return (
    <>
      <Header statusLeft="Curation engine live" statusRight="Error · 404" />
      <main id="main-content" className="mx-auto grid max-w-[1280px] place-items-center px-4 py-20 sm:px-6 lg:px-8">
        <div className="text-center">
          <p className="pill pill-rose mx-auto">Error · Not found</p>
          <p className="font-display mt-4 text-[clamp(4.5rem,14vw,8.5rem)] font-bold leading-none text-[var(--accent)]">404</p>
          <h1 className="font-display mt-2 text-3xl font-bold uppercase">That story isn’t here</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[var(--text-dim)]">
            The page you’re looking for was moved, unpublished, or never existed.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link href="/" className="btn btn-primary btn-pill">Back to the front page</Link>
            <Link href="/feed.xml" className="btn btn-outline btn-pill">RSS feed</Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
