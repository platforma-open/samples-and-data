// "Sampled again from the same subject" makes the subject a line, and every draw is taken
// off it: the day-5 bleed was not made from the day-0 bleed, both came from the animal.
// The shape of the table must not change that, which it used to.
import type { DesignSource } from "@platforma-open/milaboratories.samples-and-data.model";
import { deriveDesign, emptyDraft } from "@platforma-open/milaboratories.samples-and-data.model";
import { expect, test } from "vitest";
import type { ConfigB } from "./lineage";
import { buildDesign } from "./lineage";
import { designMaterials, wizardTable } from "./toDesign";

type Row = { id: string; meta: Record<string, string> };

const config: ConfigB = {
  columns: {
    animal: { role: "source" },
    tissue: { role: "fraction" },
    day: { role: "series", part: "later" },
  },
};

const onePerDay: Row[] = [
  { id: "d0", meta: { animal: "m1", day: "0", tissue: "blood" } },
  { id: "d5", meta: { animal: "m1", day: "5", tissue: "blood" } },
  { id: "d12", meta: { animal: "m1", day: "12", tissue: "blood" } },
];
const twoAtDay5: Row[] = [
  { id: "d0", meta: { animal: "m1", day: "0", tissue: "blood" } },
  { id: "d5b", meta: { animal: "m1", day: "5", tissue: "blood" } },
  { id: "d5l", meta: { animal: "m1", day: "5", tissue: "lymph" } },
  { id: "d12", meta: { animal: "m1", day: "12", tissue: "blood" } },
];

const built = (rows: Row[]) =>
  buildDesign(
    wizardTable(
      "",
      ["animal", "day", "tissue"],
      rows.map((row) => ({ ...row, name: row.id })),
      {},
    ),
    config,
  ).materials;

/** The unsequenced nodes the subject's line is made of, with the edge into each. */
const lineOf = (rows: Row[]) =>
  Object.entries(built(rows))
    .filter(([id]) => id.startsWith("~"))
    .map(([id, material]) => [id, material.from?.part] as const);

/** The edge each sequenced draw hangs off the line by. */
const drawsOf = (rows: Row[]) =>
  Object.entries(built(rows))
    .filter(([id]) => !id.startsWith("~"))
    .map(([, material]) => material.from?.part);

test("the subject is a line of `later` steps", () => {
  expect(lineOf(onePerDay).map(([, part]) => part)).toEqual([undefined, "later", "later", "later"]);
});

test("the line is the same whether a time point holds one draw or two", () => {
  expect(lineOf(twoAtDay5)).toEqual(lineOf(onePerDay));
});

test("every draw is taken off the line, so no draw is made from another", () => {
  expect(drawsOf(onePerDay)).toEqual(["slice", "slice", "slice"]);
  expect(drawsOf(twoAtDay5)).toEqual(["slice", "slice", "slice", "slice"]);
});

test("so a time course claims no trajectory, and one time point's draws are a partition", () => {
  const ids = twoAtDay5.map((row) => row.id);
  const source: DesignSource = {
    sampleIds: ids as DesignSource["sampleIds"],
    sampleLabels: Object.fromEntries(ids.map((id) => [id, id])),
    metadata: [],
    datasets: [],
  };
  const materials = designMaterials(
    buildDesign(
      wizardTable(
        "",
        ["animal", "day", "tissue"],
        twoAtDay5.map((row) => ({ ...row, name: row.id })),
        {},
      ),
      config,
    ),
  );
  const design = deriveDesign({ ...emptyDraft(), materials }, source).design;
  expect(Object.values(design.trajectories)).toEqual([]);
  expect(Object.values(design.partitions).map((p) => p.positions)).toEqual([[["d5b"], ["d5l"]]]);
});
