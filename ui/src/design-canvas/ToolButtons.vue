<script lang="ts" setup>
import { PlIcon24, PlTooltip } from "@platforma-sdk/ui-vue";
import { useCssModule } from "vue";
import type { Tool } from "./DesignCanvas.vue";
import { tools } from "./tools";

const props = defineProps<{ tool: Tool; mode: "edit" | "view" }>();
const emit = defineEmits<{ pick: [tool: Tool] }>();
const styles = useCssModule();
</script>

<template>
  <div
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
        :disabled="props.mode === 'view'"
        :aria-pressed="props.mode === 'edit' && props.tool === item.tool"
        :aria-description="item.description"
        @click="emit('pick', item.tool)"
      >
        <PlIcon24 v-if="item.tool === 'pointer'" name="cursor-pointer" :class="styles.glyph" />
        <svg
          v-else
          :class="[styles.glyph, styles[item.tool]]"
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path
            v-if="item.tool === 'later'"
            d="M 1 8 C 2 6.4, 3 6.4, 4 8 S 6 9.6, 7 8 S 9 6.4, 10 8 L 11 8"
            :class="styles.line"
          />
          <path v-else d="M 1 8 L 11 8" :class="styles.line" />
          <path
            v-if="item.tool === 'remade'"
            d="M 3.5 11 L 5 5 M 6.5 11 L 8 5"
            :class="styles.line"
          />
          <path d="M 15 8 L 10 5 L 10 11 Z" :class="styles.head" />
        </svg>
        <span :class="styles.name">{{ item.name }}</span>
        <kbd :class="styles.key">{{ item.key.toUpperCase() }}</kbd>
      </button>
      <template #tooltip>{{ item.description }}</template>
    </PlTooltip>
  </div>
</template>

<style module>
.tip {
  display: block;

  &:first-child .button {
    border-start-start-radius: var(--edge-radius);
    border-start-end-radius: var(--edge-radius);
  }

  &:last-child .button {
    border-end-start-radius: var(--edge-radius);
    border-end-end-radius: var(--edge-radius);
  }
}

.button {
  display: grid;
  grid-template-columns: var(--icon-size) 1fr auto;
  align-items: center;
  gap: var(--icon-inset);
  inline-size: 100%;
  block-size: var(--control-size);
  padding-inline: var(--icon-inset);
  border: none;
  background: transparent;
  color: var(--txt-02);
  font: inherit;
  font-size: 13px;
  text-align: start;
  cursor: pointer;

  &:hover:enabled:not([aria-pressed="true"]) {
    background: var(--btn-sec-hover-grey);
  }

  &[aria-pressed="true"] {
    background: var(--color-active-select);
    color: var(--txt-01);
  }

  &:disabled {
    --icon-color: currentcolor;

    color: var(--txt-03);
    cursor: default;

    & .key {
      visibility: hidden;
    }
  }
}

.glyph {
  inline-size: var(--icon-size);
  block-size: var(--icon-size);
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
  stroke-width: 1;
}

.head {
  fill: currentcolor;
}

.later .line {
  stroke-linejoin: round;
}

.slice .line {
  stroke-dasharray: 3 2;
}
</style>
