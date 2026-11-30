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
import { suggestB } from "./suggest";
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
  const config = suggestB(wizardTable("", columns, samples, {}));
  return {
    columns: Object.entries(config.columns).map(([column, answer]) => ({
      column,
      answer: stored(answer),
    })),
    orders: {},
  };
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
    anchors: {},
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
