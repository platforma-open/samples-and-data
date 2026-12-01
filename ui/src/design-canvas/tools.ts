import type { Tool } from "./DesignCanvas.vue";

/** Whether the app runs on macOS, where Cmd takes the place of Ctrl. */
export const onMac = navigator.userAgent.includes("Mac");

/** Each tool's name, key and one-sentence description, in panel order. */
export const tools: { tool: Tool; name: string; key: string; description: string }[] = [
  { tool: "pointer", name: "Pointer", key: "v", description: "Select and move." },
  {
    tool: "portion",
    name: "Aliquot",
    key: "a",
    description:
      "Some of the same material, nothing selected: a tube split off, a library prep, a lane.",
  },
  {
    tool: "later",
    name: "Later",
    key: "l",
    description:
      "The same material at a later moment: a timepoint, regrowth, the same animal again.",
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
