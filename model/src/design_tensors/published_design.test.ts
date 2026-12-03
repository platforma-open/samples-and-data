import { describe, expect, test } from "vitest";
import type { DesignDraft, DesignMaterial, ExperimentDesign } from "../args";
import { emptyDraft } from "../args";
import type { DesignSource } from "./index";
import { applyDesign, deriveDesign, designObjects } from "./index";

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
    // the partition says which material it split, so a reader can place it in the design
    expect(design.partitions).toEqual({
      "partition:P": { material: "P", positions: [["A"], ["B"], ["C"]] },
    });
    expect(design.panels).toEqual({});
  });

  test("orders its pieces as stored, then by label", () => {
    const materials = [
      node("P"),
      sample("b1", { of: "P", part: "slice" }),
      sample("b2", { of: "P", part: "slice" }),
      sample("b10", { of: "P", part: "slice" }),
    ];
    const { design, order } = deriveDesign(
      draftOf(materials, { pieceOrder: { P: ["b10", "b1"] } }),
      sourceOf(samplesOf(materials)),
    );
    expect(design.partitions["partition:P"]!.positions).toEqual([["b10"], ["b1"], ["b2"]]);
    expect(order.pieces).toEqual({ P: ["b10", "b1", "b2"] });
    expect(order.cutMaterial).toEqual({ "partition:P": "P" });
  });
});

describe("a panel", () => {
  const materials = [
    named("Library", node("LIB")),
    sample("A", { of: "LIB", part: "slice" }),
    sample("A2", { of: "A", part: "later" }),
    named("Second sort", node("ALQ", { of: "LIB", part: "portion" })),
    sample("B", { of: "ALQ", part: "slice" }),
    sample("C", { of: "ALQ", part: "slice" }),
    sample("B2", { of: "B", part: "later" }),
    node("ALQ2", { of: "LIB", part: "portion" }),
    sample("D", { of: "ALQ2", part: "slice" }),
    sample("D2", { of: "D", part: "later" }),
  ];

  test("has an arm for the parent's own cut and for each aliquot's cut", () => {
    const design = derived(materials, samplesOf(materials));
    expect(Object.keys(design.panels)).toEqual(["panel:LIB"]);
    const panel = design.panels["panel:LIB"]!;
    expect(panel.anchor.material).toBe("LIB");
    expect(panel.arms.map((arm) => [arm.material, arm.positions])).toEqual([
      ["LIB", [["A"]]],
      ["ALQ", [["B"], ["C"]]],
      ["ALQ2", [["D"]]],
    ]);
    expect(design.labels.materials).toEqual({ LIB: "Library", ALQ: "Second sort" });
  });

  test("has no arm for a later child's cut: what changed over time is no treatment", () => {
    const later = [
      node("LIB"),
      sample("A", { of: "LIB", part: "slice" }),
      node("L", { of: "LIB", part: "later" }),
      sample("B", { of: "L", part: "slice" }),
    ];
    expect(derived(later, samplesOf(later)).panels).toEqual({});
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
    const materials = [sample("A"), sample("B", { of: "A", part: "later" })];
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
      sample("B", { of: "GONE", part: "slice" }),
      node("M~B", { of: "B", part: "slice" }),
      sample("M", { of: ["GONE", "M~B"], part: "portion" }),
    ];
    const design = derived(materials, samplesOf(materials));
    expect(Object.keys(design.trajectories)).toEqual(["trajectory:M"]);
    expect(design.trajectories["trajectory:M"]!.positions).toEqual([["B"], ["M"]]);
  });
});

describe("what an edge does to a trajectory", () => {
  const paths = (child: DesignMaterial["from"]) => {
    const materials = [sample("A"), sample("B", child)];
    return Object.values(derived(materials, samplesOf(materials)).trajectories).map(
      (trajectory) => trajectory.positions,
    );
  };

  test("a later edge is no step: time alone selects nothing", () => {
    expect(paths({ of: "A", part: "later" })).toEqual([]);
  });

  test("a portion edge fuses its two ends, so there is no step at all", () => {
    expect(paths({ of: "A", part: "portion" })).toEqual([]);
  });

  test("a slice edge is a step", () => {
    expect(paths({ of: "A", part: "slice" })).toEqual([[["A"], ["B"]]]);
  });

  test("a piece taken on through a portion stays a piece, not a step", () => {
    const materials = [
      sample("m"),
      node("n", { of: "m", part: "slice" }),
      sample("m1", { of: "n", part: "portion" }),
      sample("m2", { of: "m", part: "slice" }),
    ];
    const design = derived(materials, samplesOf(materials));
    expect(design.trajectories).toEqual({});
    expect(design.partitions["partition:m"]!.positions).toEqual([["m1"], ["m2"]]);
  });

  test("aliquots pooled back together are no step", () => {
    const materials = [
      sample("S"),
      node("X", { of: "S", part: "portion" }),
      node("Y", { of: "S", part: "portion" }),
      sample("M", { of: ["X", "Y"], part: "portion" }),
    ];
    expect(derived(materials, samplesOf(materials)).trajectories).toEqual({});
  });

  test("a merge does not depend on the order of its parents", () => {
    const merged = (of: string[]) => {
      const materials = [
        sample("S"),
        node("X", { of: "S", part: "slice" }),
        node("Y", { of: "S", part: "later" }),
        sample("M", { of, part: "portion" }),
      ];
      return derived(materials, samplesOf(materials)).trajectories;
    };
    expect(merged(["X", "Y"])).toEqual({
      "trajectory:M": { positions: [["S"], ["M"]], pieceOf: [null, null] },
    });
    expect(merged(["Y", "X"])).toEqual(merged(["X", "Y"]));
  });
});

