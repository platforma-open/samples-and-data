<script lang="ts" setup>
import { useVueFlow } from "@vue-flow/core";
import { computed, inject, useCssModule } from "vue";
import type { ArrowKind } from "./arrows";
import { arrowhead, curve, curvePath, endOf, nodeBox, pointAt } from "./geometry";
import { marksKey } from "./marks";

/** What a canvas arrow carries. */
export type CanvasEdgeData = {
  kind: ArrowKind;
  from: [number, number];
  to: [number, number];
};

const tickAt = { start: 0.12, along: 0.14, halfLength: 7 };

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  source: string;
  target: string;
  data: CanvasEdgeData;
  selected?: boolean;
}>();
const styles = useCssModule();
const { findNode } = useVueFlow();
const marks = inject(marksKey);
const hovered = computed(
  () => marks?.value.get(props.source) === "hover" && marks.value.get(props.target) === "hover",
);

const shape = computed(() => {
  const source = nodeBox(findNode(props.source));
  const target = nodeBox(findNode(props.target));
  if (source === undefined || target === undefined) {
    return undefined;
  }
  const points = curve(endOf(source, props.data.from), endOf(target, props.data.to));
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

.caption {
  fill: var(--edge-color);
  font-size: 11px;
  text-anchor: middle;
  paint-order: stroke;
  stroke: var(--bg-elevated-01);
  stroke-width: 4px;
}
</style>
