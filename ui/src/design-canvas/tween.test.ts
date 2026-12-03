import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Point } from "./geometry";
import { between, easeOut, tween } from "./tween";

describe("between", () => {
  const from = new Map([["a", { x: 0, y: 0 }]]);
  const to = new Map([
    ["a", { x: 100, y: -40 }],
    ["b", { x: 5, y: 5 }],
  ]);

  test("runs from the start to the target", () => {
    expect(between(from, to, 0).get("a")).toEqual({ x: 0, y: 0 });
    expect(between(from, to, 0.5).get("a")).toEqual({ x: 50, y: -20 });
    expect(between(from, to, 1).get("a")).toEqual({ x: 100, y: -40 });
  });

  test("keeps an id with no start at its target", () => {
    expect(between(from, to, 0.3).get("b")).toEqual({ x: 5, y: 5 });
  });
});

describe("easeOut", () => {
  test("starts at 0, ends at 1 and moves faster early", () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
  });
});

describe("tween", () => {
  let frames = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  let reduced = false;
  const runFrame = (at: number) => {
    const due = frames.values().toArray();
    frames.clear();
    return due.map((frame) => frame(at));
  };
  const from = new Map([["a", { x: 0, y: 0 }]]);
  const to = new Map([["a", { x: 30, y: 10 }]]);

  beforeEach(() => {
    frames = new Map();
    reduced = false;
    vi.spyOn(performance, "now").mockReturnValue(0);
    vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => {
      nextId += 1;
      frames.set(nextId, frame);
      return nextId;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
    vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test("applies each frame, lands exactly on the target, then calls done", () => {
    const applied: Map<string, Point>[] = [];
    const done = vi.fn();
    tween(from, to, (places) => applied.push(places), done);
    expect(applied).toHaveLength(0);
    runFrame(90);
    expect(applied.at(-1)!.get("a")!.y).toBeGreaterThan(5);
    expect(done).not.toHaveBeenCalled();
    runFrame(500);
    expect(applied.at(-1)).toBe(to);
    expect(done).toHaveBeenCalledOnce();
  });

  test("stops without done", () => {
    const done = vi.fn();
    const stop = tween(from, to, () => {}, done);
    runFrame(50);
    stop();
    runFrame(500);
    expect(done).not.toHaveBeenCalled();
  });

  test("jumps to the target in one frame with reduced motion", () => {
    reduced = true;
    const applied: Map<string, Point>[] = [];
    const done = vi.fn();
    tween(from, to, (places) => applied.push(places), done);
    runFrame(0);
    expect(applied).toEqual([to]);
    expect(done).toHaveBeenCalledOnce();
  });
});
