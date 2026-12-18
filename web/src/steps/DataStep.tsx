import { type ReactNode, useMemo, useState } from "react";
import { Alert } from "../components/Alert";
import { TABLE_CAPTION } from "../components/Figure";
import { Pager } from "../components/Pager";
import { SearchBox } from "../components/SearchBox";
import { SortHeader } from "../components/SortHeader";
import { StepHeader } from "../components/StepHeader";
import { type Manifest, type Preparation, useManifest } from "../data/bundle";
import { fieldSummary, fieldText, patientsText } from "../data/fields";
import { useJson } from "../data/results";
import type { Samples } from "../data/types";
import { formatCount } from "../format";
import { useSettings } from "../route";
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
          <DatasetFacts accession={accession} manifest={manifest} />
          <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-2 lg:gap-10">
            {manifest.origin !== "build" ? (
              <SampleFields accession={accession} manifest={manifest} />
            ) : (
              manifest.preparation.smoking_by_tissue && (
                <SmokingByTissue counts={manifest.preparation.smoking_by_tissue} />
              )
            )}
            <ProbeTable manifest={manifest} />
          </div>
          <Checks preparation={manifest.preparation} own={manifest.origin === "file"} />
          <SampleTable accession={accession} manifest={manifest} />
        </div>
      )}
    </>
  );
}

function DatasetFacts({ accession, manifest }: { accession: string; manifest: Manifest }) {
  const { data: samples } = useJson<Samples>(accession, "samples.json");
  const tissues = Object.entries(manifest.tissue_counts ?? {})
    .map(([tissue, count]) => `${formatCount(count)} ${tissue}`)
    .join(", ");
  const demo = manifest.origin === "build";
  return (
    <section className="max-w-3xl">
      <h2 className="font-serif text-xl leading-snug font-semibold text-ink">{manifest.title}</h2>
      <dl
        data-testid="dataset-summary"
        className="mt-4 grid grid-cols-[6rem_1fr] gap-x-4 gap-y-2.5 border-t border-line pt-4 sm:grid-cols-[8rem_1fr] sm:gap-x-6"
      >
        <Fact label="Samples">
          {formatCount(manifest.n_samples)}
          {demo && ` (${tissues})`}
        </Fact>
        <Fact label="Patients">
          {demo
            ? `${formatCount(manifest.patients ?? 0)} (${formatCount(manifest.complete_pairs ?? 0)} with samples in both groups)`
            : samples && patientsText(manifest, samples)}
        </Fact>
        <Fact label="Genes">{formatCount(manifest.n_genes)}</Fact>
        {manifest.origin === "file" ? (
          <OwnFiles manifest={manifest} />
        ) : (
          <GeoSource manifest={manifest} />
        )}
      </dl>
    </section>
  );
}

const ROWS_TEXT: Record<string, string> = {
  symbol: "Gene symbols",
  entrez: "Entrez Gene IDs",
  probe: "Probe IDs",
};

