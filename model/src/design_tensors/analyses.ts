import { designAnalyses, designFactors, parseDesignTensorId } from "@platforma-sdk/model";
import type { DesignTensorId } from "@platforma-sdk/model";
import type { DerivedDesign, TensorRow } from "./index";

/** A column and its value, as the labels give them: `["Antigen", "PSMA"]`. */
export type Tag = [string, string];

/**
 * One analysis as the SDK groups it: a panel with the trajectories through its arms, or a tensor
 * no panel covers. The grouping and the columns that tell the members apart both come from the
 * SDK, so every block reads one design the same way.
 */
export type DesignAnalysis = {
  key: string;
  /** The line's own row: a member that is not the panel, where the analysis has one. */
  lead: TensorRow;
  /** Members, the panel first, each carrying its values of the factor columns. */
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

/** The design's analyses, each with the rows it holds. Members the viewer has no row for are skipped. */
export function designAnalysisRows(derived: DerivedDesign, rows: TensorRow[]): DesignAnalysis[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const recurrence = rows.find((row) => row.type === "recurrence");
  const rowOf = (id: DesignTensorId): TensorRow | undefined => {
    const key = parseDesignTensorId(id);
    return key.type === "recurrence" ? recurrence : byId.get(key.tensor);
  };
  // the design id is not read back: the ids are parsed here and never leave the viewer
  return designAnalyses("", derived.design).flatMap((analysis): DesignAnalysis[] => {
    const members = analysis.tensors
      .map(rowOf)
      .filter((row): row is TensorRow => row !== undefined);
    const lead = members.find((row) => row.type !== "panel") ?? members[0];
    if (lead === undefined) return [];
    const factors = designFactors(derived.design, analysis);
    const held = (tag: Tag) =>
      members.every((row) =>
        row.constant.some(([column, value]) => column === tag[0] && value === tag[1]),
      );
    return [
      {
        key: members.map((row) => row.id).join("\u0000"),
        lead,
        factors,
        shared: lead.constant.filter((tag) => !factors.includes(tag[0]) && held(tag)),
        rows: members.map((row) => ({
          ...row,
          factorValues: tags(row)
            .filter((tag) => factors.includes(tag[0]))
            .map((tag) => tag[1])
            .join(" · "),
        })),
      },
    ];
  });
}
