<script lang="ts" setup>
import { PlIcon16 } from "@platforma-sdk/ui-vue";
import { insertNodeAt, removeNode, useSortable } from "@vueuse/integrations/useSortable";
import { useCssModule, useTemplateRef, watch } from "vue";

const props = defineProps<{
  groups: { name: string; samples: string[] }[];
  flow: "sequence" | "set";
  mode: "sortable" | "fixed";
}>();
const emit = defineEmits<{
  move: [from: number, to: number];
}>();
const styles = useCssModule();

const list = useTemplateRef<HTMLElement>("list");
const sortable = useSortable(list, [], {
  animation: 150,
  forceFallback: true,
  fallbackOnBody: true,
  onChange: () => navigator.playHaptics?.("tick"),
  onUpdate: (event) => {
    if (event.oldIndex === undefined || event.newIndex === undefined) {
      return;
    }
    removeNode(event.item);
    insertNodeAt(event.from, event.item, event.oldIndex);
    emit("move", event.oldIndex, event.newIndex);
  },
});
watch(
  [list, () => props.mode],
  ([element, mode]) => {
    if (element === null || mode === "fixed") {
      sortable.stop();
      return;
    }
    sortable.start();
  },
  { immediate: true },
);

function keepRowPick(event: MouseEvent) {
  if (props.mode === "sortable") {
    event.stopPropagation();
  }
}
</script>

<template>
  <span ref="list" :class="[styles.list, props.flow === 'sequence' && styles.sequence]">
    <span
      v-for="(group, slot) in props.groups"
      :key="slot"
      :class="[styles.chip, props.mode === 'sortable' && styles.sortable]"
      :title="group.samples.join(', ')"
      @click="keepRowPick"
    >
      <PlIcon16 v-if="props.mode === 'sortable'" name="drag-dots" :class="styles.grip" />
      {{ group.name }}
    </span>
  </span>
</template>

<style module>
.list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.sequence {
  column-gap: 18px;

  & > * + *::before {
    content: "\2192";
    position: absolute;
    inset-inline-end: calc(100% + 4px);
    color: var(--txt-03);
  }
}

.chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: var(--bg-base-light);
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
}

.sortable {
  padding-inline-start: 2px;
  cursor: grab;
  transition: box-shadow 0.15s;

  &:hover,
  &:global(.sortable-drag) {
    border-color: var(--border-color-focus);
    background: var(--gradient-light-lime);
  }

  &:global(.sortable-drag) {
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--border-color-focus) 50%, transparent);
    cursor: grabbing;
  }

  &:global(.sortable-ghost) {
    opacity: 0;
  }
}

.grip {
  opacity: 0.6;
}

.sortable:hover .grip {
  opacity: 1;
}
</style>
