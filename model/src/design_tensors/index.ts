// The design tensors Samples & Data publishes: tensor_derivation STEP 2 (structure from the design
// graph) and STEP 3 (labels from the metadata table), as JSON in the shape analysis blocks read
// (spec draft "Each tensor is a JSON object with a fixed shape", schemaVersion 1). Each tensor
// carries its label; splitting labels out to save reruns is left for later.
import type { DSAny, MTColumn, PlId } from "@platforma-open/milaboratories.samples-and-data.kind";
import type { DesignApplied, DesignDraft, DesignMaterial, ExperimentDesign } from "../args";
import { designLabel } from "../args";
import { derive, type Graph, type Material } from "./derive";
import {
  endLabel,
  labelTensors,
  type Column,
  type Label,
  type Labelled,
  type Table,
} from "./labels";
import type { Compare } from "./natural";
import { compareLists, naturalCompare } from "./natural";
import type { Position, TensorSources, Tensors } from "./tensors";
import { inferTensors } from "./tensors";

/** Natural-order string compare, as the design tensors sort. */
export { naturalCompare } from "./natural";

export const TENSOR_COLUMN_NAME = "pl7.app/design/tensors";

type Base = {
  schemaVersion: 1;
  datasets: string[];
  /** STEP 3 label, its values in the same group order as the tensor. */
  label: Label;
};
export type TensorJson =
  | (Base & {
      type: "trajectory";
      positions: string[][];
      /** Per position, the id of the partition it is a piece of. */
      pieceOf: (string | null)[];
    })
  | (Base & { type: "partition" | "recurrence"; positions: string[][] })
  | (Base & {
      type: "panel";
      /** `material` is the anchor's material id. */
      anchor: { material: string; reads: string[] };
      /** One arm per separation; `material` is the one that was cut, as `anchor.material` is. */
      arms: { material: string; positions: string[][]; trajectories: string[] }[];
    });

export type DesignPosition = string[];
export type DesignTrajectory = {
  positions: DesignPosition[];
  /** Per position, the id in `partitions` it is a piece of. */
  pieceOf: (string | null)[];
};
export type DesignPartition = { positions: DesignPosition[] };
export type DesignPanel = {
  /** `material` is the anchor's material id; its name is in `labels.materials`. */
  anchor: { material: string; reads: DesignPosition };
  /** One arm per separation; `material` is the one that was cut. `trajectories` are ids in `trajectories`. */
  arms: { material: string; positions: DesignPosition[]; trajectories: string[] }[];
};
export type DesignRecurrence = { positions: DesignPosition[] };
/** Everything meant for a reader. Nothing here changes a number, so a rename stops at this section. */
export type DesignLabels = {
  /** Material id -> the name the design gives it, where it has one. */
  materials: Record<string, string>;
  trajectories: Record<string, Label>;
  partitions: Record<string, Label>;
  panels: Record<string, Label>;
  recurrence?: Label;
};
/** One experiment design, the whole of it, as it lives in the result pool. */
export type ExperimentDesignData = {
  schemaVersion: 1;
  trajectories: Record<string, DesignTrajectory>;
  partitions: Record<string, DesignPartition>;
  panels: Record<string, DesignPanel>;
  recurrence: DesignRecurrence | null;
  labels: DesignLabels;
};

/** The spec the design is published under. */
export const DESIGN_OBJECT_NAME = "pl7.app/design";

/** The block data the derivation reads. */
export type DesignSource = {
  sampleIds: PlId[];
  sampleLabels: Record<PlId, string>;
  metadata: MTColumn[];
  datasets: DSAny[];
};

/** Metadata column names as the design tools show them: trimmed, unnamed and repeated ones told apart. */
export function columnNames(columns: MTColumn[]): string[] {
  const base = columns.map((column) =>
    column.label.trim() === "" ? "Unnamed column" : column.label.trim(),
  );
  return base.map((name, index) => {
    const repeat = base.slice(0, index).filter((other) => other === name).length;
    return repeat === 0 ? name : `${name} (${repeat + 1})`;
  });
}

