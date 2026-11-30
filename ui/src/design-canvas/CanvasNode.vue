<script lang="ts" setup>
import { Handle, Position } from "@vue-flow/core";
import { computed, inject, nextTick, shallowRef, useCssModule, useTemplateRef } from "vue";
import { marksKey } from "./marks";

/** What a canvas node shows. */
export type CanvasNodeData = {
  label: string;
  sequenced: boolean;
  loose: boolean;
  editable: boolean;
};

const props = defineProps<{ id: string; data: CanvasNodeData; selected: boolean }>();
const emit = defineEmits<{ rename: [name: string] }>();
const styles = useCssModule();
const marks = inject(marksKey);
const mark = computed(() => marks?.value.get(props.id));
const editing = shallowRef(false);
const input = useTemplateRef<HTMLInputElement>("input");

async function startEdit() {
  if (props.data.sequenced || !props.data.editable) {
    return;
  }
  editing.value = true;
  await nextTick();
  input.value?.select();
}

function finish(event: Event) {
  if (!editing.value) {
    return;
  }
  editing.value = false;
  emit("rename", (event.target as HTMLInputElement).value);
}
</script>

<template>
  <div
    :class="[
      styles.root,
      !props.data.sequenced && styles.unsequenced,
      props.selected && styles.selected,
      mark === 'match' && styles.match,
      mark === 'hover' && styles.hover,
    ]"
    :title="props.data.label"
    @dblclick.stop="startEdit"
  >
    <input
      v-if="editing"
      ref="input"
      :class="styles.input"
      :value="props.data.label"
      placeholder="Unnamed"
      class="nodrag"
      @keydown.enter="finish"
      @keydown.esc="editing = false"
      @blur="finish"
    />
    <span v-else-if="props.data.label === ''" :class="[styles.label, styles.placeholder]">
      Unnamed
    </span>
    <span v-else :class="styles.label">{{ props.data.label }}</span>
    <span v-if="props.data.loose" :class="styles.loose" />
    <Handle type="source" :position="Position.Right" :connectable="false" :class="styles.handle" />
    <Handle type="target" :position="Position.Left" :connectable="false" :class="styles.handle" />
  </div>
</template>

<style module>
.root {
  position: relative;
  box-sizing: border-box;
  inline-size: 160px;
  block-size: 44px;
  display: flex;
  align-items: center;
  padding-inline: 10px;
  border: 1px solid var(--border-color-default);
  border-radius: 6px;
  background: var(--bg-elevated-01);
  color: var(--txt-01);
  font-size: 13px;
}

.unsequenced {
  border-style: dashed;
  background: var(--bg-base-light);
  color: var(--txt-02);
}

.selected {
  border-color: var(--border-color-focus);
  box-shadow: 0 0 0 1px var(--border-color-focus);
}

.match {
  background: var(--color-active-select);
}

.hover {
  outline: 2px solid var(--border-color-focus);
}

.label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.placeholder {
  color: var(--txt-03);
}

.input {
  inline-size: 100%;
  font: inherit;
  border: none;
  outline: none;
  background: transparent;
}

.loose {
  position: absolute;
  inset-block-start: 4px;
  inset-inline-end: 4px;
  inline-size: 6px;
  block-size: 6px;
  border-radius: 50%;
  background: var(--txt-03);
}

.handle {
  opacity: 0;
  pointer-events: none;
}
</style>
