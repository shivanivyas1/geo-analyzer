import { type FormEvent, useId, useState } from "react";
import { useManifest } from "../data/bundle";
import { seriesStore } from "../data/series";
import type { RowsKind } from "../python/protocol";
import { DEMO_ACCESSION, FILE_DATASET, normalizeAccession, toHash } from "../route";

const DEMO_HREF = toHash({ kind: "step", accession: DEMO_ACCESSION, step: "data" });

/** The first screen: what the tool does, and the ways to start. */
export function StartPage() {
  const { manifest } = useManifest(DEMO_ACCESSION);
  return (
    <>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 sm:py-20">
        <h1 className="font-serif text-[40px] leading-[1.08] font-semibold tracking-[-0.015em] text-ink sm:text-[52px]">
          GEO Analyzer
        </h1>
        <p className="mt-4 max-w-[52ch] font-serif text-[19px] leading-relaxed text-ink-2">
          Analyze gene-expression data from NCBI GEO, step by step. Every calculation runs in
          Python, right in your browser.
        </p>

        <ul className="mt-10 grid gap-4 md:grid-cols-3">
          <li>
            <a
              href={DEMO_HREF}
              className="flex h-full flex-col rounded-ctl border-[1.5px] border-ink bg-white p-5 hover:bg-side focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <span className="text-lg font-semibold text-ink">Try the demo</span>
              <span className="mt-1.5 text-ink-2">
                Lung tumors vs normal lung ({DEMO_ACCESSION}
                {manifest && `, ${manifest.n_samples.toLocaleString("en-US")} samples`})
              </span>
              <span className="mt-auto pt-5 text-sm font-semibold text-ink underline decoration-[1.5px] underline-offset-4">
                Open the demo
              </span>
            </a>
          </li>
          <OpenSeries />
          <OpenFiles />
        </ul>
      </main>

      <footer className="border-t border-line px-4 py-6 text-center text-[13px] text-ink-2 sm:px-6">
        An educational research tool, not for diagnosis.
      </footer>
    </>
  );
}

/** Opens any GEO series by its accession; GSE10072 opens the demo. */
function OpenSeries() {
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const id = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const accession = normalizeAccession(text);
    if (!accession) {
      setInvalid(true);
      return;
    }
    window.location.hash = toHash({ kind: "step", accession, step: "data" });
  };
  return (
    <li className="flex h-full flex-col rounded-ctl border-[1.5px] border-ink bg-white p-5">
      <form onSubmit={submit} noValidate className="flex h-full flex-col">
        <label htmlFor={`${id}-accession`} className="text-lg font-semibold text-ink">
          Open a GEO series
        </label>
        <span id={`${id}-help`} className="mt-1.5 text-ink-2">
          Human, one-colour microarrays. Your browser downloads the files from NCBI.
        </span>
        <span className="mt-auto flex gap-2 pt-5">
          <input
            id={`${id}-accession`}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setInvalid(false);
            }}
            placeholder="GSE32863"
            aria-label="GEO series accession"
            aria-invalid={invalid}
            aria-describedby={invalid ? `${id}-error` : `${id}-help`}
            autoComplete="off"
            spellCheck={false}
            className="w-full min-w-0 rounded-ctl border border-line-strong bg-white px-3 py-1.5 text-ink placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink"
          />
          <button
            type="submit"
            className="rounded-ctl bg-ink px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Open
          </button>
        </span>
        {invalid && (
          <span id={`${id}-error`} className="mt-2 text-sm text-ink">
            A GEO series accession looks like GSE32863.
          </span>
        )}
      </form>
    </li>
  );
}

const FIELD =
  "w-full min-w-0 rounded-ctl border border-line-strong bg-white px-2.5 py-1.5 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink";
