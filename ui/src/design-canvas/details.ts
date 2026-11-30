import type { DesignDraft } from "@platforma-open/milaboratories.samples-and-data.model";
import type { ComputedRef, InjectionKey } from "vue";
import { arrowsOf } from "./arrows";

/** One metadata value of a node, by column name. */
export type MetaPair = { column: string; value: string };

/** What a canvas node shows beyond its label: a second line, its hover card, and the search text to emphasize. */
export type NodeDetails = {
  lines: Map<string, MetaPair[]>;
  cards: Map<string, MetaPair[]>;
  query: string;
};

/** The details of the canvas nodes, provided to each node. */
export const detailsKey: InjectionKey<ComputedRef<NodeDetails>> = Symbol("details");

/** Whether the canvas is busy with a gesture, so node cards stay closed. */
export const busyKey: InjectionKey<ComputedRef<boolean>> = Symbol("busy");

/** How many metadata values a node shows on its second line. */
export const shownPairs = 2;

function partsOf(ids: string[], links: [string, string][]): Map<string, Set<string>> {
  const neighbors = Map.groupBy(
    links.flatMap(([left, right]) => [
      [left, right],
      [right, left],
    ]),
    ([from]) => from,
  );
  const grow = (part: Set<string>): Set<string> => {
    const next = part.union(
      new Set(part.values().flatMap((id) => (neighbors.get(id) ?? []).map(([, to]) => to))),
    );
    return next.size === part.size ? part : grow(next);
  };
  return new Map(ids.map((id) => [id, grow(new Set([id]))]));
}

/** Up to `shownPairs` metadata values per node that differ from its nearest parents with metadata, else from the other such roots of its part. */
export function distinctPairs(
  draft: Pick<DesignDraft, "materials">,
  ids: string[],
  meta: Map<string, Record<string, string>>,
  columns: string[],
): Map<string, MetaPair[]> {
  const arrows = arrowsOf(draft);
  const parents = Map.groupBy(arrows, (arrow) => arrow.child);
  const parts = partsOf(
    ids,
    arrows.map((arrow) => [arrow.parent, arrow.child]),
  );
  const describedAncestors = (id: string, seen: Set<string>): string[] =>
    (parents.get(id) ?? [])
      .map((arrow) => arrow.parent)
      .filter((parent) => !seen.has(parent))
      .flatMap((parent) =>
        meta.has(parent) ? [parent] : describedAncestors(parent, seen.union(new Set([parent]))),
      );
  const ancestors = new Map(ids.map((id) => [id, describedAncestors(id, new Set([id]))]));
  return new Map(
    ids.map((id) => {
      const own = meta.get(id);
      if (own === undefined) {
        return [id, []];
      }
      const above = ancestors.get(id)!;
      const references =
        above.length > 0
          ? above
          : Array.from(parts.get(id) ?? []).filter(
              (other) => other !== id && meta.has(other) && ancestors.get(other)?.length === 0,
            );
      const pairs = columns
        .filter(
          (column) =>
            (own[column] ?? "") !== "" &&
            references.some((reference) => meta.get(reference)?.[column] !== own[column]),
        )
        .slice(0, shownPairs)
        .map((column) => ({ column, value: own[column]! }));
      return [id, pairs];
    }),
  );
}
