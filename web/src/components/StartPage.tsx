import { type FormEvent, useId, useState } from "react";
import { useManifest } from "../data/bundle";
import { DEMO_ACCESSION, normalizeAccession, toHash } from "../route";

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
          <ComingLater
            title="Use your own file"
            text="An expression table plus a sample sheet. It never leaves your computer."
          />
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

function ComingLater({ title, text }: { title: string; text: string }) {
  return (
    <li className="flex h-full flex-col rounded-ctl border border-dashed border-line-strong p-5 text-ink-2">
      <span className="text-lg font-semibold">{title}</span>
      <span className="mt-1.5">{text}</span>
      <span className="mt-auto pt-5">
        <span className="rounded-ctl border border-line-strong px-1.5 py-0.5 text-xs">
          Coming later
        </span>
      </span>
    </li>
  );
}
