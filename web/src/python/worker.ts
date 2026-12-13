/** The Python worker: loads Pyodide, NumPy, SciPy and the geo_analyzer wheel in the background,
 *  then answers the page's requests through geo_analyzer.browser. */
import type { PyodideAPI } from "pyodide";
import { assetUrl } from "../assetUrl";
import { summarizePythonError } from "./errors";
import { PYODIDE_VERSION, type WorkerMessage, type WorkerRequest } from "./protocol";

const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/pyodide.mjs`;

/** The two members of the worker's global scope this file uses. (The WebWorker lib would
 *  clash with the DOM lib the rest of the app compiles against.) */
interface WorkerScope {
  postMessage(message: WorkerMessage): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
}
const scope = self as unknown as WorkerScope;

/** geo_analyzer.browser, as Pyodide exposes it. */
interface BrowserModule {
  load_bundle(folder: string): string;
  call(name: string, kwargsJson: string): string;
}

interface Python {
  pyodide: PyodideAPI;
  browser: BrowserModule;
}

function post(message: WorkerMessage): void {
  scope.postMessage(message);
}

function progress(detail: string): void {
  post({ type: "status", state: "loading", detail });
}

function messageOf(error: unknown): string {
  return summarizePythonError(error instanceof Error ? error.message : String(error));
}

async function download(path: string, name: string): Promise<Uint8Array> {
  const response = await fetch(assetUrl(path), { cache: "no-cache" });
  if (!response.ok) throw new Error(`Couldn't download ${name} (HTTP ${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
}

const PACKAGES = ["numpy", "scipy"];

/** loadPackage reports a failed download on the console and carries on, so check what
 *  arrived. A CDN download sometimes fails once: try the missing ones again before giving up. */
async function loadPackages(pyodide: PyodideAPI): Promise<void> {
  const missing = () => PACKAGES.filter((name) => !(name in pyodide.loadedPackages));
  await pyodide.loadPackage(PACKAGES);
  if (missing().length > 0) await pyodide.loadPackage(missing());
  if (missing().length > 0) {
    throw new Error(
      "Couldn't download NumPy and SciPy from cdn.jsdelivr.net. The network or a content blocker may be stopping it.",
    );
  }
}

async function startPython(): Promise<Python> {
  progress("Downloading Python…");
  let loadPyodide: typeof import("pyodide").loadPyodide;
  try {
    ({ loadPyodide } = (await import(/* @vite-ignore */ PYODIDE_URL)) as typeof import("pyodide"));
  } catch {
    throw new Error(
      "Couldn't download Python from cdn.jsdelivr.net. The network or a content blocker may be stopping it.",
    );
  }
  const pyodide = await loadPyodide();

  progress("Loading NumPy and SciPy…");
  await loadPackages(pyodide);

  progress("Installing the analysis code…");
  const wheel = await download("py/geo_analyzer.whl", "the analysis code");
  pyodide.unpackArchive(wheel, "wheel", {
    extractDir: pyodide.runPython("import sysconfig; sysconfig.get_path('purelib')"),
  });
  pyodide.runPython("import importlib; importlib.invalidate_caches()");
  const browser = pyodide.pyimport("geo_analyzer.browser") as BrowserModule;
  return { pyodide, browser };
}

const python = startPython();
python.then(
  ({ pyodide }) => {
    const versions = pyodide.runPython(
      "import sys, numpy, scipy; f'Python {sys.version.split()[0]}, NumPy {numpy.__version__}, SciPy {scipy.__version__}'",
    );
    post({ type: "status", state: "ready", detail: `${versions}, Pyodide ${pyodide.version}` });
  },
  (error: unknown) => post({ type: "status", state: "error", detail: messageOf(error) }),
);

async function loadBundle({ pyodide, browser }: Python, accession: string): Promise<unknown> {
  const manifestBytes = await download(`data/${accession}/manifest.json`, "manifest.json");
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as {
    files: Record<string, unknown>;
  };
  const files = await Promise.all(
    Object.keys(manifest.files).map(
      async (name) => [name, await download(`data/${accession}/${name}`, name)] as const,
    ),
  );
  const folder = `/bundle/${accession}`;
  pyodide.FS.mkdirTree(folder);
  pyodide.FS.writeFile(`${folder}/manifest.json`, manifestBytes);
  for (const [name, bytes] of files) pyodide.FS.writeFile(`${folder}/${name}`, bytes);
  return JSON.parse(browser.load_bundle(folder));
}

async function handle(request: WorkerRequest): Promise<void> {
  try {
    const loaded = await python; // every request waits for loading to finish
    const value =
      request.type === "load-bundle"
        ? await loadBundle(loaded, request.accession)
        : JSON.parse(loaded.browser.call(request.name, JSON.stringify(request.kwargs)));
    post({ type: "result", id: request.id, value });
  } catch (error) {
    post({ type: "failure", id: request.id, message: messageOf(error) });
  }
}

scope.onmessage = (event) => {
  void handle(event.data);
};
