import type {
  DesignArrowEnds,
  DesignDraft,
  DesignMaterial,
  DesignPlace,
} from "@platforma-open/milaboratories.samples-and-data.model";
import type { Arrow, ArrowKind, Refusal } from "./arrows";
import {
  arrowKey,
  connectRefusal,
  endsOf,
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

/** Draws a new arrow with the given ends. */
export function connect(draft: DesignDraft, arrow: Arrow, ends: DesignArrowEnds): EditResult {
  const refused = connectRefusal(draft, arrow);
  if (refused !== undefined) {
    return { refused };
  }
  const next = withParents(
    draft,
    arrow.child,
    [...parentsOf(draft, arrow.child), arrow.parent],
    arrow.kind,
  );
  return {
    draft: { ...next, anchors: { ...next.anchors, [arrowKey(arrow.parent, arrow.child)]: ends } },
  };
}

/** Removes one arrow and its stored ends. */
export function disconnect(draft: DesignDraft, parent: string, child: string): DesignDraft {
  const parents = parentsOf(draft, child).filter((id) => id !== parent);
  const next = withParents(draft, child, parents, kindInto(draft, child));
  const { [arrowKey(parent, child)]: _, ...anchors } = next.anchors;
  return { ...next, anchors };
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

/** Points an arrow the other way, keeping its kind and swapping its ends. */
export function reverse(draft: DesignDraft, parent: string, child: string): EditResult {
  const kind = kindInto(draft, child);
  if (kind === undefined) {
    return { draft };
  }
  const ends = endsOf(draft, parent, child);
  return connect(
    disconnect(draft, parent, child),
    { parent: child, child: parent, kind },
    { from: ends.to, to: ends.from },
  );
}

/** Places a new unnamed unsequenced node on top. */
export function addNode(draft: DesignDraft, place: DesignPlace): DesignDraft {
  const material: DesignMaterial = { id: place.id, sequenced: false };
  return { ...draft, materials: [...draft.materials, material], layout: [...draft.layout, place] };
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

/** Deletes nodes: unsequenced ones go with their arrows; a sample keeps its place and loses its arrows. */
export function remove(draft: DesignDraft, ids: Set<string>): DesignDraft {
  const touched = draft.materials.filter(
    (material) => ids.has(material.id) || parentsOf(draft, material.id).some((id) => ids.has(id)),
  );
  if (touched.length === 0) {
    return draft;
  }
  const cut = touched.reduce(
    (current, material) =>
      parentsOf(current, material.id)
        .filter((parent) => ids.has(parent) || ids.has(material.id))
        .reduce((next, parent) => disconnect(next, parent, material.id), current),
    draft,
  );
  const gone = new Set(
    cut.materials
      .filter((material) => ids.has(material.id) && !material.sequenced)
      .map((material) => material.id),
  );
  return {
    ...cut,
    materials: cut.materials.filter((material) => !gone.has(material.id)),
    layout: cut.layout.filter((place) => !gone.has(place.id)),
    pieceOrder: Object.fromEntries(
      Object.entries(cut.pieceOrder)
        .filter(([parent]) => !gone.has(parent))
        .map(([parent, order]) => [parent, order.filter((id) => !gone.has(id))]),
    ),
    partOrder: cut.partOrder.filter((id) => !gone.has(id)),
  };
}

/** Swaps two nodes: each takes the other's arrows and place. */
export function swap(draft: DesignDraft, first: string, second: string): DesignDraft {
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
    anchors: Object.fromEntries(
      Object.entries(draft.anchors).map(([key, ends]) => {
        const [parent, child] = key.split(">") as [string, string];
        return [arrowKey(other(parent), other(child)), ends];
      }),
    ),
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
