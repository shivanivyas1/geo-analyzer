# M5: Recalculation in the browser — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Readers of the GSE10072 demo can leave samples out, compare any two groups, and see that the browser's Python reproduces the stored results.

**Architecture:**
- The link holds the comparison's parts (`trait`, `b`, `a`, `within`, `paired`) and the left-out samples (`out`).
- One resolver turns the link into Python's `compare` arguments, and finds a stored comparison that matches them exactly.
- Each step shows the stored file when one matches; otherwise it asks Python. Answers are kept for the visit, and the last results stay on screen, dimmed, while new ones are calculated.

**Tech Stack:** Python 3.12/3.14 with NumPy and SciPy (Pyodide 314.0.8 in a Web Worker), React 19, TypeScript 7, Vite 8, ECharts 6, Tailwind 4, Vitest 5, Playwright 1.66, Biome 2.6, pytest, ruff.

**Spec:** `docs/superpowers/specs/2026-12-14-m5-recalculation-design.md` (and PRD v3, `PRD.md`).

## Global Constraints

- JavaScript never computes a statistic. It may classify genes at the cutoffs, count rows (group sizes, shared patients), and set display scales.
- Stored results show at once. Python is asked only when no stored file matches exactly.
- A recalculation takes ≤ 3 s once Python is ready (12,502 genes × 107 samples).
- App ≤ 600 KB gzipped, fonts included; data ≤ 8 MB gzipped.
- The look is "Figure", light only:
  - colors: ink #1A1D21, secondary text #59616B, rules #E3E6EA, step list #F6F7F9;
  - higher #C42B3C, lower #1F5BB5, not changed #CDD2D8;
  - inline choices are underlined selects in the serif sentence.
- Self-check wording: "✓ Browser matches pipeline" when it passes, "Browser doesn't match pipeline" when it fails. It uses `agreement.differences` (relative tolerance 1e-6).
- No new dependencies. Biome with no `biome-ignore`; TypeScript strict.
- The worker never loads pandas. `geo_analyzer.browser` and `analyses` import NumPy, SciPy and the standard library only.
- Commits:
  - use the repo identity `shivanivyas1`;
  - end each message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Browser tests:
  - locally, run Chromium for each task and WebKit at the end;
  - Firefox runs in CI only;
  - `S=/private/tmp/claude-501/s/946237782770/scratchpad`, and every Playwright command is prefixed `PLAYWRIGHT_BROWSERS_PATH=$S/pw/browsers TMPDIR=$S/tmpdir`;
  - build before e2e with `BASE_PATH=/geo-analyzer/ npm run build`.

## Review Focus

1. **Fast changes.** A reader changes groups or leaves samples out several times before Python answers. Expected: only the last choice's result shows, and no answer to an earlier choice lands. Tests: Task 4 (cache keys) and Task 6 ("fast changes end on the last choice").
2. **A group shrunk below 3 samples by left-out samples** (or by the subset). Expected: Python's message shows ("Only 2 samples have stage = IIIB; at least 3 are needed."), the menus stay, and "Put all back" recovers. Test: Task 7.
3. **Hand-edited links.** This covers:
   - an unknown trait or value;
   - the same group twice;
   - `within` naming the compared trait;
   - `paired=1` where nothing pairs;
   - unknown IDs in `out`.

   Expected: the default comparison, or the IDs dropped, with a note; never a blank page. Tests: Task 3 (unit) and Tasks 6 and 7 (e2e).
4. **Python unavailable at every new control.** Expected:
   - leave-out controls disabled, with the reason;
   - comparisons that aren't stored offer the stored ones;
   - stored results still work.

   Tests: Tasks 6 and 7, CDN blocked.
5. **Phone width (390 px)** with the five-menu Compare sentence and a note listing several left-out samples. Expected: everything wraps, and the page never scrolls sideways. Test: Task 10.

---

## File map

| File | Responsibility |
|---|---|
| `src/geo_analyzer/analyses.py` | `self_check`; uses `stats.row_summaries` |
| `src/geo_analyzer/stats.py` | `_summaries` renamed `row_summaries` |
| `src/geo_analyzer/export.py` | manifest `gene_sets.min_size` / `max_size` |
| `web/src/settings.ts` | `Groups`, `Settings.groups`, `Settings.out`, link format, `addOut`/`removeOut` |
| `web/src/data/groups.ts` (new) | group traits, levels, counts, shared patients, kept rows |
| `web/src/data/comparison.ts` (new) | `resolveComparison`, `linkSettings`, `groupsForTrait`, `comparisonSlug`, `knownOut` |
| `web/src/data/samples.fixture.ts` (new) | small manifest + samples for unit tests |
| `web/src/python/results.ts` (new) | Python answers kept for the visit; `prefetchPython` |
| `web/src/data/useResult.ts` (new) | a stored file or Python's answer, one hook |
| `web/src/useLast.ts` (new) | the last defined value, for dimmed previous results |
| `web/src/python/selfCheck.ts` (new) | runs the self-check once per dataset; `statusText` |
| `web/src/steps/ComparisonPicker.tsx` (new) | Compare's first sentence |
| `web/src/components/StoredChoices.tsx` (new) | "Python couldn't load" with buttons for the stored comparisons |
| `web/src/components/LeftOutNote.tsx` (new) | the left-out line under each step title |
| `web/src/steps/fileNames.ts` (new) | download names |
| `web/src/components/genePanelLoader.ts` (new) | one `import("./GenePanel")` shared by lazy loading and preloading |

---

### Task 1: Python — self-check, gene-set size window, one summary helper

**Files:**
- Modify: `src/geo_analyzer/analyses.py`, `src/geo_analyzer/stats.py`, `src/geo_analyzer/export.py`
- Test: `tests/test_analyses.py`, `tests/test_export.py`

