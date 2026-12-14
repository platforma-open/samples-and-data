import { describe, expect, test } from "vitest";
import type {
  BlockData,
  BlockParams,
  DSAny,
  DSFastq,
  DSMultiplexedFastq,
  DSMultiSampleH5ad,
  ImportFileHandle,
  MTColumnInfo,
  MTDataLong,
  MTDataString,
  PlId,
} from "./args";
import { emptyDraft } from "./args";
import { blockDataModel } from "./data_model";
import { applyParams, deriveTemplateParams } from "./params";

const s1 = "SAMPLE0000000000000000001" as PlId;
const s2 = "SAMPLE0000000000000000002" as PlId;
const g1 = "GROUP00000000000000000001" as PlId;
const file = (name: string) => `index://storage/${name}` as ImportFileHandle;

const defaults = (): BlockData => blockDataModel.getDefaultData().data;

/** Params as the block receives them: they cross a JSON boundary, which drops undefined keys. */
const viaJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function fastq(): DSFastq {
  return {
    id: "DS_FASTQ0000000000000001" as PlId,
    label: "Reads",
    content: {
      type: "Fastq",
      gzipped: true,
      readIndices: ["R1", "R2"],
      data: {
        [s1]: { R1: file("s1_R1.fastq.gz"), R2: file("s1_R2.fastq.gz") },
        [s2]: { R1: file("s2_R1.fastq.gz"), R2: file("s2_R2.fastq.gz") },
      },
    },
  };
}

function multiplexed(): DSMultiplexedFastq {
  return {
    id: "DS_MUX00000000000000000001" as PlId,
    label: "Pooled",
    content: {
      type: "MultiplexedFastq",
      gzipped: false,
      readIndices: ["R1"],
      data: { [g1]: { R1: file("pool_R1.fastq") } },
      sampleGroups: { [g1]: { [s1]: "bc1", [s2]: "bc2" } },
      groupLabels: { [g1]: "pool" },
      barcodeTags: ["CELL"],
      barcodeRules: [
        { ruleId: "r1", sampleGroupId: g1, sampleId: s1, barcodes: { CELL: "ACGT" } },
        { ruleId: "r2", sampleGroupId: g1, sampleId: s2, barcodes: { CELL: "TGCA" } },
      ],
    },
  };
}

function h5ad(): DSMultiSampleH5ad {
  return {
    id: "DS_H5AD0000000000000000001" as PlId,
    label: "Counts",
    content: {
      type: "MultiSampleH5AD",
      gzipped: false,
      sampleColumnName: "donor",
      data: { [g1]: file("counts.h5ad") },
      sampleGroups: { [g1]: { [s1]: "d1", [s2]: "d2" } },
      groupLabels: { [g1]: "counts.h5ad" },
    },
  };
}

function tissue(): MTColumnInfo & MTDataString {
  return {
    id: "tissue",
    label: "Tissue",
    global: false,
    valueType: "String",
    data: { [s1]: "blood", [s2]: "marrow" },
  };
}

function day(): MTColumnInfo & MTDataLong {
  return { id: "day", label: "Day", global: true, valueType: "Long", data: { [s1]: 0, [s2]: 7 } };
}

/** A study set up and filled: files, groups, rules, values, and the state params never carry. */
function filled(): BlockData {
  return {
    datasets: [fastq(), multiplexed(), h5ad()],
    metadata: [tissue(), day()],
    sampleIds: [s1, s2],
    sampleLabelColumnLabel: "Donor",
    sampleLabels: { [s1]: "Donor 1", [s2]: "Donor 2" },
    h5adFilesToPreprocess: [file("counts.h5ad")],
    seuratFilesToPreprocess: [],
    xsvFilesToPreprocess: [{ file: file("long.csv"), xsvType: "csv", gzipped: false }],
    metadataUploadHandle: file("metadata.csv"),
    suggestedImport: true,
    designs: [{ id: "DESIGN0000000000000000001" as PlId, label: "Rounds", draft: emptyDraft() }],
  };
}

/** Another study: one shared dataset id with different files, and a column of the same id. */
function other(): BlockData {
  const reads = fastq();
  return {
    ...defaults(),
    datasets: [{ ...reads, content: { ...reads.content, data: { [s1]: { R1: file("x.fq") } } } }],
    metadata: [{ ...tissue(), data: { [s1]: "skin" } }],
    sampleIds: [s1],
    sampleLabels: { [s1]: "Other" },
  };
}

/** Params that change the setup: rename, reorder, drop a dataset, add one, retype a column. */
function reconfigured(): BlockParams {
  const reads = fastq();
  const added: DSAny = {
    id: "DS_NEW00000000000000000001" as PlId,
    label: "Added",
    content: { type: "Fasta", gzipped: false, data: {} },
  };
  return viaJson({
    datasets: [
      added,
      { ...reads, label: "Reads (renamed)", content: { ...reads.content, data: {} } },
    ],
    metadata: [
      { ...day(), data: {} },
      { ...tissue(), valueType: "Double", data: {} },
    ],
  });
}

/** Params that bring files and values of their own, as a template whose files travel. */
function withData(): BlockParams {
  const reads = fastq();
  return viaJson({
    datasets: [{ ...reads, content: { ...reads.content, data: { [s2]: { R1: file("y.fq") } } } }],
    metadata: [{ ...tissue(), data: { [s2]: "liver" } }],
    sampleIds: [s2],
    sampleLabels: { [s2]: "Imported" },
    sampleLabelColumnLabel: "Patient",
  });
}

