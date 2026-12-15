import { expect, test } from "vitest";
import { fetchManifest } from "./bundle";

const manifest = { format_version: 4, accession: "GSE10072" };

function fakeFetch(response: Response) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return response;
  };
  return { fn: fn as typeof fetch, calls };
}

test("asks for the manifest under the site's base path and revalidates it", async () => {
  const { fn, calls } = fakeFetch(new Response(JSON.stringify(manifest)));
  await expect(fetchManifest("GSE10072", fn)).resolves.toMatchObject({ accession: "GSE10072" });
  expect(calls[0].url).toMatch(/\/data\/GSE10072\/manifest\.json$/);
  expect(calls[0].init?.cache).toBe("no-cache");
});

test("a missing bundle rejects with the HTTP status", async () => {
  const { fn } = fakeFetch(new Response("", { status: 404 }));
  await expect(fetchManifest("GSE10072", fn)).rejects.toThrow(
    "No data bundle for GSE10072 (HTTP 404).",
  );
});

test("a bundle in another format is refused", async () => {
  const { fn } = fakeFetch(new Response(JSON.stringify({ ...manifest, format_version: 3 })));
  await expect(fetchManifest("GSE10072", fn)).rejects.toThrow(
    "uses format 3; this version reads format 4",
  );
});

test("a damaged manifest names the file", async () => {
  const { fn } = fakeFetch(new Response('{"format_version": 1, "acc'));
  await expect(fetchManifest("GSE10072", fn)).rejects.toThrow(
    "The data bundle for GSE10072 has a damaged manifest.json.",
  );
});
