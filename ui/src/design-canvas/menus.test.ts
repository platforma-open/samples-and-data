import { describe, expect, test, vi } from "vitest";
import { arrowMenu } from "./menus";

describe("arrowMenu", () => {
  const actions = { reverse: vi.fn(), setKind: vi.fn(), remove: vi.fn() };

  test("offers every kind in toolbar order and marks the current one", () => {
    const changeTo = arrowMenu("slice", actions)[1]!;
    expect(changeTo.title).toBe("Change to");
    expect(changeTo.items.map((item) => [item.text, item.checked])).toEqual([
      ["Portion", false],
      ["Later, round", false],
      ["Later, time", false],
      ["Slice", true],
      ["Remade", false],
    ]);
    changeTo.items[0]!.run();
    expect(actions.setKind).toHaveBeenCalledWith("portion");
  });
});