/** The metadata as STEP 3 reads it: sample id -> column -> value, '' when blank. */
function metadataTable(source: DesignSource): Table {
  const names = columnNames(source.metadata);
  return new Map(
    source.sampleIds.map((id) => [
      id,
      Object.fromEntries(
        source.metadata.map((column, index) => [names[index]!, String(column.data[id] ?? "")]),
      ),
    ]),
  );
}

/** Sample ids a dataset holds data for. */
export function datasetSampleIds(dataset: DSAny): string[] {
  const content = dataset.content;
  return "sampleGroups" in content && content.sampleGroups
    ? Object.values(content.sampleGroups).flatMap((group) => Object.keys(group))
    : Object.keys(content.data);
}

/**
 * The dataset a design applies to and the samples it holds. One dataset, always: the one the
 * design picks, else the first. Each dataset is clonotyped on its own, so a design reaching across
 * two of them names positions that no analysis block can bring into one table, and the design is
 * simply not offered there. Scoping it here is what keeps that from being possible to build.
 *
 * A block with no datasets at all is the one exception: every sample stays in scope, so a design
 * drawn before any data arrives still reads.
 */
export function designScope(
  draft: Pick<DesignDraft, "datasetId">,
  source: Pick<DesignSource, "sampleIds" | "datasets">,
): { datasets: DSAny[]; sampleIds: Set<string> } {
  if (source.datasets.length === 0) return { datasets: [], sampleIds: new Set(source.sampleIds) };
  const dataset =
    source.datasets.find((candidate) => candidate.id === draft.datasetId) ?? source.datasets[0]!;
  const held = new Set(datasetSampleIds(dataset));
  return {
    datasets: [dataset],
    sampleIds: new Set(source.sampleIds.filter((id) => held.has(id))),
  };
}

/** A draft's materials plus every sample in scope, without parents out of scope, in id order. */
export function draftMaterials(draft: DesignDraft, sampleIds: Set<string>): DesignMaterial[] {
  const drawn = draft.materials.filter(
    (material) => !material.sequenced || sampleIds.has(material.id),
  );
  const drawnIds = new Set(drawn.map((material) => material.id));
  const implicit: DesignMaterial[] = Array.from(sampleIds.difference(drawnIds), (id) => ({
    id,
    sequenced: true,
  }));
  const materials = [...drawn, ...implicit];
  const known = new Set(materials.map((material) => material.id));
  return materials
    .map(({ from, ...material }) => {
      const parents = [from?.of ?? []]
        .flat()
        .filter((parent) => known.has(parent))
        .toSorted(naturalCompare);
      if (from === undefined || parents.length === 0) {
        return material;
      }
      return { ...material, from: { ...from, of: parents.length === 1 ? parents[0]! : parents } };
    })
    .toSorted((left, right) => naturalCompare(left.id, right.id));
}

/** The materials behind the orders a user can change, in the order shown: a cut material's pieces, the material each partition cut, and each recurrence part's members. */
export type DesignOrder = {
  pieces: Record<string, string[]>;
  cutMaterial: Record<string, string>;
  parts: string[][];
};

/** One design's tensors, labels and published object, derived from its draft. */
export type DerivedDesign = {
  tensors: Tensors;
  order: DesignOrder;
  labelled: Labelled;
  json: Record<string, TensorJson>;
  /** The same tensors as one object, which is what the block publishes. */
  design: ExperimentDesignData;
};

