import { describe, expect, test } from "vitest";
import { arrowsOf, needsEntry } from "../design-canvas/arrows";
import { suggestedAnswers, wizardDraft } from "./draft";
import studies from "./synthetic-studies.json";
import type { Table } from "./table";
import type { Sample } from "./toDesign";

type Study = { slug: string; table: Table };

describe.each(studies as unknown as Study[])("$slug", (study) => {
  const samples: Sample[] = study.table.rows.map((row) => ({
    id: row.id,
    name: row.id,
    meta: row.meta,
  }));
  const columns = [...study.table.columns];
  const answers = suggestedAnswers(samples, columns);
  const draft = wizardDraft(samples, columns, answers);

  test("places every node once and keeps the answers", () => {
    const placed = draft.layout.map((place) => place.id);
    const ends = arrowsOf(draft).flatMap((arrow) => [arrow.parent, arrow.child]);
    expect(new Set(placed).size).toBe(placed.length);
    expect(new Set(placed).isSupersetOf(new Set([...samples.map((row) => row.id), ...ends]))).toBe(
      true,
    );
    expect(draft.wizard).toBe(answers);
  });

  test("stores only the materials the canvas needs", () => {
    expect(draft.materials.every(needsEntry)).toBe(true);
  });

  test("lays every arrow left to right", () => {
    const xOf = new Map(draft.layout.map((place) => [place.id, place.x]));
    for (const arrow of arrowsOf(draft)) {
      expect(xOf.get(arrow.child)!).toBeGreaterThan(xOf.get(arrow.parent)!);
    }
  });
});

test("connects nothing when every column is info only", () => {
  const samples: Sample[] = ["a", "b", "c"].map((id) => ({ id, name: id, meta: { round: id } }));
  const draft = wizardDraft(samples, ["round"], { columns: [], orders: {} });
  expect(arrowsOf(draft)).toEqual([]);
  expect(draft.layout.map((place) => place.id).sort()).toEqual(["a", "b", "c"]);
});

// `Library` carries no number, so a series holding it has nothing to sort by and falls back to the
// order the rows were met in. The suggestion names the order instead, where the wizard shows it.
test("suggests the order of a series whose input round carries no number", () => {
  const rows = ["R2", "Library", "R1", "R3"];
  const samples: Sample[] = rows.map((round) => ({ id: round, name: round, meta: { round } }));
  const answers = suggestedAnswers(samples, ["round"]);
  expect(answers.orders).toEqual({ round: ["Library", "R1", "R2", "R3"] });
  const parents = new Map(
    arrowsOf(wizardDraft(samples, ["round"], answers)).map((arrow) => [arrow.child, arrow.parent]),
  );
  expect([parents.get("R1"), parents.get("R2"), parents.get("R3")]).toEqual([
    "Library",
    "R1",
    "R2",
  ]);
});
