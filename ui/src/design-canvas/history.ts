/** Undo and redo over whole snapshots. */
export type History<T> = { past: T[]; present: T; future: T[] };

/** How many steps undo can go back. */
export const historyLimit = 200;

/** A history that starts at `present`. */
export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [] });

/** Records a new state; an unchanged state records nothing. */
export function record<T>(history: History<T>, next: T): History<T> {
  if (next === history.present) {
    return history;
  }
  return {
    past: [...history.past, history.present].slice(-historyLimit),
    present: next,
    future: [],
  };
}

/** Changes the present without a step, for changes undo must not walk through. */
export function replace<T>(history: History<T>, present: T): History<T> {
  if (present === history.present) {
    return history;
  }
  return { ...history, present };
}

/** Steps back one state. */
export function undo<T>(history: History<T>): History<T> {
  if (history.past.length === 0) {
    return history;
  }
  return {
    past: history.past.slice(0, -1),
    present: history.past.at(-1)!,
    future: [history.present, ...history.future],
  };
}

/** Steps forward one state. */
export function redo<T>(history: History<T>): History<T> {
  if (history.future.length === 0) {
    return history;
  }
  return {
    past: [...history.past, history.present],
    present: history.future[0]!,
    future: history.future.slice(1),
  };
}
