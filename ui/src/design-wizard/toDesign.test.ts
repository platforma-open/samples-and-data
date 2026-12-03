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

test("a pre-filled day column walks each subject as one line", () => {
  const rows: Row[] = ["m1", "m2"].flatMap((mouse) =>
    ["0", "7", "14"].map((day) => ({ id: `${mouse}-d${day}`, meta: { mouse, day } })),
  );
  const table = wizardTable(
    "",
    ["mouse", "day"],
    rows.map((row) => ({ ...row, name: row.id })),
    {},
  );
  const materials = designMaterials(buildDesign(table, suggestB(table)));
  const parentOf = new Map(materials.map((material) => [material.id, material.from?.of]));
  const partOf = new Map(materials.map((material) => [material.id, material.from?.part]));
  const line = (id: string | string[] | undefined): string[] =>
    typeof id === "string" ? [...line(parentOf.get(id)), id] : [];

  const above = (id: string) => line(parentOf.get(id));

  for (const mouse of ["m1", "m2"]) {
    expect(above(`${mouse}-d14`)).toEqual(expect.arrayContaining(above(`${mouse}-d7`)));
    expect(above(`${mouse}-d7`)).toEqual(expect.arrayContaining(above(`${mouse}-d0`)));
    expect(above(`${mouse}-d7`).length).toBeGreaterThan(above(`${mouse}-d0`).length);
    expect(above(`${mouse}-d14`).length).toBeGreaterThan(above(`${mouse}-d7`).length);
    expect(
      new Set(
        above(`${mouse}-d14`)
          .slice(1)
          .map((id) => partOf.get(id)),
      ),
    ).toEqual(new Set(["later"]));
    expect(["0", "7", "14"].map((day) => partOf.get(`${mouse}-d${day}`))).toEqual(
      Array(3).fill("portion"),
    );
  }
  expect(new Set(above("m1-d14")).isDisjointFrom(new Set(above("m2-d14")))).toBe(true);
  expect(published(rows, ["mouse", "day"]).trajectories).toEqual({});
});