/** The user's files: what the rows are, and each file with its size and checksum. */
function OwnFiles({ manifest }: { manifest: Manifest }) {
  const { table, sample_sheet: sheet } = manifest.source;
  const rows = ROWS_TEXT[manifest.rows ?? ""] ?? manifest.rows;
  return (
    <>
      <Fact label="Rows">
        {rows}
        {manifest.platform && ` of ${manifest.platform}`}
      </Fact>
      <Fact label="Files">
        <ul data-testid="own-files" className="grid gap-1">
          {[table, sheet].map(
            (file) =>
              file && (
                <li key={file.file}>
                  <span className="font-semibold">{file.file}</span>{" "}
                  <span className="text-ink-2">
                    {formatBytes(file.bytes)}, SHA-256{" "}
                    <span title={file.sha256}>{file.sha256.slice(0, 12)}…</span>
                  </span>
                </li>
              ),
          )}
          <li className="text-ink-2">Read in your browser; never uploaded.</li>
        </ul>
      </Fact>
    </>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1_000) return `${bytes} bytes`;
  if (bytes < 1_000_000) return `${(bytes / 1_000).toFixed(1)} kB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function GeoSource({ manifest }: { manifest: Manifest }) {
  return (
    <>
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
    </>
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

/** A downloaded series' own sample fields, with their values. */
function SampleFields({ accession, manifest }: { accession: string; manifest: Manifest }) {
  const { data: samples } = useJson<Samples>(accession, "samples.json");
  if (!samples) return null;
  return (
    <table data-testid="sample-fields" className="booktabs">
      <caption className={TABLE_CAPTION}>
        <b className="font-semibold">Sample fields.</b> As{" "}
        {manifest.origin === "file" ? "the sample sheet lists" : "GEO lists"} them, with the number
        of samples for each value.
      </caption>
      <thead>
        <tr>
          <th scope="col">Field</th>
          <th scope="col">Values</th>
        </tr>
      </thead>
      <tbody>
        {manifest.sample_fields.map((field) => (
          <tr key={field}>
            <th scope="row" className="font-normal">
              {field}
            </th>
            <td>{fieldText(fieldSummary(samples, field))}</td>
          </tr>
        ))}
      </tbody>
    </table>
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

/** How probes, or the rows of the user's table, became genes. */
function ProbeTable({ manifest }: { manifest: Manifest }) {
  const preparation = manifest.preparation;
  const a = preparation.annotation;
  const file = preparation.annotation_file;
  // The user's table of gene symbols or IDs has rows, not probes, and no control probes.
  const own = manifest.origin === "file";
  const genes = own && manifest.rows !== "probe";
  const unit = genes ? "rows" : "probes";
  const setAside: [string, number][] = [
    ["matching several genes", a.probes_multi_gene],
    ["matching no gene", a.probes_unannotated],
    ...(genes ? [] : ([["control probes", a.probes_control]] as [string, number][])),
    ["not in the annotation file", a.probes_not_in_annotation],
    ["matching one gene, but no values at all", a.probes_all_missing],
  ];
  const shownAlways = genes ? 2 : 3;
  const kept = COLLAPSE_METHODS[preparation.collapse_method] ?? preparation.collapse_method;
  return (
    <table data-testid="probe-table" className="booktabs">
      <caption className={TABLE_CAPTION}>
        {genes ? (
          <>
            <b className="font-semibold">From rows to genes.</b> Rows were matched to genes by{" "}
            {manifest.rows === "entrez" ? "Entrez Gene ID" : "symbol"} with NCBI Gene ({file.title}
            {file.date && ` of ${file.date}`}). Only rows that match exactly one gene are used; when
            several match the same gene, {kept} is kept.
          </>
        ) : (
          <>
            <b className="font-semibold">From probes to genes.</b> The {file.platform} array
            measures probes ({file.title}; annotation of {file.date}). Only probes that match
            exactly one gene are used; when several match the same gene, {kept} is kept.
          </>
        )}
      </caption>
      <thead>
        <tr>
          <th scope="col">{genes ? "Rows" : "Probes"}</th>
          <th scope="col" className="num">
            Count
          </th>
        </tr>
      </thead>
      <tbody>
        <ProbeRow label={own ? "In the table" : "On the array"} count={a.probes_total} />
        <ProbeRow label="Matching exactly one gene" count={a.probes_unique_gene} />
        <tr>
          <th scope="row" className="font-normal" colSpan={2}>
            Set aside:
          </th>
        </tr>
        {setAside
          .filter(([, count], index) => index < shownAlways || count > 0)
          .map(([label, count]) => (
            <ProbeRow key={label} label={label} count={count} indent />
          ))}
        <ProbeRow
          label={`Extra ${unit} for a gene already covered`}
          count={a.probes_dropped_by_collapsing}
        />
        <tr className="font-semibold">
          <th scope="row" className="font-semibold">
            Genes, one {genes ? "row" : "probe"} each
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

function Checks({ preparation, own }: { preparation: Preparation; own: boolean }) {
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
          <b className="font-semibold">Validation.</b>{" "}
          {own
            ? "Sample names are unique, every value is a number, every column of the table has a row in the sample sheet and every row a column, and each compared group has at least 3 samples."
            : "Probe and sample IDs are unique, every value is a number, every sample has both data and a description, and each compared group has at least 3 samples."}{" "}
          {warnings.length === 0 && "No warnings."}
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
type SampleColumn = { key: string; label: string; numeric?: true };

/** The sample table's columns: the demo's fixed ones, or a series' own fields. */
function columnsOf(manifest: Manifest, samples: Samples): SampleColumn[] {
  if (manifest.origin === "build") {
    return SAMPLE_COLUMNS.filter(({ key }) => key in samples);
  }
  const fields = manifest.sample_fields.filter((field) => field !== manifest.patient_field);
  return [
    { key: "sample_id", label: "Sample" },
    ...(samples.title ? [{ key: "title", label: "Title" }] : []),
    ...(samples.patient_id ? [{ key: "patient_id", label: "Patient" }] : []),
    ...fields.map((field) => ({
      key: field,
      label: capitalize(field),
      ...(fieldSummary(samples, field).kind === "numbers" ? { numeric: true as const } : {}),
    })),
  ];
}

function rowsOf(samples: Samples, columns: SampleColumn[]): SampleRow[] {
  return samples.sample_id.map((_, index) =>
    Object.fromEntries(columns.map(({ key }) => [key, samples[key]?.[index] ?? null])),
  );
}

const rowText = (row: SampleRow) =>
  Object.values(row)
    .filter((value) => value !== null)
    .join(" ");

function SampleTable({ accession, manifest }: { accession: string; manifest: Manifest }) {
  const { data: samples, error } = useJson<Samples>(accession, "samples.json");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: string; direction: SortDirection } | null>(null);
  const [page, setPage] = useState(1);
  const [settings] = useSettings();
  const leftOut = new Set(settings.out);

  const columns = useMemo(() => (samples ? columnsOf(manifest, samples) : []), [manifest, samples]);
  const rows = useMemo(() => (samples ? rowsOf(samples, columns) : []), [samples, columns]);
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
        <SearchBox
          label="Filter samples"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
        />
        <p aria-live="polite" className="text-[13px] text-ink-2">
          Showing {formatCount(filtered.length)} of {formatCount(rows.length)} samples
        </p>
      </div>
      <div className="relative mt-3 overflow-x-auto">
        <table data-testid="sample-table" className="booktabs min-w-[36rem]">
          <thead>
            <tr>
              {columns.map((column) => (
                <SortHeader
                  key={column.key}
                  label={column.label}
                  numeric={column.numeric === true}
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
                  <td key={column.key} className={column.numeric ? "num" : ""}>
                    {row[column.key] ?? "—"}
                    {column.key === "sample_id" && leftOut.has(String(row.sample_id)) && (
                      <span className="ml-2 rounded-ctl border border-line-strong px-1.5 text-[12.5px] whitespace-nowrap text-ink-2">
                        left out
                      </span>
                    )}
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
          total={filtered.length}
          page={shown.page}
          pages={shown.pages}
          onPage={setPage}
        />
      )}
    </section>
  );
}
