// Check a built site before it ships: the data bundle and the Python wheel are there,
// and both size budgets from the PRD hold.
// Usage: node scripts/check-dist.mjs <distDir>
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";

const APP_BUDGET = 600_000; // everything outside data/, gzipped
// data/, gzipped: GitHub Pages sends both .json and .f32 files gzipped (checked 2026-12-12).
const DATA_BUDGET = 8_000_000;
const REQUIRED = ["data/GSE10072/manifest.json", "data/gene_sets.json", "py/geo_analyzer.whl"];

const dist = process.argv[2];
if (!dist || !existsSync(dist)) {
  console.error("Usage: node scripts/check-dist.mjs <distDir> (a folder made by vite build)");
  process.exit(1);
}

function* filesIn(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* filesIn(path);
    else yield path;
  }
}

let appBytes = 0;
let dataBytes = 0;
for (const path of filesIn(dist)) {
  const gzipped = gzipSync(readFileSync(path)).length;
  if (relative(dist, path).split(sep)[0] === "data") dataBytes += gzipped;
  else appBytes += gzipped;
}

const bytes = (n) => `${n.toLocaleString("en-US")} bytes`;
console.log(`App code and libraries: ${bytes(appBytes)} gzipped (budget ${bytes(APP_BUDGET)})`);
console.log(`Data: ${bytes(dataBytes)} gzipped (budget ${bytes(DATA_BUDGET)})`);

const problems = [];
for (const file of REQUIRED) {
  if (!existsSync(join(dist, file))) {
    problems.push(`Missing ${file}. Run scripts/build_web_assets.sh first, then build again.`);
  }
}
if (appBytes > APP_BUDGET) {
  problems.push(`App code and libraries are ${bytes(appBytes)} gzipped, over the budget.`);
}
if (dataBytes > DATA_BUDGET) {
  problems.push(`data/ is ${bytes(dataBytes)} gzipped, over the budget.`);
}
for (const problem of problems) console.error(problem);
process.exit(problems.length > 0 ? 1 : 0);
