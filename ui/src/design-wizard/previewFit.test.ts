import { expect, test } from "vitest";
import { previewFit } from "./previewFit";

test("fits a new preview once, and keeps the view on later measures of the same preview", () => {
  const fit = previewFit<{ answer: number }>();
  const first = { answer: 1 };
  const second = { answer: 2 };
  expect(fit.claim(first)).toBe(true);
  expect(fit.claim(first)).toBe(false);
  expect(fit.claim(second)).toBe(true);
  expect(fit.claim(second)).toBe(false);
  expect(fit.claim(undefined)).toBe(false);
});
