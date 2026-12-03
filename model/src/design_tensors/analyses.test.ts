// Two arms off one library are one analysis, not two trajectories that happen to look alike:
// the SDK groups a panel with the trajectories through its arms, and names the column that
// tells those arms apart. The viewer only renders that.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { DesignDraft } from "../args";
import { emptyDraft } from "../args";
import { designAnalysisRows } from "./analyses";
import type { DesignSource } from "./index";
import { deriveDesign, designTensorRows } from "./index";

type Study = {
  slug: string;
  materials: Record<string, { from?: DesignDraft["materials"][number]["from"] }>;
  columns: string[];
  table: Record<string, Record<string, string>>;
};
const studies: Study[] = JSON.parse(
  readFileSync(join(import.meta.dirname, "synthetic-studies.json"), "utf8"),
);

function analysesOf(slug: string, drop: string[] = [], materials?: Study["materials"]) {
  const found = studies.find((one) => one.slug === slug)!;
  const study = materials === undefined ? found : { ...found, materials };
  const sampleIds = Object.keys(study.table) as DesignSource["sampleIds"];
  const draft: DesignDraft = {
    ...emptyDraft(),
    materials: Object.entries(study.materials).map(([id, material]) => ({
      id,
      sequenced: id in study.table,
      ...(material.from !== undefined && { from: material.from }),
    })) as DesignDraft["materials"],
  };
  const source: DesignSource = {
    sampleIds,
    sampleLabels: Object.fromEntries(sampleIds.map((id) => [id, id])),
    metadata: study.columns
      .filter((column) => !drop.includes(column))
      .map((column) => ({
        id: column,
        label: column,
        global: false,
        valueType: "String" as const,
        data: Object.fromEntries(sampleIds.map((id) => [id, study.table[id]![column]!])),
      })),
    datasets: [],
  };
  const derived = deriveDesign(draft, source);
  return designAnalysisRows(derived, designTensorRows(derived, source.sampleLabels));
}

test("a panel and the trajectories through its arms are one analysis, named by the arm column", () => {
  const analyses = analysesOf("synthetic-02-two-targets-one-control");
  expect(analyses).toHaveLength(1);
  const [analysis] = analyses;
  // the line reads as the trajectory it is, not as the panel the arms hang off
  expect(analysis!.lead.type).toBe("trajectory");
  expect(analysis!.factors).toEqual(["target"]);
  // one row per arm: the trajectories through two of them, and the third arm on its own
  expect(analysis!.rows.map((row) => row.type)).toEqual(["trajectory", "trajectory", "panel"]);
  expect(analysis!.rows.map((row) => row.factorValues)).toEqual(["A", "B", "Control"]);
});

test("an arm no trajectory runs through is named in the trajectories' axis", () => {
  const [analysis] = analysesOf("synthetic-02-two-targets-one-control");
  const arm = analysis!.rows[2]!;
  expect(arm.groups.map((group) => group.name)).toEqual(["round 2"]);
  expect(arm.members).toEqual(["DE"]);
  // hovering the analysis reaches the arm's sample too
  expect(analysis!.rows.flatMap((row) => row.members)).toContain("DE");
});

test("an arm with no value in the trajectories' axis keeps its sample name", () => {
  const [analysis] = analysesOf("synthetic-02-two-targets-one-control", ["round"]);
  expect(analysis!.rows[2]!.groups.map((group) => group.name)).toEqual(["DE"]);
});

test("members no column tells apart are told apart by their last sample", () => {
  const [analysis] = analysesOf("synthetic-02-two-targets-one-control", ["target"]);
  expect(analysis!.factors).toEqual([]);
  expect(analysis!.rows.map((row) => row.factorValues)).toEqual(["A_R2", "B_R2", "DE"]);
});

test("a column blank at the anchor and set on each arm still tells the arms apart", () => {
  // the fork-and-merge sorts drawn as a panel: round and sort both name each line's positions,
  // and the one not published as the axis must still reach the factors
  const [analysis] = analysesOf("synthetic-05-fork-and-merge", [], {
    LIB: {},
    R1: { from: { of: "LIB", part: "slice" } },
    "R1~dep": { from: { of: "R1", part: "portion" } },
    "R1~str": { from: { of: "R1", part: "portion" } },
    dep: { from: { of: "R1~dep", part: "slice" } },
    str: { from: { of: "R1~str", part: "slice" } },
    "R3~dep": { from: { of: "dep", part: "slice" } },
    "R3~str": { from: { of: "str", part: "slice" } },
    R3: { from: { of: ["R3~dep", "R3~str"], part: "portion" } },
  });
  expect(analysis!.factors).toEqual(["sort"]);
  expect(analysis!.rows.map((row) => row.factorValues)).toEqual(["depletion", "stringent"]);
});

test("names every column the arms differ by", () => {
  const [analysis] = analysesOf("synthetic-06-confounded-arms");
  expect(analysis!.factors).toEqual(["generation", "chemistry"]);
});

test("a panel below another on one path holds the trajectories through its arms too", () => {
  // the sort at the end of the A line is a panel of its own, inside the antigen panel's A arm
  const [above, below] = analysesOf("synthetic-07-arms-with-a-history");
  expect(above!.rows.map((row) => row.id)).toEqual([
    "trajectory:A_edge",
    "trajectory:A_gen",
    "trajectory:B_R4",
    "trajectory:C_R4",
  ]);
  expect(below!.rows.map((row) => row.id)).toEqual(["trajectory:A_edge", "trajectory:A_gen"]);
  expect(below!.factors).toEqual(["gate"]);
  expect(below!.rows.map((row) => row.factorValues)).toEqual(["edge", "generous"]);
  expect(above!.key).not.toEqual(below!.key);
});

test("keeps a panel no trajectory covers, since nothing else names its arms", () => {
  const [analysis] = analysesOf("synthetic-03-bins-by-concentration");
  expect(analysis!.rows.map((row) => row.type)).toEqual(["panel"]);
  // a bare number is shown with its column, since a reader away from the canvas has no other
  // way to know what 0.1 is
  expect(analysis!.rows[0]!.groups.map((group) => group.name)).toEqual([
    "conc_nM 0.1",
    "conc_nM 1",
    "conc_nM 10",
    "conc_nM 100",
  ]);
});

test("a tensor no panel covers is an analysis of its own", () => {
  const analyses = analysesOf("synthetic-03-bins-by-concentration");
  expect(analyses.map((one) => one.lead.type)).toEqual([
    "panel",
    "partition",
    "partition",
    "partition",
    "partition",
  ]);
  // one member has nothing to tell apart
  expect(analyses.every((one) => one.factors.length === 0)).toBe(true);
});

test("holds a recurrence, which a design has at most one of", () => {
  const analyses = analysesOf("synthetic-04-in-vivo-cohorts");
  expect(analyses.map((one) => one.lead.type)).toEqual(["recurrence"]);
});
