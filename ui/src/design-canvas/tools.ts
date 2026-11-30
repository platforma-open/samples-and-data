import type { Tool } from "./DesignCanvas.vue";

/** Each tool's name, key and one-sentence description, in panel order. */
export const tools: { tool: Tool; name: string; key: string; description: string }[] = [
  { tool: "pointer", name: "Pointer", key: "v", description: "Select and move." },
  { tool: "portion", name: "Portion", key: "p", description: "A part of the same material." },
  {
    tool: "later",
    name: "Later",
    key: "l",
    description: "The same material later: after a round, at a later time, after regrowth.",
  },
  {
    tool: "slice",
    name: "Slice",
    key: "s",
    description: "A separated part, such as a gate, a bin, or what a round of selection kept.",
  },
  {
    tool: "remade",
    name: "Remade",
    key: "m",
    description: "A new library built from the sequences read.",
  },
];
