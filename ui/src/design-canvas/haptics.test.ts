import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hapticOnEnter } from "./haptics";

describe("hapticOnEnter", () => {
  const playHaptics = vi.fn();

  beforeEach(() => {
    playHaptics.mockClear();
    vi.stubGlobal("navigator", { playHaptics });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("plays once when a snap engages and again only after it lets go", () => {
    const snap = hapticOnEnter("align");
    snap.leave();
    snap.enter("snapped");
    snap.enter("snapped");
    snap.enter("snapped");
    expect(playHaptics.mock.calls).toEqual([["align"]]);
    snap.leave();
    snap.enter("snapped");
    expect(playHaptics.mock.calls).toEqual([["align"], ["align"]]);
  });

  it("plays for each new target, not while the pointer stays on one", () => {
    const target = hapticOnEnter("tick");
    target.enter("a");
    target.enter("a");
    target.enter("b");
    target.enter("b");
    target.leave();
    target.enter("b");
    expect(playHaptics.mock.calls).toEqual([["tick"], ["tick"], ["tick"]]);
  });

  it("gives a refused node and a connectable node their own effect on entry", () => {
    const target = hapticOnEnter("tick");
    const refused = hapticOnEnter("error");
    refused.enter("loop");
    refused.enter("loop");
    refused.leave();
    target.enter("free");
    target.leave();
    refused.enter("loop");
    expect(playHaptics.mock.calls).toEqual([["error"], ["tick"], ["error"]]);
  });

  it("does nothing without the haptics API", () => {
    vi.stubGlobal("navigator", {});
    expect(() => hapticOnEnter("tick").enter("a")).not.toThrow();
  });
});
