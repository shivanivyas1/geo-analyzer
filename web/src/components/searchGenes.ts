import type { Genes } from "../data/types";

/** Each gene table's symbols and titles in lower case, made once. */
const lowered = new WeakMap<Genes, { symbols: string[]; titles: string[] }>();

function lowerCase(genes: Genes) {
  let cached = lowered.get(genes);
  if (!cached) {
    cached = {
      symbols: genes.gene_symbol.map((symbol) => symbol.toLowerCase()),
      titles: genes.gene_title.map((title) => (title ?? "").toLowerCase()),
    };
    lowered.set(genes, cached);
  }
  return cached;
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The genes matching what someone typed, best first, as row indices in genes.json:
 *  1. the gene with that Entrez ID, when the text is all digits;
 *  2. the gene with that symbol, whatever its case;
 *  3. symbols that start with the text, shortest first, then alphabetical;
 *  4. from three characters, names with a word that starts with the text, by symbol.
 *  No gene is listed twice. */
export function searchGenes(genes: Genes, query: string, limit = 8): number[] {
  const text = query.trim().toLowerCase();
  if (text === "" || limit <= 0) return [];
  const { symbols, titles } = lowerCase(genes);
  const found: number[] = [];
  const listed = new Set<number>();
  const add = (indices: number[]) => {
    for (const index of indices) {
      if (found.length === limit) return;
      if (listed.has(index)) continue;
      listed.add(index);
      found.push(index);
    }
  };
  const where = (test: (index: number) => boolean) => {
    const indices: number[] = [];
    for (let index = 0; index < symbols.length; index++) if (test(index)) indices.push(index);
    return indices;
  };

  if (/^\d+$/.test(text)) add(where((index) => genes.gene_id[index] === text));
  add(where((index) => symbols[index] === text));
  add(
    where((index) => symbols[index].startsWith(text)).sort(
      (a, b) => symbols[a].length - symbols[b].length || byText(symbols[a], symbols[b]),
    ),
  );
  if (text.length >= 3 && found.length < limit) {
    const word = new RegExp(`(^|[^a-z0-9])${escapeRegExp(text)}`);
    add(where((index) => word.test(titles[index])).sort((a, b) => byText(symbols[a], symbols[b])));
  }
  return found;
}
