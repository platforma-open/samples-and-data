import type { Tool } from "./DesignCanvas.vue";

/** Each tool's name, key and one-sentence description, in panel order. */
export const tools: { tool: Tool; name: string; key: string; description: string }[] = [
  { tool: "pointer", name: "Pointer", key: "v", description: "Select and move." },
  { tool: "portion", name: "Portion", key: "p", description: "A part of the same material." },
  {
    tool: "round",
    name: "Later, round",
    key: "r",
    description: "The same material after a round.",
  },
  {
    tool: "time",
    name: "Later, time",
    key: "t",
    description: "The same material at a later time.",
  },
  {
    tool: "slice",
    name: "Slice",
    key: "s",
    description: "A separated part, such as a gate or a bin.",
  },
  {
    tool: "remade",
    name: "Remade",
    key: "m",
    description: "A new library built from the sequences read.",
  },
];
