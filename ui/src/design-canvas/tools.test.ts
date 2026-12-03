import { describe, expect, it } from "vitest";
import { tools } from "./tools";

describe("tools", () => {
  it("gives each tool its own key", () => {
    expect(Object.fromEntries(tools.map((item) => [item.tool, item.key]))).toEqual({
      pointer: "v",
      portion: "a",
      later: "l",
      slice: "s",
      remade: "r",
    });
  });

  it("leaves the page shortcuts free", () => {
    const keys = tools.map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.filter((key) => ["f", "z", "0"].includes(key))).toEqual([]);
  });
});
