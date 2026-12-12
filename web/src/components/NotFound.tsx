import { DEMO_ACCESSION } from "../route";
import { TopBar } from "./TopBar";

export function NotFound() {
  return (
    <>
      <TopBar />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-16 sm:px-6 sm:py-24">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Page not found</h1>
        <p className="mt-3 text-lg text-slate-600">
          This link doesn't match a page in GEO Analyzer. In this version only the {DEMO_ACCESSION}{" "}
          demo is available.
        </p>
        <a
          href="#/"
          className="mt-8 inline-flex items-center rounded-lg bg-blue-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          Go to the start page
        </a>
      </main>
    </>
  );
}
