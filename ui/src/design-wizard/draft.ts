import type {
  DesignDraft,
  DesignWizardAnswers,
  DesignWizardColumn,
  PlId,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { arrowsOf, needsEntry } from "../design-canvas/arrows";
import { layered } from "../design-canvas/layered";
import { syncSamples } from "../design-canvas/sync";
import type { ColumnB, ConfigB } from "./lineage";
import { buildDesign } from "./lineage";
import { baselineCandidates, distinctValues, suggestB } from "./suggest";
import { naturalOrder, type Table } from "./table";
import type { Sample } from "./toDesign";
import { designMaterials, wizardTable } from "./toDesign";

/** The wizard's table of the samples, with the value orders the answers set. */
export const answersTable = (samples: Sample[], columns: string[], answers: DesignWizardAnswers) =>
  wizardTable("", columns, samples, answers.orders);

const stored = ({ baseline, libraryBy, ...rest }: ColumnB): DesignWizardColumn => ({
  ...rest,
  ...(baseline !== undefined && { baseline: [...baseline] }),
  ...(libraryBy !== undefined && { libraryBy: [...libraryBy] }),
});

/** The answers the table alone suggests. */
export function suggestedAnswers(samples: Sample[], columns: string[]): DesignWizardAnswers {
  const table = wizardTable("", columns, samples, {});
  const config = suggestB(table);
  return {
    columns: Object.entries(config.columns).map(([column, answer]) => ({
      column,
      answer: stored(answer),
    })),
    orders: suggestedOrders(table, config),
  };
}

/**
 * A series whose input round carries no number, such as `Library`, would leave the column with
 * nothing to sort by and fall back to the order the rows were met in. Suggesting the order puts
 * that value first and the numbered rounds after it, where the wizard shows it and the user can
 * drag it.
 */
function suggestedOrders(table: Table, config: ConfigB): Record<string, string[]> {
  const orders: Record<string, string[]> = {};
  for (const [column, answer] of Object.entries(config.columns)) {
    if (answer.role !== "series") continue;
    const first = baselineCandidates(table, column);
    if (first.length === 0) continue;
    const rest = distinctValues(table, column).filter((value) => !first.includes(value));
    orders[column] = [...first, ...naturalOrder(rest)];
  }
  return orders;
}

/** The drawing the answers describe: connected nodes in layers, unconnected samples in a grid below. Throws when they make no design. */
export function wizardDraft(
  samples: Sample[],
  columns: string[],
  answers: DesignWizardAnswers,
  datasetId?: PlId,
): DesignDraft {
  const config: ConfigB = {
    columns: Object.fromEntries(
      answers.columns.map(({ column, answer }) => [column, answer as ColumnB]),
    ),
  };
  const all = designMaterials(buildDesign(answersTable(samples, columns, answers), config));
  const materials = all.filter(needsEntry);
  const connected = new Set(
    arrowsOf({ materials }).flatMap((arrow) => [arrow.parent, arrow.child]),
  );
  const draft: DesignDraft = {
    materials,
    layout: layered(
      all
        .filter((material) => !material.sequenced || connected.has(material.id))
        .map((material) => material.id),
      { materials },
    ),
    pieceOrder: {},
    partOrder: [],
    ...(datasetId !== undefined && { datasetId }),
    wizard: answers,
  };
  return syncSamples(
    draft,
    samples.map((sample) => sample.id),
  );
}
