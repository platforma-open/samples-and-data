// The design tensors Samples & Data publishes: tensor_derivation STEP 2 (structure from the design
// graph) and STEP 3 (labels from the metadata table), as JSON in the shape analysis blocks read
// (spec draft "Each tensor is a JSON object with a fixed shape", schemaVersion 1). Each tensor
// carries its label; splitting labels out to save reruns is left for later.
import type { DSAny, MTColumn, PlId } from "@platforma-open/milaboratories.samples-and-data.kind";
import type { ExperimentDesign } from "../args";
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

export const TENSOR_COLUMN_NAME = "pl7.app/design/tensors";

/** What a step of a trajectory did: `round` and `timecourse` are later portions of a whole. */
export type StepKind = "selection" | "piece" | "portion" | "round" | "timecourse";
type Base = {
  schemaVersion: 1;
  designName: string;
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
      /** Per step between positions, what kind of step it is. */
      steps: StepKind[];
    })
  | (Base & { type: "partition" | "recurrence"; positions: string[][] })
  | (Base & {
      type: "panel";
      /** `material` is the anchor's material id. */
      anchor: { material: string; reads: string[] };
      /** In natural order of split name; `trajectories` are the ids of the trajectories through each arm. */
      arms: { split: string; positions: string[][]; trajectories: string[] }[];
    });

export type DesignPosition = string[];
export type DesignTrajectory = {
  positions: DesignPosition[];
  /** Per position, the id in `partitions` it is a piece of. */
  pieceOf: (string | null)[];
  /** Per step between positions, what kind of step it is. */
  steps: StepKind[];
};
export type DesignPartition = { positions: DesignPosition[] };
export type DesignPanel = {
  /** `material` is the anchor's material id; its name is in `labels.materials`. */
  anchor: { material: string; reads: DesignPosition };
  /** In natural order of split name; `trajectories` are ids in `trajectories`. */
  arms: { split: string; positions: DesignPosition[]; trajectories: string[] }[];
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
  design: Pick<ExperimentDesign, "datasetIds">,
  source: Pick<DesignSource, "sampleIds" | "datasets">,
): { datasets: DSAny[]; sampleIds: Set<string> } {
  if (source.datasets.length === 0) return { datasets: [], sampleIds: new Set(source.sampleIds) };
  const picked = source.datasets.filter((dataset) => design.datasetIds?.includes(dataset.id));
  const scope = (picked.length > 0 ? picked : source.datasets).slice(0, 1);
  const held = new Set(scope.flatMap(datasetSampleIds));
  return { datasets: scope, sampleIds: new Set(source.sampleIds.filter((id) => held.has(id))) };
}

export type DerivedDesign = {
  designId: string;
  designName: string;
  tensors: Tensors;
  labelled: Labelled;
  json: Record<string, TensorJson>;
  /** The same tensors as one object, which is what the block publishes. */
  design: ExperimentDesignData;
};

/** Derives one design's tensors and labels. Throws when the graph is not a valid design. */
export function deriveDesign(
  design: ExperimentDesign,
  index: number,
  source: DesignSource,
): DerivedDesign {
  const scope = designScope(design, source);
  const present = scope.sampleIds;
  // derive breaks ties by the order it gets the materials in, so that order must not be storage order
  const stored = design.materials.toSorted((left, right) => naturalCompare(left.id, right.id));
  const materials: Record<string, Material> = Object.fromEntries(
    stored.map((material) => [
      material.id,
      { ...(material.from !== undefined && { from: material.from }) },
    ]),
  );
  const sequenced = new Set(
    stored
      .filter((material) => material.sequenced && present.has(material.id))
      .map((material) => material.id),
  );
  const graph = derive(materials, sequenced);
  const names = new Map(stored.map((material) => [material.id, material.name]));
  const labelOf = (id: string) => source.sampleLabels[id as PlId] ?? names.get(id) ?? id;
  const byLabel = (left: string, right: string) =>
    naturalCompare(labelOf(left), labelOf(right)) || naturalCompare(left, right);
  const { tensors, ids } = orderTensors(inferTensors(graph), {
    materials: byLabel,
    pieces: byLabel,
    parts: byLabel,
  });
  const table = metadataTable(source);
  const labelled = labelTensors(tensors, table);
  const designName = designLabel(design, index);
  const labels = labelsById(labelled, table, ids);
  const base = (id: string): Base => ({
    schemaVersion: 1,
    designName,
    datasets: scope.datasets.map((dataset) => dataset.id),
    label: labels[id]!,
  });
  const json = toJson(graph, tensors, ids, base);
  return {
    designId: design.id,
    designName,
    tensors,
    labelled,
    json,
    design: toDesign(json, names),
  };
}

const key = (p: string[]) => JSON.stringify([...p].sort());

type TensorIds = {
  trajectories: string[];
  partitions: string[];
  panels: string[];
  recurrences: string[];
};

