// Derived from tensor_derivation (src/derive.ts at fe8084b), the reference implementation.
// See SPEC.md. This step reads only the material history, never `meta`.

/** The four kinds of edge; the authored `part` IS the kind. See the model's `DesignEdge`. */
export type Part = "portion" | "later" | "slice" | "remade";

/** How a material was made: its parents and the kind of edge. */
export type From = { of: string | string[]; part: Part };
export type Material = { from?: From };

export interface Graph {
  ids: string[]; // input order
  sequenced: Set<string>; // sampleIds in metadata.tsv
  parents: Record<string, string[]>;
  children: Record<string, string[]>;
  edge: (parent: string, child: string) => From; // a child's `from` is the edge from each parent
  cut_of: Record<string, string[]>; // parent -> its slice children, which divide it between them
  roots_of: string[][]; // one set of roots per connected component
  class_of: Record<string, string[]>; // material -> its class (fused across `portion`)
  classes: string[][]; // in input order of first member
  sequenced_in: (members: string[]) => string[];
}

/** STEP 1: the graph of a design's materials, with its cuts, components and classes. */
export function derive(materials: Record<string, Material>, sequenced: Set<string>): Graph {
  const ids = Object.keys(materials);

  const parents: Record<string, string[]> = Object.fromEntries(
    ids.map((id) => [
      id,
      materials[id]!.from === undefined ? [] : [materials[id]!.from!.of].flat(),
    ]),
  );
  const byParent = Map.groupBy(
    ids.flatMap((child) => parents[child]!.map((parent) => ({ parent, child }))),
    (link) => link.parent,
  );
  const children: Record<string, string[]> = Object.fromEntries(
    ids.map((id) => [id, (byParent.get(id) ?? []).map((link) => link.child)]),
  );
  const edge = (_parent: string, child: string): From => materials[child]!.from!;

  const settled = new Set<string>();
  const settle = (id: string, path: Set<string>): void => {
    if (path.has(id)) {
      throw new Error(`The design has a cycle through ${id}.`);
    }
    if (settled.has(id)) {
      return;
    }
    for (const parent of parents[id]!) settle(parent, path.union(new Set([id])));
    settled.add(id);
  };
  for (const id of ids) settle(id, new Set());

  const cut_of: Record<string, string[]> = Object.fromEntries(
    ids.map((id) => [id, children[id]!.filter((child) => edge(id, child).part === "slice")]),
  );

  // components: connected parts, ignoring edge direction
  const component_of = new Map<string, number>();
  let components = 0;
  for (const seed of ids) {
    if (component_of.has(seed)) continue;
    const component = components++;
    component_of.set(seed, component);
    const stack = [seed];
    while (stack.length > 0) {
      const current = stack.pop()!;
      for (const next of [...parents[current]!, ...children[current]!]) {
        if (!component_of.has(next)) {
          component_of.set(next, component);
          stack.push(next);
        }
      }
    }
  }
  const rootsByComponent = Map.groupBy(
    ids.filter((id) => parents[id]!.length === 0),
    (root) => component_of.get(root)!,
  );
  const roots_of = Array.from(
    { length: components },
    (_, component) => rootsByComponent.get(component) ?? [],
  );

  // material classes: a `portion` edge selects nothing, so both its ends are the same
  // material at the same moment and fuse. A `later` edge is a later state and a `slice`
  // edge takes a part, so neither fuses. A class is therefore a connected component of
  // portion edges: a material, its portion children, theirs, and so on.
  const class_of: Record<string, string[]> = {};
  const classes: string[][] = [];
  const isPortionChildOf = (child: string, parent: string) =>
    parents[child]!.length === 1 &&
    parents[child]![0]! === parent &&
    edge(parent, child).part === "portion" &&
    (cut_of[child]!.length === 0 || sequenced.has(child));
  for (const id of ids) {
    if (class_of[id] !== undefined) continue;
    const members = new Set([id]);
    const stack = [id];
    while (stack.length > 0) {
      const current = stack.pop()!;
      const parent = parents[current]!.length === 1 ? parents[current]![0]! : undefined;
      if (parent !== undefined && isPortionChildOf(current, parent) && !members.has(parent)) {
        members.add(parent);
        stack.push(parent);
      }
      for (const child of children[current]!) {
        if (isPortionChildOf(child, current) && !members.has(child)) {
          members.add(child);
          stack.push(child);
        }
      }
    }
    const ordered = ids.filter((member) => members.has(member)); // input order
    classes.push(ordered);
    for (const member of ordered) class_of[member] = ordered;
  }
  const sequenced_in = (members: string[]) => members.filter((member) => sequenced.has(member));

  return {
    ids,
    sequenced,
    parents,
    children,
    edge,
    cut_of,
    roots_of,
    class_of,
    classes,
    sequenced_in,
  };
}
