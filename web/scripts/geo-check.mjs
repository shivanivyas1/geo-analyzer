// Open the three M7 series the way the worker does: Pyodide with pandas, the geo_analyzer
// wheel, geo_analyzer.browser.inspect_series and open_geo, on files fetched by the pipeline.
// Prints each series' facts and the wasm memory, and fails unless they are as expected.
// Usage: node scripts/geo-check.mjs <data/raw folder> <folder holding data/ and py/>
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPyodide } from "pyodide";

const [rawDir, root] = process.argv.slice(2);
if (!rawDir || !root) {
  console.error(
    "Usage: node scripts/geo-check.mjs <data/raw folder> <folder holding data/ and py/>",
  );
  process.exit(1);
}
const bytes = (path) => new Uint8Array(readFileSync(path));
const mb = (n) => Math.round(n / 1_000_000);

const pyodide = await loadPyodide();
await pyodide.loadPackage(["numpy", "scipy", "pandas"]);
pyodide.unpackArchive(bytes(join(root, "py", "geo_analyzer.whl")), "wheel", {
  extractDir: pyodide.runPython("import sysconfig; sysconfig.get_path('purelib')"),
});
pyodide.runPython("import importlib; importlib.invalidate_caches()");
const browser = pyodide.pyimport("geo_analyzer.browser");
const agreement = pyodide.pyimport("geo_analyzer.agreement");
const memory = () => mb(pyodide._module.HEAP8.buffer.byteLength);
console.log(`memory after pandas: ${memory()} MB`);
const geneSets = bytes(join(root, "data", "gene_sets.json"));

const COMPARED = ["samples_a", "samples_b", "log2fc", "t", "p", "fdr"];
const pick = (result) => JSON.stringify(Object.fromEntries(COMPARED.map((k) => [k, result[k]])));

const expected = {
  GSE32863: {
    samples: 116,
    genes: 19405,
    patient: "subject",
    a: "Adjacent non-tumor lung",
    b: "Lung adenocarcinoma",
  },
  GSE19804: {
    samples: 120,
    genes: 20848,
    patient: null,
    a: "frozen tissue of adjacent normal",
    b: "frozen tissue of primary tumor",
  },
  GSE10072: {
    samples: 107,
    genes: 12502,
    patient: null,
    a: "Normal Lung Tissue",
    b: "Adenocarcinoma of the Lung",
  },
};

let failed = 0;
for (const [accession, want] of Object.entries(expected)) {
  const folder = join(rawDir, accession);
  const files = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8")).files;
  const platform = Object.keys(files.annotation)[0];
  const started = performance.now();
  const series = bytes(join(folder, files.series_matrix.file));
  const header = JSON.parse(browser.inspect_series(series));
  const sources = {
    series_matrix: { url: files.series_matrix.url, file: files.series_matrix.file },
    annotation: {
      [platform]: { url: files.annotation[platform].url, file: files.annotation[platform].file },
    },
  };
  const opened = JSON.parse(
    browser.open_geo(
      accession,
      series,
      bytes(join(folder, files.annotation[platform].file)),
      geneSets,
      JSON.stringify(sources),
    ),
  );
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  const { manifest } = opened;
  const comparison = manifest.results.find((r) => r.function === "compare");
  const got = {
    samples: manifest.n_samples,
    genes: manifest.n_genes,
    patient: manifest.patient_field,
    a: comparison?.kwargs.group_a,
    b: comparison?.kwargs.group_b,
  };
  const problems = Object.keys(want)
    .filter((key) => got[key] !== want[key])
    .map((key) => `${key}: got ${got[key]}, expected ${want[key]}`);
  if (header.platform !== platform) problems.push(`platform ${header.platform}`);
  if (accession === "GSE10072") {
    // Opened as any series, the demo gives the demo's matrix and default comparison.
    const same = pyodide.runPython(
      `
import numpy as np
from geo_analyzer import browser
demo = np.frombuffer(open("/demo.f32", "rb").read(), dtype="<f4")
bool(np.array_equal(browser._bundles["GSE10072"].matrix.astype("<f4").ravel(), demo))
`,
      { globals: pyodide.toPy({}) },
    );
    if (!same) problems.push("expression differs from the demo's expression.f32");
    const live = opened.files[comparison.file];
    const stored = JSON.parse(
      readFileSync(join(root, "data", accession, "compare.tumor-vs-normal.json"), "utf8"),
    );
    problems.push(...agreement.differences(pick(live), pick(stored)).toJs());
  }
  if (problems.length === 0) {
    console.log(
      `✓ ${accession}: ${got.samples} samples, ${got.genes} genes, patient ${got.patient}, ${got.a} vs ${got.b} (${seconds} s, memory ${memory()} MB)`,
    );
  } else {
    failed += 1;
    console.log(`✗ ${accession}`);
    for (const line of problems) console.log(`    ${line}`);
  }
  if (accession === "GSE19804") {
    pyodide.FS.writeFile("/demo.f32", bytes(join(root, "data", "GSE10072", "expression.f32")));
  }
}
process.exit(failed > 0 ? 1 : 0);
