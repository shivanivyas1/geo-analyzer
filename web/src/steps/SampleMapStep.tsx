import { type ReactNode, useId, useMemo, useState } from "react";
import { type TraitScale, traitScale } from "../colors";
import { Alert } from "../components/Alert";
import { BUTTON } from "../components/controls";
import { EChart, type ItemClick } from "../components/EChart";
import { Figure } from "../components/Figure";
import { InlineSelect, SENTENCE } from "../components/InlineSelect";
import { Recalculating } from "../components/Recalculating";
import { StepHeader } from "../components/StepHeader";
import { type Manifest, useManifest } from "../data/bundle";
import { knownOut } from "../data/comparison";
import { useJson } from "../data/results";
import { traitValues } from "../data/samples";
import type { PcaResult, Samples } from "../data/types";
import { useResult } from "../data/useResult";
import { formatCount, formatFixed, formatP } from "../format";
import { usePythonStatus } from "../python";
import { useSettings } from "../route";
import { addOut } from "../settings";
import type { Cell } from "../table";
import { useLast } from "../useLast";
import {
  ASSOCIATION_PCS,
  associationRows,
  pcaScatterOption,
  varianceOption,
} from "./sampleMapCharts";
import { stepById } from "./steps";

const TEST_NAMES: Record<string, string> = { kruskal: "Kruskal–Wallis", spearman: "Spearman" };
const PC_LABELS = Array.from({ length: ASSOCIATION_PCS }, (_, i) => `PC${i + 1}`);
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const formatNumber = (x: number) => (Number.isInteger(x) ? formatCount(x) : formatFixed(x, 1));

/** Step 3: which samples look alike? The map of all samples is precomputed (pca.json), so it
 *  shows at once, with or without Python; with samples left out, Python recalculates it. */