/** Derives one draft's tensors and labels. Throws when the graph is not a valid design. */
export function deriveDesign(draft: DesignDraft, source: DesignSource): DerivedDesign {
  const scope = designScope(draft, source);
  // derive breaks ties by the order it gets the materials in, so that order must not be storage order
  const stored = draftMaterials(draft, scope.sampleIds);
  const materials: Record<string, Material> = Object.fromEntries(
    stored.map((material) => [
      material.id,
      { ...(material.from !== undefined && { from: material.from }) },
    ]),
  );
  const sequenced = new Set(
    stored.filter((material) => material.sequenced).map((material) => material.id),
  );
  const graph = derive(materials, sequenced);
  const names = new Map(stored.map((material) => [material.id, material.name]));
  const labelOf = (id: string) => source.sampleLabels[id as PlId] ?? names.get(id) ?? id;
  const byLabel: Compare = (left, right) =>
    naturalCompare(labelOf(left), labelOf(right)) || naturalCompare(left, right);
  const rankIn = (listed: string[]): Rank => {
    const at = new Map(listed.map((id, index) => [id, index]));
    return (id) => at.get(id) ?? listed.length;
  };
  const { tensors, ids, order } = orderTensors(inferTensors(graph), {
    materials: byLabel,
    pieces: (parent) => rankIn(draft.pieceOrder[parent] ?? []),
    parts: rankIn(draft.partOrder),
  });
  const table = metadataTable(source);
  const labelled = labelTensors(tensors, table);
  const labels = labelsById(labelled, table, ids);
  const base = (id: string): Base => ({
    schemaVersion: 1,
    datasets: scope.datasets.map((dataset) => dataset.id),
    label: labels[id]!,
  });
  const json = toJson(graph, tensors, ids, base);
  return { tensors, order, labelled, json, design: toDesign(json, names) };
}

/** What Apply stores for a draft: the draft, the samples its tensors name with their labels, and the published data. */
export function applyDesign(draft: DesignDraft, source: DesignSource): DesignApplied {
  const derived = deriveDesign(draft, source);
  const samples = Array.from(
    new Set(
      Object.values(derived.json).flatMap((tensor) =>
        (tensor.type === "panel"
          ? [...tensor.arms.flatMap((arm) => arm.positions), tensor.anchor.reads]
          : tensor.positions
        ).flat(),
      ),
    ),
  ).sort();
  const labels = Object.fromEntries(
    samples.map((id) => [id, source.sampleLabels[id as PlId] ?? ""]),
  );
  return { draft, samples, labels, data: derived.design };
}

const key = (p: string[]) => JSON.stringify([...p].sort());

type TensorIds = {
  trajectories: string[];
  partitions: string[];
  panels: string[];
  recurrences: string[];
};

type Rank = (id: string) => number;

