import type {
  DesignArrowEnds,
  DesignDraft,
  DesignEdge,
  DesignMaterial,
} from "@platforma-open/milaboratories.samples-and-data.model";

/** The five arrow tools; each stores one `from` shape. */
export type ArrowKind = "portion" | "round" | "time" | "slice" | "remade";

/** Why an arrow cannot be drawn or changed. */
export type Refusal = "self" | "exists" | "cycle" | "kind" | "mix";

/** The arrow kinds in toolbar order. */
export const arrowKinds: ArrowKind[] = ["portion", "round", "time", "slice", "remade"];

/** The stored step of an arrow kind. */
export function stepOf(kind: ArrowKind): DesignEdge {
  if (kind === "round") {
    return { part: "whole", step: "round" };
  }
  if (kind === "time") {
    return { part: "whole", step: "timecourse" };
  }
  if (kind === "portion") {
    return { part: "whole" };
  }
  return { part: kind };
}

/** The arrow kind a stored `from` draws as. */
export function kindOf(from: DesignEdge): ArrowKind {
  if (from.part !== "whole") {
    return from.part;
  }
  if (from.step === "round") {
    return "round";
  }
  return from.step === "timecourse" ? "time" : "portion";
}

/** One drawn arrow, parent to child. */
export type Arrow = { parent: string; child: string; kind: ArrowKind };

/** The key an arrow's ends are stored under. */
export const arrowKey = (parent: string, child: string) => `${parent}>${child}`;

/** Where an arrow with no stored ends meets its nodes: right side of the parent, left side of the child. */
export const defaultEnds: DesignArrowEnds = { from: [1, 0.5], to: [0, 0.5] };

/** The stored ends of an arrow, or the default ones. */
export const endsOf = (draft: Pick<DesignDraft, "anchors">, parent: string, child: string) =>
  draft.anchors[arrowKey(parent, child)] ?? defaultEnds;

/** Every arrow of the draft. */
export function arrowsOf(draft: Pick<DesignDraft, "materials">): Arrow[] {
  return draft.materials
    .map((material) =>
      material.from === undefined ? undefined : { child: material.id, from: material.from },
    )
    .filter((entry) => entry !== undefined)
    .flatMap(({ child, from }) =>
      [from.of].flat().map((parent) => ({ parent, child, kind: kindOf(from) })),
    );
}

/** Whether a material needs an entry: a sample with no arrow in is implied by the dataset. */
export const needsEntry = (material: DesignMaterial) =>
  !material.sequenced || material.from !== undefined;

/** Unsequenced nodes with no arrow: allowed, but marked. */
export function looseIds(draft: Pick<DesignDraft, "materials">): Set<string> {
  const connected = new Set(arrowsOf(draft).flatMap((arrow) => [arrow.parent, arrow.child]));
  return new Set(
    draft.materials
      .filter((material) => !material.sequenced && !connected.has(material.id))
      .map((material) => material.id),
  );
}

/** The parents of a node. */
export function parentsOf(draft: Pick<DesignDraft, "materials">, id: string): string[] {
  const from = draft.materials.find((material) => material.id === id)?.from;
  return from === undefined ? [] : [from.of].flat();
}

function reaches(draft: Pick<DesignDraft, "materials">, start: string, goal: string): boolean {
  const children = Map.groupBy(arrowsOf(draft), (arrow) => arrow.parent);
  const visit = (seen: Set<string>, frontier: string[]): boolean => {
    if (frontier.includes(goal)) {
      return true;
    }
    const next = new Set(
      frontier
        .flatMap((id) => (children.get(id) ?? []).map((arrow) => arrow.child))
        .filter((id) => !seen.has(id)),
    );
    return next.size > 0 && visit(seen.union(next), Array.from(next));
  };
  return visit(new Set([start]), [start]);
}

/** Why the arrows into `child` cannot all be of `kind`, given its parents after the change. */
export function incomingRefusal(parents: string[], kind: ArrowKind): Refusal | undefined {
  if (parents.length > 1 && kind !== "portion" && kind !== "remade") {
    return "mix";
  }
  return undefined;
}

/** Why a new arrow from `parent` to `child` cannot be drawn, if it cannot. */
export function connectRefusal(
  draft: Pick<DesignDraft, "materials">,
  arrow: Arrow,
): Refusal | undefined {
  if (arrow.parent === arrow.child) {
    return "self";
  }
  const parents = parentsOf(draft, arrow.child);
  if (parents.includes(arrow.parent)) {
    return "exists";
  }
  if (reaches(draft, arrow.child, arrow.parent)) {
    return "cycle";
  }
  const existing = draft.materials.find((material) => material.id === arrow.child)?.from;
  if (existing !== undefined && kindOf(existing) !== arrow.kind) {
    return "kind";
  }
  return incomingRefusal([...parents, arrow.parent], arrow.kind);
}