export function SampleMapStep({ accession }: { accession: string }) {
  const { manifest, error } = useManifest(accession);
  const [settings] = useSettings();
  const samples = useJson<Samples>(accession, "samples.json");
  const leaving = settings.out.length > 0;
  const known = leaving && samples.data ? knownOut(settings.out, samples.data) : [];
  const ready = !leaving || samples.data !== undefined;
  const pca = useResult<PcaResult>(
    accession,
    ready && known.length === 0 ? "pca.json" : null,
    known.length > 0 ? { name: "pca", kwargs: { excluded: known } } : null,
  );
  const key = JSON.stringify(known);
  const shown = useLast(pca.data, key);
  const problem = error ?? samples.error;
  let status: ReactNode = null;
  if (pca.error && pca.pythonDown)
    status = (
      <Alert>
        Python couldn't load, so the sample map can't be recalculated without the left-out samples.
        Put them back to see the stored map.
      </Alert>
    );
  else if (pca.error) status = <Alert>Couldn't make the sample map: {pca.error}</Alert>;
  else if (pca.waiting && known.length > 0)
    status = <Recalculating what="the sample map without the left-out samples" />;
  const stale = !pca.error && pca.data === undefined && shown !== undefined;
  return (
    <>
      <StepHeader step={stepById("sample-map")} />
      {problem && <Alert>Couldn't load the sample map: {problem}</Alert>}
      {!problem && status && <div className="mb-8">{status}</div>}
      {!problem && !pca.error && manifest && shown && samples.data && (
        <div className={stale ? "opacity-50" : undefined} aria-busy={stale || undefined}>
          <SampleMap manifest={manifest} pca={shown} samples={samples.data} />
        </div>
      )}
    </>
  );
}

function SampleMap({
  manifest,
  pca,
  samples,
}: {
  manifest: Manifest;
  pca: PcaResult;
  samples: Samples;
}) {
  const [settings, change] = useSettings();
  const traits = manifest.traits;
  const trait =
    settings.color !== null && traits.includes(settings.color) ? settings.color : traits[0];
  const pcs = pca.scores.length;
  const fits = settings.pcX <= pcs && settings.pcY <= pcs;
  const pcX = fits ? settings.pcX : 1;
  const pcY = fits ? settings.pcY : 2;

  const values = useMemo(() => traitValues(pca.sample_id, samples, trait), [pca, samples, trait]);
  const scale = useMemo(() => traitScale(trait, values), [trait, values]);
  const scatter = useMemo(
    () => pcaScatterOption(pca, samples, pcX, pcY, trait, scale, traits),
    [pca, samples, pcX, pcY, trait, scale, traits],
  );
  const variance = useMemo(() => varianceOption(pca, pcX, pcY), [pca, pcX, pcY]);
  const [selected, setSelected] = useState<string | null>(null);
  const selectDot = ({ value }: ItemClick) => {
    const index = Array.isArray(value) ? value[2] : undefined;
    if (typeof index === "number") setSelected(pca.sample_id[index] ?? null);
  };

  const pcOptions = Array.from({ length: pcs }, (_, i) => ({
    value: String(i + 1),
    label: `PC${i + 1}`,
  }));
  // Picking the component the other axis shows swaps the two axes.
  const setX = (value: string) => {
    const x = Number(value);
    change(x === pcY ? { pcX: x, pcY: pcX } : { pcX: x });
  };
  const setY = (value: string) => {
    const y = Number(value);
    change(y === pcX ? { pcY: y, pcX: pcY } : { pcY: y });
  };

  return (
    <div className="grid max-w-5xl grid-cols-1 gap-10">
      <p className={SENTENCE}>
        Plot{" "}
        <InlineSelect
          label="Horizontal axis"
          value={String(pcX)}
          options={pcOptions}
          onChange={setX}
        />{" "}
        against{" "}
        <InlineSelect
          label="Vertical axis"
          value={String(pcY)}
          options={pcOptions}
          onChange={setY}
        />
        , colored by{" "}
        <InlineSelect
          label="Color by"
          value={trait}
          options={traits.map((name) => ({ value: name, label: name }))}
          onChange={(name) => change({ color: name === traits[0] ? null : name })}
        />
        .
      </p>

      <Figure
        title="Sample map."
        caption={
          <>
            Each dot is one sample, placed by its scores on two principal components (PCs): samples
            close together have similar expression across the genes. PC1 captures the most variation
            among the samples, PC2 the next most, and so on.{" "}
            {scale.kind === "range"
              ? `Colors show ${trait}, from light (lowest) to dark (highest).`
              : `Colors show ${trait}.`}{" "}
            Select a dot to see its sample and leave it out; with a keyboard, the Quality step lists
            every sample.
          </>
        }
      >
        <TraitLegend trait={trait} scale={scale} values={values} />
        <EChart
          option={scatter}
          height={440}
          label={`Scatter plot of the ${pca.sample_id.length} samples on PC${pcX} and PC${pcY}, colored by ${trait}`}
          data-testid="pca-scatter"
          data-x={pcX}
          data-y={pcY}
          data-trait={trait}
          data-samples={pca.sample_id.length}
          onItemClick={selectDot}
        />
        {selected && pca.sample_id.includes(selected) && (
          <SampleCard
            id={selected}
            samples={samples}
            traits={traits}
            onLeaveOut={() => {
              change({ out: addOut(knownOut(settings.out, samples), selected) });
              setSelected(null);
            }}
          />
        )}
      </Figure>

      <div className="grid grid-cols-1 items-start gap-12 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:gap-10">
        <Figure
          title="Variance explained."
          caption="How much of the variation among the samples each component captures. The two plotted components are in black."
        >
          <EChart
            option={variance}
            height={220}
            label={`Bar chart of the share of variance each of the first ${pca.variance_explained.length} components explains`}
          />
        </Figure>
        <AssociationTable pca={pca} traits={traits} />
      </div>
    </div>
  );
}

/** The selected dot's sample: its traits, and a button that leaves it out. */
function SampleCard({
  id,
  samples,
  traits,
  onLeaveOut,
}: {
  id: string;
  samples: Samples;
  traits: string[];
  onLeaveOut: () => void;
}) {
  const python = usePythonStatus();
  const row = samples.sample_id.indexOf(id);
  const fields = ["patient_id", ...traits].filter((key) => samples[key] !== undefined);
  const label = (key: string) => (key === "patient_id" ? "Patient" : capitalize(key));
  return (
    <section
      aria-label="Selected sample"
      data-sample={id}
      className="mt-4 max-w-xl rounded-r-ctl border-l-2 border-ink bg-side px-4 py-3"
    >
      <p className="font-semibold text-ink">{id}</p>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-5 gap-y-0.5 text-[14.5px]">
        {fields.map((key) => (
          <div key={key} className="contents">
            <dt className="text-ink-2">{label(key)}</dt>
            <dd className="text-ink">{samples[key]?.[row] ?? "unknown"}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        onClick={onLeaveOut}
        disabled={python.state === "error"}
        className={`mt-3 ${BUTTON}`}
      >
        Leave out {id}
      </button>
      {python.state === "error" && (
        <p className="mt-1.5 text-[14px] text-ink-2">
          Leaving samples out needs Python, which couldn't load.
        </p>
      )}
    </section>
  );
}

function TraitLegend({
  trait,
  scale,
  values,
}: {
  trait: string;
  scale: TraitScale;
  values: Cell[];
}) {
  const missing = values.filter((value) => value === null).length;
  if (scale.kind === "levels") {
    const count = (level: string) =>
      values.filter((value) => (value === null ? "unknown" : String(value)) === level).length;
    return (
      <ul
        data-testid="pca-legend"
        aria-label={`Colors for ${trait}`}
        className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]"
      >
        {scale.levels.map(({ value, color }) => (
          <li key={value} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full"
              style={{ backgroundColor: color }}
            />
            <span className="text-ink">{value}</span>
            <span className="text-ink-2">{formatCount(count(value))}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div
      data-testid="pca-legend"
      className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink"
    >
      <span className="text-ink-2">{capitalize(trait)}</span>
      <span>{formatNumber(scale.min)}</span>
      <span
        aria-hidden="true"
        className="h-2.5 w-28 rounded-full"
        style={{ background: `linear-gradient(to right, ${scale.colors.join(", ")})` }}
      />
      <span>{formatNumber(scale.max)}</span>
      {missing > 0 && (
        <span className="ml-3 inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-ink-3" />
          unknown <span className="text-ink-2">{formatCount(missing)}</span>
        </span>
      )}
    </div>
  );
}

function AssociationTable({ pca, traits }: { pca: PcaResult; traits: string[] }) {
  const rows = associationRows(pca, traits);
  const tests = pca.associations.trait.length;
  const id = useId();
  // The legend sits outside the scrolling box, so a phone can read it without scrolling sideways.
  return (
    <div className="min-w-0">
      <p className="legend-text max-w-[68ch] pb-2.5">
        <b id={`${id}-title`} className="font-semibold">
          Which traits line up with each component.
        </b>{" "}
        <span id={`${id}-note`}>
          FDR of a test of each trait against each component's scores: Kruskal–Wallis for traits
          with levels, Spearman correlation for numbers, with Benjamini–Hochberg correction across
          all {tests} tests. FDRs below 0.05 are in bold.
        </span>
      </p>
      <div className="relative overflow-x-auto">
        <table
          data-testid="association-table"
          className="booktabs"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-note`}
        >
          <thead>
            <tr>
              <th scope="col">Trait</th>
              <th scope="col">Test</th>
              {PC_LABELS.map((label) => (
                <th key={label} scope="col" className="num">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.trait}>
                <th scope="row" className="font-normal">
                  {capitalize(row.trait)}
                </th>
                <td className="whitespace-nowrap text-ink-2">{TEST_NAMES[row.test] ?? row.test}</td>
                {PC_LABELS.map((label, i) => {
                  const fdr = row.fdr[i];
                  return (
                    <td
                      key={label}
                      className={`num ${fdr !== null && fdr < 0.05 ? "font-semibold" : ""}`}
                    >
                      {formatP(fdr)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
