import type { Point } from "./geometry";

const tweenMs = 180;

/** Eases out: a fast start and a soft landing, from 0 to 1. */
export const easeOut = (progress: number) => 1 - (1 - progress) ** 3;

/** The places at `progress` (0 to 1) on the way from `from` to `to`; an id missing from `from` stays at its target. */
export function between(
  from: Map<string, Point>,
  to: Map<string, Point>,
  progress: number,
): Map<string, Point> {
  return new Map(
    to.entries().map(([id, end]) => {
      const start = from.get(id) ?? end;
      return [
        id,
        { x: start.x + (end.x - start.x) * progress, y: start.y + (end.y - start.y) * progress },
      ];
    }),
  );
}

/** Animates places from `from` to `to`, calling `apply` every frame and `done` after the last one, never synchronously; the result stops it without `done`. With reduced motion it jumps to `to` in one frame. */
export function tween(
  from: Map<string, Point>,
  to: Map<string, Point>,
  apply: (places: Map<string, Point>) => void,
  done: () => void,
): () => void {
  const duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : tweenMs;
  const start = performance.now();
  let frame = requestAnimationFrame(function step(now) {
    const progress = duration === 0 ? 1 : Math.min(1, Math.max(0, now - start) / duration);
    apply(progress < 1 ? between(from, to, easeOut(progress)) : to);
    if (progress < 1) {
      frame = requestAnimationFrame(step);
    } else {
      done();
    }
  });
  return () => cancelAnimationFrame(frame);
}
