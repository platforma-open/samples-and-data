import type { TensorRow } from "@platforma-open/milaboratories.samples-and-data.model";

/** A column and its value, as the labels give them: `["Antigen", "PSMA"]`. */
type Tag = [string, string];

/**
 * Comparisons of one panel arm with the same type, axis and group names, told apart by their other
 * columns. An arm is its own material, so two arms never collapse into one line; the pieces of one
 * arm (gates, bins) do.
 */
export type ComparisonSection = {
  key: string;
  /** The panel arms every row of this section runs through; empty outside a panel. */
  arms: string[];
  /** The row the collapsed line reads from: the first on the axis most of them share. */
  lead: TensorRow;
  rows: (TensorRow & { factorValues: string })[];
  /** Columns whose value changes from row to row: the factors the section is collapsed by. */
  factors: string[];
  /** Constants every row shares. */
  shared: Tag[];
};

export function comparisonSections(rows: TensorRow[]): ComparisonSection[] {
  // An arm is its own material, so the comparisons inside one arm list together, whatever axis each
  // of them was labelled by: a column filled for one gate only names that gate's trajectory and no
  // other, and the gates of an arm still belong on one line. An arm holding
  // a single comparison has nothing to collapse, so those fall back to shape and the arm is read as
  // the factor that tells them apart.
  const armOf = (row: TensorRow) => row.armKeys.join("\u0000");
  const perArm = new Map<string, number>();
  for (const row of rows)
    if (row.armKeys.length > 0) perArm.set(armOf(row), (perArm.get(armOf(row)) ?? 0) + 1);
  // Where a comparison runs from and to is its shape: two arms off one pool are the same
  // comparison told apart by the arm, even where one of them passed through a round the
  // other skipped. The positions each ran through show when the line is opened.
  const ends = (row: TensorRow) => [row.groups[0]?.name, row.groups.at(-1)?.name];
  const byShape = Map.groupBy(rows, (row) =>
    (perArm.get(armOf(row)) ?? 0) > 1
      ? ["arm", row.type, armOf(row)].join("\u0000")
      : [row.type, row.by, ...ends(row)].join("\u0000"),
  );
  // Same-shaped comparisons are told apart by their constants, by the columns that vary inside them
  // without naming their groups, and by what names their last position; a column every row agrees
  // on names nothing, so it is left out.
  // One tag per column: where a comparison ends beats the values it passed through.
  const tags = (row: TensorRow): Tag[] => {
    const byColumn = new Map<string, Tag>();
    for (const tag of [...row.constant, ...row.varies, ...row.end]) byColumn.set(tag[0], tag);
    return [...byColumn.values()];
  };
  const same = (left: Tag, right: Tag) => left[0] === right[0] && left[1] === right[1];
  return [...byShape].map(([key, members]) => {
    const first = members[0]!;
    const common = tags(first).filter((tag) =>
      members.every((row) => tags(row).some((other) => same(tag, other))),
    );
    const factors = [
      ...new Set(
        members.flatMap((row) =>
          tags(row)
            .filter((tag) => !common.some((other) => same(tag, other)))
            .map((tag) => tag[0]),
        ),
      ),
    ];
    const onAxis = (by: string) => members.filter((row) => row.by === by).length;
    const lead = members.reduce((left, right) =>
      onAxis(right.by) > onAxis(left.by) ? right : left,
    );
    return {
      key,
      lead,
      arms: members.every((row) => row.armKeys.join() === first.armKeys.join()) ? first.arms : [],
      factors,
      shared: first.constant.filter((tag) => common.some((other) => same(tag, other))),
      rows: members.map((row) => ({
        ...row,
        factorValues: tags(row)
          .filter((tag) => factors.includes(tag[0]))
          .map((tag) => tag[1])
          .join(" · "),
      })),
    };
  });
}
