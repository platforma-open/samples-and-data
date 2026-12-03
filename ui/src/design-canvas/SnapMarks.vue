<script lang="ts" setup>
import type { ViewportTransform } from "@vue-flow/core";
import { computed, useCssModule } from "vue";
import type { Gap, GridGap, Guide } from "./snap";

const handle = { length: 16, width: 4, hit: 12, inset: 2 };
const tick = 4;

const props = defineProps<{
  guides: Guide[];
  gaps: Gap[];
  handles: GridGap[];
  viewport: ViewportTransform;
}>();
const emit = defineEmits<{ grab: [gap: GridGap, event: PointerEvent] }>();
const styles = useCssModule();

function toScreen(axis: "x" | "y", along: number, at: number) {
  const { x: offsetX, y: offsetY, zoom } = props.viewport;
  return axis === "x"
    ? { x: along * zoom + offsetX, y: at * zoom + offsetY }
    : { x: at * zoom + offsetX, y: along * zoom + offsetY };
}

const guideLines = computed(() =>
  props.guides.map((guide) => {
    const start = toScreen(guide.axis === "x" ? "y" : "x", guide.from, guide.at);
    const end = toScreen(guide.axis === "x" ? "y" : "x", guide.to, guide.at);
    return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
  }),
);

const gapMarks = computed(() =>
  props.gaps.map((gap) => {
    const start = toScreen(gap.axis, gap.from, gap.at);
    const end = toScreen(gap.axis, gap.to, gap.at);
    const across = gap.axis === "x" ? { x: 0, y: tick } : { x: tick, y: 0 };
    const ticks = [start, end]
      .map(
        (point) =>
          `M ${point.x - across.x} ${point.y - across.y} L ${point.x + across.x} ${point.y + across.y}`,
      )
      .join(" ");
    return `M ${start.x} ${start.y} L ${end.x} ${end.y} ${ticks}`;
  }),
);

const handleBoxes = computed(() =>
  props.handles.map((gap) => {
    const end = toScreen(gap.axis, (gap.from + gap.to) / 2, gap.overlapEnd);
    const start = handle.inset + handle.length;
    if (gap.axis === "x") {
      const top = end.y - start;
      return {
        axis: gap.axis,
        bar: { x: end.x - handle.width / 2, y: top, width: handle.width, height: handle.length },
        hit: { x: end.x - handle.hit / 2, y: top, width: handle.hit, height: handle.length },
      };
    }
    const left = end.x - start;
    return {
      axis: gap.axis,
      bar: { x: left, y: end.y - handle.width / 2, width: handle.length, height: handle.width },
      hit: { x: left, y: end.y - handle.hit / 2, width: handle.length, height: handle.hit },
    };
  }),
);
</script>

<template>
  <svg :class="styles.root">
    <path
      v-for="(line, index) in guideLines"
      :key="`guide-${index}`"
      :d="line"
      :class="styles.line"
    />
    <path v-for="(mark, index) in gapMarks" :key="`gap-${index}`" :d="mark" :class="styles.line" />
    <g
      v-for="(box, index) in handleBoxes"
      :key="`handle-${index}`"
      :class="[styles.handle, box.axis === 'x' ? styles.across : styles.down]"
      @pointerdown="(event) => emit('grab', props.handles[index]!, event)"
    >
      <rect v-bind="box.hit" :class="styles.hit" />
      <rect v-bind="box.bar" rx="2" :class="styles.bar" />
    </g>
  </svg>
</template>

<style module>
.root {
  position: absolute;
  z-index: 4;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  pointer-events: none;
}

.line {
  fill: none;
  stroke: var(--border-color-focus);
}

.handle {
  pointer-events: all;
}

.across {
  cursor: ew-resize;
}

.down {
  cursor: ns-resize;
}

.hit {
  fill: transparent;
}

.bar {
  fill: var(--border-color-focus);
  stroke: var(--bg-elevated-01);
}
</style>
