<script lang="ts" setup>
import { PlIcon24, PlTooltip } from "@platforma-sdk/ui-vue";
import { useCssModule } from "vue";
import type { Tool } from "./DesignCanvas.vue";
import { tools } from "./tools";

const props = defineProps<{ tool: Tool }>();
const emit = defineEmits<{ pick: [tool: Tool] }>();
const styles = useCssModule();
</script>

<template>
  <div
    :class="styles.root"
    role="toolbar"
    aria-label="Tools"
    aria-orientation="vertical"
    focusgroup="toolbar wrap block"
  >
    <PlTooltip
      v-for="item in tools"
      :key="item.tool"
      :class="styles.tip"
      :open-delay="0"
      :close-delay="0"
      position="right"
    >
      <button
        type="button"
        :class="styles.button"
        :aria-pressed="props.tool === item.tool"
        :aria-description="item.description"
        @click="emit('pick', item.tool)"
      >
        <PlIcon24 v-if="item.tool === 'pointer'" name="cursor-pointer" :class="styles.icon" />
        <svg
          v-else
          :class="[styles.swatch, styles[item.tool]]"
          viewBox="0 0 32 12"
          aria-hidden="true"
        >
          <path v-if="item.tool === 'remade'" d="M 2 6 L 24 6" :class="styles.outer" />
          <path d="M 2 6 L 24 6" :class="styles.line" />
          <path v-if="item.tool === 'slice'" d="M 8 2 L 8 10" :class="styles.line" />
          <path d="M 30 6 L 23 2.5 L 23 9.5 Z" :class="styles.head" />
        </svg>
        <span :class="styles.name">{{ item.name }}</span>
        <kbd :class="styles.key">{{ item.key.toUpperCase() }}</kbd>
      </button>
      <template #tooltip>{{ item.description }}</template>
    </PlTooltip>
  </div>
</template>

<style module>
.root {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
}

.tip {
  display: block;
}

.button {
  display: grid;
  grid-template-columns: 32px 1fr auto;
  align-items: center;
  gap: 8px;
  inline-size: 100%;
  block-size: 32px;
  padding-inline: 6px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--txt-02);
  font: inherit;
  font-size: 13px;
  text-align: start;
  cursor: pointer;

  &:hover {
    background: var(--btn-sec-hover-grey);
  }

  &[aria-pressed="true"] {
    background: var(--color-active-select);
    color: var(--txt-01);
  }
}

.icon {
  justify-self: center;
}

.swatch {
  inline-size: 32px;
  block-size: 12px;
}

.name {
  white-space: nowrap;
}

.key {
  min-inline-size: 18px;
  padding-inline: 4px;
  border: 1px solid var(--border-color-div-grey);
  border-radius: 4px;
  color: var(--txt-03);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
}

.line {
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.5;
}

.head {
  fill: currentcolor;
}

.round .line {
  stroke-dasharray: 5 3;
}

.time .line {
  stroke-dasharray: 1.5 3;
  stroke-linecap: round;
}

.outer {
  fill: none;
  stroke: currentcolor;
  stroke-width: 5;
}

.remade .line {
  stroke: var(--bg-elevated-01);
  stroke-width: 2;
}
</style>
