import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { DesignDraft, PlId } from "../args";
import { emptyDraft } from "../args";
import type { Material } from "./derive";
import { derive } from "./derive";
import type { DesignSource } from "./index";
import {
  applyDesign,
  datasetSampleIds,
  deriveDesign,
  designScope,
  designTensorRows,
  oneAxis,
} from "./index";
import type { Label, Labelled, Table } from "./labels";
import { endLabel, label, labelTensors } from "./labels";
import { renderLabels, renderText } from "./render";
import { inferTensors } from "./tensors";

type Study = {
  slug: string;
  materials: Record<string, Material>;
  columns: string[];
  table: Record<string, Record<string, string>>;
  expected: string;
  expectedLabels: string;
};
const studies: Study[] = JSON.parse(
  readFileSync(join(import.meta.dirname, "synthetic-studies.json"), "utf8"),
);

/** A study as Samples & Data holds it: a draft and the metadata columns. */
function asBlock(study: Study): { draft: DesignDraft; source: DesignSource } {
  const sampleIds = Object.keys(study.table) as DesignSource["sampleIds"];
  return {
    draft: {
      ...emptyDraft(),
      materials: Object.entries(study.materials).map(([id, material]) => ({
        id,
        sequenced: id in study.table,
        ...(material.from !== undefined && { from: material.from }),
      })) as DesignDraft["materials"],
    },
    source: {
      sampleIds,
      sampleLabels: Object.fromEntries(sampleIds.map((id) => [id, id])),
      metadata: study.columns.map((column) => ({
        id: column,
        label: column,
        global: false,
        valueType: "String" as const,
        data: Object.fromEntries(sampleIds.map((id) => [id, study.table[id]![column]!])),
      })),
      datasets: [],
    },
  };
}

function unordered(labelled: Labelled): string[] {
  const groups = (members: unknown[], label: Label) =>
    members.map((group, slot) =>
      JSON.stringify({
        group,
        axes: label.axes.map((axis) => [axis.cols, axis.values[slot]]),
        mixed: label.mixed.map((axis) => [axis.cols, axis.values[slot]]),
      }),
    );
  const sorted = (positions: string[][]) => positions.map((position) => position.toSorted());
  const entry = (kind: string, rows: string[], label: Label) =>
    [kind, JSON.stringify([label.within, label.constant, label.end]), ...rows].join("\n");
  return [
    ...labelled.trajectories.map((trajectory) =>
      entry("trajectory", groups(sorted(trajectory.tensor), trajectory.label), trajectory.label),
    ),
    ...labelled.partitions.map((partition) =>
      entry(
        "partition",
        groups(sorted(partition.tensor), partition.label).toSorted(),
        partition.label,
      ),
    ),
    ...labelled.panels.map(({ panel, label }) =>
      entry(
        `panel ${panel.anchor} ${panel.reads.toSorted().join(",")}`,
        groups(
          Object.entries(panel.arms).map(([arm, positions]) => [arm, sorted(positions)]),
          label,
        ).toSorted(),
        label,
      ),
    ),
    ...labelled.recurrences.map((recurrence) =>
      entry(
        "recurrence",
        groups(sorted(recurrence.tensor), recurrence.label).toSorted(),
        recurrence.label,
      ),
    ),
  ].toSorted();
}

