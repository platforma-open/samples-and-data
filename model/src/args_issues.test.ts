import { describe, expect, test } from "vitest";
import type {
  BarcodeRule,
  BlockData,
  DesignDraft,
  DSAny,
  DSMultiplexedFastq,
  ImportFileHandle,
  PlId,
} from "./args";
import { emptyDraft } from "./args";
import { blockArgsIssues } from "./args_issues";
import { applyDesign } from "./design_tensors";

const sample = "SAMPLE0000000000000000000" as PlId;
const group = "GROUP00000000000000000000" as PlId;
const file = "index://storage/path" as ImportFileHandle;

function blockData(datasets: DSAny[]): BlockData {
  return {
    datasets,
    metadata: [],
    sampleIds: [sample],
    sampleLabelColumnLabel: "Sample",
    sampleLabels: { [sample]: "S1" },
    h5adFilesToPreprocess: [],
    seuratFilesToPreprocess: [],
    xsvFilesToPreprocess: [],
    metadataUploadHandle: undefined,
    suggestedImport: false,
  };
}

function multiplexed(label: string, rules: BarcodeRule[]): DSMultiplexedFastq {
  return {
    id: `${label}-id` as PlId,
    label,
    content: {
      type: "MultiplexedFastq",
      gzipped: true,
      readIndices: ["R1"],
      data: { [group]: { R1: file } },
      sampleGroups: { [group]: { [sample]: "s1" } },
      groupLabels: { [group]: "g1" },
      barcodeTags: ["CELL"],
      barcodeRules: rules,
    },
  };
}

function rule(barcode: string): BarcodeRule {
  return { ruleId: "r1", sampleGroupId: group, sampleId: sample, barcodes: { CELL: barcode } };
}

test("a block with no datasets runs", () => {
  expect(blockArgsIssues(blockData([]))).toEqual([]);
});

test("configured multiplexing rules let the block run", () => {
  expect(blockArgsIssues(blockData([multiplexed("Mux", [rule("ACGT")])]))).toEqual([]);
});

test("dataset problems are reported without checking the rules", () => {
  const ds = multiplexed("Mux", [rule("")]);
  ds.content.data = {};
  expect(blockArgsIssues(blockData([ds]))).toEqual([
    { severity: "error", message: 'No data in dataset: "Mux"' },
  ]);
});

test("rule issues are joined into one error, warnings included", () => {
  const ds = multiplexed("Mux", [rule(""), { ...rule("x"), sampleGroupId: "OTHER" as PlId }]);
  expect(blockArgsIssues(blockData([ds]))).toEqual([
    {
      severity: "error",
      message:
        "Mux: 1 empty barcode value in the rules table. | Mux: 1 rule reference unknown file groups.",
    },
  ]);
});

test("a rule warning alone still blocks Run", () => {
  const ds = multiplexed("Mux", []);
  expect(blockArgsIssues(blockData([ds]))).toEqual([
    { severity: "error", message: "Mux: 1 file group without rules: g1." },
  ]);
});

test("the same barcodes for two samples of one group block Run", () => {
  const other = "SAMPLE0000000000000000001" as PlId;
  const ds = multiplexed("Mux", [rule("ACGT"), { ...rule("ACGT"), ruleId: "r2", sampleId: other }]);
  const data = { ...blockData([ds]), sampleLabels: { [sample]: "S1", [other]: "S2" } };
  expect(blockArgsIssues(data)).toEqual([
    {
      severity: "error",
      message: "Mux: Same barcodes assigned to different samples in the same group — g1: S1, S2.",
    },
  ]);
});

describe("applied designs", () => {
  const labels = { S1: "Day 1", S2: "Day 2", S3: "Control" } as Record<PlId, string>;
  const withSamples = (sampleLabels: Record<PlId, string>): BlockData => ({
    ...blockData([]),
    sampleIds: Object.keys(sampleLabels) as PlId[],
    sampleLabels,
  });
  const draft: DesignDraft = {
    ...emptyDraft(),
    materials: [{ id: "S2", sequenced: true, from: { of: "S1", part: "later" } }],
  };
  const applied = applyDesign(draft, withSamples(labels));
  const designed = (data: BlockData, design = applied): BlockData => ({
    ...data,
    designs: [{ id: "D1" as PlId, label: "Rounds", draft, applied: design }],
  });

  test("a design that still matches lets the block run", () => {
    expect(blockArgsIssues(designed(withSamples(labels)))).toEqual([]);
  });

  test("a removed sample blocks Run", () => {
    const rest = { S1: "Day 1", S2: "Day 2" } as Record<PlId, string>;
    expect(blockArgsIssues(designed(withSamples(rest)))).toEqual([
      { severity: "error", message: "Rounds: 1 sample it names was removed. Apply it again." },
    ]);
  });

  test("an added sample or a changed label does not block Run", () => {
    const more = { ...labels, S2: "Day 2b", S4: "Day 3" } as Record<PlId, string>;
    expect(blockArgsIssues(designed(withSamples(more)))).toEqual([]);
  });

  test("an applied design without stored labels blocks Run", () => {
    const { labels: _, ...withoutLabels } = applied;
    expect(blockArgsIssues(designed(withSamples(labels), withoutLabels as typeof applied))).toEqual(
      [
        {
          severity: "error",
          message: "Rounds: the applied drawing is no longer valid. Apply it again.",
        },
      ],
    );
  });

  test("a draft that was never applied is not checked", () => {
    const data = designed(withSamples({}));
    data.designs = data.designs!.map(({ applied: _, ...design }) => design);
    expect(blockArgsIssues(data)).toEqual([]);
  });
});
