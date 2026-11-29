import { describe, expect, test } from "vitest";
import type { DesignMaterial, ExperimentDesign } from "../args";
import type { DesignSource } from "./index";
import { deriveDesign } from "./index";

type Sample = { id: string; label: string };

function derived(materials: DesignMaterial[], samples: Sample[]) {
  const design = { id: "D", label: "design", materials } as unknown as ExperimentDesign;
  const source: DesignSource = {
    sampleIds: samples.map((sample) => sample.id) as DesignSource["sampleIds"],
    sampleLabels: Object.fromEntries(samples.map((sample) => [sample.id, sample.label])),
    metadata: [],
    datasets: [],
  };
  return deriveDesign(design, 0, source).design;
}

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

describe("a panel", () => {
  const materials = [
    named("Library", node("LIB")),
    sample("A", { of: "LIB", part: "slice", split: "a" }),
    sample("B", { of: "LIB", part: "slice", split: "b" }),
  ];

  test("is keyed by its anchor and names the anchor material by id", () => {
    const design = derived(materials, samplesOf(materials));
    expect(Object.keys(design.panels)).toEqual(["panel:LIB"]);
    expect(design.panels["panel:LIB"]!.anchor.material).toBe("LIB");
    expect(design.labels.materials).toEqual({ LIB: "Library" });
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
    expect(steps({ of: "A", part: "slice", split: "s", step: "round" })).toEqual([["selection"]]);
  });
});

describe("tensor ids", () => {
  const materials = [
    node("LIB"),
    sample("IN", { of: "LIB", part: "whole" }),
    node("SORT", { of: "IN", part: "slice", split: "sort" }),
    sample("HI", { of: "SORT", part: "slice", split: "gate" }),
    sample("LO", { of: "SORT", part: "slice", split: "gate" }),
    sample("HI2", { of: "HI", part: "whole", step: "round" }),
    sample("CTRL", { of: "IN", part: "slice", split: "control" }),
    sample("OTHER"),
  ];

  test("come from the materials, not from positions", () => {
    const design = derived(materials, samplesOf(materials));
    expect(Object.keys(design.partitions)).toEqual(["partition:SORT/gate"]);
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
    sample("IN", { of: "LIB", part: "slice", split: "start" }),
    sample("b10", { of: "IN", part: "slice", split: "bins" }),
    sample("b2", { of: "IN", part: "slice", split: "bins" }),
    sample("b1", { of: "IN", part: "slice", split: "bins" }),
    sample("arm-x", { of: "POOL", part: "slice", split: "x" }),
    sample("arm-y", { of: "ALIQ", part: "slice", split: "y" }),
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
