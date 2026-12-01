import type {
  DesignDraft,
  DesignPlace,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { needsEntry, parentsOf } from "./arrows";

/** Size of a node box on the canvas, in canvas units. */
export const nodeSize = { width: 160, height: 48 };
const step = { x: nodeSize.width + 40, y: nodeSize.height + 40 };
const gridAspect = 2;

/** Grid places for `ids` in order, in rows below the lowest place of `layout`; wider than tall when the layout has places. */
export function gridBelow(layout: DesignPlace[], ids: string[]): DesignPlace[] {
  const top = layout.length === 0 ? 0 : Math.max(...layout.map((place) => place.y)) + step.y;
  const left = layout.length === 0 ? 0 : Math.min(...layout.map((place) => place.x));
  const columns = Math.max(
    1,
    Math.ceil(Math.sqrt(layout.length === 0 ? ids.length : ids.length * gridAspect)),
  );
  return ids.map((id, index) => ({
    id,
    x: left + (index % columns) * step.x,
    y: top + Math.floor(index / columns) * step.y,
  }));
}

/** The draft for the samples in scope: a new one placed below the drawing, a gone one dropped with its arrows. */
export function syncSamples(draft: DesignDraft, samples: string[]): DesignDraft {
  const inScope = new Set(samples);
  const sequenced = new Set(
    draft.materials.filter((material) => material.sequenced).map((material) => material.id),
  );
  const unsequenced = new Set(
    draft.materials.filter((material) => !material.sequenced).map((material) => material.id),
  );
  const alive = (id: string) => inScope.has(id) || unsequenced.has(id);
  const placed = new Set(draft.layout.map((place) => place.id));
  const goneSamples = [...sequenced, ...placed].filter((id) => !alive(id));
  const added = samples.filter((id) => !placed.has(id));
  if (goneSamples.length === 0 && added.length === 0) {
    return draft;
  }
  const materials = draft.materials
    .filter((material) => alive(material.id))
    .map((material) => {
      const parents = parentsOf(draft, material.id).filter(alive);
      const { from, ...rest } = material;
      if (from === undefined || parents.length === 0) {
        return rest;
      }
      return { ...rest, from: { ...from, of: parents.length === 1 ? parents[0]! : parents } };
    })
    .filter(needsEntry);
  const layout = draft.layout.filter((place) => alive(place.id));
  return {
    ...draft,
    materials,
    layout: [...layout, ...gridBelow(layout, added)],
    pieceOrder: Object.fromEntries(
      Object.entries(draft.pieceOrder)
        .filter(([parent]) => alive(parent))
        .map(([parent, order]) => [parent, order.filter(alive)]),
    ),
    partOrder: draft.partOrder.filter(alive),
  };
}