function orderTensors(
  derived: Tensors & { sources: TensorSources },
  order: { materials: Compare; pieces: (parent: string) => Rank; parts: Rank },
): { tensors: Tensors; ids: TensorIds; order: DesignOrder } {
  const sortPosition = (position: Position) => position.toSorted(order.materials);
  const byMaterials = compareLists(order.materials);
  const holding = (positions: Position[]) => sortPosition(positions.flat());
  const trajectories = derived.trajectories
    .map((positions) => positions.map(sortPosition))
    .sort((left, right) => byMaterials(left.at(-1)!, right.at(-1)!));
  const partitions = derived.sources.partitions
    .map((source, at) => {
      const rank = order.pieces(source.parent);
      const pieces = source.pieces
        .map((piece, slot) => ({ piece, position: sortPosition(derived.partitions[at]![slot]!) }))
        .sort(
          (left, right) =>
            rank(left.piece) - rank(right.piece) ||
            byMaterials(left.position, right.position) ||
            order.materials(left.piece, right.piece),
        );
      return {
        parent: source.parent,
        pieces,
        holding: holding(pieces.map((piece) => piece.position)),
      };
    })
    .sort(
      (left, right) =>
        byMaterials(left.holding, right.holding) || order.materials(left.parent, right.parent),
    );
  const panels = derived.panels
    .map((panel) => {
      const arms = Object.entries(panel.arms)
        .map(([material, positions]) => ({
          material,
          positions: positions.map(sortPosition),
          holding: holding(positions),
        }))
        .sort(
          (left, right) =>
            byMaterials(left.holding, right.holding) ||
            order.materials(left.material, right.material),
        );
      return {
        anchor: panel.anchor,
        reads: sortPosition(panel.reads),
        arms,
        holding: holding([panel.reads, ...arms.map((arm) => arm.holding)]),
      };
    })
    .sort(
      (left, right) =>
        byMaterials(left.holding, right.holding) || order.materials(left.anchor, right.anchor),
    );
  const parts = (derived.recurrences[0] ?? [])
    .map((position, at) => {
      const members = derived.sources.recurrenceParts[at]!.toSorted(
        (left, right) => order.parts(left) - order.parts(right) || order.materials(left, right),
      );
      return { position: sortPosition(position), members, rank: order.parts(members[0]!) };
    })
    .sort((left, right) => left.rank - right.rank || byMaterials(left.position, right.position));

  const ids: TensorIds = {
    trajectories: trajectories.map(
      (positions) => `trajectory:${positions.at(-1)!.toSorted(naturalCompare).join("+")}`,
    ),
    partitions: partitions.map((partition) => `partition:${partition.parent}`),
    panels: panels.map((panel) => `panel:${panel.anchor}`),
    recurrences: parts.length > 0 ? ["recurrence"] : [],
  };
  const all = Object.values(ids).flat();
  const repeated = all.find((id, at) => all.indexOf(id) !== at);
  if (repeated !== undefined) {
    throw new Error(`Two tensors have the id ${repeated}.`);
  }

  return {
    tensors: {
      trajectories,
      partitions: partitions.map((partition) => partition.pieces.map((piece) => piece.position)),
      panels: panels.map((panel) => ({
        anchor: panel.anchor,
        reads: panel.reads,
        arms: Object.fromEntries(panel.arms.map((arm) => [arm.material, arm.positions])),
      })),
      recurrences: parts.length > 0 ? [parts.map((part) => part.position)] : [],
    },
    ids,
    order: {
      pieces: Object.fromEntries(
        partitions.map((partition) => [
          partition.parent,
          partition.pieces.map((piece) => piece.piece),
        ]),
      ),
      cutMaterial: Object.fromEntries(
        partitions.map((partition, at) => [ids.partitions[at]!, partition.parent]),
      ),
      parts: parts.map((part) => part.members),
    },
  };
}

function toJson(
  graph: Graph,
  tensors: Tensors,
  ids: TensorIds,
  base: (id: string) => Base,
): Record<string, TensorJson> {
  // partitions first: trajectories point at them
  const partitions = tensors.partitions.map((positions, at) => {
    const id = ids.partitions[at]!;
    return [id, { ...base(id), type: "partition" as const, positions }] as const;
  });
  const partitionOf = new Map(
    partitions.flatMap(([id, partition]) =>
      partition.positions
        .filter((position) => position.length > 0)
        .map((position) => [key(position), id] as const),
    ),
  );

  const trajectories = tensors.trajectories.map((positions, at) => {
    const id = ids.trajectories[at]!;
    const pieceOf = positions.map((position) => partitionOf.get(key(position)) ?? null);
    return [id, { ...base(id), type: "trajectory" as const, positions, pieceOf }] as const;
  });

  const panels = tensors.panels.map((panel, at) => {
    const id = ids.panels[at]!;
    const arms = Object.entries(panel.arms).map(([material, positions]) => {
      const keys = new Set(
        positions.filter((position) => position.length > 0).map((position) => key(position)),
      );
      const through = trajectories
        .filter(([, trajectory]) =>
          trajectory.positions.some((position) => keys.has(key(position))),
        )
        .map(([trajectoryId]) => trajectoryId);
      return { material, positions, trajectories: through };
    });
    return [
      id,
      {
        ...base(id),
        type: "panel" as const,
        anchor: { material: panel.anchor, reads: panel.reads },
        arms,
      },
    ] as const;
  });

  const recurrences = tensors.recurrences.map((positions, at) => {
    const id = ids.recurrences[at]!;
    return [id, { ...base(id), type: "recurrence" as const, positions }] as const;
  });
  return Object.fromEntries([...partitions, ...trajectories, ...panels, ...recurrences]);
}

