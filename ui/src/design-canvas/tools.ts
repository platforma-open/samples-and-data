import type { Tool } from "./DesignCanvas.vue";

/** Each tool's name and key, in toolbar order. */
export const tools: { tool: Tool; name: string; key: string }[] = [
  { tool: "pointer", name: "Pointer", key: "v" },
  { tool: "portion", name: "Portion", key: "p" },
  { tool: "round", name: "Later, round", key: "r" },
  { tool: "time", name: "Later, time", key: "t" },
  { tool: "slice", name: "Slice", key: "s" },
  { tool: "remade", name: "Remade", key: "m" },
];
