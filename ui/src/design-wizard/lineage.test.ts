import { describe, expect, test } from "vitest";
import type { ConfigB } from "./lineage";
import { buildDesign } from "./lineage";
import { suggestB } from "./suggest";
import type { StudySpec, Table } from "./table";
import studies from "./synthetic-studies.json";

type Study = {
  slug: string;
  table: Table;
  suggested: ConfigB;
  answered: ConfigB;
  designs: { suggested: StudySpec["materials"]; answered: StudySpec["materials"] };
};

describe.each(studies as unknown as Study[])("$slug", (study) => {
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
