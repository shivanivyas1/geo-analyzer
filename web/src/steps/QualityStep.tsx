import { useId, useMemo } from "react";
import { Alert } from "../components/Alert";
import { FOCUS } from "../components/controls";
import { EChart } from "../components/EChart";
import { Figure, TABLE_CAPTION } from "../components/Figure";
import { StepHeader } from "../components/StepHeader";
import { useManifest } from "../data/bundle";
import { knownOut } from "../data/comparison";
import { useJson } from "../data/results";
import { traitValues } from "../data/samples";
import type { QcResult, Samples } from "../data/types";
import { formatCount, formatFixed } from "../format";
import { usePythonStatus } from "../python";
import { useSettings } from "../route";
import { addOut, removeOut } from "../settings";
import { sortRows } from "../table";
import { boxplotOption, correlationOption, orderByTrait } from "./qualityCharts";
import { stepById } from "./steps";

/** Step 2: can we trust these samples? The quality check is precomputed (qc.json), so it shows
 *  at once, with or without Python, and it always covers every sample. Samples can be left out
 *  here; the later steps are then recalculated without them, which needs Python. */
export function QualityStep({ accession }: { accession: string }) {
  const { manifest } = useManifest(accession);
  const qc = useJson<QcResult>(accession, "qc.json");
  const samples = useJson<Samples>(accession, "samples.json");
  const [settings, change] = useSettings();
  const known = useMemo(
    () => (samples.data ? knownOut(settings.out, samples.data) : settings.out),
    [samples.data, settings.out],
  );
  const leftOut = useMemo(() => new Set(known), [known]);
  const leave = (id: string, on: boolean) =>
    change({ out: on ? addOut(known, id) : removeOut(known, id) });
  const trait = manifest?.traits[0] ?? "tissue";
  // The heatmap waits for the sample table (small, and already on its way) so it draws once,
  // grouped; without the table it draws in dataset order.
  const samplesSettled = samples.data !== undefined || samples.error !== undefined;
  return (
    <>
      <StepHeader step={stepById("quality")} />
      {qc.error && <Alert>Couldn't load the quality results: {qc.error}</Alert>}
      {qc.data && (
        <div className="grid max-w-5xl grid-cols-1 gap-12">
          <Distributions qc={qc.data} genes={manifest?.n_genes} leftOut={leftOut} />
          <div className="grid grid-cols-1 items-start gap-12 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:gap-10">
            {samplesSettled && <Correlations qc={qc.data} samples={samples.data} trait={trait} />}
            <div className="grid gap-6">
              <Flagged
                qc={qc.data}
                samples={samples.data}
                trait={trait}
                leftOut={leftOut}
                leave={leave}
              />
              {samples.data && (
                <LeaveOutAnother
                  samples={samples.data}
                  trait={trait}
                  leftOut={leftOut}
                  leave={leave}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Distributions({
  qc,
  genes,
  leftOut,
}: {
  qc: QcResult;
  genes?: number;
  leftOut: ReadonlySet<string>;
}) {
  const option = useMemo(() => boxplotOption(qc, leftOut), [qc, leftOut]);
  const n = qc.sample_id.length;
  const flagged = qc.outlier.filter(Boolean).length;
  return (
    <Figure
      title="Expression values in each sample."
      caption={
        <>
          One box per sample ({formatCount(n)}), in the order of the dataset. A box spans the middle
          half of the sample's {genes ? `${formatCount(genes)} ` : ""}gene values, the line inside
          is the median, and the whiskers reach the lowest and highest values. Samples measured and
          processed the same way have similar boxes.
          {flagged > 0 &&
            ` The ${flagged === 1 ? "sample" : `${flagged} samples`} flagged below ${flagged === 1 ? "has" : "have"} a dark outline.`}
          {leftOut.size > 0 && " Left-out samples are hollow, with a dashed outline."}
        </>
      }
    >
      <EChart
        option={option}
        height={320}
        label={`Box plot of the expression values in each of the ${n} samples`}
        data-testid="sample-quartiles-chart"
        data-samples={n}
      />
    </Figure>
  );
}

function Correlations({ qc, samples, trait }: { qc: QcResult; samples?: Samples; trait: string }) {
  const option = useMemo(() => {
    if (!samples)
      return correlationOption(
        qc,
        qc.sample_id.map((_, i) => i),
      );
    const order = orderByTrait(qc.sample_id, samples, trait);
    return correlationOption(qc, order, traitValues(qc.sample_id, samples, trait));
  }, [qc, samples, trait]);
  const n = qc.sample_id.length;
  return (
    <Figure
      title="How alike the samples are."
      caption={
        <>
          Each cell is the Pearson correlation between two samples, over every gene measured in
          every sample; darker cells are more alike.{" "}
          {samples
            ? `Samples are grouped by ${trait}, so a group that differs from the rest shows as a block.`
            : "Samples are in the order of the dataset."}
        </>
      }
    >
      <div className="aspect-[6/5] w-full max-w-[34rem]">
        <EChart
          option={option}
          height="100%"
          label={`Heatmap of the correlation between each pair of the ${n} samples`}
          data-testid="correlation-heatmap"
          data-samples={n}
        />
      </div>
    </Figure>
  );
}

function Flagged({
  qc,
  samples,
  trait,
  leftOut,
  leave,
}: {
  qc: QcResult;
  samples?: Samples;
  trait: string;
  leftOut: ReadonlySet<string>;
  leave: (id: string, on: boolean) => void;
}) {
  const python = usePythonStatus();
  const values = samples ? traitValues(qc.sample_id, samples, trait) : null;
  const flagged = sortRows(
    qc.sample_id.map((_, i) => i).filter((i) => qc.outlier[i]),
    (i) => qc.median_correlation[i],
    "ascending",
  );
  const cutoff = formatFixed(qc.outlier_cutoff, 3);
  const rule = (
    <>
      A sample is flagged when its median correlation with the other samples is more than 3 scaled
      MADs (median absolute deviations) below the median of all samples: here, below {cutoff}. Such
      a sample may come from degraded RNA or a failed hybridization. Flags are advice: a sample is
      left out only if you choose to.
    </>
  );
  if (flagged.length === 0) {
    return (
      <p className="legend-text max-w-[68ch]">
        <b className="font-semibold">No sample was flagged.</b> {rule}
      </p>
    );
  }
  return (
    <table data-testid="outlier-table" className="booktabs">
      <caption className={TABLE_CAPTION}>
        <b className="font-semibold">Possible outliers.</b> {rule}
      </caption>
      <thead>
        <tr>
          <th scope="col">Sample</th>
          <th scope="col">{trait.charAt(0).toUpperCase() + trait.slice(1)}</th>
          <th scope="col" className="num">
            Median correlation
          </th>
          <th scope="col">Leave out</th>
        </tr>
      </thead>
      <tbody>
        {flagged.map((i) => (
          <tr key={qc.sample_id[i]}>
            <td>{qc.sample_id[i]}</td>
            <td>{values?.[i] ?? "—"}</td>
            <td className="num">{formatFixed(qc.median_correlation[i], 3)}</td>
            <td>
              <input
                type="checkbox"
                aria-label={`Leave out ${qc.sample_id[i]}`}
                checked={leftOut.has(qc.sample_id[i])}
                disabled={python.state === "error"}
                onChange={(event) => leave(qc.sample_id[i], event.target.checked)}
                className={`size-4 cursor-pointer accent-ink disabled:cursor-not-allowed ${FOCUS}`}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Any sample can be left out, flagged or not: the keyboard's way to what the sample map's
 *  dots offer. Disabled, with the reason, when Python can't load. */
function LeaveOutAnother({
  samples,
  trait,
  leftOut,
  leave,
}: {
  samples: Samples;
  trait: string;
  leftOut: ReadonlySet<string>;
  leave: (id: string, on: boolean) => void;
}) {
  const id = useId();
  const python = usePythonStatus();
  const down = python.state === "error";
  const values = traitValues(samples.sample_id, samples, trait);
  return (
    <div className="grid gap-1.5 text-[14.5px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <label htmlFor={id} className="text-ink">
          Leave out another sample
        </label>
        <select
          id={id}
          value=""
          disabled={down}
          onChange={(event) => event.target.value && leave(event.target.value, true)}
          className={`max-w-full rounded-ctl border border-line-strong bg-white px-2 py-1 text-ink disabled:cursor-not-allowed disabled:text-ink-3 ${FOCUS}`}
        >
          <option value="">Choose a sample…</option>
          {samples.sample_id.map((sample, i) =>
            leftOut.has(sample) ? null : (
              <option key={sample} value={sample}>
                {sample} ({values[i] ?? "unknown"})
              </option>
            ),
          )}
        </select>
      </div>
      {down && (
        <p className="text-ink-2">
          Leaving samples out needs Python, which couldn't load. {python.detail}
        </p>
      )}
    </div>
  );
}