const datas: Record<string, () => BlockData> = { defaults, filled, other };
const paramSets: Record<string, () => BlockParams> = {
  empty: () => ({}),
  "template of the filled study": () => viaJson(deriveTemplateParams(filled())),
  reconfigured,
  "with data": withData,
};

describe("applyParams(d, templateParams(d)) is d", () => {
  for (const [name, data] of Object.entries(datas)) {
    test(name, () => {
      const d = data();
      expect(applyParams(d, viaJson(deriveTemplateParams(d)))).toEqual(d);
    });
  }
});

describe("templateParams(applyParams(d, p)) does not depend on d", () => {
  for (const [paramsName, params] of Object.entries(paramSets)) {
    for (const [dataName, data] of Object.entries(datas)) {
      test(`${paramsName} onto ${dataName}`, () => {
        const p = params();
        expect(deriveTemplateParams(applyParams(data(), p))).toEqual(
          deriveTemplateParams(applyParams(defaults(), p)),
        );
      });
    }
  }
});

describe("applyParams", () => {
  test("onto the defaults, gives the params with defaults for the rest", () => {
    const study = filled();
    const params: BlockParams = viaJson({
      datasets: study.datasets,
      metadata: study.metadata,
      sampleIds: study.sampleIds,
      sampleLabelColumnLabel: study.sampleLabelColumnLabel,
      sampleLabels: study.sampleLabels,
      h5adFilesToPreprocess: study.h5adFilesToPreprocess,
      seuratFilesToPreprocess: study.seuratFilesToPreprocess,
    });
    expect(applyParams(defaults(), params)).toEqual({ ...defaults(), ...params });
  });

  test("keeps the files, groups, rules and values of items it matches by id", () => {
    const params = reconfigured();
    const result = applyParams(filled(), params);
    const reads = fastq();
    expect(result.datasets).toEqual([params.datasets?.[0], { ...reads, label: "Reads (renamed)" }]);
    // The retyped column starts empty; the other keeps its values.
    expect(result.metadata).toEqual([day(), { ...tissue(), valueType: "Double", data: {} }]);
  });

  test("keeps nothing of a dataset the params change to another type", () => {
    const { id, label } = fastq();
    const retyped: DSAny = {
      id,
      label,
      content: { type: "MultilaneFastq", gzipped: true, readIndices: ["R1"], data: {} },
    };
    expect(applyParams(filled(), { datasets: [retyped] }).datasets).toEqual([retyped]);
  });

  test("keeps what the params do not describe", () => {
    const study = filled();
    const result = applyParams(study, reconfigured());
    expect(result).toMatchObject({
      sampleIds: study.sampleIds,
      sampleLabels: study.sampleLabels,
      h5adFilesToPreprocess: study.h5adFilesToPreprocess,
      xsvFilesToPreprocess: study.xsvFilesToPreprocess,
      metadataUploadHandle: study.metadataUploadHandle,
      suggestedImport: true,
      designs: study.designs,
    });
    // Described by the params and absent from them: back to the default.
    expect(result.sampleLabelColumnLabel).toBe(defaults().sampleLabelColumnLabel);
  });

  test("writes the data the params bring in place of what was there", () => {
    const params = withData();
    const result = applyParams(filled(), params);
    expect(result.datasets).toEqual(params.datasets);
    expect(result.metadata).toEqual(params.metadata);
    expect(result.sampleIds).toEqual([s2]);
    expect(result.sampleLabels).toEqual({ [s2]: "Imported" });
    expect(result.sampleLabelColumnLabel).toBe("Patient");
  });

  test("takes barcode rules from the params and keeps the files they leave empty", () => {
    const pooled = multiplexed();
    const rules = [{ ruleId: "r3", sampleGroupId: g1, sampleId: s1, barcodes: { CELL: "GGGG" } }];
    const params = viaJson({
      datasets: [{ ...pooled, content: { ...pooled.content, data: {}, barcodeRules: rules } }],
    });
    expect(applyParams(filled(), params).datasets).toEqual([
      { ...pooled, content: { ...pooled.content, barcodeRules: rules } },
    ]);
  });

  test("takes sample groups and group labels from the params and keeps the files", () => {
    const counts = h5ad();
    const sampleGroups = { [g1]: { [s1]: "donor-a" } };
    const groupLabels = { [g1]: "renamed.h5ad" };
    const params = viaJson({
      datasets: [
        { ...counts, content: { ...counts.content, data: {}, sampleGroups, groupLabels } },
      ],
    });
    expect(applyParams(filled(), params).datasets).toEqual([
      { ...counts, content: { ...counts.content, sampleGroups, groupLabels } },
    ]);
  });

  test("takes a grouped dataset whole from the params when they bring files", () => {
    const counts = h5ad();
    const brought = { ...counts, content: { ...counts.content, data: { [g1]: file("new.h5ad") } } };
    const params = viaJson({
      datasets: [
        { ...brought, content: { ...brought.content, sampleGroups: {}, groupLabels: {} } },
      ],
    });
    expect(applyParams(filled(), params).datasets).toEqual(params.datasets);
  });

  test("keeps grouped datasets whole when only their config is given", () => {
    const study = filled();
    const params = viaJson(deriveTemplateParams(study));
    const [, mux, counts] = applyParams(study, params).datasets;
    expect(mux).toEqual(multiplexed());
    expect(counts).toEqual(h5ad());
  });
});