**Interfaces:**
- Produces:
  - `analyses.self_check(bundle, stored) -> {"comparison": str, "genes": int, "differences": list[str]}`, registered in `FUNCTIONS` as `"self_check"`; `stored` is the default comparison's stored result, as parsed JSON;
  - manifest `gene_sets.min_size` = `GENE_SET_MIN`, `gene_sets.max_size` = `GENE_SET_MAX`;
  - `stats.row_summaries(matrix) -> (n, mean, var)`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_analyses.py
def _bundle_and_files(folder):
    files = {path.name: path.read_bytes() for path in folder.iterdir() if path.is_file()}
    return read_bundle(files), files


def test_self_check_finds_no_differences_in_a_fresh_bundle(mini_bundle_dir):
    bundle, files = _bundle_and_files(mini_bundle_dir)
    stored = json.loads(files["compare.tumor-vs-normal.json"])
    assert call(bundle, "self_check", stored=stored) == {
        "comparison": "tumor-vs-normal",
        "genes": bundle.manifest["n_genes"],
        "differences": [],
    }


def test_self_check_lists_a_stored_value_that_differs(mini_bundle_dir):
    bundle, files = _bundle_and_files(mini_bundle_dir)
    stored = json.loads(files["compare.tumor-vs-normal.json"])
    first = next(i for i, value in enumerate(stored["log2fc"]) if value is not None)
    stored["log2fc"][first] += 0.5
    differences = call(bundle, "self_check", stored=stored)["differences"]
    assert differences[0].startswith(f"log2fc[{first}]: ")


def test_self_check_needs_a_stored_default_comparison(toy_bundle):
    with pytest.raises(ValueError, match="No stored default comparison to check."):
        call(toy_bundle, "self_check", stored={})


# tests/test_export.py
def test_the_manifest_records_the_gene_set_size_window(mini_bundle_dir):
    manifest = json.loads((mini_bundle_dir / "manifest.json").read_text())
    assert manifest["gene_sets"]["min_size"] == GENE_SET_MIN
    assert manifest["gene_sets"]["max_size"] == GENE_SET_MAX
```

Ruling (Task 1): `self_check` takes the stored default comparison as `stored`, passed in by the page, instead of `Bundle.results`. The worker downloads only the inputs (a test pins this), and adding the 1.9 MB stored file would slow Python's start, which is at 9.1 s of its 10 s budget.

- [ ] **Step 2: Run them and see them fail.** `source .venv/bin/activate && pytest -q tests/test_analyses.py tests/test_export.py -k "self_check or size_window"`. Expected: `Unknown function: self_check` and `KeyError: 'min_size'`.
- [ ] **Step 3: Implement.**
  - `self_check` finds the default comparison's record, then runs `run(bundle, "compare", record["kwargs"])`. It compares that with `json.dumps(stored)` through `agreement.differences`. With no such record it raises `ValueError("No stored default comparison to check.")`.
  - Rename `stats._summaries` to `row_summaries` and update its callers. `analyses` drops `_row_mean_sd` and takes `mean` from `row_summaries` (sd = sqrt(var)).
  - The export adds the two size keys.
- [ ] **Step 4: Run the tests and see them pass.** Then run the whole Python suite: `pytest -q && ruff check . && ruff format --check .`. Expected: all pass.
- [ ] **Step 5: Rebuild the demo data and check Pyodide.** `scripts/build_web_assets.sh && cd web && npm run check:pyodide`. Expected: ✓ for all 8 stored files.
- [ ] **Step 6: Commit** `feat(python): self-check of the stored default comparison; gene-set size window in the manifest`.

---

### Task 2: Links hold a comparison of one's own and left-out samples

**Files:**
- Modify: `web/src/settings.ts`
- Test: `web/src/settings.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Groups {
  trait: string;
  groupA: string; // the reference; log2FC = B − A
  groupB: string;
  subset: { trait: string; value: string } | null;
  paired: boolean;
}
// Settings gains:
//   groups: Groups | null  (from trait/b/a/within/paired; wins over `comparison`)
//   out: string[]          (sorted, unique)
// DEFAULT_SETTINGS: groups null, out []
export function addOut(out: readonly string[], id: string): string[];
export function removeOut(out: readonly string[], id: string): string[];
```

- Link format:
  - order: `c`, `trait`, `b`, `a`, `within`, `paired`, then `out` (repeated), then `fdr` … `gene` as today;
  - `trait` must match `/^[a-z_]+$/`;
  - `a` and `b` are 1–100 characters;
  - `within` is `trait:value`, split at the first colon, with the trait matching `/^[a-z_]+$/`;
  - `paired=1`;
  - each `out` must match `/^[A-Za-z0-9_.-]{1,40}$/`;
  - `groups` is null unless `trait`, `a` and `b` are all valid.

- [ ] **Step 1: Write the failing tests**

```ts
test("a comparison of one's own goes into the link and back", () => {
  const groups = { trait: "sex", groupA: "female", groupB: "male", subset: { trait: "tissue", value: "tumor" }, paired: false };
  const query = formatSettings({ ...DEFAULT_SETTINGS, groups });
  expect(query).toBe("trait=sex&b=male&a=female&within=tissue%3Atumor");
  expect(parseSettings(query).groups).toEqual(groups);
});
test("left-out samples are listed one by one, sorted and without repeats", () => {
  expect(parseSettings("out=GSM3&out=GSM1&out=GSM3").out).toEqual(["GSM1", "GSM3"]);
  expect(formatSettings({ ...DEFAULT_SETTINGS, out: ["GSM1", "GSM3"] })).toBe("out=GSM1&out=GSM3");
});
test("a comparison missing a group, or with an odd trait name, is ignored", () => {
  expect(parseSettings("trait=sex&b=male").groups).toBeNull();
  expect(parseSettings("trait=Sex!&b=male&a=female").groups).toBeNull();
  expect(parseSettings("out=GSM1&out=%3Cb%3E").out).toEqual(["GSM1"]);
});
test("paired=1 pairs by patient", () => {
  expect(parseSettings("trait=tissue&b=tumor&a=normal&paired=1").groups?.paired).toBe(true);
});
test("addOut and removeOut keep the list sorted and unique", () => {
  expect(addOut(["GSM2"], "GSM1")).toEqual(["GSM1", "GSM2"]);
  expect(addOut(["GSM1"], "GSM1")).toEqual(["GSM1"]);
  expect(removeOut(["GSM1", "GSM2"], "GSM1")).toEqual(["GSM2"]);
});
```

- [ ] **Step 2: Run** `cd web && npx vitest run src/settings.test.ts`. Expected: FAIL (`groups` undefined, `addOut` not a function).
- [ ] **Step 3: Implement** the type, the defaults, `parseSettings`, `formatSettings`, `addOut` and `removeOut` in `settings.ts`. Update `settingsJson`'s callers only if typecheck asks.
- [ ] **Step 4: Run** `npx vitest run && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(web): links hold a comparison of one's own and left-out samples`.

