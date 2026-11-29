import type { DesignSource } from "@platforma-open/milaboratories.samples-and-data.model";
import { deriveDesign, emptyDraft } from "@platforma-open/milaboratories.samples-and-data.model";
import { describe, expect, test } from "vitest";
import type { ConfigB } from "./lineage";
import { buildDesign } from "./lineage";
import type { Table } from "./table";
import { designMaterials } from "./toDesign";
import studies from "./synthetic-studies.json";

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
      if (material.from?.part === "slice") expect(material.from.step).toBeUndefined();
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
