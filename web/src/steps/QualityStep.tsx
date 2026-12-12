import { useMemo } from "react";
import { EChart } from "../components/EChart";
import { StepHeader } from "../components/StepHeader";
import { usePythonStatus } from "../python";
import type { BundleInfo } from "../python/protocol";
import { type SampleQuartiles, useSampleQuartiles } from "../python/useSampleQuartiles";
import { boxplotOption } from "./qualityChart";
import { stepById } from "./steps";

const CHART_HEIGHT = 360;

/** Step 2: can we trust these samples? M2 shows each sample's value distribution. */
export function QualityStep({ accession }: { accession: string }) {
  const quartiles = useSampleQuartiles(accession);
  return (
    <>
      <StepHeader step={stepById("quality")} />
      <section
        aria-labelledby="sample-distributions"
        className="max-w-5xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h2 id="sample-distributions" className="text-lg font-semibold text-slate-900">
          Expression values in each sample
        </h2>
        {quartiles.status === "ready" && (
          <Distributions result={quartiles.result} info={quartiles.info} />
        )}
        {quartiles.status === "loading" && <Waiting />}
        {quartiles.status === "error" && <Failure message={quartiles.message} />}
      </section>
      <p className="mt-8 max-w-3xl text-slate-600">
        Coming soon to this step: a sample-to-sample correlation heatmap, possible outliers with the
        reason, and leaving samples out.
      </p>
    </>
  );
}

function Distributions({ result, info }: { result: SampleQuartiles; info: BundleInfo }) {
  const option = useMemo(() => boxplotOption(result), [result]);
  const samples = result.sample_id.length;
  return (
    <>
      <EChart
        option={option}
        height={CHART_HEIGHT}
        label={`Box plot of the expression values in each of the ${samples} samples`}
        data-testid="sample-quartiles-chart"
        data-samples={samples}
        className="mt-4"
      />
      <p className="mt-2 text-sm text-slate-600">Calculated by Python in your browser</p>
      <details className="mt-4 rounded-lg bg-slate-50 px-4 py-3 text-slate-700">
        <summary className="cursor-pointer font-medium text-slate-900">
          What am I looking at?
        </summary>
        <p className="mt-2 max-w-3xl">
          Each box is one of the {info.n_samples.toLocaleString("en-US")} samples. It spans the
          middle half of that sample's {info.n_genes.toLocaleString("en-US")} gene values; the line
          inside is the median, and the whiskers reach the lowest and highest values. Samples
          measured and processed the same way should have similar boxes. A sample whose box sits
          clearly higher or lower than the rest may have a technical problem worth a closer look.
        </p>
      </details>
    </>
  );
}

function Waiting() {
  const python = usePythonStatus();
  return (
    <div
      className="mt-4 flex items-center justify-center rounded-lg bg-slate-50 text-slate-600"
      style={{ height: CHART_HEIGHT }}
    >
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-blue-600" />
        {python.state === "loading"
          ? `Waiting for Python: ${python.detail || "starting…"}`
          : "Calculating with Python…"}
      </span>
    </div>
  );
}

function Failure({ message }: { message: string }) {
  const python = usePythonStatus();
  return (
    <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
      {python.state === "error"
        ? `Python couldn't load (${python.detail}), so this chart can't be calculated.`
        : `Couldn't calculate this chart: ${message}`}
    </p>
  );
}
