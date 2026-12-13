import { type ReactNode, useMemo, useState } from "react";
import { Alert } from "../components/Alert";
import { TABLE_CAPTION } from "../components/Figure";
import { SortHeader } from "../components/SortHeader";
import { StepHeader } from "../components/StepHeader";
import { type Manifest, type Preparation, useManifest } from "../data/bundle";
import { useJson } from "../data/results";
import type { Samples } from "../data/types";
import { formatCount } from "../format";
import { type Cell, filterRows, pageOf, type SortDirection, sortRows } from "../table";
import { stepById } from "./steps";

/** Step 1: what's in the dataset. Every number comes from the bundle (manifest and samples). */
export function DataStep({ accession }: { accession: string }) {
  const { manifest, error } = useManifest(accession);
  return (
    <>
      <StepHeader step={stepById("data")} />
      {error && <Alert>Couldn't load the dataset: {error}</Alert>}
      {!error && !manifest && <p className="text-ink-2">Loading the dataset…</p>}
      {manifest && (
        <div className="grid max-w-5xl grid-cols-1 gap-12">
          <DatasetFacts manifest={manifest} />
          <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-2 lg:gap-10">
            {manifest.preparation.smoking_by_tissue && (
              <SmokingByTissue counts={manifest.preparation.smoking_by_tissue} />
            )}
            <ProbeTable preparation={manifest.preparation} />
          </div>
          <Checks preparation={manifest.preparation} />
          <SampleTable accession={accession} />
        </div>
      )}
    </>
  );
}

function DatasetFacts({ manifest }: { manifest: Manifest }) {
  const tissues = Object.entries(manifest.tissue_counts)
    .map(([tissue, count]) => `${formatCount(count)} ${tissue}`)
    .join(", ");
  return (
    <section className="max-w-3xl">
      <h2 className="font-serif text-xl leading-snug font-semibold text-ink">{manifest.title}</h2>
      <dl
        data-testid="dataset-summary"
        className="mt-4 grid grid-cols-[6rem_1fr] gap-x-4 gap-y-2.5 border-t border-line pt-4 sm:grid-cols-[8rem_1fr] sm:gap-x-6"
      >
        <Fact label="Samples">
          {formatCount(manifest.n_samples)} ({tissues})
        </Fact>
        <Fact label="Patients">
          {formatCount(manifest.patients)} ({formatCount(manifest.complete_pairs)} with samples in
          both groups)
        </Fact>
        <Fact label="Genes">{formatCount(manifest.n_genes)}</Fact>
        <Fact label="Platform">{manifest.platform}</Fact>
        <Fact label="Source">
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <ExternalLink
              href={`https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=${manifest.accession}`}
            >
              GEO {manifest.accession}
            </ExternalLink>
            {manifest.pubmed_ids.map((id) => (
              <ExternalLink key={id} href={`https://pubmed.ncbi.nlm.nih.gov/${id}/`}>
                PubMed {id}
              </ExternalLink>
            ))}
          </span>
        </Fact>
      </dl>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-2">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="rounded-sm font-semibold text-ink underline decoration-ink-3 underline-offset-[3px] hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      {children}
      <span aria-hidden="true"> ↗</span>
    </a>
  );
}

const SMOKING_ORDER = ["never", "former", "current"];
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function SmokingByTissue({ counts }: { counts: Record<string, Record<string, number>> }) {
  const tissues = Object.keys(counts);
  const found = new Set(tissues.flatMap((tissue) => Object.keys(counts[tissue])));
  const levels = [
    ...SMOKING_ORDER.filter((level) => found.has(level)),
    ...[...found].filter((level) => !SMOKING_ORDER.includes(level)).sort(),
  ];
  const count = (tissue: string, level: string) => counts[tissue][level] ?? 0;
  const tissueTotal = (tissue: string) => levels.reduce((sum, l) => sum + count(tissue, l), 0);
  const levelTotal = (level: string) => tissues.reduce((sum, t) => sum + count(t, level), 0);
  const total = tissues.reduce((sum, tissue) => sum + tissueTotal(tissue), 0);
  return (
    <table className="booktabs">
      <caption className={TABLE_CAPTION}>
        <b className="font-semibold">Samples by tissue and smoking.</b> Smoking as reported for each
        patient: never, former or current smoker.
      </caption>
      <thead>
        <tr>
          <th scope="col">Tissue</th>
          {levels.map((level) => (
            <th key={level} scope="col" className="num">
              {capitalize(level)}
            </th>
          ))}
          <th scope="col" className="num">
            All
          </th>
        </tr>
      </thead>
      <tbody>
        {tissues.map((tissue) => (
          <tr key={tissue}>
            <th scope="row" className="font-normal">
              {capitalize(tissue)}
            </th>
            {levels.map((level) => (
              <td key={level} className="num">
                {formatCount(count(tissue, level))}
              </td>
            ))}
            <td className="num">{formatCount(tissueTotal(tissue))}</td>
          </tr>
        ))}
        <tr className="font-semibold">
          <th scope="row" className="font-semibold">
            All
          </th>
          {levels.map((level) => (
            <td key={level} className="num">
              {formatCount(levelTotal(level))}
            </td>
          ))}
          <td className="num">{formatCount(total)}</td>
        </tr>
      </tbody>
    </table>
  );
}

const COLLAPSE_METHODS: Record<string, string> = {
  max_mean: "the one with the highest mean expression",
  max_iqr: "the one with the widest spread (interquartile range)",
};

function ProbeTable({ preparation }: { preparation: Preparation }) {
  const a = preparation.annotation;
  const file = preparation.annotation_file;
  const setAside: [string, number][] = [
    ["matching several genes", a.probes_multi_gene],
    ["matching no gene", a.probes_unannotated],
    ["control probes", a.probes_control],
    ["not in the annotation file", a.probes_not_in_annotation],
    ["matching one gene, but no values at all", a.probes_all_missing],
  ];
  const kept = COLLAPSE_METHODS[preparation.collapse_method] ?? preparation.collapse_method;
  return (
    <table data-testid="probe-table" className="booktabs">
      <caption className={TABLE_CAPTION}>
        <b className="font-semibold">From probes to genes.</b> The {file.platform} array measures
        probes ({file.title}; annotation of {file.date}). Only probes that match exactly one gene
        are used; when several match the same gene, {kept} is kept.
      </caption>
      <thead>
        <tr>
          <th scope="col">Probes</th>
          <th scope="col" className="num">
            Count
          </th>
        </tr>
      </thead>
      <tbody>
        <ProbeRow label="On the array" count={a.probes_total} />
        <ProbeRow label="Matching exactly one gene" count={a.probes_unique_gene} />
        <tr>
          <th scope="row" className="font-normal" colSpan={2}>
            Set aside:
          </th>
        </tr>
        {setAside
          .filter(([, count], index) => index < 3 || count > 0)
          .map(([label, count]) => (
            <ProbeRow key={label} label={label} count={count} indent />
          ))}
        <ProbeRow
          label="Extra probes for a gene already covered"
          count={a.probes_dropped_by_collapsing}
        />
        <tr className="font-semibold">
          <th scope="row" className="font-semibold">
            Genes, one probe each
          </th>
          <td className="num">{formatCount(a.genes)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function ProbeRow({
  label,
  count,
  indent = false,
}: {
  label: string;
  count: number;
  indent?: boolean;
}) {
  return (
    <tr>
      <th scope="row" className={`font-normal ${indent ? "pl-5" : ""}`}>
        {label}
      </th>
      <td className="num">{formatCount(count)}</td>
    </tr>
  );
}

function Checks({ preparation }: { preparation: Preparation }) {
  const scale = preparation.log_scale;
  const warnings = preparation.validation_warnings;
  return (
    <section
      aria-labelledby="checks"
      className="max-w-[68ch] font-serif text-[16.5px] leading-[1.7]"
    >
      <h2 id="checks" className="text-xl font-semibold text-ink">
        Checks before analysis
      </h2>
      <p className="mt-2">
        <b className="font-semibold">Scale.</b> {scale.explanation}
        {!scale.transformed && " Values were used as they are."}
        {scale.non_positive_values_set_missing > 0 &&
          ` ${formatCount(scale.non_positive_values_set_missing)} values at or below zero were set to missing.`}
      </p>
      <div data-testid="validation" className="mt-2">
        <p>
          <b className="font-semibold">Validation.</b> Probe and sample IDs are unique, every value
          is a number, every sample has both data and a description, and each compared group has at
          least 3 samples. {warnings.length === 0 && "No warnings."}
        </p>
        {warnings.length > 0 && (
          <ul className="mt-1 list-disc pl-6">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const SAMPLE_COLUMNS = [
  { key: "sample_id", label: "Sample" },
  { key: "patient_id", label: "Patient" },
  { key: "tissue", label: "Tissue" },
  { key: "smoking", label: "Smoking" },
  { key: "sex", label: "Sex" },
  { key: "age", label: "Age", numeric: true },
  { key: "stage", label: "Stage" },
] as const;

type SampleRow = Record<string, Cell>;

function rowsOf(samples: Samples): SampleRow[] {
  return samples.sample_id.map((_, index) =>
    Object.fromEntries(SAMPLE_COLUMNS.map(({ key }) => [key, samples[key]?.[index] ?? null])),
  );
}

const rowText = (row: SampleRow) =>
  Object.values(row)
    .filter((value) => value !== null)
    .join(" ");

function SampleTable({ accession }: { accession: string }) {
  const { data: samples, error } = useJson<Samples>(accession, "samples.json");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: string; direction: SortDirection } | null>(null);
  const [page, setPage] = useState(1);

  const rows = useMemo(() => (samples ? rowsOf(samples) : []), [samples]);
  const columns = SAMPLE_COLUMNS.filter(({ key }) => samples && key in samples);
  const filtered = useMemo(() => filterRows(rows, query, rowText), [rows, query]);
  const sorted = useMemo(
    () => (sort ? sortRows(filtered, (row) => row[sort.key], sort.direction) : filtered),
    [filtered, sort],
  );
  const shown = pageOf(sorted, page);

  if (error) return <Alert>Couldn't load the sample table: {error}</Alert>;
  if (!samples) return null;

  const sortBy = (key: string) => {
    setSort((current) =>
      current?.key === key
        ? { key, direction: current.direction === "ascending" ? "descending" : "ascending" }
        : { key, direction: "ascending" },
    );
    setPage(1);
  };

  return (
    <section aria-labelledby="sample-table-title" className="min-w-0 max-w-3xl">
      <p id="sample-table-title" className="legend-text max-w-[68ch]">
        <b className="font-semibold">All samples.</b> Type words to filter, such as{" "}
        <i>never tumor</i>; select a column name to sort by it.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex h-9 w-full max-w-72 items-center gap-2 rounded-ctl border border-line-strong bg-white px-3 text-ink-3 focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-ink">
          <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0">
            <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M10.5 10.5L14 14"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <input
            type="search"
            aria-label="Filter samples"
            placeholder="Filter samples"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3"
          />
        </label>
        <p aria-live="polite" className="text-[13px] text-ink-2">
          Showing {formatCount(filtered.length)} of {formatCount(rows.length)} samples
        </p>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table data-testid="sample-table" className="booktabs min-w-[36rem]">
          <thead>
            <tr>
              {columns.map((column) => (
                <SortHeader
                  key={column.key}
                  label={column.label}
                  numeric={"numeric" in column}
                  active={sort?.key === column.key}
                  direction={sort?.direction ?? "ascending"}
                  onSort={() => sortBy(column.key)}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.rows.map((row) => (
              <tr key={String(row.sample_id)}>
                {columns.map((column) => (
                  <td key={column.key} className={"numeric" in column ? "num" : ""}>
                    {row[column.key] ?? "—"}
                  </td>
                ))}
              </tr>
            ))}
            {shown.rows.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="text-ink-2">
                  No samples contain every word of “{query.trim()}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {shown.pages > 1 && (
        <Pager
          first={shown.first}
          last={shown.last}
          page={shown.page}
          pages={shown.pages}
          onPage={setPage}
        />
      )}
    </section>
  );
}

function Pager({
  first,
  last,
  page,
  pages,
  onPage,
}: {
  first: number;
  last: number;
  page: number;
  pages: number;
  onPage: (page: number) => void;
}) {
  const button =
    "rounded-ctl border border-line-strong bg-white px-2.5 py-1 font-semibold text-ink hover:border-ink disabled:cursor-default disabled:border-line disabled:text-ink-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink";
  return (
    <nav aria-label="Pages" className="mt-3 flex items-center justify-end gap-2 text-[13px]">
      <span className="mr-1 text-ink-2">
        Rows {formatCount(first)}–{formatCount(last)}, page {page} of {pages}
      </span>
      <button
        type="button"
        className={button}
        disabled={page === 1}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </button>
      <button
        type="button"
        className={button}
        disabled={page === pages}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