describe.each(studies)("$slug", (study) => {
  const table = new Map(Object.entries(study.table));
  const tensors = inferTensors(derive(study.materials, new Set(table.keys())));

  test("derives the expected tensors", () => {
    expect(renderText(tensors).trimEnd()).toBe(study.expected.trimEnd());
  });

  test("labels them as expected", () => {
    expect(renderLabels(labelTensors(tensors, table)).trimEnd()).toBe(
      study.expectedLabels.trimEnd(),
    );
  });

  test("the block derives the same from its design and metadata", () => {
    const { draft, source } = asBlock(study);
    const derived = deriveDesign(draft, source);
    expect(unordered(derived.labelled)).toEqual(unordered(labelTensors(tensors, table)));

    for (const tensor of Object.values(derived.json)) {
      const groups = tensor.type === "panel" ? tensor.arms.length : tensor.positions.length;
      for (const axis of tensor.label.axes) expect(axis.values).toHaveLength(groups);
    }
    // ids come from the materials now, so find the panels by type and keep derivation order
    const panelIds = Object.entries(derived.json)
      .filter(([, tensor]) => tensor.type === "panel")
      .map(([id]) => id);
    for (const [at, panel] of derived.labelled.panels.entries()) {
      const json = derived.json[panelIds[at]!]!;
      if (json.type !== "panel") throw new Error("not a panel");
      const armMaterials = Object.keys(panel.panel.arms);
      for (const [slot, arm] of json.arms.entries())
        for (const axis of json.label.axes) {
          // the published label keeps one of the axes STEP 3 found, so match it by its columns
          const raw = panel.label.axes.find(
            (column) => column.cols.join("\u0000") === axis.cols.join("\u0000"),
          );
          expect(axis.values[slot]).toEqual(raw!.values[armMaterials.indexOf(arm.material)]);
        }
    }

    // the viewer lists every tensor, one named group per position or arm
    const rows = designTensorRows(derived, source.sampleLabels);
    expect(rows.map((row) => row.id)).toEqual(Object.keys(derived.json));
    for (const row of rows) {
      const tensor = derived.json[row.id]!;
      expect(row.groups).toHaveLength(
        tensor.type === "panel" ? tensor.arms.length : tensor.positions.length,
      );
      for (const group of row.groups) expect(group.name).not.toBe("");
    }

    // the published object holds every tensor, filed by type, and a label under the same id
    const applied = applyDesign(draft, source);
    const data = applied.data;
    const filed = [
      ...Object.keys(data.trajectories),
      ...Object.keys(data.partitions),
      ...Object.keys(data.panels),
      ...(data.recurrence ? ["recurrence"] : []),
    ];
    expect(filed.sort()).toEqual(
      Object.keys(derived.json)
        .map((id) => (derived.json[id]!.type === "recurrence" ? "recurrence" : id))
        .sort(),
    );
    for (const id of Object.keys(data.trajectories))
      expect(data.labels.trajectories[id]).toBeDefined();
    for (const id of Object.keys(data.panels)) expect(data.labels.panels[id]).toBeDefined();
    // a panel's anchor is the material id, not its name: names live in `labels`
    for (const panel of Object.values(data.panels))
      expect(data.labels.materials[panel.anchor.material] ?? panel.anchor.material).toBeTruthy();
    // every sample the design names is listed once, sorted
    expect(applied.samples).toEqual(Array.from(new Set(applied.samples)).sort());
  });
});

describe("the published axis", () => {
  const axis = (cols: string[], values: string[][]) => ({ cols, values });

  test("keeps the set of columns with the fewest blanks", () => {
    const picked = oneAxis({
      axes: [
        axis(
          ["population", "condition"],
          [
            ["presort", ""],
            ["sort", "R1"],
          ],
        ),
        axis(["ladder"], [["0-display"], ["1-R1"]]),
      ],
      mixed: [],
      within: [],
      constant: [],
      end: [],
    });
    expect(picked.axes.map((a) => a.cols)).toEqual([["ladder"]]);
    expect(picked.mixed.map((a) => a.cols)).toEqual([["population", "condition"]]);
  });

  test("keeps the earlier set on a tie, and a lone axis untouched", () => {
    const tie = [axis(["a"], [[""], ["x"]]), axis(["b"], [[""], ["y"]])];
    const label = { axes: tie, mixed: [], within: [], constant: [], end: [] };
    expect(oneAxis(label).axes.map((a) => a.cols)).toEqual([["a"]]);
    expect(oneAxis({ ...label, axes: [tie[1]!] }).axes).toEqual([tie[1]]);
  });
});

