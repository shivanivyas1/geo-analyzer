/** The Python worker: loads Pyodide, NumPy, SciPy and the geo_analyzer wheel in the background,
 *  then answers the page's requests through geo_analyzer.browser. */
import type { PyodideAPI } from "pyodide";
import { assetUrl } from "../assetUrl";
import { summarizePythonError } from "./errors";
import {
  annotationUrl,
  GENE_INFO_FILE,
  GENE_INFO_URL,
  MAX_SERIES_BYTES,
  matrixFiles,
  messages,
  platformsOf,
  seriesFolderUrl,
  shortDate,
} from "./geoFiles";
import {
  type FileInput,
  type OpeningProgress,
  PYODIDE_VERSION,
  type Transfer,
  type WorkerMessage,
  type WorkerRequest,
} from "./protocol";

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
  call(accession: string, name: string, kwargsJson: string): string;
  forget(accession: string): void;
  inspect_series(series: Uint8Array): string;
  open_geo(
    accession: string,
    series: Uint8Array,
    annotation: Uint8Array,
    geneSets: Uint8Array,
    sourcesJson: string,
    onStage: (stage: string) => void,
  ): string;
  open_files(
    table: Uint8Array,
    sheet: Uint8Array,
    reference: Uint8Array,
    geneSets: Uint8Array,
    optionsJson: string,
    onStage: (stage: string) => void,
  ): string;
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

/** A failure the page shows as it is; `retry` says whether trying again may help. */
class OpenFailure extends Error {
  constructor(
    message: string,
    readonly retry: boolean,
  ) {
    super(message);
  }
}

let pandas: Promise<void> | undefined;

/** pandas, loaded once, only when a series is opened. Retried like NumPy and SciPy. */
function loadPandas({ pyodide }: Python): Promise<void> {
  pandas ??= (async () => {
    const missing = () => !("pandas" in pyodide.loadedPackages);
    await pyodide.loadPackage("pandas");
    if (missing()) await pyodide.loadPackage("pandas");
    if (missing()) throw new OpenFailure(messages.pandasFailed, true);
  })();
  pandas.catch(() => {
    pandas = undefined;
  });
  return pandas;
}

async function fetchNcbi(url: string, file: string, notFound: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    throw new OpenFailure(messages.downloadFailed(file, "network error"), true);
  }
  if (response.status === 404) throw new OpenFailure(notFound, false);
  if (!response.ok) {
    throw new OpenFailure(messages.downloadFailed(file, `HTTP ${response.status}`), true);
  }
  return response;
}

/** The body of a response, reporting progress at most every 100 ms. */
async function readBody(
  response: Response,
  file: string,
  onTransfer: (transfer: Transfer) => void,
): Promise<Uint8Array> {
  const length = Number(response.headers.get("Content-Length"));
  const total = Number.isFinite(length) && length > 0 ? length : null;
  const chunks: Uint8Array[] = [];
  let received = 0;
  let reported = 0;
  try {
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (Date.now() - reported >= 100) {
        reported = Date.now();
        onTransfer({ received, total, done: false });
      }
    }
  } catch {
    throw new OpenFailure(messages.downloadFailed(file, "network error"), true);
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  onTransfer({ received, total, done: true });
  return bytes;
}

/** Posts each change to how far opening has got. */
function reporter(id: number): (change: Partial<OpeningProgress>) => void {
  const progress: OpeningProgress = {
    python: false,
    series: null,
    annotation: null,
    stage: "downloading",
  };
  return (change) => {
    Object.assign(progress, change);
    post({ type: "progress", id, progress: { ...progress } });
  };
}

/** Python with pandas, started now and awaited later. */
function pythonWithPandas(report: (change: Partial<OpeningProgress>) => void): Promise<Python> {
  const ready = (async () => {
    const loaded = await python;
    await loadPandas(loaded);
    report({ python: true });
    return loaded;
  })();
  ready.catch(() => {});
  return ready;
}

async function downloadGeneSets(): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(assetUrl("data/gene_sets.json"));
  } catch {
    throw new OpenFailure(messages.geneSetsFailed("network error"), true);
  }
  if (!response.ok) throw new OpenFailure(messages.geneSetsFailed(`HTTP ${response.status}`), true);
  return new Uint8Array(await response.arrayBuffer());
}