/**
 * The design as one object for the result pool: four sections by type, and every name in `labels`.
 * A reference says which section it points into, so nothing has to read a type out of an id, and a
 * rename touches `labels` alone.
 */
export function toDesign(
  json: Record<string, TensorJson>,
  materials: Map<string, string | undefined>,
): ExperimentDesignData {
  const out: ExperimentDesignData = {
    schemaVersion: 1,
    trajectories: {},
    partitions: {},
    panels: {},
    recurrence: null,
    labels: { materials: {}, trajectories: {}, partitions: {}, panels: {} },
  };
  const panels: (TensorJson & { type: "panel" })[] = [];
  for (const [id, tensor] of Object.entries(json)) {
    if (tensor.type === "trajectory") {
      const { positions, pieceOf } = tensor;
      out.trajectories[id] = { positions, pieceOf };
      out.labels.trajectories[id] = tensor.label;
    } else if (tensor.type === "partition") {
      out.partitions[id] = { positions: tensor.positions };
      out.labels.partitions[id] = tensor.label;
    } else if (tensor.type === "panel") {
      out.panels[id] = { anchor: tensor.anchor, arms: tensor.arms };
      out.labels.panels[id] = tensor.label;
      panels.push(tensor);
    } else {
      out.recurrence = { positions: tensor.positions };
      out.labels.recurrence = tensor.label;
    }
  }
  for (const [id, name] of materials)
    if (name !== undefined && name !== id) out.labels.materials[id] = name;
  // An arm is identified by the material it was cut from, so a reader needs a name for that
  // id. A separation drawn on the canvas is often an unnamed node, but the panel's axis
  // already tells its arms apart, so fall back to what it says about this one. The design's
  // own name wins, which is why this runs last.
  for (const panel of panels) {
    const axis = panel.label.axes[0];
    if (axis === undefined) continue;
    panel.arms.forEach((arm, at) => {
      if (out.labels.materials[arm.material] !== undefined) return;
      const name = (axis.values[at] ?? []).filter((cell) => cell !== "").join(" · ");
      if (name !== "") out.labels.materials[arm.material] = name;
    });
  }
  return out;
}

/**
 * The one axis a tensor is published with. STEP 3 keeps every smallest set of columns that tells
 * the groups apart, and a table often has several; the fewest blank cells wins, since a blank
 * means "this step had not happened yet" and names nothing. Ties keep the earlier set.
 */
export function oneAxis(label: Label): Label {
  if (label.axes.length < 2) return label;
  const blanks = (axis: Column) =>
    axis.values.reduce((n, cells) => n + (cells?.filter((cell) => cell === "").length ?? 0), 0);
  return { ...label, axes: [label.axes.reduce((a, b) => (blanks(b) < blanks(a) ? b : a))] };
}

/** Labels by tensor id, with the same ids and group order as toJson. */
function labelsById(labelled: Labelled, table: Table, ids: TensorIds): Record<string, Label> {
  const partitions = labelled.partitions.map(
    (partition, at) => [ids.partitions[at]!, oneAxis(partition.label)] as const,
  );
  // the end point is read again against the one axis published, so the columns dropped with the
  // other axes still name it
  const trajectories = labelled.trajectories.map((trajectory, at) => {
    const label = oneAxis(trajectory.label);
    return [
      ids.trajectories[at]!,
      { ...label, end: endLabel(trajectory.tensor, table, label) },
    ] as const;
  });
  const panels = labelled.panels.map(
    (panel, at) => [ids.panels[at]!, oneAxis(panel.label)] as const,
  );
  const recurrences = labelled.recurrences.map(
    (recurrence, at) => [ids.recurrences[at]!, oneAxis(recurrence.label)] as const,
  );
  return Object.fromEntries([...partitions, ...trajectories, ...panels, ...recurrences]);
}

/** One design, ready to publish: the object plus what the pool needs to show it. */
export type DesignObject = {
  id: string;
  /** Becomes pl7.app/label on the object's spec. */
  label: string;
  /** Every sample the design names, so a block can tell which data covers it. */
  samples: string[];
  data: ExperimentDesignData;
};

