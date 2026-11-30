import type {
  DesignDraft,
  DesignPlace,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { parentsOf } from "./arrows";
import { nodeSize } from "./sync";

const step = { x: nodeSize.width + 80, y: nodeSize.height + 16 };

/** Places nodes in columns by their longest path from a root; each column stacks near its parents without overlap. */
export function layered(ids: string[], draft: Pick<DesignDraft, "materials">): DesignPlace[] {
  const depths = new Map<string, number>();
  const depthOf = (id: string): number => {
    const known = depths.get(id);
    if (known !== undefined) {
      return known;
    }
    const depth = Math.max(-1, ...parentsOf(draft, id).map(depthOf)) + 1;
    depths.set(id, depth);
    return depth;
  };
  const columns = Map.groupBy(ids, depthOf).entries().toArray();
  const placed = new Map<string, DesignPlace>();
  for (const [depth, column] of columns.sort(([left], [right]) => left - right)) {
    const wanted = column.map((id, index) => {
      const parentYs = parentsOf(draft, id)
        .map((parent) => placed.get(parent)?.y)
        .filter((parentY) => parentY !== undefined);
      const y =
        parentYs.length === 0
          ? index * step.y
          : parentYs.reduce((sum, parentY) => sum + parentY, 0) / parentYs.length;
      return { id, y };
    });
    let floor = 0;
    for (const { id, y } of wanted.toSorted((left, right) => left.y - right.y)) {
      const top = Math.max(y, floor);
      placed.set(id, { id, x: depth * step.x, y: top });
      floor = top + step.y;
    }
  }
  return ids.map((id) => placed.get(id)!);
}
