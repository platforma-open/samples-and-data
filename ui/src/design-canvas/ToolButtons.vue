<script lang="ts" setup>
import { PlIcon24 } from "@platforma-sdk/ui-vue";
import { useCssModule } from "vue";
import type { Tool } from "./DesignCanvas.vue";
import { tools } from "./tools";

const props = defineProps<{ tool: Tool; disabled: "none" | "all" }>();
const emit = defineEmits<{ pick: [tool: Tool] }>();
const styles = useCssModule();
</script>

<template>
  <div :class="styles.root" role="toolbar">
    <button
      v-for="item in tools"
      :key="item.tool"
      type="button"
      :class="[styles.button, props.tool === item.tool && styles.active]"
      :title="`${item.name} (${item.key.toUpperCase()})`"
      :aria-pressed="props.tool === item.tool"
      :disabled="props.disabled === 'all'"
      @click="emit('pick', item.tool)"
    >
      <PlIcon24 v-if="item.tool === 'pointer'" name="cursor-pointer" />
      <svg v-else :class="[styles.swatch, styles[item.tool]]" viewBox="0 0 32 12">
        <path v-if="item.tool === 'remade'" d="M 2 6 L 24 6" :class="styles.outer" />
        <path d="M 2 6 L 24 6" :class="styles.line" />
        <path v-if="item.tool === 'slice'" d="M 8 2 L 8 10" :class="styles.line" />
        <path d="M 30 6 L 23 2.5 L 23 9.5 Z" :class="styles.head" />
      </svg>
    </button>
  </div>
</template>

<style module>
.root {
  display: flex;
  gap: 2px;
}

.button {
  display: grid;
  place-items: center;
  inline-size: 40px;
  block-size: 32px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--txt-02);
  cursor: pointer;

  &:hover:not(:disabled) {
    background: var(--btn-sec-hover-grey);
  }

  &:disabled {
    cursor: default;
    opacity: 0.4;
  }
}

.active {
  background: var(--color-active-select);
  color: var(--txt-01);
}

.swatch {
  inline-size: 32px;
  block-size: 12px;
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