function orderTensors(
  derived: Tensors & { sources: TensorSources },
  order: { materials: Compare; pieces: Compare; parts: Compare },
): { tensors: Tensors; ids: TensorIds } {
  const sortPosition = (position: Position) => position.toSorted(order.materials);
  const byMaterials = compareLists(order.materials);
  const byParts = compareLists(order.parts);
  const trajectories = derived.trajectories
    .map((positions, at) => ({
      positions: positions.map(sortPosition),
      end: derived.sources.trajectoryEnds[at]!.toSorted(order.materials),
    }))
    .sort((left, right) => byMaterials(left.end, right.end));
  const partitions = derived.sources.partitions
    .map((source, at) => ({
      ...source,
      pieces: source.pieces
        .map((piece, slot) => ({ piece, position: sortPosition(derived.partitions[at]![slot]!) }))
        .sort((left, right) => order.pieces(left.piece, right.piece)),
    }))
    .sort(
      (left, right) =>
        order.materials(left.parent, right.parent) || naturalCompare(left.split, right.split),
    );
  const panels = derived.panels
    .map((panel) => ({
      anchor: panel.anchor,
      reads: sortPosition(panel.reads),
      arms: Object.fromEntries(
        Object.entries(panel.arms).map(([arm, positions]) => [arm, positions.map(sortPosition)]),
      ),
    }))
    .sort((left, right) => order.materials(left.anchor, right.anchor));
  const parts = (derived.recurrences[0] ?? [])
    .map((position, at) => ({
      position: sortPosition(position),
      members: derived.sources.recurrenceParts[at]!.toSorted(order.parts),
    }))
    .sort((left, right) => byParts(left.members, right.members));

  const ids: TensorIds = {
    trajectories: trajectories.map(
      (trajectory) => `trajectory:${trajectory.end.toSorted(naturalCompare).join("+")}`,
    ),
    partitions: partitions.map((partition) => `partition:${partition.parent}/${partition.split}`),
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
      trajectories: trajectories.map((trajectory) => trajectory.positions),
      partitions: partitions.map((partition) => partition.pieces.map((piece) => piece.position)),
      panels,
      recurrences: parts.length > 0 ? [parts.map((part) => part.position)] : [],
    },
    ids,
  };
}

