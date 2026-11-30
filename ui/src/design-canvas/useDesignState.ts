import type {
  DesignApplied,
  DesignDraft,
  ExperimentDesign,
  PlId,
} from "@platforma-open/milaboratories.samples-and-data.model";
import {
  applyDesign,
  designScope,
  emptyDraft,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { useEventListener, useTimeoutFn } from "@vueuse/core";
import { computed, onBeforeUnmount, shallowRef, toRaw, watch } from "vue";
import { useApp } from "../app";
import type { History } from "./history";
import { record, redo, replace, startHistory, undo } from "./history";
import { syncSamples } from "./sync";

/** What the canvas edits and what Apply stored, undone and redone together. */
export type DesignState = { draft: DesignDraft; applied: DesignApplied | undefined };

/** Why the applied design differs from what the same drawing gives now. */
export type Conflict =
  | "invalid"
  | { removed: number; added: number; relabeled: number; changed: boolean };

const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
const saveDelayMs = 500;

/** The open design's draft with undo, saving to block data after a pause, and Apply. */
export function useDesignState(designId: PlId | undefined) {
  const app = useApp();
  const stored = computed(() => app.model.data.designs?.find((design) => design.id === designId));
  const scopedSamples = (draft: DesignDraft) => {
    const scope = designScope(draft, app.model.data).sampleIds;
    return app.model.data.sampleIds.filter((id) => scope.has(id));
  };
  const synced = (state: DesignState): DesignState => {
    const draft = syncSamples(state.draft, scopedSamples(state.draft));
    return draft === state.draft ? state : { ...state, draft };
  };
  const load = (design: ExperimentDesign): DesignState => {
    const raw = toRaw(design);
    return synced({ draft: structuredClone(raw.draft ?? emptyDraft()), applied: raw.applied });
  };

  const history = shallowRef<History<DesignState>>();
  const state = computed(() => history.value?.present);

  watch(
    () => stored.value?.id,
    () => {
      const design = stored.value;
      history.value = design === undefined ? undefined : startHistory(load(design));
    },
    { immediate: true },
  );

  const write = (id: PlId, next: DesignState) =>
    app.updateData((data) => ({
      ...data,
      designs: (data.designs ?? []).map((design) => {
        if (design.id !== id) {
          return design;
        }
        const { applied: _, ...rest } = design;
        return {
          ...rest,
          draft: next.draft,
          ...(next.applied !== undefined && { applied: next.applied }),
        };
      }),
    }));

  let unsaved = false;
  async function save() {
    saveLater.stop();
    const current = state.value;
    if (!unsaved || designId === undefined || current === undefined) {
      return;
    }
    unsaved = false;
    try {
      await write(designId, current);
    } catch (error) {
      unsaved = true;
      console.error(error);
    }
  }
  const saveLater = useTimeoutFn(() => void save(), saveDelayMs, { immediate: false });
  useEventListener(window, "pagehide", () => void save());
  onBeforeUnmount(() => void save());

  const commit = (next: History<DesignState>) => {
    if (next === history.value) {
      return;
    }
    history.value = next;
    unsaved = true;
    saveLater.start();
  };
  const settle = (next: History<DesignState>) => replace(next, synced(next.present));
  const step = (move: (current: History<DesignState>) => History<DesignState>) => {
    if (history.value !== undefined) {
      commit(settle(move(history.value)));
    }
  };

  watch(
    () => {
      const current = state.value;
      return current === undefined ? "" : scopedSamples(current.draft).join("\n");
    },
    () => step((current) => current),
  );

  const applied = computed(() => state.value?.applied);
  const conflict = computed<Conflict | undefined>(() => {
    const current = applied.value;
    if (current === undefined) {
      return undefined;
    }
    try {
      const again = applyDesign(current.draft, app.model.data);
      const before = new Set(current.samples);
      const after = new Set(again.samples);
      const result = {
        removed: before.difference(after).size,
        added: after.difference(before).size,
        relabeled: Array.from(before.intersection(after)).filter(
          (id) => current.labels[id] !== again.labels[id],
        ).length,
        changed: !same(again.data, current.data),
      };
      if (result.removed === 0 && result.added === 0 && result.relabeled === 0 && !result.changed) {
        return undefined;
      }
      return result;
    } catch {
      return "invalid";
    }
  });

  const withDraft = (draft: DesignDraft) => {
    const current = state.value;
    if (current === undefined || draft === current.draft) {
      return undefined;
    }
    return { ...current, draft };
  };

  return {
    stored,
    state,
    applied,
    canUndo: computed(() => (history.value?.past.length ?? 0) > 0),
    canRedo: computed(() => (history.value?.future.length ?? 0) > 0),
    conflict,
    edit: (draft: DesignDraft) => {
      const next = withDraft(draft);
      if (history.value !== undefined && next !== undefined) {
        commit(record(history.value, synced(next)));
      }
    },
    arrange: (draft: DesignDraft) => {
      const next = withDraft(draft);
      if (history.value !== undefined && next !== undefined) {
        commit(replace(history.value, next));
      }
    },
    apply: () => {
      const current = state.value;
      if (history.value !== undefined && current !== undefined) {
        commit(
          record(history.value, {
            ...current,
            applied: applyDesign(current.draft, app.model.data),
          }),
        );
        void save();
      }
    },
    save,
    undo: () => step(undo),
    redo: () => step(redo),
  };
}
