// Copied from tensor_derivation (src/labels.ts at 9492e67). Only import paths changed.
// STEP 3: label tensors. See LABELS.md.
// Reads only the tensors and metadata.tsv; never the graph.
import type { Panel, Position, Tensors } from "./tensors";

export type Table = Map<string, Record<string, string>>; // sampleId -> column -> value ('' if blank)
export interface Column {
  cols: string[];
  values: (string[] | null)[];
} // one tuple per group; null is a hole
export interface Label {
  axes: Column[];
  mixed: Column[];
  within: string[];
  constant: [string, string][];
  /** Trajectories only: what names the last position, and so the comparison. */
  end: [string, string][];
}
export interface Labelled {
  trajectories: { tensor: Position[]; label: Label }[];
  partitions: { tensor: Position[]; label: Label }[];
  panels: { panel: Panel; label: Label }[];
  recurrences: { tensor: Position[]; label: Label }[];
}

// every k-subset of xs, in order
function* subsets<T>(xs: T[], k: number, start = 0): Generator<T[]> {
  if (k === 0) {
    yield [];
    return;
  }
  for (let i = start; i <= xs.length - k; i++)
    for (const rest of subsets(xs, k - 1, i + 1)) yield [xs[i]!, ...rest];
}

export function label(groups: string[][], table: Table): Label {
  const columns = Object.keys(table.values().next().value ?? {});
  const live = groups.filter((g) => g.length > 0);
  const out: Label = { axes: [], mixed: [], within: [], constant: [], end: [] };
  const candidates: { col: string; values: (string | null)[] }[] = [];
  for (const col of columns) {
    const per = live.map((g) => new Set(g.map((s) => table.get(s)![col])));
    if (per.some((s) => s.size > 1)) {
      out.within.push(col);
      continue;
    }
    const one = per.map((s) => [...s][0]);
    if (new Set(one).size === 1) {
      if (one[0] !== "") out.constant.push([col, one[0]!]);
      continue;
    }
    candidates.push({
      col,
      values: groups.map((g) => (g.length > 0 ? table.get(g[0]!)![col]! : null)),
    });
  }

  const asColumn = (S: typeof candidates): Column => ({
    cols: S.map((c) => c.col),
    values: groups.map((g, i) => (g.length > 0 ? S.map((c) => c.values[i]!) : null)),
  });
  const tellsApart = (S: typeof candidates) =>
    new Set(
      asColumn(S)
        .values.filter((v) => v !== null)
        .map((v) => v.join("\t")),
    ).size === live.length;
  // columns that split the groups the same way are interchangeable, so one of each is searched and
  // every smallest set found is expanded back to all its interchangeable columns
  // ponytail: still tries every subset of the distinct splits, which a few positions keep small
  const search = (pool: typeof candidates) => {
    if (pool.length === 0 || !tellsApart(pool)) return;
    const alike = new Map<string, typeof candidates>();
    for (const c of pool) {
      const first = new Map<string | null, number>();
      const split = c.values
        .map((v) => {
          if (!first.has(v)) first.set(v, first.size);
          return first.get(v);
        })
        .join();
      alike.set(split, [...(alike.get(split) ?? []), c]);
    }
    const reps = [...alike.values()];
    const found: number[][] = [];
    for (let k = 1; k <= reps.length && found.length === 0; k++)
      for (const S of subsets(reps, k)) {
        if (!tellsApart(S.map((r) => r[0]!))) continue;
        let sets: number[][] = [[]];
        for (const r of S) sets = sets.flatMap((set) => r.map((c) => [...set, pool.indexOf(c)]));
        found.push(...sets.map((set) => set.sort((a, b) => a - b)));
      }
    // in the order a plain search over the pool meets them, since a tie goes to the first
    found.sort((a, b) => {
      const d = a.findIndex((x, i) => x !== b[i]);
      return d < 0 ? 0 : a[d]! - b[d]!;
    });
    for (const set of found) out.axes.push(asColumn(set.map((i) => pool[i]!)));
  };
  /**
   * A column most of the table leaves blank is an annotation of a few samples, not a factor of the
   * design, and it wins the search by being one column where a real factor takes two: a lineage
   * marker filled for a fifth of the table, covering exactly one line, named that line's positions
   * by itself where every sibling read round and population. Such a column names positions only
   * where nothing denser can.
   */
  const blank = (col: string) =>
    [...table.values()].filter((row) => (row[col] ?? "") === "").length;
  const dense = candidates.filter((c) => blank(c.col) * 2 <= table.size);
  search(dense);
  if (out.axes.length === 0 && dense.length < candidates.length) search(candidates);
  const used = new Set(out.axes.flatMap((a) => a.cols));
  out.mixed = candidates.filter((c) => !used.has(c.col)).map((c) => asColumn([c]));
  return out;
}

