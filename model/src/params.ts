import type { BlockParams } from "@platforma-open/milaboratories.samples-and-data.kind";
import { isGroupedDataset } from "./args";
import type { BlockData, DSAny, DSContent, MTColumn } from "./args";

/**
 * Derives the params a project exported as a template hands the block it seeds —
 * the inverse of {@link applyParams}.
 *
 * The study's setup travels, its data does not: every dataset and every metadata
 * column goes as configured, emptied of everything keyed by sample or by group.
 * The block the template seeds is the study as it was set up, waiting for its
 * files — the user re-adds data into the datasets that were already there, in
 * place of rebuilding them.
 *
 * Data is dropped whether or not it could travel. A file is portable only when
 * it is a storage reference (`index://` names a `{storageId, path}` any
 * installation carrying that storage can resolve, while `upload://` carries a
 * local path signed with the installation's own secret), so carrying files
 * would make a template mean one thing for one study and another for the next.
 * Samples go with the files that produced them, so `sampleIds` and
 * `sampleLabels` stay behind too — a sample without its file is a row with
 * metadata and no data, for the user to delete.
 */
export function deriveTemplateParams(data: BlockData): BlockParams {
  return {
    datasets: data.datasets.map(stripDatasetData),
    metadata: data.metadata.map(stripColumnValues),
    sampleLabelColumnLabel: data.sampleLabelColumnLabel,
  };
}

/** What the sample column is called until the user or the params name it. */
export const DEFAULT_SAMPLE_LABEL_COLUMN_LABEL = "Sample";

/**
 * Puts params onto block data — the inverse of {@link deriveTemplateParams}. A block created
 * from params gets them on top of its defaults; a block reconfigured by them gets them on top
 * of its current data.
 *
 * The datasets and metadata columns are the params' own: the ones they list, in their order,
 * each configured as they say. What a dataset or column holds per sample or per group — files,
 * sample groups, barcode rules, column values — stays with the item of the same id, because
 * the projection drops it. Params that bring such data for an item (files a template could
 * carry) set it in place of what was there. An item whose dataset type or value type the
 * params change keeps nothing: data of the old type does not fit the new one.
 *
 * `sampleLabelColumnLabel` is described by the params, so absent it is the default. The sample
 * list, the sample labels and the prerun file queues are never projected, so params that leave
 * them out say nothing about them and the data keeps its own. Import scaffolding and
 * experiment designs are not in the params at all and are kept.
 */
export function applyParams(data: BlockData, params: BlockParams): BlockData {
  const datasets = new Map(data.datasets.map((ds) => [ds.id, ds]));
  const columns = new Map(data.metadata.map((column) => [column.id, column]));
  return {
    ...data,
    datasets: (params.datasets ?? []).map((ds) => keepDatasetData(ds, datasets.get(ds.id))),
    metadata: (params.metadata ?? []).map((column) =>
      keepColumnValues(column, columns.get(column.id)),
    ),
    sampleLabelColumnLabel: params.sampleLabelColumnLabel ?? DEFAULT_SAMPLE_LABEL_COLUMN_LABEL,
    sampleIds: params.sampleIds ?? data.sampleIds,
    sampleLabels: params.sampleLabels ?? data.sampleLabels,
    h5adFilesToPreprocess: params.h5adFilesToPreprocess ?? data.h5adFilesToPreprocess,
    seuratFilesToPreprocess: params.seuratFilesToPreprocess ?? data.seuratFilesToPreprocess,
  };
}

// Internals

/**
 * Strips everything a dataset holds per sample or per group, keeping how the
 * dataset is configured: its type, read indices, tag names, barcode tags, xsv
 * flavour, sample column name.
 */
function stripDatasetData(ds: DSAny): DSAny {
  const grouped = isGroupedDataset(ds);
  return {
    ...ds,
    // Cleared by name, not per dataset kind: the group fields exist only on
    // grouped datasets and the rules only on multiplexed ones, so they are
    // spread in conditionally and the union is restored by the one cast.
    content: {
      ...ds.content,
      data: {},
      ...(grouped ? { sampleGroups: undefined, groupLabels: {} } : {}),
      ...(ds.content.type === "MultiplexedFastq" ? { barcodeRules: [] } : {}),
    } as DSContent,
  };
}

/** Strips a metadata column's values, which are keyed by sample. */
function stripColumnValues(column: MTColumn): MTColumn {
  return { ...column, data: {} };
}

/**
 * The dataset the params describe, holding the per-sample and per-group data of `kept`, the
 * dataset of the same id in the data — the same fields {@link stripDatasetData} clears. Params
 * that bring files are taken whole, since the groups, labels and rules belong to those files;
 * without files, each of the other fields is taken on its own (new barcode rules, say, set the
 * rules and the rest stays with `kept`).
 */
function keepDatasetData(ds: DSAny, kept: DSAny | undefined): DSAny {
  if (kept === undefined || kept.content.type !== ds.content.type) return ds;
  if (hasEntries(ds.content.data)) return ds;
  return {
    ...ds,
    // Both contents are of one dataset kind, checked above; the union is restored by the cast,
    // as in `stripDatasetData`.
    content: {
      ...ds.content,
      data: kept.content.data,
      ...(isGroupedDataset(ds) && isGroupedDataset(kept)
        ? {
            sampleGroups: givenOrKept(ds.content.sampleGroups, kept.content.sampleGroups),
            groupLabels: givenOrKept(ds.content.groupLabels, kept.content.groupLabels),
          }
        : {}),
      ...(ds.content.type === "MultiplexedFastq" && kept.content.type === "MultiplexedFastq"
        ? { barcodeRules: givenOrKept(ds.content.barcodeRules, kept.content.barcodeRules) }
        : {}),
    } as DSContent,
  };
}

/** The column the params describe, holding the values of `kept`, the column of the same id. */
function keepColumnValues(column: MTColumn, kept: MTColumn | undefined): MTColumn {
  if (kept === undefined || kept.valueType !== column.valueType || hasEntries(column.data))
    return column;
  return { ...column, data: kept.data } as MTColumn;
}

/** What the params give when it has entries, else what was kept; empty is what stripping leaves. */
function givenOrKept<T extends object | undefined>(given: T, kept: T): T {
  return hasEntries(given) ? given : kept;
}

/** Whether a record or list holds anything; `undefined` holds nothing. */
function hasEntries(value: object | undefined): boolean {
  return value !== undefined && Object.keys(value).length > 0;
}
