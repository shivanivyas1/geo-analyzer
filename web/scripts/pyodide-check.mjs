// Check that Python in the browser gives the results the pipeline stored in the demo bundle.
// Runs the same Pyodide, NumPy, SciPy and geo_analyzer wheel as the worker, under Node.
// Pyodide's packages come from the CDN the first time, then stay cached in node_modules/pyodide.
// Usage: node scripts/pyodide-check.mjs <folder holding data/ and py/, e.g. public>
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPyodide } from "pyodide";

const ACCESSION = "GSE10072";
const root = process.argv[2];
if (!root) {
  console.error("Usage: node scripts/pyodide-check.mjs <folder holding data/ and py/>");
  process.exit(1);
}
// Plain Uint8Arrays, as the worker has: Pyodide refuses Node's Buffer subclass.
const bytes = (path) => new Uint8Array(readFileSync(path));
const bundleDir = join(root, "data", ACCESSION);
const manifestBytes = bytes(join(bundleDir, "manifest.json"));
const manifest = JSON.parse(new TextDecoder().decode(manifestBytes));

const pyodide = await loadPyodide();
await pyodide.loadPackage(["numpy", "scipy"]);
// Installed the way worker.ts installs it.
pyodide.unpackArchive(bytes(join(root, "py", "geo_analyzer.whl")), "wheel", {
  extractDir: pyodide.runPython("import sysconfig; sysconfig.get_path('purelib')"),
});
pyodide.runPython("import importlib; importlib.invalidate_caches()");

// The worker downloads manifest.json and the files it lists; nothing else.
const folder = `/bundle/${ACCESSION}`;
pyodide.FS.mkdirTree(folder);
pyodide.FS.writeFile(`${folder}/manifest.json`, manifestBytes);
for (const name of Object.keys(manifest.files)) {
  pyodide.FS.writeFile(`${folder}/${name}`, bytes(join(bundleDir, name)));
}
const browser = pyodide.pyimport("geo_analyzer.browser");
const agreement = pyodide.pyimport("geo_analyzer.agreement");
browser.load_bundle(folder);

let failed = 0;
for (const result of manifest.results) {
  const started = performance.now();
  const live = browser.call(ACCESSION, result.function, JSON.stringify(result.kwargs));
  const ms = Math.round(performance.now() - started);
  const stored = readFileSync(join(bundleDir, result.file), "utf8");
  const found = agreement.differences(live, stored).toJs();
  if (found.length === 0) {
    console.log(`✓ ${result.file} (${ms} ms)`);
  } else {
    failed += 1;
    console.log(`✗ ${result.file}`);
    for (const line of found) console.log(`    ${line}`);
  }
}
process.exit(failed > 0 ? 1 : 0);