/**
 * Where a trajectory ends, in its own columns: the last position's value for every column the axis
 * and the constants do not already name. Sibling trajectories often share an axis and differ only
 * in a column that is pooled at their start, which `within` drops.
 */
export function endLabel(groups: string[][], table: Table, l: Label): [string, string][] {
  const live = groups.filter((g) => g.length > 0);
  const last = live[live.length - 1];
  if (last === undefined) return [];
  const named = new Set([...l.axes.flatMap((a) => a.cols), ...l.constant.map(([c]) => c)]);
  const out: [string, string][] = [];
  for (const col of Object.keys(table.values().next().value ?? {})) {
    if (named.has(col)) continue;
    const values = new Set(last.map((s) => table.get(s)![col]));
    const [value] = [...values];
    if (values.size === 1 && value !== "") out.push([col, value]);
  }
  return out;
}

/**
 * Every sample an arm holds, from the position it starts at to the ends of the lines running
 * through it.
 *
 * Labelling an arm by its first position alone names it by the step it begins at, which is how an
 * arm of a panning design came to be called "R1": the round column does tell the first positions
 * apart, but it goes on changing inside the arm, so the name says where the arm started rather than
 * what it is. A column that names an arm has to hold still along the whole of it, and `label` already
 * drops a column that varies inside a group, so showing it the whole arm is the entire fix.
 *
 * The trunk before the fork is left out on purpose: every arm shares it, so including it would make
 * the arms disagree on a column they actually agree on.
 */
function armSamples(panel: Panel, trajectories: Position[][]): string[][] {
  const key = (p: Position) => JSON.stringify([...p].sort());
  return Object.values(panel.arms).map((arm) => {
    const starts = new Set(arm.map(key));
    const out = new Set(arm.flat());
    for (const trajectory of trajectories) {
      const from = trajectory.findIndex((p) => starts.has(key(p)));
      if (from < 0) continue;
      for (const position of trajectory.slice(from)) for (const sample of position) out.add(sample);
    }
    return [...out];
  });
}

/**
 * A panel's label, preferring a column that holds still along each arm.
 *
 * Seeing the whole arm is a preference and not a rule, because a column can name the arms well at
 * the point they part and still change later: three arms run at 5, 250 and 1 nM, which is what
 * they are, and the concentration changes again only at one arm's final gate. Demanding
 * constancy there would leave those arms with no name at all. So the whole arm is tried first, and
 * where it names nothing the first positions are used as before.
 */
function panelLabel(panel: Panel, trajectories: Position[][], table: Table): Label {
  const whole = label(armSamples(panel, trajectories), table);
  if (whole.axes.length > 0) return whole;
  return label(
    Object.values(panel.arms).map((a) => a.flat()),
    table,
  );
}

export function labelTensors(t: Tensors, table: Table): Labelled {
  const lab = (tensor: Position[]) => ({ tensor, label: label(tensor, table) });
  // only a trajectory is ordered, so only a trajectory has an end
  const walked = (tensor: Position[]) => {
    const l = label(tensor, table);
    return { tensor, label: { ...l, end: endLabel(tensor, table, l) } };
  };
  return {
    trajectories: t.trajectories.map(walked),
    partitions: t.partitions.map(lab),
    panels: t.panels.map((panel) => ({ panel, label: panelLabel(panel, t.trajectories, table) })),
    recurrences: t.recurrences.map(lab),
  };
}
