import type {
  DerivedDesign,
  DesignApplied,
  DesignDraft,
  ExperimentDesign,
  PlId,
} from "@platforma-open/milaboratories.samples-and-data.model";
import {
  applyDesign,
  deriveDesign,
  designScope,
  emptyDraft,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { useDebounceFn } from "@vueuse/core";
import { computed, onBeforeUnmount, shallowRef, watch } from "vue";
import { useApp } from "../app";
import type { History } from "./history";
import { record, redo, startHistory, undo } from "./history";
import { syncSamples } from "./sync";

/** What the canvas edits and what Apply stored, undone and redone together. */
export type DesignState = { draft: DesignDraft; applied: DesignApplied | undefined };

/** Differences between what was applied and what the same drawing gives now. */
export type Conflict = { removed: number; added: number; changed: boolean };

const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

/** The open design's draft with undo, saving to block data after a pause, and Apply. */
export function useDesignState(designId: () => PlId | undefined) {
  const app = useApp();
  const stored = computed(() => app.model.data.designs?.find((design) => design.id === designId()));
  const scopedSamples = (draft: DesignDraft) => {
    const scope = designScope(draft, app.model.data).sampleIds;
    return app.model.data.sampleIds.filter((id) => scope.has(id));
  };
  const load = (design: ExperimentDesign): DesignState => {
    const draft = design.draft ?? emptyDraft();
    return { draft: syncSamples(draft, scopedSamples(draft)), applied: design.applied };
  };

  const history = shallowRef<History<DesignState> | undefined>();
  const loadedId = shallowRef<PlId>();
  const state = computed(() => history.value?.present);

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
  const save = useDebounceFn(() => {
    const id = loadedId.value;
    const current = state.value;
    if (id !== undefined && current !== undefined) {
      void write(id, current);
    }
  }, 500);
  let unsaved = false;

  watch(
    () => stored.value?.id,
    (id) => {
      if (id === loadedId.value) {
        return;
      }
      const design = stored.value;
      loadedId.value = id;
      history.value = undefined;
      if (design !== undefined) {
        history.value = startHistory(load(design));
      }
    },
    { immediate: true },
  );

  const change = (next: DesignState) => {
    const current = history.value;
    if (current === undefined) {
      return;
    }
    history.value = record(current, next);
    unsaved = true;
    void save();
  };
  const step = (move: typeof undo) => {
    const current = history.value;
    if (current !== undefined) {
      history.value = move(current);
      unsaved = true;
      void save();
    }
  };

  watch(
    () => {
      const current = state.value;
      return current === undefined ? "" : scopedSamples(current.draft).join("\n");
    },
    () => {
      const current = state.value;
      if (current === undefined) {
        return;
      }
      const draft = syncSamples(current.draft, scopedSamples(current.draft));
      if (draft !== current.draft) {
        change({ ...current, draft });
      }
    },
  );

  onBeforeUnmount(() => {
    const id = loadedId.value;
    const current = state.value;
    if (unsaved && id !== undefined && current !== undefined) {
      void write(id, current);
    }
  });

  const conflict = computed<Conflict | undefined>(() => {
    const applied = state.value?.applied;
    if (applied === undefined) {
      return undefined;
    }
    try {
      const again = applyDesign(applied.draft, app.model.data);
      const before = new Set(applied.samples);
      const after = new Set(again.samples);
      const result = {
        removed: before.difference(after).size,
        added: after.difference(before).size,
        changed: !same(again.data, applied.data),
      };
      if (result.removed === 0 && result.added === 0 && !result.changed) {
        return undefined;
      }
      return result;
    } catch {
      return { removed: 0, added: 0, changed: true };
    }
  });

  const derived = computed<{ design?: DerivedDesign; error?: string }>(() => {
    const current = state.value;
    if (current === undefined) {
      return {};
    }
    try {
      return { design: deriveDesign(current.draft, app.model.data) };
    } catch (error) {
      return { error: (error as Error).message };
    }
  });

  const pending = computed(() => {
    const current = state.value;
    return (
      current !== undefined &&
      (current.applied === undefined || !same(current.applied.draft, current.draft))
    );
  });

  return {
    stored,
    state,
    canUndo: computed(() => (history.value?.past.length ?? 0) > 0),
    canRedo: computed(() => (history.value?.future.length ?? 0) > 0),
    conflict,
    pending,
    derived,
    edit: (draft: DesignDraft) => {
      const current = state.value;
      if (current !== undefined && draft !== current.draft) {
        change({ ...current, draft: syncSamples(draft, scopedSamples(draft)) });
      }
    },
    apply: () => {
      const current = state.value;
      if (current !== undefined && derived.value.error === undefined) {
        change({ ...current, applied: applyDesign(current.draft, app.model.data) });
      }
    },
    undo: () => step(undo),
    redo: () => step(redo),
  };
}
