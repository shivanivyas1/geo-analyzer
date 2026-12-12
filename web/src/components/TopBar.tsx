import { useManifest } from "../data/bundle";
import { toHash } from "../route";
import { PythonStatus } from "./PythonStatus";

/** The bar across the top of every page. On a dataset's pages it also names the dataset. */
export function TopBar({ accession }: { accession?: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
      <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
        <a
          href="#/"
          className="flex items-center gap-2 rounded-md font-semibold whitespace-nowrap text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <Logo />
          {/* On narrow phones only the logo shows; screen readers still hear the name. */}
          <span className="max-sm:sr-only">GEO Analyzer</span>
        </a>
        {accession && <DatasetLink accession={accession} />}
        <div className="ml-auto">
          <PythonStatus />
        </div>
      </div>
    </header>
  );
}

function DatasetLink({ accession }: { accession: string }) {
  const { manifest } = useManifest(accession);
  return (
    <>
      <span aria-hidden="true" className="text-slate-300">
        /
      </span>
      <a
        href={toHash({ kind: "step", accession, step: "data" })}
        title={manifest?.title}
        className="rounded-md px-1 font-medium text-slate-700 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        {accession}
      </a>
    </>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
      <rect width="32" height="32" rx="7" className="fill-blue-600" />
      <path
        d="M9 22V14M16 22V9M23 22v-5"
        stroke="white"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
