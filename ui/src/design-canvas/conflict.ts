import type {
  DesignApplied,
  DesignSource,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { applyDesign } from "@platforma-open/milaboratories.samples-and-data.model";

/** Why the applied design differs from what the same drawing gives now. */
export type Conflict =
  | "invalid"
  | { removed: number; added: number; relabeled: number; changed: boolean };

/** How an applied design differs from applying its draft again to the current data; none when it is the same. */
export function conflictOf(
  applied: Omit<DesignApplied, "labels"> & Partial<Pick<DesignApplied, "labels">>,
  source: DesignSource,
): Conflict | undefined {
  const { labels } = applied;
  if (labels === undefined) {
    return "invalid";
  }
  let again: DesignApplied;
  try {
    again = applyDesign(applied.draft, source);
  } catch {
    return "invalid";
  }
  const before = new Set(applied.samples);
  const after = new Set(again.samples);
  const result = {
    removed: before.difference(after).size,
    added: after.difference(before).size,
    relabeled: before
      .intersection(after)
      .values()
      .filter((id) => labels[id] !== again.labels[id])
      .toArray().length,
    changed: JSON.stringify(again.data) !== JSON.stringify(applied.data),
  };
  if (result.removed === 0 && result.added === 0 && result.relabeled === 0 && !result.changed) {
    return undefined;
  }
  return result;
}
