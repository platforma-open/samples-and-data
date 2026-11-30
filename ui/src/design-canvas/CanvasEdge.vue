<script lang="ts" setup>
import { computed, inject, useCssModule } from "vue";
import type { ArrowKind } from "./arrows";
import type { End } from "./geometry";
import { arrowhead, curve, curvePath, endsKey, headSize, pointAt } from "./geometry";
import { marksKey } from "./marks";

/** What a canvas arrow carries. */
export type CanvasEdgeData = { kind: ArrowKind };

const tickAt = { start: 0.12, along: 0.14, halfLength: 7 };
const handleOffset = 6;

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  id: string;
  source: string;
  target: string;
  data: CanvasEdgeData;
  selected?: boolean;
  editable: boolean;
}>();
const styles = useCssModule();
const marks = inject(marksKey);
const ends = inject(endsKey);
const hovered = computed(
  () => marks?.value.get(props.source) === "hover" && marks.value.get(props.target) === "hover",
);

const handleAt = (end: End, offset: number) => ({
  x: end.x + end.normal.x * offset,
  y: end.y + end.normal.y * offset,
});

const shape = computed(() => {
  const placed = ends?.value.get(props.id);
  if (placed === undefined) {
    return undefined;
  }
  const points = curve(placed.from, placed.to);
  const middle = pointAt(points, 0.5);
  const start = pointAt(points, tickAt.start);
  const along = pointAt(points, tickAt.along);
  const length = Math.hypot(along.x - start.x, along.y - start.y) || 1;
  const tick = {
    x: (-(along.y - start.y) / length) * tickAt.halfLength,
    y: ((along.x - start.x) / length) * tickAt.halfLength,
  };
  return {
    path: curvePath(points),
    head: arrowhead(points),
    middle,
    tick: `M ${start.x - tick.x} ${start.y - tick.y} L ${start.x + tick.x} ${start.y + tick.y}`,
    handles: [
      { end: "parent", at: handleAt(placed.from, handleOffset) },
      { end: "child", at: handleAt(placed.to, headSize + handleOffset) },
    ],
  };
});

const captions: Partial<Record<ArrowKind, string>> = { round: "round", time: "time" };
const caption = computed(() => captions[props.data.kind]);
</script>

<template>
  <g
    v-if="shape"
    :class="[styles.root, styles[props.data.kind], (props.selected || hovered) && styles.active]"
  >
    <path :d="shape.path" :class="styles.hit" />
    <path v-if="props.data.kind === 'remade'" :d="shape.path" :class="styles.outer" />
    <path :d="shape.path" :class="styles.line" />
    <path v-if="props.data.kind === 'slice'" :d="shape.tick" :class="styles.line" />
    <path :d="shape.head" :class="styles.head" />
    <text v-if="caption" :x="shape.middle.x" :y="shape.middle.y - 6" :class="styles.caption">
      {{ caption }}
    </text>
    <template v-if="props.selected && props.editable">
      <circle
        v-for="handle in shape.handles"
        :key="handle.end"
        :cx="handle.at.x"
        :cy="handle.at.y"
        r="4.5"
        :class="styles.handle"
        :data-arrow="props.id"
        :data-arrow-end="handle.end"
      >
        <title>Drag to another node</title>
      </circle>
    </template>
  </g>
</template>

<style module>
.root {
  --edge-color: var(--txt-02);
}

.active {
  --edge-color: var(--border-color-focus);
}

.hit {
  fill: none;
  stroke: transparent;
  stroke-width: 14;
}

.line {
  fill: none;
  stroke: var(--edge-color);
  stroke-width: 1.5;
}

.head {
  fill: var(--edge-color);
}

.round .line {
  stroke-dasharray: 8 4;
}

.time .line {
  stroke-dasharray: 2 4;
  stroke-linecap: round;
}

.outer {
  fill: none;
  stroke: var(--edge-color);
  stroke-width: 5;
}

.remade .line {
  stroke: var(--bg-elevated-01);
  stroke-width: 2;
}

.handle {
  fill: var(--bg-elevated-01);
  stroke: var(--border-color-focus);
  stroke-width: 1.5;
  pointer-events: all;
  cursor: grab;
}

.caption {
  fill: var(--edge-color);
  font-size: 11px;
  text-anchor: middle;
  paint-order: stroke;
  stroke: var(--bg-elevated-01);
  stroke-width: 4px;
}
</style>
