import { describe, expect, test } from "vitest";
import type { DesignDraft, DesignMaterial, ExperimentDesign } from "../args";
import { emptyDraft } from "../args";
import type { DesignSource } from "./index";
import { applyDesign, deriveDesign, designObjects, designTensorRows } from "./index";

type Sample = { id: string; label: string };

const sourceOf = (samples: Sample[]): DesignSource => ({
  sampleIds: samples.map((sample) => sample.id) as DesignSource["sampleIds"],
  sampleLabels: Object.fromEntries(samples.map((sample) => [sample.id, sample.label])),
  metadata: [],
  datasets: [],
});
const draftOf = (materials: DesignMaterial[], orders: Partial<DesignDraft> = {}): DesignDraft => ({
  ...emptyDraft(),
  materials,
  ...orders,
});
const derived = (materials: DesignMaterial[], samples: Sample[], orders?: Partial<DesignDraft>) =>
  deriveDesign(draftOf(materials, orders), sourceOf(samples)).design;

const sample = (id: string, from?: DesignMaterial["from"]): DesignMaterial => ({
  id,
  sequenced: true,
  ...(from !== undefined && { from }),
});
const node = (id: string, from?: DesignMaterial["from"]): DesignMaterial => ({
  id,
  sequenced: false,
  ...(from !== undefined && { from }),
});
const named = (name: string, material: DesignMaterial): DesignMaterial => ({ ...material, name });
const samplesOf = (materials: DesignMaterial[], labels: Record<string, string> = {}) =>
  materials
    .filter((material) => material.sequenced)
    .map((material) => ({ id: material.id, label: labels[material.id] ?? material.id }));

describe("a cut", () => {
  test("is every slice child of one parent", () => {
    const materials = [
      node("P"),
      sample("A", { of: "P", part: "slice" }),
      sample("B", { of: "P", part: "slice" }),
      sample("C", { of: "P", part: "slice" }),
    ];
    const design = derived(materials, samplesOf(materials));
    expect(design.partitions).toEqual({ "partition:P": { positions: [["A"], ["B"], ["C"]] } });
    expect(design.panels).toEqual({});
  });

  test("orders its pieces as stored, then by label", () => {
    const materials = [
      node("P"),
      sample("b1", { of: "P", part: "slice" }),
      sample("b2", { of: "P", part: "slice" }),
      sample("b10", { of: "P", part: "slice" }),
    ];
    const design = derived(materials, samplesOf(materials), { pieceOrder: { P: ["b10", "b1"] } });
    expect(design.partitions["partition:P"]!.positions).toEqual([["b10"], ["b1"], ["b2"]]);
  });
});

describe("a panel", () => {
  const materials = [
    named("Library", node("LIB")),
    sample("A", { of: "LIB", part: "slice" }),
    sample("A2", { of: "A", part: "whole", step: "round" }),
    named("Second sort", node("ALQ", { of: "LIB", part: "whole" })),
    sample("B", { of: "ALQ", part: "slice" }),
    sample("C", { of: "ALQ", part: "slice" }),
    sample("B2", { of: "B", part: "whole", step: "round" }),
    node("ALQ2", { of: "LIB", part: "whole" }),
    sample("D", { of: "ALQ2", part: "slice" }),
    sample("D2", { of: "D", part: "whole", step: "round" }),
  ];

  test("has an arm for the parent's own cut and for each aliquot's cut", () => {
    const design = derived(materials, samplesOf(materials));
    expect(Object.keys(design.panels)).toEqual(["panel:LIB"]);
    const panel = design.panels["panel:LIB"]!;
    expect(panel.anchor.material).toBe("LIB");
    expect(panel.arms.map((arm) => [arm.cut, arm.positions])).toEqual([
      ["ALQ2", [["D"]]],
      ["LIB", [["A"]]],
      ["ALQ", [["B"], ["C"]]],
    ]);
    expect(design.labels.materials).toEqual({ LIB: "Library", ALQ: "Second sort" });
  });

  test("names an arm by its aliquot's name, else its id, where no column does", () => {
    const rows = designTensorRows(
      deriveDesign(draftOf(materials), sourceOf(samplesOf(materials))),
      {},
    );
    expect(
      rows.filter((row) => row.type === "trajectory").map((row) => [row.id, row.arms]),
    ).toEqual([
      ["trajectory:A2", ["Library"]],
      ["trajectory:B2", ["Second sort"]],
      ["trajectory:D2", ["ALQ2"]],
    ]);
  });
});

describe("a recurrence", () => {
  test("counts only parts that hold a sequenced sample", () => {
    const materials = [sample("S1"), node("U")];
    expect(derived(materials, samplesOf(materials)).recurrence).toBeNull();
  });

  test("lists every part that holds one", () => {
    const materials = [sample("S1"), sample("S2"), node("U")];
    expect(derived(materials, samplesOf(materials)).recurrence).toEqual({
      positions: [["S1"], ["S2"]],
    });
  });

  test("orders parts as stored, a part by its earliest listed member, then by label", () => {
    const materials = [sample("A"), sample("B", { of: "A", part: "whole", step: "round" })];
    const samples = [
      ...samplesOf(materials),
      ...["s1", "s2", "s3"].map((id) => ({ id, label: id })),
    ];
    expect(derived(materials, samples, { partOrder: ["s3", "B", "s1"] }).recurrence).toEqual({
      positions: [["s3"], ["A", "B"], ["s1"], ["s2"]],
    });
  });
});

