// Derived from tensor_derivation (src/tensors.ts at 9492e67).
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
  /** Per trajectory, every member of the class its last position reads. */
  trajectoryEnds: string[][];
  /** Per partition, the material cut and its pieces, one per position. */
  partitions: { parent: string; split: string; pieces: string[] }[];
  /** Per recurrence position, every material of its part. */
  recurrenceParts: string[][];
}

/** STEP 2: the tensors of a design graph, with the materials each one comes from. */
export function inferTensors(graph: Graph): Tensors & { sources: TensorSources } {
  const {
    parents,
    children,
    edge,
    groups_of,
    roots_of,
    class_of,
    classes,
    sequenced,
    sequenced_in,
  } = graph;

  const partitions: { parent: string; split: string; pieces: string[] }[] = [];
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

      const groups = groups_of[current]!;
      // more than one slice child with the same split name: a partition
      for (const [split, pieces] of groups)
        if (pieces.length > 1) partitions.push({ parent: current, split, pieces });
      // more than one split name: a panel, one arm per split name
      // a `whole` child with no `step` is a separate portion of this material, so
      // its slice children are arms of this panel too. A `whole` child marked
      // `step: timecourse` is a later state, not a portion, and is not looked through.
      const arms = new Map(groups);
      const sources = new Set<string>(groups.size > 0 ? [current] : []);
      for (const portion of children[current]!) {
        if (parents[portion]!.length !== 1) continue;
        const portionEdge = edge(current, portion);
        if (portionEdge.part !== "whole" || portionEdge.step) continue;
        for (const [split, pieces] of groups_of[portion]!) {
          arms.set(`${portion}/${split}`, pieces);
          sources.add(portion);
        }
      }
      // arms that all come through one whole child are that child's own panel
      const onlyThroughOneChild = sources.size === 1 && !sources.has(current);
      if (arms.size > 1 && !onlyThroughOneChild) panels.push({ anchor: current, arms });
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
    const pieceEdge = edge(parent, material);
    return pieceEdge.part === "slice" && groups_of[parent]!.get(pieceEdge.split!)!.length > 1;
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

  function step_above(start: string): { above: string[]; piece: boolean } | null {
    let current = start;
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
      if (sequenced_in(class_of[parent]!).length > 0) {
        return { above: class_of[parent]!, piece: is_piece(start) };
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

  // a material with no reads of its own is read through its unmarked whole
  // children: portions of it at the same moment (lanes, captures, aliquots)
  function reads_of(material: string): string[] {
    const own = sequenced_in(class_of[material]!);
    if (own.length > 0) return own;
    return sequenced_in(
      children[material]!.filter(
        (child) =>
          parents[child]!.length === 1 &&
          edge(material, child).part === "whole" &&
          !edge(material, child).step,
      ),
    );
  }

  // ---- render: a position is the sequenced members of its class ---------
  return {
    trajectories: paths.map((path) => path.map(sequenced_in)),
    partitions: partitions.map((partition) => partition.pieces.map(reads_of)),
    panels: panels.map((panel) => ({
      anchor: panel.anchor,
      reads: reads_of(panel.anchor),
      arms: Object.fromEntries(
        Array.from(panel.arms, ([split, pieces]) => [split, pieces.map(reads_of)]),
      ),
    })),
    recurrences: recurrence.length > 0 ? [recurrence.map((part) => part.reads)] : [],
    sources: {
      trajectoryEnds: paths.map((path) => path.at(-1)!),
      partitions,
      recurrenceParts: recurrence.map((part) => part.members),
    },
  };
}
