import { expect, test } from "vitest";
import { comparisonSections } from "./comparisons";

/** The labels are a column and its value; the cases below still read as `Column = Value`. */
type Tag = [string, string];
const tag = (text: string): Tag => {
  const at = text.indexOf(" = ");
  return [text.slice(0, at), text.slice(at + 3)];
};

const row = (
  id: string,
  names: string[],
  constant: string[],
  varies: string[] = [],
  endpoint: string[] = [],
  arms: string[] = [],
) => ({
  id,
  type: "trajectory" as const,
  by: "Round",
  groups: names.map((name) => ({ name, samples: [] })),
  constant: constant.map(tag),
  varies: varies.map(tag),
  end: endpoint.map(tag),
  arms,
  armKeys: arms,
  members: [],
});

test("same-shaped comparisons collapse into one section, named by the columns that differ", () => {
  const sections = comparisonSections([
    row("trajectory-1", ["R1", "R2"], ["Antigen = A", "Donor = 1", "Chain = H"]),
    row("trajectory-2", ["R1", "R2"], ["Antigen = B", "Donor = 1", "Chain = H"]),
    row("trajectory-3", ["R1", "R2"], ["Antigen = B", "Donor = 2", "Chain = H"]),
    row("trajectory-4", ["R1"], ["Antigen = A", "Donor = 2", "Chain = H"]),
  ]);
  expect(sections).toHaveLength(2);
  expect(sections[0].factors).toEqual(["Antigen", "Donor"]);
  expect(sections[0].shared).toEqual([["Chain", "H"]]);
  expect(sections[0].rows.map((r) => r.factorValues)).toEqual(["A · 1", "B · 1", "B · 2"]);
  expect(sections[1].rows).toHaveLength(1);
});

test("columns that vary inside look-alike comparisons tell them apart; agreed ones stay hidden", () => {
  const sections = comparisonSections([
    row("trajectory-1", ["R1", "R2"], ["Chain = H"], ["Gate = low", "Antigen = A"]),
    row("trajectory-2", ["R1", "R2"], ["Chain = H"], ["Gate = med", "Antigen = A"]),
  ]);
  expect(sections).toHaveLength(1);
  expect(sections[0].factors).toEqual(["Gate"]);
  expect(sections[0].shared).toEqual([["Chain", "H"]]);
  expect(sections[0].rows.map((r) => r.factorValues)).toEqual(["low", "med"]);
});

test("where a comparison ends tells it apart, and beats the values it passed through", () => {
  const sections = comparisonSections([
    row(
      "trajectory-1",
      ["R1", "R4"],
      ["Chain = H"],
      ["Elution = strip · basic"],
      ["Elution = basic"],
    ),
    row(
      "trajectory-2",
      ["R1", "R4"],
      ["Chain = H"],
      ["Elution = strip · acid"],
      ["Elution = acid"],
    ),
  ]);
  expect(sections[0]!.factors).toEqual(["Elution"]);
  expect(sections[0]!.rows.map((r) => r.factorValues)).toEqual(["basic", "acid"]);
});

test("a lone comparison shows no factors, however much varies inside it", () => {
  const [section] = comparisonSections([
    row("trajectory-1", ["R1"], ["Chain = H"], ["Gate = high", "Round = R1 · R2 · R3"]),
  ]);
  expect(section!.factors).toEqual([]);
  expect(section!.rows[0]!.factorValues).toBe("");
});

test("two panel arms stay two lines; the pieces of one arm collapse into it", () => {
  const sections = comparisonSections([
    row("trajectory-1", ["R1", "R3"], [], [], ["Gate = low"], ["FP8v1"]),
    row("trajectory-2", ["R1", "R3"], [], [], ["Gate = high"], ["FP8v1"]),
    row("trajectory-3", ["R1", "R3"], [], [], ["Gate = low"], ["FP8v2"]),
    row("trajectory-4", ["R1", "R3"], [], [], ["Gate = high"], ["FP8v2"]),
  ]);
  expect(sections.map((s) => s.arms)).toEqual([["FP8v1"], ["FP8v2"]]);
  expect(sections.map((s) => s.rows.length)).toEqual([2, 2]);
  expect(sections[0]!.factors).toEqual(["Gate"]);
  expect(sections[0]!.rows.map((r) => r.factorValues)).toEqual(["low", "high"]);
});

test("an arm's comparisons list together even when one of them got its own axis", () => {
  // vfp1602: a ladder column filled for the high gate alone names that trajectory by itself
  const ladder = {
    ...row("trajectory-3", ["0-display", "3-R3"], [], [], ["Gate = high"], ["FP8v1"]),
    by: "ladder",
  };
  const sections = comparisonSections([
    row("trajectory-1", ["R1", "R3"], [], [], ["Gate = low"], ["FP8v1"]),
    row("trajectory-2", ["R1", "R3"], [], [], ["Gate = med"], ["FP8v1"]),
    ladder,
  ]);
  expect(sections).toHaveLength(1);
  expect(sections[0]!.rows).toHaveLength(3);
  expect(sections[0]!.lead.by).toBe("Round");
  expect(sections[0]!.factors).toEqual(["Gate"]);
});