async function openGeo(id: number, accession: string): Promise<unknown> {
  const report = reporter(id);
  const ready = pythonWithPandas(report);

  const folder = seriesFolderUrl(accession);
  const listing = await fetchNcbi(
    folder,
    `the file list of ${accession}`,
    messages.noSeries(accession),
  );
  const files = matrixFiles(await listing.text());
  if (files.length === 0) throw new OpenFailure(messages.noMatrix(accession), false);
  if (files.length > 1) {
    throw new OpenFailure(messages.severalPlatforms(accession, platformsOf(files)), false);
  }
  const [file] = files;
  const matrix = await fetchNcbi(`${folder}${file}`, file, messages.noMatrix(accession));
  const length = Number(matrix.headers.get("Content-Length"));
  if (length > MAX_SERIES_BYTES) {
    await matrix.body?.cancel();
    throw new OpenFailure(messages.tooLarge(accession, length), false);
  }
  const series = await readBody(matrix, file, (transfer) => report({ series: transfer }));

  const { browser } = await ready;
  const { platform } = JSON.parse(browser.inspect_series(series)) as { platform: string };
  const annotationFile = `${platform}.annot.gz`;
  report({ annotation: { platform, received: 0, total: null, done: false } });
  const [annotation, geneSets] = await Promise.all([
    fetchNcbi(annotationUrl(platform), annotationFile, messages.noAnnotation(platform)).then(
      (response) =>
        readBody(response, annotationFile, (transfer) =>
          report({ annotation: { ...transfer, platform } }),
        ),
    ),
    downloadGeneSets(),
  ]);

  const sources = {
    series_matrix: { url: `${folder}${file}`, file },
    annotation: { [platform]: { url: annotationUrl(platform), file: annotationFile } },
  };
  const opened = browser.open_geo(
    accession,
    series,
    annotation,
    geneSets,
    JSON.stringify(sources),
    (stage) => report({ stage: stage as OpeningProgress["stage"] }),
  );
  return JSON.parse(opened);
}

/** Counts openFiles calls, so files opened earlier never replace ones opened later. */
let filesOpened = 0;

/** Reads the user's files, downloads the gene_info or platform annotation that matches their
 *  rows to genes, and prepares them in Python. The files themselves go nowhere. */
async function openFiles(id: number, input: FileInput): Promise<unknown> {
  const opening = ++filesOpened;
  const report = reporter(id);
  const ready = pythonWithPandas(report);
  for (const file of [input.table, input.sheet]) {
    if (file.size > MAX_SERIES_BYTES) {
      throw new OpenFailure(messages.fileTooLarge(file.name, file.size), false);
    }
  }
  const size = input.table.size + input.sheet.size;
  report({ series: { received: 0, total: size, done: false } });
  const [table, sheet] = await Promise.all(
    [input.table, input.sheet].map(async (file) => new Uint8Array(await file.arrayBuffer())),
  );
  report({ series: { received: size, total: size, done: true } });

  const platform = input.rows === "probe" ? (input.platform ?? "") : "";
  const url = platform ? annotationUrl(platform) : GENE_INFO_URL;
  const file = platform ? `${platform}.annot.gz` : GENE_INFO_FILE;
  report({ annotation: { platform, received: 0, total: null, done: false } });
  let date = "";
  const [reference, geneSets] = await Promise.all([
    fetchNcbi(
      url,
      file,
      platform ? messages.noAnnotation(platform) : messages.downloadFailed(file, "HTTP 404"),
    ).then((response) => {
      date = shortDate(response.headers.get("Last-Modified"));
      return readBody(response, file, (transfer) =>
        report({ annotation: { ...transfer, platform } }),
      );
    }),
    downloadGeneSets(),
  ]);

  const { browser } = await ready;
  if (opening !== filesOpened) throw new OpenFailure("Other files were opened since.", false);
  const options = {
    table: input.table.name,
    sheet: input.sheet.name,
    rows: input.rows,
    platform: platform || null,
    reference: { url, file, date },
  };
  const opened = browser.open_files(
    table,
    sheet,
    reference,
    geneSets,
    JSON.stringify(options),
    (stage) => report({ stage: stage as OpeningProgress["stage"] }),
  );
  return JSON.parse(opened);
}

async function handle(request: WorkerRequest): Promise<void> {
  try {
    let value: unknown = null;
    if (request.type === "open-geo") {
      value = await openGeo(request.id, request.accession);
    } else if (request.type === "open-files") {
      value = await openFiles(request.id, request.input);
    } else {
      const loaded = await python; // every request waits for loading to finish
      if (request.type === "load-bundle") value = await loadBundle(loaded, request.accession);
      else if (request.type === "forget") loaded.browser.forget(request.accession);
      else {
        value = JSON.parse(
          loaded.browser.call(request.accession, request.name, JSON.stringify(request.kwargs)),
        );
      }
    }
    post({ type: "result", id: request.id, value });
  } catch (error) {
    post({
      type: "failure",
      id: request.id,
      message: error instanceof OpenFailure ? error.message : messageOf(error),
      retry: error instanceof OpenFailure && error.retry,
    });
  }
}

scope.onmessage = (event) => {
  void handle(event.data);
};
