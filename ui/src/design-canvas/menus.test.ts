import { describe, expect, test, vi } from "vitest";
import { arrowMenu } from "./menus";

describe("arrowMenu", () => {
  const actions = { reverse: vi.fn(), insertNode: vi.fn(), setKind: vi.fn(), remove: vi.fn() };

  test("offers to insert a node next to Reverse", () => {
    const first = arrowMenu("slice", actions)[0]!;
    expect(first.items.map((item) => item.text)).toEqual(["Reverse", "Insert node"]);
    first.items[1]!.run();
    expect(actions.insertNode).toHaveBeenCalled();
  });

  test("offers every kind in toolbar order and marks the current one", () => {
    const changeTo = arrowMenu("slice", actions)[1]!;
    expect(changeTo.title).toBe("Change to");
    expect(changeTo.items.map((item) => [item.text, item.checked])).toEqual([
      ["Aliquot", false],
      ["Later", false],
      ["Slice", true],
      ["Remade", false],
    ]);
    changeTo.items[0]!.run();
    expect(actions.setKind).toHaveBeenCalledWith("portion");
  });
});
