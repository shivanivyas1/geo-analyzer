import type { ReactNode } from "react";
import { Alert } from "../components/Alert";
import { StepHeader } from "../components/StepHeader";
import { type Manifest, useManifest } from "../data/bundle";
import { stepById } from "./steps";

const number = (value: number) => value.toLocaleString("en-US");

/** Step 1: what's in the dataset. Every number comes from the bundle's manifest.json. */
export function DataStep({ accession }: { accession: string }) {
  const { manifest, error } = useManifest(accession);
  return (
    <>
      <StepHeader step={stepById("data")} />
      {error && <Alert>Couldn't load the dataset: {error}</Alert>}
      {!error && !manifest && <p className="text-ink-2">Loading the dataset…</p>}
      {manifest && <DatasetFacts manifest={manifest} />}
      <p className="mt-8 max-w-3xl text-ink-2">
        Coming soon: the sample table (sort and filter), how probes were mapped to genes, and the
        validation checks.
      </p>
    </>
  );
}

function DatasetFacts({ manifest }: { manifest: Manifest }) {
  const tissues = Object.entries(manifest.tissue_counts)
    .map(([tissue, count]) => `${number(count)} ${tissue}`)
    .join(", ");
  return (
    <section className="max-w-3xl">
      <h2 className="font-serif text-xl leading-snug font-semibold text-ink">{manifest.title}</h2>
      <dl
        data-testid="dataset-summary"
        className="mt-4 grid grid-cols-[6rem_1fr] gap-x-4 gap-y-2.5 border-t border-line pt-4 sm:grid-cols-[8rem_1fr] sm:gap-x-6"
      >
        <Fact label="Samples">
          {number(manifest.n_samples)} ({tissues})
        </Fact>
        <Fact label="Patients">
          {number(manifest.patients)} ({number(manifest.complete_pairs)} with samples in both
          groups)
        </Fact>
        <Fact label="Genes">{number(manifest.n_genes)}</Fact>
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
