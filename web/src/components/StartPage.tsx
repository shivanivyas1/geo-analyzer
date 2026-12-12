import { useManifest } from "../data/bundle";
import { DEMO_ACCESSION, toHash } from "../route";

const DEMO_HREF = toHash({ kind: "step", accession: DEMO_ACCESSION, step: "data" });

/** The first screen: what the tool does, and the ways to start. */
export function StartPage() {
  const { manifest } = useManifest(DEMO_ACCESSION);
  return (
    <>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 sm:py-20">
        <h1 className="text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
          GEO Analyzer
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-slate-600">
          Analyze gene-expression data from NCBI GEO, step by step. Every calculation runs in
          Python, right in your browser.
        </p>

        <ul className="mt-10 grid gap-4 md:grid-cols-3">
          <li>
            <a
              href={DEMO_HREF}
              className="group flex h-full flex-col rounded-xl border border-blue-200 bg-white p-6 shadow-sm transition hover:border-blue-600 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <span className="text-lg font-semibold text-slate-900">Try the demo</span>
              <span className="mt-2 text-slate-600">
                Lung tumors vs normal lung, {DEMO_ACCESSION}
                {manifest && ` · ${manifest.n_samples.toLocaleString("en-US")} samples`}
              </span>
              <span className="mt-auto pt-6 text-sm font-medium text-blue-700">
                Open the demo{" "}
                <span
                  aria-hidden="true"
                  className="inline-block transition group-hover:translate-x-0.5"
                >
                  →
                </span>
              </span>
            </a>
          </li>
          <ComingLaterTile
            title="Load a GEO dataset"
            text="Type an accession; your browser downloads it from NCBI."
          />
          <ComingLaterTile
            title="Use your own file"
            text="An expression table plus a sample sheet. It never leaves your computer."
          />
        </ul>
      </main>

      <footer className="border-t border-slate-200 px-4 py-6 text-center text-sm text-slate-600 sm:px-6">
        An educational research tool, not for diagnosis.
      </footer>
    </>
  );
}

function ComingLaterTile({ title, text }: { title: string; text: string }) {
  return (
    <li className="flex h-full flex-col rounded-xl border border-dashed border-slate-300 p-6">
      <span className="text-lg font-semibold text-slate-700">{title}</span>
      <span className="mt-2 text-slate-600">{text}</span>
      <span className="mt-auto pt-6">
        <span className="rounded-full bg-slate-200/70 px-2.5 py-1 text-xs font-medium text-slate-700">
          Coming later
        </span>
      </span>
    </li>
  );
}