const armOrder = ([left]: [string, unknown], [right]: [string, unknown]) =>
  naturalCompare(left, right);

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
    const steps = positions
      .slice(1)
      .map((position, step) => stepKind(graph, positions[step]!, position, pieceOf[step + 1]!));
    return [id, { ...base(id), type: "trajectory" as const, positions, pieceOf, steps }] as const;
  });

  const panels = tensors.panels.map((panel, at) => {
    const id = ids.panels[at]!;
    const arms = Object.entries(panel.arms)
      .sort(armOrder)
      .map(([split, positions]) => {
        const keys = new Set(
          positions.filter((position) => position.length > 0).map((position) => key(position)),
        );
        const through = trajectories
          .filter(([, trajectory]) =>
            trajectory.positions.some((position) => keys.has(key(position))),
          )
          .map(([trajectoryId]) => trajectoryId);
        return { split, positions, trajectories: through };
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
  for (const [id, tensor] of Object.entries(json)) {
    if (tensor.type === "trajectory") {
      const { positions, steps, pieceOf } = tensor;
      out.trajectories[id] = { positions, steps, pieceOf };
      out.labels.trajectories[id] = tensor.label;
    } else if (tensor.type === "partition") {
      out.partitions[id] = { positions: tensor.positions };
      out.labels.partitions[id] = tensor.label;
    } else if (tensor.type === "panel") {
      out.panels[id] = { anchor: tensor.anchor, arms: tensor.arms };
      out.labels.panels[id] = tensor.label;
    } else {
      out.recurrence = { positions: tensor.positions };
      out.labels.recurrence = tensor.label;
    }
  }
  for (const [id, name] of materials)
    if (name !== undefined && name !== id) out.labels.materials[id] = name;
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
  const panels = labelled.panels.map((panel, at) => {
    // toJson sorts arms by name; labels follow the derivation's arm order
    const arms = Object.keys(panel.panel.arms);
    const order = Object.entries(panel.panel.arms)
      .sort(armOrder)
      .map(([arm]) => arms.indexOf(arm));
    const reorder = (column: Column): Column => ({
      cols: column.cols,
      values: order.map((slot) => column.values[slot]!),
    });
    return [
      ids.panels[at]!,
      oneAxis({
        ...panel.label,
        axes: panel.label.axes.map(reorder),
        mixed: panel.label.mixed.map(reorder),
      }),
    ] as const;
  });
  const recurrences = labelled.recurrences.map(
    (recurrence, at) => [ids.recurrences[at]!, oneAxis(recurrence.label)] as const,
  );
  return Object.fromEntries([...partitions, ...trajectories, ...panels, ...recurrences]);
}

function stepKind(graph: Graph, from: string[], to: string[], toPieceOf: string | null): StepKind {
  const target = new Set(from.flatMap((material) => graph.class_of[material] ?? [material]));
  const edges: { part: string; step?: string }[] = [];
  let current = to[0]!;
  for (let guard = 0; guard < 1000 && !target.has(current); guard++) {
    const parents = graph.parents[current];
    if (parents === undefined || parents.length === 0) {
      break;
    }
    edges.push(graph.edge(parents[0]!, current));
    current = parents[0]!;
  }
  if (edges.some((edge) => edge.step === "timecourse")) {
    return "timecourse";
  }
  if (edges.some((edge) => edge.part === "whole" && edge.step === "round")) {
    return "round";
  }
  if (toPieceOf !== null) {
    return "piece";
  }
  if (edges.length > 0 && edges.every((edge) => edge.part === "whole" && edge.step === undefined)) {
    return "portion";
  }
  return "selection";
}

/** Every design's tensors as column cells. A design that cannot be derived is left out. */
/** One design, ready to publish: the object plus what the pool needs to show it. */
export type DesignObject = {
  id: string;
  /** Becomes pl7.app/label on the object's spec. */
  label: string;
  /** Every sample the design names, so a block can tell which data covers it. */
  samples: string[];
  data: ExperimentDesignData;
};

/**
 * The designs this block publishes, one object each. A design that holds nothing, or whose graph is
 * not a valid design, is left out rather than published broken.
 */
export function designObjects(designs: ExperimentDesign[], source: DesignSource): DesignObject[] {
  const out: DesignObject[] = [];
  designs.forEach((design, index) => {
    if (design.materials.length === 0) return;
    let derived: DerivedDesign;
    try {
      derived = deriveDesign(design, index, source);
    } catch {
      return;
    }
    const samples = new Set<string>();
    for (const tensor of Object.values(derived.json)) {
      const positions =
        tensor.type === "panel"
          ? [...tensor.arms.flatMap((arm) => arm.positions), tensor.anchor.reads]
          : tensor.positions;
      for (const position of positions) for (const sample of position) samples.add(sample);
    }
    out.push({
      id: design.id,
      label: derived.designName,
      samples: [...samples].sort(),
      data: derived.design,
    });
  });
  return out;
}

/** One tensor as the viewer lists it: its groups in order, named by their labels. */
export type TensorRow = {
  id: string;
  type: TensorJson["type"];
  /** The label columns the groups differ by, `Round` or `Antigen+Arm`; empty when none. */
  by: string;
  /** Per group (position, or panel arm): its name and the sample labels in it. */
  groups: { name: string; samples: string[] }[];
  /** Columns with one value across the whole tensor, `Antigen = A1`. */
  constant: string[];
  /** Columns that change inside the tensor without telling its groups apart, `Antigen = FP8v1`. */
  varies: string[];
  /** Trajectories only: what names the last position, `Replicate = 1`. */
  endpoint: string[];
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

/** The arms each trajectory runs through, so comparisons of one arm list together. */
function armsByTrajectory(
  json: Record<string, TensorJson>,
): Map<string, { name: string; key: string }[]> {
  const out = new Map<string, { name: string; key: string }[]>();
  for (const [panelId, tensor] of Object.entries(json)) {
    if (tensor.type !== "panel") continue;
    tensor.arms.forEach((arm, k) => {
      const name = groupName(tensor.label, k) || arm.split;
      const found = { name, key: `${panelId}/${arm.split}` };
      for (const id of arm.trajectories) out.set(id, [...(out.get(id) ?? []), found]);
    });
  }
  return out;
}

/** The design's tensors for the viewer, with sample labels for sample ids. */
export function designTensorRows(
  derived: DerivedDesign,
  sampleLabels: Record<string, string>,
): TensorRow[] {
  const arms = armsByTrajectory(derived.json);
  return Object.entries(derived.json).map(([id, tensor]) => {
    const label = tensor.label;
    const members =
      tensor.type === "panel" ? tensor.arms.map((arm) => arm.positions.flat()) : tensor.positions;
    const groups = members.map((samples, k) => {
      const samplesShown = samples.map((sample) => sampleLabels[sample] ?? sample);
      const name = groupName(label, k);
      return { name: name || samplesShown.join(", ") || "(not sequenced)", samples: samplesShown };
    });
    return {
      id,
      type: tensor.type,
      by: label.axes.map((axis) => axis.cols.join("+")).join(", "),
      groups,
      constant: label.constant.map(([column, value]) => `${column} = ${value}`),
      // what sets sibling tensors of the same shape apart, once the axis is one set of columns
      varies: label.mixed.map((axis) => {
        const values = [
          ...new Set(axis.values.flatMap((cells) => cells ?? []).filter((cell) => cell !== "")),
        ];
        return `${axis.cols.join("+")} = ${values.join(" · ")}`;
      }),
      endpoint: label.end.map(([column, value]) => `${column} = ${value}`),
      arms: (arms.get(id) ?? []).map((arm) => arm.name),
      armKeys: (arms.get(id) ?? []).map((arm) => arm.key),
      members: [...(tensor.type === "panel" ? tensor.anchor.reads : []), ...members.flat()],
    };
  });
}
