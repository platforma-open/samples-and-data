/** A comparator, as `Array.prototype.sort` takes it. */
export type Compare = (left: string, right: string) => number;

const CHUNK = /\d+|\D+/g;

const compareText: Compare = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

const compareChunk: Compare = (left, right) => {
  if (!/^\d/.test(left) || !/^\d/.test(right)) {
    return compareText(left, right);
  }
  const leftDigits = left.replace(/^0+(?=\d)/, "");
  const rightDigits = right.replace(/^0+(?=\d)/, "");
  return leftDigits.length - rightDigits.length || compareText(leftDigits, rightDigits);
};

/** Compares two lists item by item with `compare`; a list ranks before the lists it starts. */
export const compareLists =
  (compare: Compare) =>
  (left: string[], right: string[]): number => {
    const differing = left.findIndex(
      (item, at) => at >= right.length || compare(item, right[at]!) !== 0,
    );
    if (differing < 0) {
      return left.length - right.length;
    }
    if (differing >= right.length) {
      return 1;
    }
    return compare(left[differing]!, right[differing]!);
  };

/** Natural order (`bin 2` before `bin 10`); QuickJS has no `Intl` or numeric `localeCompare`. */
export const naturalCompare: Compare = (left, right) =>
  compareLists(compareChunk)(left.match(CHUNK) ?? [], right.match(CHUNK) ?? []) ||
  compareText(left, right);