describe("an axis the table mostly leaves blank", () => {
  // a ladder column: four samples of the table carry a value, exactly one gate's lineage
  const table: Table = new Map([
    ["presort", { population: "presort", round: "", ladder: "" }],
    ["display", { population: "display-positive", round: "", ladder: "0-display" }],
    ["r1", { population: "antigen-sort", round: "R1", ladder: "1-R1" }],
    ["r2", { population: "antigen-sort", round: "R2", ladder: "2-R2" }],
    ["r3", { population: "antigen-sort", round: "R3", ladder: "3-R3" }],
    ["r1-low", { population: "antigen-sort", round: "R1", ladder: "" }],
    ["r2-low", { population: "antigen-sort", round: "R2", ladder: "" }],
    ["r3-low", { population: "antigen-sort", round: "R3", ladder: "" }],
    ["r1-med", { population: "antigen-sort", round: "R1", ladder: "" }],
    ["r2-med", { population: "antigen-sort", round: "R2", ladder: "" }],
    ["r3-med", { population: "antigen-sort", round: "R3", ladder: "" }],
  ]);
  const groups = [["presort"], ["display"], ["r1"], ["r2"], ["r3"]];

  test("loses to the columns the whole design shares", () => {
    // the ladder alone names every position, which is why it used to win on being one column
    expect(label(groups, table).axes.map((axis) => axis.cols)).toEqual([["population", "round"]]);
  });

  test("still names positions where nothing denser can", () => {
    const only: Table = new Map(
      [...table].slice(0, 5).map(([id, row]) => [id, { ladder: row.ladder! }]),
    );
    expect(label(groups, only).axes.map((axis) => axis.cols)).toEqual([["ladder"]]);
  });
});

describe("a wide table", () => {
  const wide = (values: (i: number) => string[]): Table =>
    new Map(
      ["a", "b", "c"].map((id, at) => [
        id,
        Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`col${i}`, values(i)[at]!])),
      ]),
    );
  const groups = [["a"], ["b"], ["c"]];

  test("gives up at once when no set of columns tells the positions apart", () => {
    // 25 columns reading A, B, A used to mean trying every one of their 33 million subsets
    expect(
      label(
        groups,
        wide(() => ["A", "B", "A"]),
      ).axes,
    ).toEqual([]);
  });

  test("still offers each of the columns that split the positions alike", () => {
    const axes = label(
      groups,
      wide((i) => (i < 2 ? ["x", "y", "z"] : ["A", "B", "A"])),
    ).axes;
    expect(axes.map((axis) => axis.cols)).toEqual([["col0"], ["col1"]]);
  });
});

describe("a trajectory named by where it ends", () => {
  // three replicates pooled into one input, then panned on their own
  const table: Table = new Map([
    ["in1", { replicate: "1", round: "0", antigen: "" }],
    ["in2", { replicate: "2", round: "0", antigen: "" }],
    ["mid", { replicate: "1", round: "1", antigen: "RBD" }],
    ["out", { replicate: "1", round: "4", antigen: "RBD" }],
  ]);
  const groups = [["in1", "in2"], ["mid"], ["out"]];
  const labelled = label(groups, table);

  test("reads the column the pooled start hides", () => {
    expect(labelled.within).toContain("replicate");
    expect(endLabel(groups, table, labelled)).toEqual([
      ["replicate", "1"],
      ["antigen", "RBD"],
    ]);
  });

  test("leaves out what the axis and the constants already name", () => {
    expect(labelled.axes.map((axis) => axis.cols)).toEqual([["round"]]);
    expect(endLabel(groups, table, labelled).map(([column]) => column)).not.toContain("round");
  });

  test("only trajectories get one", () => {
    const study = studies.find(
      (candidate) => candidate.slug === "synthetic-03-bins-by-concentration",
    )!;
    const { draft, source } = asBlock(study);
    const derived = deriveDesign(draft, source);
    for (const tensor of Object.values(derived.json))
      if (tensor.type !== "trajectory") expect(tensor.label.end).toEqual([]);
  });
});

