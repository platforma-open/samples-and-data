import type { DesignDraft } from "@platforma-open/milaboratories.samples-and-data.model";
import type { ComputedRef, InjectionKey, ShallowRef } from "vue";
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

/** The id of a new node that opens its name field when it appears. */
export const namingKey: InjectionKey<ShallowRef<string | undefined>> = Symbol("naming");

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
  const parts = new Map<string, Set<string>>();
  for (const start of ids) {
    if (parts.has(start)) {
      continue;
    }
    const part = new Set([start]);
    let frontier = [start];
    while (frontier.length > 0) {
      frontier = Array.from(
        new Set(frontier.flatMap((id) => (neighbors.get(id) ?? []).map(([, to]) => to))),
      ).filter((id) => !part.has(id));
      for (const id of frontier) {
        part.add(id);
      }
    }
    for (const id of part) {
      parts.set(id, part);
    }
  }
  return parts;
}

/** Up to `shownPairs` metadata values per node that differ from its nearest parents with metadata, else from the other such roots of its part; unconnected nodes count as one part. */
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
  const ancestors = new Map<string, string[]>();
  const describedAncestors = (id: string): string[] => {
    const known = ancestors.get(id);
    if (known !== undefined) {
      return known;
    }
    ancestors.set(id, []);
    const found = Array.from(
      new Set(
        (parents.get(id) ?? []).flatMap((arrow) =>
          meta.has(arrow.parent) ? [arrow.parent] : describedAncestors(arrow.parent),
        ),
      ),
    );
    ancestors.set(id, found);
    return found;
  };
  const unconnected = new Set<string>();
  const groupOf = (id: string) => {
    const part = parts.get(id);
    return part === undefined || part.size === 1 ? unconnected : part;
  };
  const roots = ids.filter((id) => meta.has(id) && describedAncestors(id).length === 0);
  const rootCounts = new Map(
    Map.groupBy(roots, groupOf)
      .entries()
      .map(([group, members]) => [
        group,
        {
          size: members.length,
          values: new Map(
            columns.map((column) => [
              column,
              Map.groupBy(members, (member) => meta.get(member)![column] ?? ""),
            ]),
          ),
        },
      ]),
  );
  const differs = (id: string, own: Record<string, string>, column: string) => {
    const above = describedAncestors(id);
    if (above.length > 0) {
      return above.some((reference) => meta.get(reference)?.[column] !== own[column]);
    }
    const counts = rootCounts.get(groupOf(id))!;
    return counts.size - (counts.values.get(column)?.get(own[column] ?? "")?.length ?? 0) > 0;
  };
  return new Map(
    ids.map((id) => {
      const own = meta.get(id);
      if (own === undefined) {
        return [id, []];
      }
      const pairs = columns
        .filter((column) => (own[column] ?? "") !== "" && differs(id, own, column))
        .slice(0, shownPairs)
        .map((column) => ({ column, value: own[column]! }));
      return [id, pairs];
    }),
  );
}
