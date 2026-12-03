import type { ComputedRef, InjectionKey } from "vue";

/** How a node stands out: a search match, or a member of the hovered or picked analysis. */
export type Mark = "match" | "hover";

/** The marks of the canvas nodes, provided to each node so a hover re-renders only the nodes it changes. */
export const marksKey: InjectionKey<ComputedRef<Map<string, Mark>>> = Symbol("marks");
