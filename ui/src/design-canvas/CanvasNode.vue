<script lang="ts" setup>
import { PlIcon16, PlTooltip } from "@platforma-sdk/ui-vue";
import { Handle, Position } from "@vue-flow/core";
import { computed, inject, nextTick, shallowRef, useCssModule, useTemplateRef, watch } from "vue";
import { busyKey, detailsKey, namingKey } from "./details";
import { marksKey } from "./marks";
import { splitAtMatch } from "./search";
import { nodeSize } from "./sync";

/** What a canvas node shows. */
export type CanvasNodeData = {
  label: string;
  sequenced: boolean;
  loose: boolean;
  editable: boolean;
};

const cardDelayMs = 300;

const props = defineProps<{
  id: string;
  data: CanvasNodeData;
  selected: boolean;
  dragging: boolean;
}>();
const emit = defineEmits<{ rename: [name: string] }>();
const styles = useCssModule();
const marks = inject(marksKey);
const details = inject(detailsKey);
const busy = inject(
  busyKey,
  computed(() => false),
);
const naming = inject(namingKey);
const mark = computed(() => marks?.value.get(props.id));
const editing = shallowRef(false);
const input = useTemplateRef<HTMLInputElement>("input");
const size = { inlineSize: `${nodeSize.width}px`, blockSize: `${nodeSize.height}px` };

const query = computed(() => details?.value.query ?? "");
const label = computed(() => splitAtMatch(props.data.label, query.value));
const line = computed(() =>
  (details?.value.lines.get(props.id) ?? []).map((pair) => ({
    column: pair.column,
    value: splitAtMatch(pair.value, query.value),
  })),
);
const card = computed(() => details?.value.cards.get(props.id) ?? []);
const cardOff = computed(
  () => card.value.length === 0 || props.dragging || editing.value || busy.value,
);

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

watch(
  () => naming?.value === props.id,
  (named) => {
    if (named && naming !== undefined) {
      naming.value = undefined;
      void startEdit();
    }
  },
);
</script>

<template>
  <PlTooltip
    :open-delay="cardDelayMs"
    :close-delay="0"
    :hide="cardOff"
    position="bottom"
    max-width="360px"
  >
    <div
      :class="[
        styles.root,
        !props.data.sequenced && styles.unsequenced,
        props.data.loose && styles.looseRoom,
        props.selected && styles.selected,
        mark === 'match' && styles.match,
        mark === 'hover' && styles.hover,
      ]"
      :style="size"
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
      <span v-else :class="styles.label">
        {{ label[0] }}<mark :class="styles.hit">{{ label[1] }}</mark
        >{{ label[2] }}
      </span>
      <span v-if="line.length > 0 && !editing" :class="styles.line">
        <span v-for="pair in line" :key="pair.column" :class="styles.pair">
          {{ pair.value[0] }}<mark :class="styles.hit">{{ pair.value[1] }}</mark
          >{{ pair.value[2] }}
        </span>
      </span>
      <PlTooltip
        v-if="props.data.loose"
        :class="styles.loose"
        element="span"
        :hide="props.dragging || busy"
        :close-delay="0"
        position="top"
      >
        <PlIcon16 name="warning" />
        <template #tooltip>Not connected. Connect it or delete it.</template>
      </PlTooltip>
      <Handle
        type="source"
        :position="Position.Right"
        :connectable="false"
        :class="styles.handle"
      />
      <Handle type="target" :position="Position.Left" :connectable="false" :class="styles.handle" />
    </div>
    <template v-if="!cardOff" #tooltip>
      <div :class="styles.cardTitle">{{ props.data.label }}</div>
      <div v-for="pair in card" :key="pair.column">{{ pair.column }}: {{ pair.value }}</div>
    </template>
  </PlTooltip>
</template>

<style module>
.root {
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding-inline: 10px;
  border: 1px solid var(--border-color-default);
  border-radius: 6px;
  background: var(--bg-elevated-01);
  color: var(--txt-01);
  font-size: 13px;
  line-height: 18px;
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

  & .line {
    color: var(--txt-02);
  }
}

.hover {
  outline: 2px solid var(--border-color-focus);
}

.label,
.pair {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.line {
  display: flex;
  gap: 4px;
  color: var(--txt-03);
  font-size: 11px;
  line-height: 14px;
}

.pair + .pair::before {
  content: "·";
  margin-inline-end: 4px;
}

.hit {
  all: unset;
  font-weight: 700;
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

.looseRoom {
  padding-inline-end: 26px;
}

.loose {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-end: 6px;
  display: flex;
  translate: 0 -50%;
}

.handle {
  opacity: 0;
  pointer-events: none;
}

.cardTitle {
  font-weight: 600;
}
</style>
