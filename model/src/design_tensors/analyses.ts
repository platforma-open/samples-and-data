import { designAnalyses, designFactors, designGroupName } from "@platforma-sdk/model";
import type { DesignTensorLocalKey } from "@platforma-sdk/model";
import type { DerivedDesign, TensorRow } from "./index";

/** A column and its value, as the labels give them: `["Antigen", "A"]`. */
export type Tag = [string, string];

/**
 * One analysis as the SDK groups it: a panel with the trajectories through its arms, or a tensor
 * no panel covers. The grouping and the columns that tell the members apart both come from the
 * SDK, so every block reads one design the same way.
 */
export type DesignAnalysis = {
  key: string;
  /** The line's own row: its first trajectory where it has one, else the first one listed. */
  lead: TensorRow;
  /** Members, each carrying its values of the factor columns. */
  rows: (TensorRow & { factorValues: string })[];
  /** Columns whose value changes from member to member. */
  factors: string[];
  /** Constants every member shares. */
  shared: Tag[];
};

/** One value per label column: what a tensor holds throughout, mixes, and ends on. */
function tags(row: TensorRow): Tag[] {
  const byColumn = new Map<string, Tag>();
  for (const tag of [...row.constant, ...row.varies, ...row.end]) byColumn.set(tag[0], tag);
  return [...byColumn.values()];
}

/**
 * A member's values of the factor columns. Where none tells it from its siblings, its last
 * sample's label does, so two members never read alike just because the table lacks the column.
 */
function factorValues(row: TensorRow, factors: string[], siblings: boolean): string {
  const values = tags(row)
    .filter((tag) => factors.includes(tag[0]))
    .map((tag) => tag[1])
    .join(" · ");
  if (values !== "" || !siblings) return values;
  return row.groups.at(-1)?.samples.join(", ") ?? "";
}

/** The one value every sample has in `column`, or "" where they differ or leave it blank. */
function valueOf(derived: DerivedDesign, samples: string[], column: string): string {
  const values = new Set(samples.map((sample) => derived.table.get(sample)?.[column] ?? ""));
  return values.size === 1 ? [...values][0]! : "";
}

/**
 * A panel arm no trajectory runs through, a one-sample control say, as a row beside the
 * trajectories. Its positions are named in the columns those trajectories run along, so it reads
 * "round 2" beside their "round 1 → round 2"; a position with no value there keeps its sample
 * names. The name only describes the arm's own samples: it does not place it on the trajectories.
 */
function armRow(derived: DerivedDesign, panel: TensorRow, slot: number, axis: string[]): TensorRow {
  const tensor = derived.json[panel.id];
  const arm = tensor?.type === "panel" ? tensor.arms[slot] : undefined;
  const ids = arm?.positions.flat() ?? [];
  // the panel row lists the arm's sample labels in the same order as its ids
  const labelOf = new Map(ids.map((id, at) => [id, panel.groups[slot]?.samples[at] ?? id]));
  const columns = Object.keys(derived.table.values().next().value ?? {});
  const groups = (arm?.positions ?? [])
    .filter((position) => position.length > 0)
    .map((position) => {
      const samples = position.map((id) => labelOf.get(id) ?? id);
      const values = axis.map((column) => valueOf(derived, position, column));
      const named =
        values.length > 0 && values.every((value) => value !== "")
          ? designGroupName({ ...tensor!.label, axes: [{ cols: axis, values: [values] }] }, 0)
          : undefined;
      return { name: named || samples.join(", "), samples };
    });
  return {
    ...panel,
    id: `${panel.id}/${arm?.material ?? slot}`,
    by: axis.join("+"),
    groups,
    constant: columns
      .map((column): Tag => [column, valueOf(derived, ids, column)])
      .filter(([, value]) => value !== ""),
    end: [],
    varies: [],
    members: ids,
  };
}

/** The design's analyses, each with the rows it holds. Members the viewer has no row for are skipped. */
export function designAnalysisRows(derived: DerivedDesign, rows: TensorRow[]): DesignAnalysis[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const recurrence = rows.find((row) => row.type === "recurrence");
  const rowOf = (key: DesignTensorLocalKey): TensorRow | undefined =>
    key.type === "recurrence" ? recurrence : byId.get(key.tensor);
  return designAnalyses(derived.design).flatMap((analysis): DesignAnalysis[] => {
    const members = analysis.tensors
      .map(rowOf)
      .filter((row): row is TensorRow => row !== undefined);
    const panel = members.find((row) => row.type === "panel");
    const walked = members.filter((row) => row.type !== "panel");
    // a panel with trajectories through it reads as those trajectories, one row per arm; an arm
    // none runs through gets a row of its own, since nothing else would list it
    const armNames = new Map<TensorRow, string>();
    let shown = members;
    if (panel !== undefined && walked.length > 0) {
      const tensor = derived.json[panel.id];
      const axis = derived.json[walked[0]!.id]?.label.axes[0]?.cols ?? [];
      const listed = new Set<TensorRow>();
      (tensor?.type === "panel" ? tensor.arms : []).forEach((arm, slot) => {
        const through = walked.filter((row) => row.armKeys.includes(`${panel.id}/${arm.material}`));
        for (const row of through) listed.add(row);
        if (through.length > 0 || arm.positions.flat().length === 0) return;
        const row = armRow(derived, panel, slot, axis);
        armNames.set(row, panel.groups[slot]?.name ?? "");
        listed.add(row);
      });
      for (const row of walked) listed.add(row);
      shown = [...listed];
    }
    const lead = walked[0] ?? shown[0];
    if (lead === undefined) return [];
    const factors = designFactors(derived.design, analysis);
    const held = (tag: Tag) =>
      shown.every((row) =>
        row.constant.some(([column, value]) => column === tag[0] && value === tag[1]),
      );
    return [
      {
        // a trajectory is listed under every panel it runs through, so two panels can show the
        // same rows; the panel tells their analyses apart
        key: [panel?.id ?? "", ...shown.map((row) => row.id)].join("\u0000"),
        lead,
        factors,
        shared: lead.constant.filter((tag) => !factors.includes(tag[0]) && held(tag)),
        rows: shown.map((row) => ({
          ...row,
          factorValues: armNames.get(row) ?? factorValues(row, factors, shown.length > 1),
        })),
      },
    ];
  });
}
