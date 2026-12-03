import { describe, expect, it } from "vitest";
import { tools } from "./tools";

describe("tools", () => {
  it("gives each tool its own key and leaves the fit shortcut free", () => {
    const keys = tools.map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain("0");
  });
});