describe("a design limited to one dataset", () => {
  const { draft, source } = asBlock(
    studies.find((study) => study.slug === "synthetic-01-panning-chain")!,
  );
  const dataset = (id: string, samples: string[]) =>
    ({
      id,
      label: id,
      content: { type: "Xsv", data: Object.fromEntries(samples.map((sample) => [sample, null])) },
    }) as unknown as DesignSource["datasets"][number];
  const grouped = {
    id: "grouped",
    label: "grouped",
    content: { type: "MultiSampleXsv", data: { g: null }, sampleGroups: { g: { R2: "r2" } } },
  } as unknown as DesignSource["datasets"][number];
  const withData = {
    ...source,
    datasets: [dataset("all", ["R1", "R2", "R3"]), dataset("ends", ["R1", "R3"]), grouped],
  };
  const tensorsOf = (datasetId?: string) =>
    Object.values(
      deriveDesign(
        { ...draft, ...(datasetId !== undefined && { datasetId: datasetId as PlId }) },
        withData,
      ).json,
    ).map((tensor) => ({
      type: tensor.type,
      positions: tensor.type === "panel" ? [] : tensor.positions,
    }));
  // which dataset the design ran against, the thing the tensors used to carry
  const scopeOf = (datasetId?: string) =>
    designScope(
      { ...(datasetId !== undefined && { datasetId: datasetId as PlId }) },
      withData,
    ).datasets.map((dataset) => dataset.id);

  test("drops samples outside its dataset, and the links through them", () => {
    expect(tensorsOf("ends")).toEqual([{ type: "recurrence", positions: [["R1"], ["R3"]] }]);
    expect(scopeOf("ends")).toEqual(["ends"]);
  });

  test("falls back to the first dataset when it picks none, or a deleted one", () => {
    const first = [{ type: "trajectory", positions: [["R1"], ["R2"], ["R3"]] }];
    expect(tensorsOf()).toEqual(first);
    expect(tensorsOf("gone")).toEqual(first);
    expect(scopeOf()).toEqual(["all"]);
    expect(scopeOf("gone")).toEqual(["all"]);
  });

  test("reads a grouped dataset's samples from its sample groups", () => {
    expect(datasetSampleIds(grouped)).toEqual(["R2"]);
  });
});

describe("naming a panel's arms", () => {
  // Two arms off one library. `round` tells their first positions apart but goes on changing
  // inside each arm; `path` holds still along each. Named by their first positions the arms
  // come out as R1 and R2, which are rounds rather than what the arms are.
  const tensors = {
    trajectories: [
      [["LIB"], ["T_R1"], ["T_R2"]],
      [["LIB"], ["C_R2"]],
    ],
    partitions: [],
    panels: [{ anchor: "LIB", reads: ["LIB"], arms: { "arm-t": [["T_R1"]], "arm-c": [["C_R2"]] } }],
    recurrences: [],
  };
  const table = new Map(
    Object.entries({
      LIB: { round: "Library", path: "Target" },
      T_R1: { round: "R1", path: "Target" },
      T_R2: { round: "R2", path: "Target" },
      C_R2: { round: "R2", path: "Control" },
    }),
  );

  test("prefers a column that holds still along the arm", () => {
    const [panel] = labelTensors(tensors, table).panels;
    expect(panel!.label.axes.map((a) => a.cols)).toEqual([["path"]]);
    expect(panel!.label.axes[0]!.values).toEqual([["Target"], ["Control"]]);
    // the round changes inside the target arm, so it names nothing here
    expect(panel!.label.within).toContain("round");
  });

  test("falls back to the first positions when no column holds still", () => {
    // drop `path`, leaving only the column that varies inside the arm
    const rounds = new Map([...table].map(([id, row]) => [id, { round: row.round }]));
    const [panel] = labelTensors(tensors, rounds).panels;
    expect(panel!.label.axes.map((a) => a.cols)).toEqual([["round"]]);
    expect(panel!.label.axes[0]!.values).toEqual([["R1"], ["R2"]]);
  });
});

describe("a piece read only through a portion that was itself cut", () => {
  // `pieceA` carries no reads. They are two portion edges below it, past `A`, which has a
  // cut of its own. A class crosses every portion edge, so the reads are found; reading
  // one level down from the piece would stop at `A` and leave the position empty.
  const materials: Record<string, Material> = {
    P0: {},
    pieceA: { from: { of: "P0", part: "slice" } },
    pieceB: { from: { of: "P0", part: "slice" } },
    A: { from: { of: "pieceA", part: "portion" } },
    A_gate: { from: { of: "A", part: "slice" } },
    A_lane: { from: { of: "A", part: "portion" } },
    B_lane: { from: { of: "pieceB", part: "portion" } },
  };

  test("is read through the whole chain of portions, so no position is empty", () => {
    const tensors = inferTensors(derive(materials, new Set(["A_gate", "A_lane", "B_lane"])));
    expect(tensors.partitions).toEqual([[["A_lane"], ["B_lane"]]]);
  });
});