---

### Task 3: One resolver from link to comparison

**Files:**
- Create: `web/src/data/groups.ts`, `web/src/data/comparison.ts`, `web/src/data/samples.fixture.ts`
- Test: `web/src/data/groups.test.ts`, `web/src/data/comparison.test.ts`

**Interfaces:**
- Consumes: `Settings`, `Groups` (Task 2); `Comparison`, `comparisons`, `pickComparison` (`data/results.ts`); `CompareKwargs`, `Manifest` (`data/bundle.ts`); `Samples` (`data/types.ts`).
- Produces:

```ts
// groups.ts — counting rows only
export function groupTraits(manifest: Manifest, samples: Samples): string[]; // manifest.traits whose values are text
export function traitLevels(samples: Samples, trait: string): string[]; // natural order (Intl.Collator numeric), no nulls
export function keptRows(samples: Samples, out: readonly string[], subset: Groups["subset"]): (row: number) => boolean;
export function levelCounts(samples: Samples, trait: string, kept: (row: number) => boolean): Map<string, number>;
export function sharedPatients(samples: Samples, trait: string, groupA: string, groupB: string, kept: (row: number) => boolean): number;

// comparison.ts
export interface ResolvedComparison {
  kwargs: CompareKwargs;        // excluded = the known left-out samples, sorted
  stored: Comparison | null;    // exact match on kwargs (so excluded is [])
  slug: string;                 // stored id, else comparisonSlug(kwargs)
  note: string | null;          // why the link's comparison was set aside
}
export function resolveComparison(manifest: Manifest, settings: Settings, samples: Samples | undefined): ResolvedComparison | null; // null: needs the samples
export function knownOut(out: readonly string[], samples: Samples): string[];
export function unknownOutNote(accession: string, out: readonly string[], samples: Samples): string | null;
export function groupsOf(kwargs: CompareKwargs): Groups;
export function linkSettings(manifest: Manifest, groups: Groups): Pick<Settings, "comparison" | "groups">;
export function groupsForTrait(manifest: Manifest, samples: Samples, trait: string): Groups;
export function comparisonSlug(kwargs: CompareKwargs): string; // `${b}-vs-${a}` + `-${subset value}` + `-paired`; runs outside [A-Za-z0-9] → "-"
```

- Rules:
  - **No groups and nothing left out:** `pickComparison` decides, as today, and the samples aren't needed.
  - **Groups that can't be read:** the default stored comparison's kwargs, with a note. The note names the problem. For example, the note for an unknown group reads: `This link's comparison has no smoking group "sometimes", so the default comparison is shown.`
  - **Unknown `out` IDs** are left out of `kwargs.excluded`. `unknownOutNote` words them: `GSM999 isn't in GSE10072, so it wasn't left out.`; for several, `GSM998 and GSM999 aren't in GSE10072, so they weren't left out.` The link keeps them until the reader next changes the left-out samples: changes start from `knownOut`, so that change drops them.
  - **`linkSettings`:** if `groups` (with `out` ignored) matches a stored comparison, it returns `{comparison: id, groups: null}`, with the id replaced by null for the default comparison. Otherwise it returns `{comparison: null, groups}`.
  - **`groupsForTrait`:** uses the first stored comparison with that trait. Otherwise the first two levels become A and B, with no subset and unpaired.
