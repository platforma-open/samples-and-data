import { describe, expect, test } from "vitest";
import type { ConfigB } from "./lineage";
import { buildDesign } from "./lineage";
import { suggestB } from "./suggest";
import studies from "./synthetic-studies.json";
import type { Row, StudySpec, Table } from "./table";

type Study = {
  slug: string;
  table: Table;
  suggested: ConfigB;
  answered: ConfigB;
  designs: { suggested: StudySpec["materials"]; answered: StudySpec["materials"] };
};

const mergesOtherThanAliquot = (materials: StudySpec["materials"]) =>
  Object.entries(materials)
    .filter(([, material]) => Array.isArray(material.from?.of) && material.from.part !== "portion")
    .map(([id]) => id);

describe("a library remade from several hits of the last generation", () => {
  const hits: Row[] = [
    { id: "IN", meta: { stage: "1", condition: "input" } },
    { id: "HA", meta: { stage: "1", condition: "bound", target: "A" } },
    { id: "HB", meta: { stage: "1", condition: "bound", target: "B" } },
    { id: "R2", meta: { stage: "2", condition: "bound" } },
  ];
  const config: ConfigB = {
    columns: {
      stage: { role: "generation", remadeFrom: "last" },
      condition: { role: "series", baseline: ["input"] },
      target: { role: "treatment" },
    },
  };
  const tableOf = (rows: Row[]): Table => ({
    slug: "remade-from-hits",
    name: "Remade from hits",
    columns: ["stage", "condition", "target"],
    rows,
    orders: {},
  });

  test.each([
    ["a library sample", [...hits, { id: "L2", meta: { stage: "2" } }]],
    ["an unsequenced library", hits],
  ])("into %s: remakes each hit into its own node and pools those with Aliquot", (_, rows) => {
    const { materials } = buildDesign(tableOf(rows), config);
    const library = materials[materials.R2!.from!.of as string]!.from!;
    expect(library.part).toBe("portion");
    expect(library.of).toHaveLength(2);
    const remade = [library.of].flat().map((id) => materials[id]!);
    expect(remade.map((material) => material.from)).toEqual([
      { of: "HA", part: "remade" },
      { of: "HB", part: "remade" },
    ]);
    expect(remade.every((material) => material.meta === undefined)).toBe(true);
    expect(mergesOtherThanAliquot(materials)).toEqual([]);
  });
});

describe.each(studies as unknown as Study[])("$slug", (study) => {
  test("merges only with Aliquot arrows", () => {
    expect(mergesOtherThanAliquot(buildDesign(study.table, study.suggested).materials)).toEqual([]);
    expect(mergesOtherThanAliquot(buildDesign(study.table, study.answered).materials)).toEqual([]);
  });
  test("pre-fills the same answers", () => {
    expect(suggestB(study.table)).toEqual(study.suggested);
  });
  test("builds the same design from the pre-filled answers", () => {
    expect(buildDesign(study.table, study.suggested).materials).toEqual(study.designs.suggested);
  });
  test("builds the same design from the hand-written answers", () => {
    expect(buildDesign(study.table, study.answered).materials).toEqual(study.designs.answered);
  });
});
