import { escapeRegExp } from "../string_utils";
import type { MetaPair } from "./details";

/** A sample as search reads it: its label and its metadata by column name. */
export type SearchSample = { id: string; label: string; meta: Record<string, string> };

/** The matching nodes with the metadata values that hold the query (none for a label match), and the column names that hold it. */
export function search(
  query: string,
  samples: SearchSample[],
  names: Map<string, string>,
): { nodes: Map<string, MetaPair[]>; columns: string[] } {
  const needle = query.trim().toLocaleLowerCase();
  if (needle === "") {
    return { nodes: new Map(), columns: [] };
  }
  const holds = (text: string) => text.toLocaleLowerCase().includes(needle);
  const sampleHits = samples
    .map((sample): [string, MetaPair[]] | undefined => {
      const pairs = Object.entries(sample.meta)
        .filter(([, value]) => holds(value))
        .map(([column, value]) => ({ column, value }));
      if (pairs.length === 0 && !holds(sample.label)) {
        return undefined;
      }
      return [sample.id, pairs];
    })
    .filter((hit) => hit !== undefined);
  const namedHits = names
    .entries()
    .filter(([, name]) => holds(name))
    .map(([id]): [string, MetaPair[]] => [id, []])
    .toArray();
  const columns = new Set(samples.flatMap((sample) => Object.keys(sample.meta)))
    .values()
    .filter(holds)
    .toArray();
  return { nodes: new Map([...namedHits, ...sampleHits]), columns };
}

/** The text around the first match of the query, and the match itself; the whole text when it does not match. */
export function splitAtMatch(text: string, query: string): [string, string, string] {
  const needle = query.trim();
  const match = needle === "" ? null : new RegExp(escapeRegExp(needle), "iu").exec(text);
  if (match === null) {
    return [text, "", ""];
  }
  const end = match.index + match[0].length;
  return [text.slice(0, match.index), text.slice(match.index, end), text.slice(end)];
}