/** The designs this block publishes: each applied one, as Apply stored it. */
export function designObjects(designs: ExperimentDesign[]): DesignObject[] {
  return designs
    .map((design, index) => {
      if (design.applied === undefined) {
        return undefined;
      }
      return {
        id: design.id,
        label: designLabel(design, index),
        samples: design.applied.samples,
        data: design.applied.data,
      };
    })
    .filter((object) => object !== undefined);
}

/** One tensor as the viewer lists it: its groups in order, named by their labels. */
export type TensorRow = {
  id: string;
  type: TensorJson["type"];
  /** The label columns the groups differ by, `Round` or `Antigen+Arm`; empty when none. */
  by: string;
  /** Per group (position, or panel arm): its name and the sample labels in it. */
  groups: { name: string; samples: string[] }[];
  /** True of every position of this tensor, as `Antigen: PSMA`. Empty when nothing is. */
  constant: [string, string][];
  /** Trajectories: what names the last position, and so which arm the comparison is on. */
  end: [string, string][];
  /** Columns that change inside the tensor without telling its groups apart, `Antigen: FP8v1`. */
  varies: [string, string][];
  /** Trajectories only: the panel arms it runs through, named as the panel names them. */
  arms: string[];
  /** The same arms with their panel, since two panels can name an arm alike (VH and VL). */
  armKeys: string[];
  /** Sample ids in the tensor, a panel's anchor included, for highlighting it in the graph. */
  members: string[];
};

/** What the label calls group `k`, from every axis it has. */
function groupName(label: Label, k: number): string {
  return label.axes
    .map((axis) => axis.values[k]?.filter((cell) => cell !== "").join(" · ") ?? "")
    .filter((value) => value !== "")
    .join(" · ");
}

/** The design's tensors for the viewer, with sample labels for sample ids. */
/** Per trajectory, the panel arms it runs through, named as the panel names them. */
function armsByTrajectory(
  json: Record<string, TensorJson>,
): Map<string, { name: string; key: string }[]> {
  const out = new Map<string, { name: string; key: string }[]>();
  for (const [panelId, tensor] of Object.entries(json)) {
    if (tensor.type !== "panel") continue;
    tensor.arms.forEach((arm, slot) => {
      const found = {
        name: groupName(tensor.label, slot) || arm.material,
        key: `${panelId}/${arm.material}`,
      };
      for (const id of arm.trajectories) out.set(id, [...(out.get(id) ?? []), found]);
    });
  }
  return out;
}

export function designTensorRows(
  derived: DerivedDesign,
  sampleLabels: Record<string, string>,
): TensorRow[] {
  const arms = armsByTrajectory(derived.json);
  return Object.entries(derived.json).map(([id, tensor]) => {
    const label = tensor.label;
    const members =
      tensor.type === "panel" ? tensor.arms.map((arm) => arm.positions.flat()) : tensor.positions;
    const groups = members.map((samples, slot) => {
      const samplesShown = samples.map((sample) => sampleLabels[sample] ?? sample);
      const name = [groupName(label, slot), samplesShown.join(", "), "(not sequenced)"].find(
        (candidate) => candidate !== "",
      )!;
      return { name, samples: samplesShown };
    });
    return {
      id,
      type: tensor.type,
      by: label.axes.map((axis) => axis.cols.join("+")).join(", "),
      groups,
      constant: label.constant,
      end: tensor.type === "trajectory" ? label.end : [],
      // what sets sibling tensors of the same shape apart, once the axis is one set of columns
      varies: label.mixed.map((axis) => [
        axis.cols.join("+"),
        [
          ...new Set(axis.values.flatMap((cells) => cells ?? []).filter((cell) => cell !== "")),
        ].join(" \u00b7 "),
      ]),
      arms: (arms.get(id) ?? []).map((arm) => arm.name),
      armKeys: (arms.get(id) ?? []).map((arm) => arm.key),
      members: [...(tensor.type === "panel" ? tensor.anchor.reads : []), ...members.flat()],
    };
  });
}
