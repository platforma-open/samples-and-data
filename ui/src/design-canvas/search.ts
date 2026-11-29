/** A sample as search reads it: its label and its metadata by column name. */
export type SearchSample = { id: string; label: string; meta: Record<string, string> };

/** Nodes whose label or metadata value holds the query, and the column names that hold it. */
export function search(
  query: string,
  samples: SearchSample[],
  names: Map<string, string>,
): { nodes: Set<string>; columns: string[] } {
  const needle = query.trim().toLocaleLowerCase();
  if (needle === "") {
    return { nodes: new Set(), columns: [] };
  }
  const holds = (text: string) => text.toLocaleLowerCase().includes(needle);
  const sampleHits = samples
    .filter((sample) => holds(sample.label) || Object.values(sample.meta).some(holds))
    .map((sample) => sample.id);
  const namedHits = names
    .entries()
    .filter(([, name]) => holds(name))
    .map(([id]) => id)
    .toArray();
  const columns = new Set(samples.flatMap((sample) => Object.keys(sample.meta)))
    .values()
    .filter(holds)
    .toArray();
  return { nodes: new Set([...sampleHits, ...namedHits]), columns };
}