const FILE_FIELD =
  "w-full min-w-0 text-sm text-ink-2 file:mr-2.5 file:cursor-pointer file:rounded-ctl file:border file:border-line-strong file:bg-white file:px-2.5 file:py-1 file:text-sm file:font-semibold file:text-ink hover:file:bg-side focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const ROWS: [RowsKind, string][] = [
  ["symbol", "Gene symbols"],
  ["entrez", "Entrez Gene IDs"],
  ["probe", "Probe IDs of a GEO platform"],
];
const PLATFORM = /^GPL\d+$/;

/** Opens the user's expression table and sample sheet. They stay in this page's memory. */
function OpenFiles() {
  const [table, setTable] = useState<File | null>(null);
  const [sheet, setSheet] = useState<File | null>(null);
  const [rows, setRows] = useState<RowsKind>("symbol");
  const [platform, setPlatform] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const gpl = platform.trim().toUpperCase();
    if (!table || !sheet) {
      setProblem("Choose an expression table and a sample sheet.");
      return;
    }
    if (rows === "probe" && !PLATFORM.test(gpl)) {
      setProblem("Enter the platform, like GPL570.");
      return;
    }
    seriesStore
      .openFiles({ table, sheet, rows, platform: rows === "probe" ? gpl : null })
      .catch(() => {});
    window.location.hash = toHash({ kind: "step", accession: FILE_DATASET, step: "data" });
  };
  const fileInput = (label: string, name: string, set: (file: File | null) => void) => (
    <label className="grid gap-1 text-sm font-semibold text-ink">
      {label}
      <input
        type="file"
        name={name}
        accept=".csv,.tsv,.txt,.gz"
        onChange={(event) => {
          set(event.target.files?.[0] ?? null);
          setProblem(null);
        }}
        className={`${FILE_FIELD} font-normal`}
      />
    </label>
  );
  return (
    <li className="flex h-full flex-col rounded-ctl border-[1.5px] border-ink bg-white p-5">
      <form
        onSubmit={submit}
        noValidate
        aria-labelledby={`${id}-title`}
        className="flex h-full flex-col"
      >
        <h2 id={`${id}-title`} className="text-lg font-semibold text-ink">
          Use your own files
        </h2>
        <span className="mt-1.5 text-ink-2">
          An expression table and a sample sheet, as CSV or TSV. They stay on this computer.
        </span>
        <details className="mt-2 text-sm text-ink-2">
          <summary className="cursor-pointer rounded-sm text-ink underline decoration-ink-3 underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-ink">
            What the files look like
          </summary>
          <p className="mt-1.5">
            <b className="font-semibold text-ink">Expression table:</b> one row per gene, one column
            per sample; the first column names the gene, the header names the samples. Normalized
            values, log2 or not.
          </p>
          <p className="mt-1.5">
            <b className="font-semibold text-ink">Sample sheet:</b> one row per sample; the first
            column holds the sample names from the table's header, the others describe the samples,
            such as tissue or patient.
          </p>
        </details>
        <div className="mt-4 grid gap-3">
          {fileInput("Expression table", "table", setTable)}
          {fileInput("Sample sheet", "sheet", setSheet)}
          <label className="grid gap-1 text-sm font-semibold text-ink">
            Rows are
            <select
              value={rows}
              onChange={(event) => {
                setRows(event.target.value as RowsKind);
                setProblem(null);
              }}
              className={`${FIELD} font-normal`}
            >
              {ROWS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {rows === "probe" && (
            <label className="grid gap-1 text-sm font-semibold text-ink">
              Platform
              <input
                value={platform}
                onChange={(event) => {
                  setPlatform(event.target.value);
                  setProblem(null);
                }}
                placeholder="GPL570"
                autoComplete="off"
                spellCheck={false}
                className={`${FIELD} font-normal placeholder:text-ink-3`}
              />
            </label>
          )}
        </div>
        <span className="mt-auto flex justify-end pt-5">
          <button
            type="submit"
            className="rounded-ctl bg-ink px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Open files
          </button>
        </span>
        {problem && (
          <span role="alert" className="mt-2 text-sm text-ink">
            {problem}
          </span>
        )}
      </form>
    </li>
  );
}