describe("the samples of a draft", () => {
  test("are materials even where nothing is drawn", () => {
    expect(
      derived(
        [],
        [
          { id: "S1", label: "S1" },
          { id: "S2", label: "S2" },
        ],
      ).recurrence,
    ).toEqual({
      positions: [["S1"], ["S2"]],
    });
  });

  test("lose a parent that is gone, and keep the others", () => {
    const materials = [
      sample("B", { of: "GONE", part: "whole", step: "round" }),
      sample("M", { of: ["GONE", "B"], part: "whole", step: "round" }),
    ];
    const design = derived(materials, samplesOf(materials));
    expect(Object.keys(design.trajectories)).toEqual(["trajectory:M"]);
    expect(design.trajectories["trajectory:M"]!.positions).toEqual([["B"], ["M"]]);
  });
});

describe("the kind of a step", () => {
  const steps = (child: DesignMaterial["from"]) => {
    const materials = [sample("A"), sample("B", child)];
    return Object.values(derived(materials, samplesOf(materials)).trajectories).map(
      (trajectory) => trajectory.steps,
    );
  };

  test("is a round for a whole portion taken a round later", () => {
    expect(steps({ of: "A", part: "whole", step: "round" })).toEqual([["round"]]);
  });

  test("is a time course for a whole portion taken later in time", () => {
    expect(steps({ of: "A", part: "whole", step: "timecourse" })).toEqual([["timecourse"]]);
  });

  test("is a portion only for a whole portion with no step", () => {
    expect(steps({ of: "A", part: "whole" })).toEqual([["portion"]]);
  });

  test("is a selection for a slice, whatever its step", () => {
    expect(steps({ of: "A", part: "slice", step: "round" })).toEqual([["selection"]]);
  });
});

describe("tensor ids", () => {
  const materials = [
    node("LIB"),
    sample("IN", { of: "LIB", part: "whole" }),
    node("SORT", { of: "IN", part: "slice" }),
    sample("HI", { of: "SORT", part: "slice" }),
    sample("LO", { of: "SORT", part: "slice" }),
    sample("HI2", { of: "HI", part: "whole", step: "round" }),
    node("ALQ", { of: "IN", part: "whole" }),
    sample("CTRL", { of: "ALQ", part: "slice" }),
    sample("OTHER"),
  ];

  test("come from the materials, not from positions", () => {
    const design = derived(materials, samplesOf(materials));
    expect(Object.keys(design.partitions)).toEqual(["partition:SORT"]);
    expect(Object.keys(design.trajectories)).toEqual(["trajectory:CTRL", "trajectory:HI2"]);
    expect(Object.keys(design.panels)).toEqual(["panel:IN"]);
    expect(design.recurrence).not.toBeNull();
  });
});

describe("the published design", () => {
  const materials = [
    named("Library", node("LIB")),
    named("Library", node("POOL", { of: "LIB", part: "whole" })),
    node("ALIQ", { of: "LIB", part: "whole" }),
    sample("IN", { of: "LIB", part: "slice" }),
    sample("b10", { of: "IN", part: "slice" }),
    sample("b2", { of: "IN", part: "slice" }),
    sample("b1", { of: "IN", part: "slice" }),
    sample("arm-x", { of: "POOL", part: "slice" }),
    sample("arm-y", { of: "ALIQ", part: "slice" }),
    sample("x2", { of: "arm-x", part: "whole", step: "round" }),
    sample("solo"),
    sample("solo-2"),
  ];
  const labels = { b10: "bin 10", b2: "bin 2", b1: "bin 1", solo: "same", "solo-2": "same" };
  const samples = samplesOf(materials, labels);

  test("orders the pieces of a partition by label, numbers by value", () => {
    const design = derived(materials, samples);
    expect(Object.values(design.partitions).map((partition) => partition.positions)).toEqual([
      [["b1"], ["b2"], ["b10"]],
    ]);
  });

  test("is the same whatever order the materials are stored in", () => {
    const expected = JSON.stringify(derived(materials, samples));
    const rotations = materials.map((_, at) => [...materials.slice(at), ...materials.slice(0, at)]);
    for (const order of [...rotations, materials.toReversed()])
      expect(JSON.stringify(derived(order, samples.toReversed()))).toBe(expected);
  });
});

describe("the designs a block publishes", () => {
  const applied = applyDesign(
    draftOf([sample("S1"), sample("S2", { of: "S1", part: "whole", step: "round" })]),
    sourceOf([
      { id: "S1", label: "S1" },
      { id: "S2", label: "S2" },
    ]),
  );
  const design = (label: string, withApplied: "applied" | "draft only"): ExperimentDesign => ({
    id: `D-${label}` as ExperimentDesign["id"],
    label,
    draft: emptyDraft(),
    ...(withApplied === "applied" && { applied }),
  });

  test("are the applied ones, as Apply stored them", () => {
    expect(applied.samples).toEqual(["S1", "S2"]);
    expect(designObjects([design("", "applied"), design("Second", "draft only")])).toEqual([
      { id: "D-", label: "Design 1", samples: ["S1", "S2"], data: applied.data },
    ]);
  });

  test("carry the label they have now", () => {
    expect(designObjects([design("Renamed", "applied")]).map((object) => object.label)).toEqual([
      "Renamed",
    ]);
  });
});
