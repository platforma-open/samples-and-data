// Derived from tensor_derivation (src/tensors.ts at fe8084b), the reference implementation.
// STEP 2: infer tensors. See SPEC.md.
// pass A walks each component for partitions, recurrences and panels;
// pass B builds trajectories from a predecessor relation, no traversal.
import type { Graph } from "./derive";

export type Position = string[]; // the sequenced members of one class
export interface Panel {
  anchor: string;
  reads: Position;
  arms: Record<string, Position[]>;
}
export interface Tensors {
  trajectories: Position[][];
  partitions: Position[][];
  panels: Panel[];
  recurrences: Position[][]; // [] or [one recurrence], whose positions are the components
}
/** The materials each tensor comes from, in the same order as the tensors. */
export interface TensorSources {
  /** Per partition, the material cut and its pieces, one per position. */
  partitions: { parent: string; pieces: string[] }[];
  /** Per recurrence position, every material of its part. */
  recurrenceParts: string[][];
}

/** STEP 2: the tensors of a design graph, with the materials each one comes from. */
export function inferTensors(graph: Graph): Tensors & { sources: TensorSources } {
  const { parents, children, edge, cut_of, roots_of, class_of, classes, sequenced, sequenced_in } =
    graph;

  const partitions: { parent: string; pieces: string[] }[] = [];
  const parts: { reads: string[]; members: string[] }[] = [];
  const panels: { anchor: string; arms: Map<string, string[]> }[] = [];

  // ---- pass A: BFS per component ----------------------------------------
  for (const roots of roots_of) {
    const connected: string[] = [];
    const queue = [...roots];
    const visited = new Set(roots);
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (sequenced.has(current)) connected.push(current);

      for (const child of children[current]!) {
        if (!visited.has(child)) {
          visited.add(child);
          queue.push(child);
        }
      }

      const cut = cut_of[current]!;
      if (cut.length > 1) partitions.push({ parent: current, pieces: cut });
      // a `portion` child is all of current at the same moment, so its cut is an arm here
      // too, with current as the shared reference. A `later` child is no arm: what changed
      // over time is no treatment.
      const aliquotCuts = children[current]!.filter(
        (portion) =>
          parents[portion]!.length === 1 &&
          edge(current, portion).part === "portion" &&
          cut_of[portion]!.length > 0,
      );
      const arms = new Map(
        [...(cut.length > 0 ? [current] : []), ...aliquotCuts].map((source) => [
          source,
          cut_of[source]!,
        ]),
      );
      if (arms.size > 1) panels.push({ anchor: current, arms });
    }
    parts.push({ reads: connected, members: Array.from(visited) });
  }
  const sequencedParts = parts.filter((part) => part.reads.length > 0);
  const recurrence = sequencedParts.length > 1 ? sequencedParts : [];

  // ---- pass B: trajectories without traversal ---------------------------
  function is_piece(material: string): boolean {
    if (parents[material]!.length !== 1) {
      return false;
    }
    const parent = parents[material]![0]!;
    return edge(parent, material).part === "slice" && cut_of[parent]!.length > 1;
  }

  function ancestors(start: string): Set<string> {
    const seen = new Set([start]);
    const stack = [start];
    while (stack.length > 0) {
      for (const parent of parents[stack.pop()!]!)
        if (!seen.has(parent)) {
          seen.add(parent);
          stack.push(parent);
        }
    }
    return seen;
  }

  function merge_source(merged: string): string | null {
    const sets = parents[merged]!.map(ancestors);
    const common = Array.from(sets[0]!).filter((candidate) =>
      sets.every((set) => set.has(candidate)),
    );
    // nearest: a common ancestor that no other common ancestor descends from
    const nearest = common.filter(
      (candidate) =>
        !common.some((other) => other !== candidate && ancestors(other).has(candidate)),
    );
    if (nearest.length !== 1) {
      return null;
    }
    const source = nearest[0]!;
    const between = Array.from(ancestors(merged)).filter(
      (material) => material !== source && material !== merged && ancestors(material).has(source),
    );
    if (between.some((material) => edge(parents[material]![0]!, material).part === "remade")) {
      return null;
    }
    return source;
  }

  // whether any material from source down to merged (source excluded) was made by a `slice` edge
  function sliced_between(source: string, merged: string): boolean {
    return Array.from(ancestors(merged)).some(
      (material) =>
        material !== source &&
        ancestors(material).has(source) &&
        edge(parents[material]![0]!, material).part === "slice",
    );
  }

  // a step is a selection: without a `slice` edge on the way up, start has no position above
  function step_above(start: string): { above: string[]; piece: boolean } | null {
    let current = start;
    let exit: string | undefined;
    let sliced = false;
    while (true) {
      // every parent of a merge shares one `from`, so the first parent's edge is the merge's edge
      if (
        parents[current]!.length === 0 ||
        edge(parents[current]![0]!, current).part === "remade"
      ) {
        return null;
      }
      const parent = parents[current]!.length === 1 ? parents[current]![0]! : merge_source(current);
      if (parent === null) {
        return null;
      }
      sliced ||= sliced_between(parent, current);
      // a portion edge stays inside start's own class, so keep walking until we leave it
      if (class_of[parent]! !== class_of[start]!) {
        exit ??= current;
        if (sequenced_in(class_of[parent]!).length > 0) {
          return sliced ? { above: class_of[parent]!, piece: is_piece(exit) } : null;
        }
      }
      current = parent;
    }
  }

  const live = classes.filter((members) => sequenced_in(members).length > 0);
  const position_above = new Map<string[], string[] | null>();
  const piece = new Map<string[], boolean>();
  for (const members of live) {
    let found: { above: string[]; piece: boolean } | null = null;
    for (const member of members) {
      found = step_above(member);
      if (found !== null) break;
    }
    position_above.set(members, found?.above ?? null);
    piece.set(members, found?.piece ?? false);
  }

  const position_below = Map.groupBy(
    live.filter((members) => position_above.get(members) !== null),
    (members) => position_above.get(members)!,
  );

  // read maximal paths
  const paths: string[][][] = [];
  function walk(members: string[], path: string[][]): void {
    const below = position_below.get(members) ?? [];
    if (below.length === 0) {
      // a two-position path ending in one piece of a division is left to that piece's partition
      if (path.length > 2 || (path.length === 2 && !piece.get(path[1]!))) paths.push(path);
      return;
    }
    for (const next of below) walk(next, [...path, next]);
  }
  for (const members of live) if (position_above.get(members) === null) walk(members, [members]);

  // a material with no reads of its own is still read through its portions (lanes,
  // captures, aliquots), however deep the chain of them runs, which its class holds
  const reads_of = (material: string) => sequenced_in(class_of[material]!);

  // ---- render: a position is the sequenced members of its class ---------
  return {
    trajectories: paths.map((path) => path.map(sequenced_in)),
    partitions: partitions.map((partition) => partition.pieces.map(reads_of)),
    panels: panels.map((panel) => ({
      anchor: panel.anchor,
      reads: reads_of(panel.anchor),
      arms: Object.fromEntries(
        Array.from(panel.arms, ([material, pieces]) => [material, pieces.map(reads_of)]),
      ),
    })),
    recurrences: recurrence.length > 0 ? [recurrence.map((part) => part.reads)] : [],
    sources: {
      partitions,
      recurrenceParts: recurrence.map((part) => part.members),
    },
  };
}