describe("a cycle", () => {
  test("is not a design", () => {
    const materials = [
      node("A", { of: "B", part: "portion" }),
      node("B", { of: "A", part: "portion" }),
      sample("C", { of: "A", part: "slice" }),
    ];
    expect(() => derived(materials, samplesOf(materials))).toThrow(/cycle/);
  });
});

describe("an aliquot with its own cut", () => {
  const materials = [
    node("P"),
    sample("IN1", { of: "P", part: "portion" }),
    sample("IN2", { of: "P", part: "portion" }),
    sample("A1", { of: "P", part: "slice" }),
    sample("A2", { of: "A1", part: "slice" }),
    node("ALQ", { of: "P", part: "portion" }),
    sample("B1", { of: "ALQ", part: "slice" }),
    sample("B2", { of: "B1", part: "slice" }),
  ];

  test("stays apart from the sequenced copies of its parent", () => {
    const design = derived(materials, samplesOf(materials));
    // P fuses with IN1 and IN2, so both cuts start from the pool they were taken from.
    // ALQ carries a cut of its own, so it stays a material rather than joining them.
    expect(Object.values(design.trajectories).map((trajectory) => trajectory.positions)).toEqual([
      [["IN1", "IN2"], ["A1"], ["A2"]],
      [["IN1", "IN2"], ["B1"], ["B2"]],
    ]);
    expect(design.panels["panel:P"]!.anchor.reads).toEqual(["IN1", "IN2"]);
    expect(design.panels["panel:P"]!.arms.map((arm) => [arm.material, arm.positions])).toEqual([
      ["P", [["A1"]]],
      ["ALQ", [["B1"]]],
    ]);
  });
});

describe("the published design of two drawings that differ only in generated ids", () => {
  const drawing = (ids: Record<string, string>) => {
    const id = (name: string) => ids[name] ?? name;
    return [
      node(id("lib")),
      sample("IN", { of: id("lib"), part: "portion" }),
      node(id("u-in"), { of: id("lib"), part: "portion" }),
      node(id("sort"), { of: "IN", part: "slice" }),
      sample("HI", { of: id("sort"), part: "slice" }),
      sample("LO", { of: id("sort"), part: "slice" }),
      node(id("mid"), { of: id("sort"), part: "slice" }),
      sample("MID2", { of: id("mid"), part: "slice" }),
      node(id("alq1"), { of: "IN", part: "portion" }),
      sample("CTRL", { of: id("alq1"), part: "slice" }),
      node(id("alq2"), { of: "IN", part: "portion" }),
      sample("OTHER", { of: id("alq2"), part: "slice" }),
      node(id("bins"), { of: "OTHER", part: "slice" }),
      sample("b1", { of: id("bins"), part: "slice" }),
      sample("b2", { of: id("bins"), part: "slice" }),
      node(id("bins2"), { of: "CTRL", part: "slice" }),
      sample("c1", { of: id("bins2"), part: "slice" }),
      sample("c2", { of: id("bins2"), part: "slice" }),
      sample("END", { of: "IN", part: "later" }),
      node(id("end-copy"), { of: "IN", part: "later" }),
      node(id("lone")),
      sample("SOLO", { of: id("lone"), part: "portion" }),
      sample("R"),
      node(id("v"), { of: "R", part: "slice" }),
      sample("W", { of: id("v"), part: "portion" }),
      node(id("w-copy"), { of: id("v"), part: "portion" }),
    ];
  };
  const names = [
    "lib",
    "u-in",
    "sort",
    "mid",
    "alq1",
    "alq2",
    "bins",
    "bins2",
    "end-copy",
    "lone",
    "v",
    "w-copy",
  ];
  const ascending = Object.fromEntries(names.map((name, at) => [name, `n${at + 1}`]));
  const descending = Object.fromEntries(names.map((name, at) => [name, `n${names.length - at}`]));
  const publish = (ids: Record<string, string>) => {
    const materials = drawing(ids);
    const json = JSON.stringify(derived(materials, samplesOf(materials)));
    return Object.entries(ids).reduce(
      (text, [name, id]) =>
        text.replaceAll(`"${id}"`, `"${name}"`).replaceAll(`:${id}"`, `:${name}"`),
      json,
    );
  };

  test("publish the same JSON apart from those ids", () => {
    expect(publish(descending)).toBe(publish(ascending));
  });

  test("name a trajectory by the samples it ends in", () => {
    const materials = drawing(ascending);
    expect(Object.keys(derived(materials, samplesOf(materials)).trajectories)).toEqual([
      "trajectory:MID2",
      "trajectory:W",
      "trajectory:b1",
      "trajectory:b2",
      "trajectory:c1",
      "trajectory:c2",
    ]);
  });
});

