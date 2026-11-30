import type { DesignSource } from "@platforma-open/milaboratories.samples-and-data.model";
import { deriveDesign, emptyDraft } from "@platforma-open/milaboratories.samples-and-data.model";
import { describe, expect, test } from "vitest";
import type { ConfigB } from "./lineage";
import { buildDesign } from "./lineage";
import { suggestB } from "./suggest";
import studies from "./synthetic-studies.json";
import type { Table } from "./table";
import { designMaterials, wizardTable } from "./toDesign";

type Study = { slug: string; table: Table; suggested: ConfigB; answered: ConfigB };

describe.each(studies as unknown as Study[])("$slug", (study) => {
  test.each(["suggested", "answered"] as const)("the %s draft is a valid design", (which) => {
    const materials = designMaterials(buildDesign(study.table, study[which]));
    const ids = new Set(materials.map((material) => material.id));
    const sampleIds = study.table.rows.map((row) => row.id);

    expect(ids.size).toBe(materials.length);
    for (const material of materials) {
      expect(material.sequenced).toBe(sampleIds.includes(material.id));
      if (!material.sequenced) expect(material.id).toMatch(/^shadow-\d+$/);
      for (const parent of [material.from?.of ?? []].flat()) expect(ids.has(parent)).toBe(true);
      expect(material.from ?? {}).not.toHaveProperty("step");
    }
    const source: DesignSource = {
      sampleIds: sampleIds as DesignSource["sampleIds"],
      sampleLabels: Object.fromEntries(sampleIds.map((id) => [id, id])),
      metadata: [],
      datasets: [],
    };
    expect(() => deriveDesign({ ...emptyDraft(), materials }, source)).not.toThrow();
  });
});

type Row = { id: string; meta: Record<string, string> };

const published = (rows: Row[], columns: string[], config?: ConfigB) => {
  const samples = rows.map((row) => ({ ...row, name: row.id }));
  const table = wizardTable("", columns, samples, {});
  const materials = designMaterials(buildDesign(table, config ?? suggestB(table)));
  const source: DesignSource = {
    sampleIds: rows.map((row) => row.id) as DesignSource["sampleIds"],
    sampleLabels: Object.fromEntries(rows.map((row) => [row.id, row.id])),
    metadata: [],
    datasets: [],
  };
  return deriveDesign({ ...emptyDraft(), materials }, source).design;
};

describe("two arms off technical replicates of their input", () => {
  const rows: Row[] = [
    { id: "IN1", meta: { lane: "1" } },
    { id: "IN2", meta: { lane: "2" } },
    { id: "A1", meta: { target: "A", round: "1" } },
    { id: "A2", meta: { target: "A", round: "2" } },
    { id: "B1", meta: { target: "B", round: "1" } },
    { id: "B2", meta: { target: "B", round: "2" } },
  ];
  const config: ConfigB = {
    columns: { lane: { role: "copy" }, target: { role: "treatment" }, round: { role: "series" } },
  };
  const shape = (order: Row[]) => {
    const design = published(order, ["lane", "target", "round"], config);
    return {
      trajectories: Object.values(design.trajectories).map((trajectory) => trajectory.positions),
      panels: Object.values(design.panels).map((panel) => ({
        reads: panel.anchor.reads,
        arms: panel.arms.map((arm) => arm.positions),
      })),
    };
  };

  test("are symmetric", () => {
    // the unsequenced start fuses with its sequenced replicates, so both arms
    // begin at the input pool they were taken from
    expect(shape(rows)).toEqual({
      trajectories: [
        [["IN1", "IN2"], ["A1"], ["A2"]],
        [["IN1", "IN2"], ["B1"], ["B2"]],
      ],
      panels: [{ reads: ["IN1", "IN2"], arms: [[["A1"]], [["B1"]]] }],
    });
  });

  test("do not depend on the order of the table rows", () => {
    expect(shape(rows.toReversed())).toEqual(shape(rows));
  });
});

test("a pre-filled day column makes later steps", () => {
  const rows: Row[] = ["m1", "m2"].flatMap((mouse) =>
    ["0", "7", "14"].map((day) => ({ id: `${mouse}-d${day}`, meta: { mouse, day } })),
  );
  const design = published(rows, ["mouse", "day"]);
  expect(Object.values(design.trajectories)).toEqual(
    ["m1", "m2"].map((mouse) => ({
      positions: [[`${mouse}-d0`], [`${mouse}-d7`], [`${mouse}-d14`]],
      steps: ["later", "later"],
      pieceOf: [null, null, null],
    })),
  );
});
