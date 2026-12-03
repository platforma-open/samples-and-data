import type {
  DesignDraft,
  DesignMaterial,
  DesignPlace,
} from "@platforma-open/milaboratories.samples-and-data.model";
import type { Arrow, ArrowKind, Refusal } from "./arrows";
import {
  arrowsOf,
  connectRefusal,
  incomingRefusal,
  kindOf,
  needsEntry,
  parentsOf,
  stepOf,
} from "./arrows";

/** An edit's outcome: the new draft, or why it was refused. */
export type EditResult = { draft: DesignDraft } | { refused: Refusal };

function withParents(
  draft: DesignDraft,
  child: string,
  parents: string[],
  kind: ArrowKind | undefined,
): DesignDraft {
  const current = draft.materials.find((material) => material.id === child);
  const base: DesignMaterial = current ?? { id: child, sequenced: true };
  const { from: _, ...rest } = base;
  const next: DesignMaterial =
    parents.length === 0 || kind === undefined
      ? rest
      : { ...rest, from: { of: parents.length === 1 ? parents[0]! : parents, ...stepOf(kind) } };
  const others = draft.materials.filter((material) => material.id !== child);
  return { ...draft, materials: needsEntry(next) ? [...others, next] : others };
}

function kindInto(draft: DesignDraft, child: string): ArrowKind | undefined {
  const from = draft.materials.find((material) => material.id === child)?.from;
  if (from === undefined) {
    return undefined;
  }
  return kindOf(from);
}

/** Draws a new arrow. */
export function connect(draft: DesignDraft, arrow: Arrow): EditResult {
  const refused = connectRefusal(draft, arrow);
  if (refused !== undefined) {
    return { refused };
  }
  return {
    draft: withParents(
      draft,
      arrow.child,
      [...parentsOf(draft, arrow.child), arrow.parent],
      arrow.kind,
    ),
  };
}

/** The outcome of several arrow edits as one: the new draft, and each edit's refusal, if any. */
export type Connected = { draft: DesignDraft; refused: (Refusal | undefined)[] };

/** Draws each arrow that `connect` allows, in order, as one edit. */
export function connectAll(draft: DesignDraft, arrows: Arrow[]): Connected {
  return arrows.reduce<Connected>(
    (state, arrow) => {
      const result = connect(state.draft, arrow);
      return "draft" in result
        ? { draft: result.draft, refused: [...state.refused, undefined] }
        : { draft: state.draft, refused: [...state.refused, result.refused] };
    },
    { draft, refused: [] },
  );
}

/** Removes one arrow, and the child from the parent's piece order; a missing arrow changes nothing. */
export function disconnect(draft: DesignDraft, parent: string, child: string): DesignDraft {
  const current = parentsOf(draft, child);
  if (!current.includes(parent)) {
    return draft;
  }
  const trimmed = withParents(
    draft,
    child,
    current.filter((id) => id !== parent),
    kindInto(draft, child),
  );
  const pieces = (trimmed.pieceOrder[parent] ?? []).filter((id) => id !== child);
  const { [parent]: _, ...otherPieces } = trimmed.pieceOrder;
  return {
    ...trimmed,
    pieceOrder: pieces.length === 0 ? otherPieces : { ...otherPieces, [parent]: pieces },
  };
}

/** Changes the kind of every arrow into `child`; they share one stored step. The same kind changes nothing. */
export function setKind(draft: DesignDraft, child: string, kind: ArrowKind): EditResult {
  if (kindInto(draft, child) === kind) {
    return { draft };
  }
  const parents = parentsOf(draft, child);
  const refused = incomingRefusal(parents, kind);
  if (refused !== undefined) {
    return { refused };
  }
  return { draft: withParents(draft, child, parents, kind) };
}

/** Changes the arrows into each of `children` that `setKind` allows, as one edit. */
export function setKinds(draft: DesignDraft, children: string[], kind: ArrowKind): Connected {
  return Array.from(new Set(children)).reduce<Connected>(
    (state, child) => {
      const result = setKind(state.draft, child, kind);
      return "draft" in result
        ? { draft: result.draft, refused: [...state.refused, undefined] }
        : { draft: state.draft, refused: [...state.refused, result.refused] };
    },
    { draft, refused: [] },
  );
}

/** Points an arrow the other way, keeping its kind. */
export function reverse(draft: DesignDraft, parent: string, child: string): EditResult {
  const kind = kindInto(draft, child);
  if (kind === undefined) {
    return { draft };
  }
  return connect(disconnect(draft, parent, child), { parent: child, child: parent, kind });
}

/** Moves one end of an arrow to another node, keeping its kind; the same node changes nothing. */
export function reattach(
  draft: DesignDraft,
  arrow: Pick<Arrow, "parent" | "child">,
  end: "parent" | "child",
  node: string,
): EditResult {
  const kind = kindInto(draft, arrow.child);
  if (kind === undefined || node === arrow[end]) {
    return { draft };
  }
  return connect(disconnect(draft, arrow.parent, arrow.child), {
    ...arrow,
    [end]: node,
    kind,
  });
}

/** Places a new unnamed unsequenced node on top. */
export function addNode(draft: DesignDraft, place: DesignPlace): DesignDraft {
  const material: DesignMaterial = { id: place.id, sequenced: false };
  return { ...draft, materials: [...draft.materials, material], layout: [...draft.layout, place] };
}