- `samples.fixture.ts` holds eight samples:
  - `s1`–`s8`, patients `p1`–`p5`;
  - tissue tumor/normal (p1–p3 give both);
  - smoking current/never;
  - sex female/male;
  - age as numbers;
  - stage IA/IB/IIA for every sample (the real data gives normals their patient's stage).

  It also holds a `MANIFEST_FIXTURE` with the three stored comparisons, with the real ids and kwargs. `default_comparison` is `"tumor-vs-normal"`, and `traits` is `["tissue","smoking","sex","age","stage"]`.

- [ ] **Step 1: Write the failing tests** (comparison.test.ts):
  - `"with nothing chosen, the default stored comparison is used without the samples"`: `resolveComparison(M, DEFAULT_SETTINGS, undefined)?.stored?.id` is `"tumor-vs-normal"`.
  - `"choices that match a stored comparison use it"`: groups smoking current vs never within tissue tumor → `stored.id` is `"current-vs-never-tumors"`, and `note` is null.
  - `"a left-out sample makes it a recalculation"`: `out: ["s1"]` → `stored` null, `kwargs.excluded` `["s1"]`, `slug` `"tumor-vs-normal"`.
  - `"an unknown group falls back to the default, with a note"`: b `"sometimes"` → `kwargs.trait` `"tissue"`, and the note contains `no smoking group "sometimes"`.
  - `"the same group twice, or a subset on the compared trait, falls back with a note"`.
  - `"unknown left-out samples are dropped, with a note"`: `out ["GSM999","s1"]` → `excluded ["s1"]`; `unknownOutNote("GSE10072", ["GSM999","s1"], S)` is `GSM999 isn't in GSE10072, so it wasn't left out.`; with `["GSM998","GSM999"]` it is `GSM998 and GSM999 aren't in GSE10072, so they weren't left out.`; with `["s1"]` it is null.
  - `"a link naming groups waits for the samples"`: returns null.
  - `"linkSettings writes c for a stored comparison and groups otherwise"`.
  - `"groupsForTrait starts from a stored comparison when there is one"`: smoking → current vs never in tumors; sex → A female, B male.
  - `"comparisonSlug names a comparison for files"`: `male-vs-female-tumor`; `IIIA-vs-IA-paired`.

  groups.test.ts:
  - `"groupTraits leaves out traits that hold numbers"`: `["tissue","smoking","sex","stage"]`.
  - `"traitLevels sorts stages naturally"`: `["IA","IB","IIA"]`.
  - `"levelCounts and sharedPatients count kept rows"`: tissue counts with s1 left out; shared patients for tumor/normal is 3, and 2 without s1.
- [ ] **Step 2: Run** `npx vitest run src/data`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** both modules.
- [ ] **Step 4: Run** `npx vitest run && npm run typecheck`. Expected: pass.
- [ ] **Step 5: Commit** `feat(web): resolve a link to a stored or recalculated comparison`.

---

### Task 4: Python answers kept for the visit; one hook for stored-or-Python results

**Files:**
- Create: `web/src/python/results.ts`, `web/src/data/useResult.ts`, `web/src/useLast.ts`
- Modify: `web/src/python/usePythonCall.ts` (it uses the cache)
- Test: `web/src/python/results.test.ts`

**Interfaces:**
- Produces:

```ts
// python/results.ts
export type PythonLike = { loadBundle(accession: string): Promise<unknown>; call<T>(name: string, kwargs: Record<string, unknown>): Promise<T> };
export function createResultCache(client: PythonLike): {
  get<T>(accession: string, name: string, kwargs: Record<string, unknown>): Promise<T>; // one call per key; failures forgotten
  finished<T>(accession: string, name: string, kwargs: Record<string, unknown>): T | undefined;
};
export const pythonResults: ReturnType<typeof createResultCache>; // bound to `python`
export function prefetchPython(accession: string, name: string, kwargs: Record<string, unknown>): void;

// data/useResult.ts
export type ResultState<T> = { data?: T; error?: string; pythonDown: boolean; waiting: boolean };
export function useResult<T>(accession: string, stored: string | null,
  call: { name: string; kwargs: Record<string, unknown> } | null): ResultState<T>;

// useLast.ts
export function useLast<T>(value: T | undefined): T | undefined;
```

- `usePythonCall` keeps its signature and states. It answers `ready` on the first render when the cache already holds the key.

- [ ] **Step 1: Write the failing tests** (results.test.ts, with a fake client that counts calls and can fail once):
  - `"the same question is asked once"`: two `get`s with equal kwargs → 1 call, and both resolve to the same value.
  - `"different arguments are different questions"`: `excluded ["a"]` vs `["b"]` → 2 calls, each with its own answer.
  - `"a failure is forgotten, so the next ask tries again"`.
  - `"finished gives an answer only once it has arrived"`.
- [ ] **Step 2: Run** `npx vitest run src/python/results.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.**
  - The key is `${accession}|${name}|${JSON.stringify(kwargs)}`.
  - `get` awaits `loadBundle` and then `call`.
  - `useResult` uses `useJson` when `stored` is set, else `usePythonCall`. Pass null to the one not used.
  - `pythonDown` is true when the call failed and `python.snapshot.state === "error"`.
  - `useLast` keeps the last defined value in state, set when `value !== undefined`.
- [ ] **Step 4: Run** `npx vitest run && npm run typecheck && npm run lint`. Expected: pass.
- [ ] **Step 5: Commit** `feat(web): keep Python's answers for the visit`.

---

### Task 5: Self-check status

**Files:**
- Create: `web/src/python/selfCheck.ts`
- Modify: `web/src/components/PythonStatus.tsx`, `web/src/components/AppShell.tsx` (start it), `web/src/steps/report.ts` (methods line), `web/src/steps/ReportStep.tsx` (pass it)
- Test: `web/src/python/selfCheck.test.ts`, `web/src/steps/report.test.ts`, `web/e2e/python.spec.ts`

**Interfaces:**
- Consumes: `"self_check"` with `stored` (Task 1); `python` (the client).
- Produces:

```ts
export type SelfCheck =
  | { state: "idle" } | { state: "running" }
  | { state: "passed"; comparison: string; genes: number }
  | { state: "failed"; differences: string[] }
  | { state: "error"; message: string };
export function startSelfCheck(accession: string): void; // once per accession
export function useSelfCheck(): SelfCheck;
export function statusText(state: PythonState, check: SelfCheck): { text: string; title?: string };
// MethodsInput gains selfCheck: "passed" | "failed" | null
```

- [ ] **Step 1: Write the failing tests.**
  - selfCheck.test.ts, `"statusText says what Python and the self-check found"`:
    - loading → `"Python loading…"`;
    - error → `"Python unavailable"`;
    - working → `"Python working…"`;
    - ready+passed → `"✓ Browser matches pipeline"`, with a title containing `tumor-vs-normal` and `12,502 genes`;
    - ready+failed → `"Browser doesn't match pipeline"`, with a title starting with the first difference;
    - ready+idle → `"Python ready"`.
  - report.test.ts: `"methodsText reports the self-check when results were recalculated in the browser"`:
    - with `browserPython` set and `selfCheck: "passed"`, the text contains `A self-check recomputed the stored default comparison in the browser and matched it within a relative difference of 1e-6.`;
    - with `null`, it doesn't.
  - python.spec.ts: `"once Python is ready, the status says the browser matches the pipeline"`: goto `./#/GSE10072/data`, then `expect(getByTestId("python-status")).toHaveText("✓ Browser matches pipeline", { timeout: 90_000 })`.
  - Update the existing python.spec expectations of `"Python ready"` on step pages to this text.
- [ ] **Step 2: Run** the Vitest files and the one e2e test (build first). Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `startSelfCheck` sets `running`, loads the default comparison's stored file (the page's JSON loader, so it's fetched once), then calls `python.loadBundle(accession)` and `python.call("self_check", { stored })` directly, not through the answer cache, whose keys are the arguments. It stores `passed`, `failed` or `error` in a module store read through `useSyncExternalStore`.
  - AppShell calls it in an effect on `route.accession`.
  - `PythonStatus` uses `statusText`. The dot is `bg-ok` when passed and the ring when failed.
  - ReportStep passes `selfCheck` only when `browserPython` is set.
- [ ] **Step 4: Run** `npx vitest run`, then e2e python.spec in Chromium. Expected: pass.
- [ ] **Step 5: Commit** `feat(web): self-check status — the browser's Python against the stored results`.

---

### Task 6: Compare builds any comparison

**Files:**
- Create: `web/src/steps/ComparisonPicker.tsx`, `web/src/components/StoredChoices.tsx`
- Modify: `web/src/steps/CompareStep.tsx`
- Test: `web/e2e/compare.spec.ts`

**Interfaces:**
- Consumes: Tasks 2–4 (`resolveComparison`, `linkSettings`, `groupsForTrait`, `groupTraits`, `traitLevels`, `keptRows`, `levelCounts`, `sharedPatients`, `useResult`, `useLast`).
- Produces:
  - `ComparisonPicker({ manifest, samples, resolved, settings, change })`;
  - `StoredChoices({ manifest, message, change })`: an Alert with one button per stored comparison. A button sets `{ comparison, groups: null, out: [] }`.

- The sentence is "Compare [trait]: [B] vs [A], [subset], [pairing]." followed by the cutoff sentence.
  - Group options read `${value} (${count})`.
  - Subset options are `all samples` and `${value} samples only (${count})` for each level of every other group trait. The value is `${trait}:${value}`.
  - Pairing options are `unpaired` and `paired by patient`, shown when `sharedPatients ≥ 3` or the groups are already paired.
  - Picking B equal to A swaps them.
  - A trait change applies `groupsForTrait`.
  - Every change goes through `change(linkSettings(...))`.
- Results come from `useResult<CompareResult>(accession, resolved.stored?.file ?? null, resolved.stored ? null : { name: "compare", kwargs: resolved.kwargs })`. `useLast` keeps `{ resolved, data }`.
  - **Stale:** previous results at `opacity-50`, `aria-busy`, under `<p role="status">Recalculating {comparisonLabel(kwargs)} with Python…</p>`.
  - **No previous results:** the same line, plus Python's loading detail.
  - **Error:** `<Alert>Couldn't compare these groups: {error}</Alert>`, or `StoredChoices` when `pythonDown`.
  - **`resolved.note`:** shown above the results in a `<p data-testid="comparison-note">`.

- [ ] **Step 1: Write the failing tests** (compare.spec.ts):

```ts
test("picking smoking shows the stored current-vs-never comparison at once", async ({ page }) => {
  await page.goto("./#/GSE10072/compare");
  await page.getByLabel("Trait").selectOption("smoking");
  await expect(page.getByTestId("change-summary")).toContainText("29 of 12,502");
  await expect(page).toHaveURL(/compare\?c=current-vs-never-tumors$/);
});
test("comparing male with female is calculated by Python", async ({ page }) => {
  await page.goto("./#/GSE10072/compare");
  await page.getByLabel("Trait").selectOption("sex");
  await expect(page).toHaveURL(/trait=sex&b=male&a=female$/);
  await expect(page.getByTestId("change-summary")).toContainText("6 of 12,502", { timeout: 90_000 });
});
test("pairing is offered only where patients gave both samples", async ({ page }) => {
  await page.goto("./#/GSE10072/compare");
  await expect(page.getByLabel("Pairing")).toBeVisible();
  await page.getByLabel("Trait").selectOption("sex");
  await expect(page.getByLabel("Pairing")).toHaveCount(0);
});
test("a link with an unknown group shows the default comparison and says why", async ({ page }) => {
  await page.goto("./#/GSE10072/compare?trait=smoking&b=sometimes&a=never");
  await expect(page.getByTestId("comparison-note")).toContainText('no smoking group "sometimes"');
  await expect(page.getByTestId("change-summary")).toContainText("559 of 12,502");
});
test("fast changes end on the last choice", async ({ page }) => {
  await page.goto("./#/GSE10072/compare");
  await page.getByLabel("Trait").selectOption("sex");
  await page.getByLabel("Trait").selectOption("stage");
  await expect(page).toHaveURL(/trait=stage&b=IB&a=IA$/);
  await expect(page.getByTestId("change-summary")).toContainText("None of the", { timeout: 90_000 });
});
test("without Python, a comparison that isn't stored offers the stored ones", async ({ page, context }) => {
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto("./#/GSE10072/compare?trait=sex&b=male&a=female");
  await expect(page.getByRole("alert")).toContainText("Python couldn't load", { timeout: 30_000 });
  await page.getByRole("button", { name: "tissue: tumor vs normal", exact: true }).click();
  await expect(page.getByTestId("change-summary")).toContainText("559 of 12,502");
});
test("once Python is ready, a recalculation takes at most 3 s", async ({ page }, info) => {
  await page.goto("./#/GSE10072/compare");
  await expect(page.getByTestId("python-status")).toHaveText("✓ Browser matches pipeline", { timeout: 90_000 });
  const started = Date.now();
  await page.getByLabel("Trait").selectOption("sex");
  await expect(page.getByTestId("change-summary")).toContainText("6 of 12,502");
  const ms = Date.now() - started;
  info.annotations.push({ type: "recalc-ms", description: String(ms) });
  expect(ms).toBeLessThan(3000);
});
```

  - The menu labels are `Trait`, `Group B`, `Group A`, `Samples` and `Pairing`.
  - Remove the old `comparison-select` tests and replace their checks with these menus: the stored paired comparison is now reached through "Pairing".
- [ ] **Step 2: Run** these tests in Chromium. Expected: FAIL (no `Trait` menu).
- [ ] **Step 3: Implement** the picker, `StoredChoices` and CompareStep's results path.
- [ ] **Step 4: Run** compare.spec and the gate (lint, typecheck, Vitest, build, Chromium e2e). Expected: pass.
- [ ] **Step 5: Commit** `feat(web): Compare builds any two-group comparison`.

---

### Task 7: Leaving samples out — Quality, Sample map, the note, the Data table

**Files:**
- Create: `web/src/components/LeftOutNote.tsx`
- Modify:
  - `web/src/components/StepHeader.tsx` (renders the note);
  - `web/src/steps/QualityStep.tsx` and `qualityCharts.ts` (the checkbox column, "Leave out another sample", left-out boxes drawn hollow);
  - `web/src/steps/SampleMapStep.tsx` (PCA from `useResult`, the sample card);
  - `web/src/components/EChart.tsx` (`ItemClick` gains `value?: unknown`);
  - `web/src/steps/DataStep.tsx` (a "left out" tag in the Sample cell).
- Test: `web/e2e/quality.spec.ts`, `web/e2e/sample-map.spec.ts`, `web/e2e/dataset.spec.ts`, `web/e2e/compare.spec.ts`, `web/src/steps/qualityCharts.test.ts`

**Interfaces:**
- Consumes: `addOut`/`removeOut` (Task 2), `knownOut` (Task 3), `useResult`/`useLast` (Task 4).
- Produces:
  - `boxplotOption(qc, leftOut?: ReadonlySet<string>)`: left-out boxes are white with a #CDD2D8 border, and their tooltip adds "Left out";
  - `LeftOutNote()`: reads the settings and the samples, and shows only known IDs.

- **The note** (`data-testid="left-out-note"`) reads: "Left out: [GSM254642 ×] … The sample map, comparison, pathways and report are recalculated without them." Each × button is named `Put GSM254642 back`. "Put all back" appears when 2 or more samples are left out. When the link names unknown samples, the note also shows `unknownOutNote`.
- **Quality's table** gets a last column "Leave out" with a checkbox named `Leave out GSM254642`. Below the table is a select named `Leave out another sample`, with options `GSM… (tumor)` for samples not yet left out.
- **When Python is unavailable,** these controls are disabled, and a line reads "Leaving samples out needs Python, which couldn't load." followed by the detail.
- **The Sample map** gets its PCA from `useResult<PcaResult>(accession, out.length ? null : "pca.json", out.length ? { name: "pca", kwargs: { excluded: known } } : null)`.
  - Clicking a dot reads the sample index from `value[2]` and shows a `<section aria-label="Selected sample">` under the plot, with the sample's traits and a button `Leave out GSM…`.
  - The plot (`pca-scatter`) gains a `data-samples` attribute: the number of dots.

- [ ] **Step 1: Write the failing tests:**
  - qualityCharts.test.ts, `"left-out samples are drawn hollow"`.
  - quality.spec, `"leaving out a flagged sample recalculates Compare without it"`:
    - on Quality, check `Leave out GSM254642`;
    - the URL contains `out=GSM254642`;
    - the note contains `Left out: GSM254642`;
    - open Compare in the step list, and `change-summary` contains `549 of 12,502` (timeout 90 s).
  - compare.spec, `"a left-out sample can be put back from any step"`: goto `compare?out=GSM254642`, click `Put GSM254642 back`, and `change-summary` contains `559 of 12,502`; the URL has no `out`.
  - compare.spec, `"a link leaving out unknown samples ignores them and says so"`: `compare?out=GSM999` → `left-out-note` says `GSM999 isn't in GSE10072, so it wasn't left out.`, and the summary shows 559.
  - compare.spec, `"leaving out samples until a group is too small shows Python's message"`:
    - goto `compare?trait=stage&b=IV&a=IIIB&out=GSM254635&out=GSM254636&out=GSM254657` (three of the five IIIB samples);
    - the alert contains `Only 2 samples have stage = IIIB; at least 3 are needed.`;
    - then click "Put all back", and the results show.
  - sample-map.spec, `"selecting a dot shows the sample and can leave it out"`:
    - click a dot the way compare.spec clicks a volcano dot;
    - the card shows the sample ID;
    - click `Leave out <id>`;
    - the map's `data-samples` becomes `106` (timeout 90 s).
  - quality.spec, `"without Python, leaving out is disabled and says why"`: CDN blocked; the checkbox is disabled; the page text contains `needs Python`.
  - dataset.spec, `"the sample table marks left-out samples"`: `data?out=GSM254642`, filter `GSM254642`, and the row contains `left out`.
- [ ] **Step 2: Run** them in Chromium. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the gate in Chromium. Expected: pass.
- [ ] **Step 5: Commit** `feat(web): leave samples out from Quality and the sample map`.

---

### Task 8: Pathways, the gene panel and the Report follow; later steps start early

**Files:**
- Modify: `web/src/steps/PathwaysStep.tsx`, `web/src/components/GenePanel.tsx`, `web/src/steps/ReportStep.tsx`, `web/src/components/AppShell.tsx` (`usePrefetch`)
- Test: `web/e2e/pathways.spec.ts`, `web/e2e/gene.spec.ts`, `web/e2e/report.spec.ts`, `web/e2e/quality.spec.ts`

**Interfaces:**
- Consumes: `resolveComparison`, `knownOut`, `useResult`, `useLast`, `StoredChoices`, `prefetchPython`.
- **Pathways:**
  - uses the stored file only when `resolved.stored` and `storedPathways(manifest, resolved.stored.id, fdr, log2fc)` are both set;
  - otherwise asks Python's `pathways` with `{ comparison: resolved.kwargs, fdr, log2fc }`;
  - "Use the stored cutoffs" is offered only for a stored comparison; otherwise `StoredChoices`.
- **The gene panel's statistics** come from the same `useResult` as Compare (the cache makes it instant). Its `gene` call passes `resolved.kwargs`. While either waits, the panel says `Recalculating {comparisonLabel(kwargs)} with Python…`.
- **The Report:**
  - takes its comparison, gene sets and trait tests (stored `pca.json`, or Python's `pca`) the same way;
  - "What I did" gains a row `Left out` listing the samples when there are any.
- **`usePrefetch`:** when `out` or `groups` is set and Python isn't down, it calls `prefetchPython` in step order:
  - `pca` (when anything is left out);
  - `compare` (when nothing stored matches);
  - `pathways` (when no stored file matches).

- [ ] **Step 1: Write the failing tests:**
  - pathways.spec, `"Pathways follows a comparison of one's own"`: goto `pathways?trait=sex&b=male&a=female`; the sentence contains `sex: male vs female`; `pathways-summary` shows Python's counts (timeout 90 s).
  - gene.spec, `"the gene panel follows a comparison of one's own"`: goto `compare?trait=sex&b=male&a=female&gene=7157`; the dialog first says `Recalculating` (Python is still loading), then contains `sex: male vs female` and TP53's male-vs-female log2 fold change. Compute it with `run(bundle, "compare", …)` in CPython and write it formatted as the panel shows it.
  - report.spec, `"the report lists left-out samples and uses the recalculated results"`: goto `report?out=GSM254642`; the report contains `549`; "What I did" contains `Left out` and `GSM254642`; methods contain `GSM254642`.
  - quality.spec, `"after leaving out a sample, Compare is ready without waiting"`:
    - leave out GSM254642 on Quality;
    - wait until the status reads `✓ Browser matches pipeline` (not working);
    - open Compare;
    - `change-summary` contains `549 of 12,502` within `{ timeout: 1000 }`.
- [ ] **Step 2: Run** them in Chromium. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the gate in Chromium. Expected: pass.
- [ ] **Step 5: Commit** `feat(web): Pathways, the gene panel and the Report follow the comparison and left-out samples`.

---

### Task 9: Leftovers from M4

**Files:**
- Create: `web/src/steps/fileNames.ts`, `web/src/components/genePanelLoader.ts`
- Modify:
  - `CompareStep.tsx`, `PathwaysStep.tsx`, `ReportStep.tsx` (names);
  - `EChart.tsx` (`zoomKey`, `data-zoom`);
  - `GeneSearch.tsx` and `AppShell.tsx` (preload);
  - `report.ts`, `data/bundle.ts` (`ManifestGeneSets.min_size?`, `max_size?`);
  - `QualityStep.tsx` (caption), `compareCharts.ts` (label formatter);
  - `SampleMapStep.tsx` and `CompareStep.tsx` (labels from the data);
  - `AppShell.tsx` (no-comparisons guard), `README.md`.
- Test: `web/src/steps/fileNames.test.ts`, `web/src/steps/report.test.ts`, `web/src/steps/compareCharts.test.ts`, `web/e2e/compare.spec.ts`, `web/e2e/gene.spec.ts`, `web/e2e/report.spec.ts`, `web/e2e/pathways.spec.ts`, `web/e2e/dataset.spec.ts`

**Interfaces:**
- Produces:

```ts
export type Table = "samples" | "quality" | "trait_tests" | "genes" | "gene_sets" | "settings";
export function downloadName(accession: string, table: Table,
  parts?: { slug?: string; out?: number; cutoffs?: { fdr: number; fold: number } }): string;
// EChart gains zoomKey?: string — same key, new option: the zoom window stays
export const loadGenePanel: () => Promise<typeof import("./GenePanel")>;
```

- `downloadName` joins its parts with `_`: accession, slug, `without-N-sample(s)`, `fdr{fdr}_{fold}fold`, then the table. Settings files end in `.json`, the rest in `.csv`.
- Call sites:
  - genes, gene sets and settings pass the slug, the out count and the cutoffs;
  - trait tests pass only the out count;
  - samples and quality pass nothing.

- [ ] **Step 1: Write the failing tests:**
  - fileNames.test.ts:
    - `downloadName("GSE10072","genes",{slug:"tumor-vs-normal",cutoffs:{fdr:0.05,fold:2}})` is `"GSE10072_tumor-vs-normal_fdr0.05_2fold_genes.csv"`;
    - with `out:1` → `"GSE10072_tumor-vs-normal_without-1-sample_fdr0.05_2fold_genes.csv"`;
    - `("GSE10072","trait_tests",{out:3})` → `"GSE10072_without-3-samples_trait_tests.csv"`;
    - settings → `"GSE10072_tumor-vs-normal_fdr0.05_2fold_settings.json"`;
    - samples → `"GSE10072_samples.csv"`.
  - Update the expected names in compare.spec:84, pathways.spec:40 and report.spec's download table.
  - report.test.ts, `"methodsText names the control probes and the gene-set size window, and its asides end"`:
    - contains `control probes`;
    - contains `sets of 10–500 genes` when the manifest has the sizes;
    - for a subset with left-out samples, contains the sentence `The comparison used only tumor samples and left out sample GSM1.`;
    - no `, among` aside.
  - compareCharts.test.ts, `"gene labels on the volcano are plain text, not templates"`: a symbol `"{a}"` gives a label `formatter` that is a function returning `"{a}"`.
  - compare.spec, `"the volcano keeps its zoom when a cutoff changes, and a new comparison resets it"`:
    - hover the plot centre, then ctrl+wheel `-400`;
    - `data-zoom` differs from `"0-100;0-100"`;
    - select fold `1.5`, and `data-zoom` is unchanged;
    - select pairing `paired by patient`, and `data-zoom` is `"0-100;0-100"`.
  - gene.spec, `"on the Data step the gene panel opens at once"`:
    - goto `data`;
    - route `**/assets/*.js` to wait 1500 ms before `route.continue()`;
    - focus the gene search and wait 2000 ms;
    - type `TP53` and press Enter;
    - expect the dialog visible within `{ timeout: 800 }`.
  - dataset.spec, `"a dataset with no stored comparisons still opens its steps"`:
    - fulfill `manifest.json` with its `results` filtered to qc and pca;
    - Data's heading is visible;
    - Compare says `GSE10072 has no stored comparisons.`
  - report.spec print test: in print media the volcano is still visible.
- [ ] **Step 2: Run** them. Expected: the new ones FAIL. The print assertion passes, because it covers an existing behavior with no test yet.
- [ ] **Step 3: Implement.**
  - The zoom: before `setOption(option, true)`, read `getOption().dataZoom` start/end. If `zoomKey` is unchanged, dispatch them back. Keep `data-zoom` in step on the `datazoom` event, formatting each window as `${Math.round(start)}-${Math.round(end)}`, joined by `;`.
  - The volcano's `zoomKey` is `JSON.stringify(resolved.kwargs)`.
  - Methods:
    - move the subset and left-out samples into their own sentence;
    - word log2FC as "the mean log2 expression of the {b} samples minus that of the {a} samples";
    - use `min_size` / `max_size` when present.
  - Small fixes:
    - correlation caption: "every gene measured in every sample";
    - screen-reader labels: `pca.variance_explained.length` and `result.p_histogram.counts.length`;
    - README: "The link keeps the analysis settings (comparison, left-out samples, cutoffs, map axes and colors, the open gene); table filters and sorting aren't kept."
- [ ] **Step 4: Run** the gate in Chromium. Expected: pass.
- [ ] **Step 5: Commit** in two parts:
  - `feat(web): file names say what's in them; the volcano keeps its zoom; the gene panel opens at once`;
  - `fix(web): methods name every exclusion; small M4 leftovers`.

---

### Task 10: The walk, phone widths, docs

**Files:**
- Create: `web/e2e/phone.spec.ts`
- Modify: `web/e2e/walk.spec.ts`, `README.md`, `PRD.md` (M5 row), `docs/analysis_decisions.md` (D19)

- [ ] **Step 1: Write the failing tests:**
  - walk.spec (extended):
    - after Quality, check `Leave out GSM254642`;
    - Compare then shows `549`, and at 1.5-fold the count from CPython (compute it as in Task 8);
    - Pathways' summary shows Python's count;
    - the Report's "What I did" lists `GSM254642`;
    - the status reads `✓ Browser matches pipeline`.
  - phone.spec, `"at phone width the new controls wrap and the page never scrolls sideways"`:
    - viewport 390×844;
    - for each of `quality`, `sample-map`, `compare?trait=smoking&b=current&a=never&within=tissue%3Atumor&out=GSM254642&out=GSM254697` and `report?out=GSM254642&out=GSM254697`:
      - wait for the step's heading;
      - `scrollWidth - clientWidth` is `0`.
- [ ] **Step 2: Run** them in Chromium. Expected: the walk FAILS until it uses the new numbers; phone.spec passes, or shows the overflow to fix.
- [ ] **Step 3: Make them pass, and write the docs:**
  - README: status "M5 done; next M6"; the steps list mentions leaving samples out, building comparisons and the self-check.
  - PRD M5 row: "M5 ✓ … Done <date>. Gzipped: app N bytes, data N bytes".
  - D19: "Leaving samples out: later steps recalculate; the quality check stays on all samples."
- [ ] **Step 4: Run the full suite** in Chromium and WebKit, with Python and the size check:
  `bash -c 'source .venv/bin/activate && pytest -q && ruff check . && ruff format --check . && cd web && npm run lint && npm run typecheck && npm test && npm run check:pyodide && BASE_PATH=/geo-analyzer/ npm run build && PLAYWRIGHT_BROWSERS_PATH=$S/pw/browsers TMPDIR=$S/tmpdir npx playwright test --project=chromium --project=webkit'`.
  Expected: all pass; app ≤ 600 KB gzipped.
- [ ] **Step 5: Commit** `test(e2e): the walk leaves out a sample and checks the self-check; docs for M5`.
