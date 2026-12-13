import { DEMO_ACCESSION } from "../route";
import { TopBar } from "./TopBar";

export function NotFound() {
  return (
    <>
      <TopBar />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-16 sm:px-6 sm:py-24">
        <h1 className="font-serif text-[36px] leading-[1.12] font-semibold tracking-[-0.012em] text-ink">
          Page not found
        </h1>
        <p className="mt-3 font-serif text-lg text-ink-2">
          This link doesn't match a page in GEO Analyzer. In this version only the {DEMO_ACCESSION}{" "}
          demo is available.
        </p>
        <a
          href="#/"
          className="mt-8 inline-flex items-center rounded-ctl bg-ink px-4 py-2.5 font-semibold text-white hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          Go to the start page
        </a>
      </main>
    </>
  );
}
