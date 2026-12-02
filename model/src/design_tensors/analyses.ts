import {
  createGlobalPObjectId,
  designAnalyses,
  designFactors,
  parseDesignTensorId,
} from "@platforma-sdk/model";
import type { DesignTensorId } from "@platforma-sdk/model";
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
  /** The line's own row: the first one listed. */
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

/** The design's analyses, each with the rows it holds. Members the viewer has no row for are skipped. */
export function designAnalysisRows(derived: DerivedDesign, rows: TensorRow[]): DesignAnalysis[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const recurrence = rows.find((row) => row.type === "recurrence");
  const rowOf = (id: DesignTensorId): TensorRow | undefined => {
    const key = parseDesignTensorId(id);
    return key.type === "recurrence" ? recurrence : byId.get(key.tensor);
  };
  // a fixed address, not the published one: these ids are parsed here and never leave the viewer
  const design = createGlobalPObjectId("viewer", "design");
  return designAnalyses(design, derived.design).flatMap((analysis): DesignAnalysis[] => {
    const members = analysis.tensors
      .map(rowOf)
      .filter((row): row is TensorRow => row !== undefined);
    // the panel's own line would only repeat the arms, which the trajectories through them
    // already name; a panel no trajectory covers is still the analysis and stays
    const shown = members.length > 1 ? members.filter((row) => row.type !== "panel") : members;
    const lead = shown[0];
    if (lead === undefined) return [];
    const factors = designFactors(derived.design, analysis);
    const held = (tag: Tag) =>
      shown.every((row) =>
        row.constant.some(([column, value]) => column === tag[0] && value === tag[1]),
      );
    return [
      {
        key: shown.map((row) => row.id).join("\u0000"),
        lead,
        factors,
        shared: lead.constant.filter((tag) => !factors.includes(tag[0]) && held(tag)),
        rows: shown.map((row) => ({
          ...row,
          factorValues: factorValues(row, factors, shown.length > 1),
        })),
      },
    ];
  });
}