describe("tensor ids", () => {
  const materials = [
    node("LIB"),
    sample("IN", { of: "LIB", part: "portion" }),
    node("SORT", { of: "IN", part: "slice" }),
    sample("HI", { of: "SORT", part: "slice" }),
    sample("LO", { of: "SORT", part: "slice" }),
    sample("HI2", { of: "HI", part: "slice" }),
    node("ALQ", { of: "IN", part: "portion" }),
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
    named("Library", node("POOL", { of: "LIB", part: "portion" })),
    node("ALIQ", { of: "LIB", part: "portion" }),
    sample("IN", { of: "LIB", part: "slice" }),
    sample("b10", { of: "IN", part: "slice" }),
    sample("b2", { of: "IN", part: "slice" }),
    sample("b1", { of: "IN", part: "slice" }),
    sample("arm-x", { of: "POOL", part: "slice" }),
    sample("arm-y", { of: "ALIQ", part: "slice" }),
    sample("x2", { of: "arm-x", part: "later" }),
    node("X", { of: "x2", part: "slice" }),
    node("Y", { of: "x2", part: "later" }),
    sample("M", { of: ["X", "Y"], part: "portion" }),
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

  test("is the same whatever order the materials and a merge's parents are stored in", () => {
    const expected = JSON.stringify(derived(materials, samples));
    const reversedOf = materials.map((material) =>
      material.from !== undefined && Array.isArray(material.from.of)
        ? { ...material, from: { ...material.from, of: material.from.of.toReversed() } }
        : material,
    );
    const rotations = [materials, reversedOf].flatMap((stored) =>
      stored.map((_, at) => [...stored.slice(at), ...stored.slice(0, at)]),
    );
    for (const order of [...rotations, materials.toReversed()])
      expect(JSON.stringify(derived(order, samples.toReversed()))).toBe(expected);
  });
});

describe("the designs a block publishes", () => {
  const applied = applyDesign(
    draftOf([sample("S1"), sample("S2", { of: "S1", part: "slice" })]),
    sourceOf([
      { id: "S1", label: "Round 1" },
      { id: "S2", label: "Round 2" },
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
    expect(applied.labels).toEqual({ S1: "Round 1", S2: "Round 2" });
    expect(designObjects([design("", "applied"), design("Second", "draft only")])).toEqual([
      { id: "D-", label: "Design 1", data: applied.data },
    ]);
  });

  test("carry the label they have now", () => {
    expect(designObjects([design("Renamed", "applied")]).map((object) => object.label)).toEqual([
      "Renamed",
    ]);
  });
});

describe("an arm whose separation node has no name", () => {
  // Drawn on the canvas: two selections off one pool, each on its own portion node, and the
  // user never named either. The arm is identified by that node, so without a fallback a
  // reader has nothing but a generated id to show.
  const materials = [
    node("U"),
    sample("Rep1", { of: "U", part: "portion" }),
    node("n1", { of: "Rep1", part: "portion" }),
    sample("R1", { of: "n1", part: "slice" }),
    node("n2", { of: "Rep1", part: "portion" }),
    sample("NEG", { of: "n2", part: "slice" }),
  ];
  const source: DesignSource = {
    ...sourceOf(samplesOf(materials)),
    metadata: [
      {
        id: "path" as DesignSource["metadata"][number]["id"],
        label: "Path",
        valueType: "String",
        data: { Rep1: "", R1: "Ty1", NEG: "NegativeControl" } as Record<string, string>,
      },
    ] as DesignSource["metadata"],
  };

  test("is named by the panel axis that tells the arms apart", () => {
    const design = deriveDesign(draftOf(materials), source).design;
    const panel = Object.values(design.panels)[0]!;
    const names = panel.arms.map((arm) => design.labels.materials[arm.material]);
    expect(names).toEqual(["NegativeControl", "Ty1"]);
  });

  test("keeps the name the design gives, where it gives one", () => {
    const withName = materials.map((m) => (m.id === "n1" ? named("Panning", m) : m));
    const design = deriveDesign(draftOf(withName), source).design;
    const panel = Object.values(design.panels)[0]!;
    const names = panel.arms.map((arm) => design.labels.materials[arm.material]);
    expect(names).toEqual(["NegativeControl", "Panning"]);
  });
});
