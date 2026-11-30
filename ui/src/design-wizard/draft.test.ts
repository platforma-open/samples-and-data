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
