import type {
  DesignDraft,
  DesignSource,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { applyDesign, emptyDraft } from "@platforma-open/milaboratories.samples-and-data.model";
import { describe, expect, test } from "vitest";
import { conflictOf } from "./conflict";

const sourceOf = (labels: Record<string, string>): DesignSource => ({
  sampleIds: Object.keys(labels) as DesignSource["sampleIds"],
  sampleLabels: labels,
  metadata: [],
  datasets: [],
});
const draft: DesignDraft = {
  ...emptyDraft(),
  materials: [{ id: "S2", sequenced: true, from: { of: "S1", part: "whole", step: "round" } }],
};
const labels = { S1: "Day 1", S2: "Day 2", S3: "Control" };
const applied = applyDesign(draft, sourceOf(labels));

describe("conflictOf", () => {
  test("finds nothing when the data is the same", () => {
    expect(conflictOf(applied, sourceOf(labels))).toBeUndefined();
  });

  test("counts a removed sample", () => {
    expect(conflictOf(applied, sourceOf({ S1: "Day 1", S2: "Day 2" }))).toMatchObject({
      removed: 1,
      added: 0,
      relabeled: 0,
    });
  });

  test("counts an added sample", () => {
    expect(conflictOf(applied, sourceOf({ ...labels, S4: "Day 3" }))).toMatchObject({
      removed: 0,
      added: 1,
      relabeled: 0,
      changed: true,
    });
  });

  test("counts a relabeled sample", () => {
    expect(conflictOf(applied, sourceOf({ ...labels, S2: "Day 2b" }))).toMatchObject({
      removed: 0,
      added: 0,
      relabeled: 1,
    });
  });

  test("calls a design applied without stored labels invalid", () => {
    const { labels: _, ...withoutLabels } = applied;
    expect(conflictOf(withoutLabels, sourceOf(labels))).toBe("invalid");
  });
});
