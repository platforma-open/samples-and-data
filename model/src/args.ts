import type { ImportFileHandle } from "@platforma-sdk/model";
import type { DesignObject, ExperimentDesignData } from "./design_tensors";
import type {
  DSAny,
  DSGrouped,
  MTColumn,
  PlId,
} from "@platforma-open/milaboratories.samples-and-data.kind";

// The dataset and metadata shapes are the block's init-params contract, so they
// are declared by the kind and re-exported here: the model depends on the kind,
// never the other way round, and every existing `from "...model"` import keeps
// resolving.
export * from "@platforma-open/milaboratories.samples-and-data.kind";

// Block-local rule id generator. Avoids `uniquePlId` / `crypto.randomUUID`
// because the model migration step runs in a sandbox without the Web Crypto
// API. Ten base36 random chars — these ids never leave the block.
export function makeRuleId(): string {
  return Math.random().toString(36).slice(2, 12);
}

export function isGroupedDataset(ds: DSAny): ds is DSGrouped {
  return (
    ds.content.type === "BulkCountMatrix" ||
    ds.content.type === "MultiSampleH5AD" ||
    ds.content.type === "MultiplexedFastq" ||
    ds.content.type === "MultiSampleSeurat" ||
    ds.content.type === "MultiSampleXsv"
  );
}

export type LegacyBlockArgs = {
  sampleIds: PlId[];
  sampleLabelColumnLabel: string;
  sampleLabels: Record<PlId, string>;
  metadata: MTColumn[];
  datasets: DSAny[];
  h5adFilesToPreprocess: ImportFileHandle[];
  seuratFilesToPreprocess: ImportFileHandle[];
  metadataUploadHandle?: ImportFileHandle;
};

export type LegacyBlockUiState = {
  suggestedImport: boolean;
};

export type BlockDataV20260427 = {
  datasets: DSAny[];
  metadata: MTColumn[];
  sampleIds: PlId[];
  sampleLabelColumnLabel: string;
  sampleLabels: Record<PlId, string>;
  h5adFilesToPreprocess: ImportFileHandle[];
  seuratFilesToPreprocess: ImportFileHandle[];
  metadataUploadHandle?: ImportFileHandle;
  suggestedImport: boolean;
};

/**
 * The kind of an arrow into a material. Four words, and each is one kind of edge:
 *   portion  all of it, the same material at the same moment
 *   later    a later state of it: a round, a timepoint, a passage
 *   slice    one piece of a division of it
 *   remade   a new library built from its reads
 * Nothing says which kind of later, because nothing downstream reads it: what tells
 * a round from a timepoint belongs in the metadata, where the labels can see it.
 */
export type DesignEdge = { part: "portion" | "later" | "slice" | "remade" };

/** How a design material was made; all `slice` children of one parent are one cut, and several parents merge only as `portion`. */
export type DesignMaterialFrom = DesignEdge & { of: string | string[] };

/** One material of the experiment design. A sequenced one references a sample by its id; labels come from the metadata table. */
export type DesignMaterial = {
  id: string;
  sequenced: boolean;
  name?: string;
  from?: DesignMaterialFrom;
};

/** The design wizard's answer for one metadata column (the wizard's `ColumnB`). */
export type DesignWizardColumn = {
  role: string;
  baseline?: string[];
  /** What moving along this column did to the material. The UI asks it as "a selected
   *  part went on" (`slice`) or "sampled again from the same subject" (`later`). */
  part?: "slice" | "later";
  carry?: string;
  remadeFrom?: "last" | "virtual";
  libraryBy?: string[];
};

/**
 * The design wizard's answers, kept so the wizard reopens where the user left it. Columns are a
 * list because their order matters (it breaks ties and sets nesting) and stored maps lose key order.
 */
export type DesignWizardAnswers = {
  columns: { column: string; answer: DesignWizardColumn }[];
  /** Value orders the user set for rounds and generations, by column. */
  orders: Record<string, string[]>;
};

/** Where a node sits; array order is z-order, last on top. */
export type DesignPlace = { id: string; x: number; y: number };

/** The design as drawn; a sample of its dataset with no `materials` entry is unconnected. */
export type DesignDraft = {
  materials: DesignMaterial[];
  layout: DesignPlace[];
  /** Per parent, the order of its slice children. */
  pieceOrder: Record<string, string[]>;
  /** Order of disconnected parts: material ids; a part ranks by its earliest listed member. */
  partOrder: string[];
  /** The dataset the design applies to; absent means the first one. */
  datasetId?: PlId;
  wizard?: DesignWizardAnswers;
};

/** A draft with nothing drawn yet. */
export function emptyDraft(): DesignDraft {
  return { materials: [], layout: [], pieceOrder: {}, partOrder: [] };
}

/** What Apply stored: the draft, the samples it covered with their labels then, and the derived data the block publishes. */
export type DesignApplied = {
  draft: DesignDraft;
  samples: string[];
  labels: Record<string, string>;
  data: ExperimentDesignData;
};

/** One experiment design, drawn on its own page. An empty label shows a placeholder name. */
export type ExperimentDesign = {
  id: PlId;
  label: string;
  draft: DesignDraft;
  applied?: DesignApplied;
};

/** The placeholder name of the design at `index` in the list. */
export const designPlaceholder = (index: number) => `Design ${index + 1}`;

/** The name a design shows: its label, or its placeholder name. */
export function designLabel(design: Pick<ExperimentDesign, "label">, index: number) {
  if (design.label.trim() === "") {
    return designPlaceholder(index);
  }
  return design.label;
}

/**
 * V20260428 only differs from V20260427 in `DSContentMultiplexedFastq`, which
 * gains `barcodeTags` and `barcodeRules`. Top-level shape is identical;
 * dataset-level upgrade is performed in `DataModelBuilder.migrate`.
 */
export type BlockDataV20260428 = BlockDataV20260427;

/** A CSV/TSV file whose header the prerun reads, with the separator and compression its name implies. */
export type XsvFileToPreprocess = {
  file: ImportFileHandle;
  xsvType: "csv" | "tsv";
  gzipped: boolean;
};

/** V20261116 adds the queue of CSV/TSV files whose header the prerun reads (Multisample CSV/TSV), and the optional `designs`. Only an applied design reaches the args, as stored at Apply. */
export type BlockDataV20261116 = BlockDataV20260428 & {
  xsvFilesToPreprocess: XsvFileToPreprocess[];
  designs?: ExperimentDesign[];
};

/** A picked samplesheet and the datasets of the import dialog that picked it. */
export type SamplesheetUpload = {
  handle: ImportFileHandle;
  datasetIds: PlId[];
};

/** V20261123 adds the samplesheet upload, so a samplesheet can come from any storage the file dialog offers. */
export type BlockDataV20261123 = BlockDataV20261116 & {
  samplesheetUpload?: SamplesheetUpload;
};

export type BlockData = BlockDataV20261123;

export type BlockArgs = Pick<
  BlockData,
  "datasets" | "metadata" | "sampleLabelColumnLabel" | "sampleLabels"
> & {
  /** One object per design, each exported into the result pool as `pl7.app/design`. */
  designObjects: DesignObject[];
};

export type BlockPrerunArgs = Pick<
  BlockData,
  | "datasets"
  | "h5adFilesToPreprocess"
  | "seuratFilesToPreprocess"
  | "xsvFilesToPreprocess"
  | "metadataUploadHandle"
> & {
  samplesheetUploadHandle?: ImportFileHandle;
};