/** Splits an arrow with a new node: the node keeps the kind and the child is an Aliquot of it; into a merge, the reverse. */
export function insertNode(
  draft: DesignDraft,
  arrow: Pick<Arrow, "parent" | "child">,
  place: DesignPlace,
): DesignDraft {
  const kind = kindInto(draft, arrow.child);
  const parents = parentsOf(draft, arrow.child);
  if (kind === undefined || !parents.includes(arrow.parent)) {
    return draft;
  }
  const merge = parents.length > 1;
  const added = withParents(
    addNode(draft, place),
    place.id,
    [arrow.parent],
    merge ? "portion" : kind,
  );
  const split = withParents(
    added,
    arrow.child,
    merge ? parents.map((id) => (id === arrow.parent ? place.id : id)) : [place.id],
    merge ? kind : "portion",
  );
  const pieces = draft.pieceOrder[arrow.parent];
  return {
    ...split,
    ...(pieces !== undefined && {
      pieceOrder: {
        ...draft.pieceOrder,
        [arrow.parent]: pieces.map((id) => (id === arrow.child ? place.id : id)),
      },
    }),
  };
}

/** Names an unsequenced node; an empty name removes it. The same name changes nothing. */
export function rename(draft: DesignDraft, id: string, name: string): DesignDraft {
  const trimmed = name.trim();
  const current = draft.materials.find((material) => material.id === id)?.name ?? "";
  if (current === trimmed) {
    return draft;
  }
  return {
    ...draft,
    materials: draft.materials.map((material) => {
      if (material.id !== id) {
        return material;
      }
      const { name: _, ...rest } = material;
      return trimmed === "" ? rest : { ...rest, name: trimmed };
    }),
  };
}

/** Removes arrows. */
export function removeArrows(
  draft: DesignDraft,
  arrows: Pick<Arrow, "parent" | "child">[],
): DesignDraft {
  return arrows.reduce((current, arrow) => disconnect(current, arrow.parent, arrow.child), draft);
}

/** Deletes the unsequenced nodes among `ids` with their arrows; a sample comes from the table and stays. */
export function remove(draft: DesignDraft, ids: Set<string>): DesignDraft {
  const gone = new Set(
    draft.materials
      .filter((material) => ids.has(material.id) && !material.sequenced)
      .map((material) => material.id),
  );
  if (gone.size === 0) {
    return draft;
  }
  const trimmed = removeArrows(
    draft,
    arrowsOf(draft).filter((arrow) => gone.has(arrow.parent) || gone.has(arrow.child)),
  );
  return {
    ...trimmed,
    materials: trimmed.materials.filter((material) => !gone.has(material.id)),
    layout: trimmed.layout.filter((place) => !gone.has(place.id)),
    pieceOrder: Object.fromEntries(
      Object.entries(trimmed.pieceOrder)
        .filter(([parent]) => !gone.has(parent))
        .map(([parent, order]) => [parent, order.filter((id) => !gone.has(id))]),
    ),
    partOrder: trimmed.partOrder.filter((id) => !gone.has(id)),
  };
}

/** Swaps two nodes: each takes the other's arrows and place. A node swapped with itself changes nothing. */
export function swap(draft: DesignDraft, first: string, second: string): DesignDraft {
  if (first === second) {
    return draft;
  }
  const other = (id: string) => (id === first ? second : id === second ? first : id);
  const fromOf = new Map(draft.materials.map((material) => [material.id, material.from]));
  const materialOf = (id: string): DesignMaterial =>
    draft.materials.find((material) => material.id === id) ?? { id, sequenced: true };
  const swapped: DesignMaterial[] = [first, second].map((id) => {
    const { from: _, ...rest } = materialOf(id);
    const from = fromOf.get(other(id));
    return from === undefined ? rest : { ...rest, from };
  });
  const materials = [
    ...draft.materials.filter((material) => material.id !== first && material.id !== second),
    ...swapped.filter(needsEntry),
  ].map((material) =>
    material.from === undefined
      ? material
      : {
          ...material,
          from: {
            ...material.from,
            of: Array.isArray(material.from.of)
              ? material.from.of.map(other)
              : other(material.from.of),
          },
        },
  );
  const placeOf = new Map(draft.layout.map((place) => [place.id, place]));
  return {
    ...draft,
    materials,
    layout: draft.layout.map((place) => {
      const target = placeOf.get(other(place.id));
      return target === undefined ? place : { ...place, x: target.x, y: target.y };
    }),
    pieceOrder: Object.fromEntries(
      Object.entries(draft.pieceOrder).map(([parent, order]) => [other(parent), order.map(other)]),
    ),
    partOrder: draft.partOrder.map(other),
  };
}

/** Moves nodes to new places. */
export function move(
  draft: DesignDraft,
  places: Map<string, { x: number; y: number }>,
): DesignDraft {
  return {
    ...draft,
    layout: draft.layout.map((place) => {
      const to = places.get(place.id);
      return to === undefined ? place : { ...place, ...to };
    }),
  };
}

/** Brings nodes to the top, keeping their order among themselves. */
export function raise(draft: DesignDraft, ids: Set<string>): DesignDraft {
  return {
    ...draft,
    layout: [
      ...draft.layout.filter((place) => !ids.has(place.id)),
      ...draft.layout.filter((place) => ids.has(place.id)),
    ],
  };
}
