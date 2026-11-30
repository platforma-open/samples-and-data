import type { ArrowKind } from "./arrows";
import { tools } from "./tools";

/** One action of a canvas context menu; `checked` marks the current choice. */
export type MenuItem = { text: string; checked?: boolean; run: () => void };
/** A group of menu items, with an optional heading. */
export type MenuSection = { title?: string; items: MenuItem[] };

/** The menu of an arrow: reverse it, change its kind, delete it. */
export function arrowMenu(
  kind: ArrowKind,
  actions: { reverse: () => void; setKind: (kind: ArrowKind) => void; remove: () => void },
): MenuSection[] {
  return [
    { items: [{ text: "Reverse", run: actions.reverse }] },
    {
      title: "Change to",
      items: tools
        .map((item) => (item.tool === "pointer" ? undefined : { ...item, tool: item.tool }))
        .filter((item) => item !== undefined)
        .map((item) => ({
          text: item.name,
          checked: item.tool === kind,
          run: () => actions.setKind(item.tool),
        })),
    },
    { items: [{ text: "Delete", run: actions.remove }] },
  ];
}
