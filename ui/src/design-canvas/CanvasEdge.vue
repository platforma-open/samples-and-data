<script lang="ts" setup>
import { computed, inject, useCssModule } from "vue";
import type { ArrowKind } from "./arrows";
import { arrowhead, endsKey, headSize, outward, route, routeAt, routePath } from "./geometry";
import { marksKey } from "./marks";

/** What a canvas arrow carries. */
export type CanvasEdgeData = { kind: ArrowKind };

const tickAt = { start: 0.12, along: 0.14, halfLength: 7 };
const handleOffset = 6;
const remadeHeadSize = 10;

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

const shape = computed(() => {
  const placed = ends?.value.get(props.id);
  if (placed === undefined) {
    return undefined;
  }
  const head = props.data.kind === "remade" ? remadeHeadSize : headSize;
  const base = outward(placed.to, head);
  const pieces = route(placed.from, base);
  const path = routePath(pieces);
  const middle = routeAt(pieces, 0.5);
  const start = routeAt(pieces, tickAt.start);
  const along = routeAt(pieces, tickAt.along);
  const length = Math.hypot(along.x - start.x, along.y - start.y) || 1;
  const tick = {
    x: (-(along.y - start.y) / length) * tickAt.halfLength,
    y: ((along.x - start.x) / length) * tickAt.halfLength,
  };
  return {
    path,
    hit: `${path} L ${placed.to.x} ${placed.to.y}`,
    head: arrowhead([base, placed.to], head),
    middle,
    tick: `M ${start.x - tick.x} ${start.y - tick.y} L ${start.x + tick.x} ${start.y + tick.y}`,
    handles: [
      { end: "parent", at: outward(placed.from, handleOffset) },
      { end: "child", at: outward(base, handleOffset) },
    ],
  };
});

const captions: Partial<Record<ArrowKind, string>> = { later: "later" };
const caption = computed(() => captions[props.data.kind]);
</script>

<template>
  <g
    v-if="shape"
    :class="[styles.root, styles[props.data.kind], (props.selected || hovered) && styles.active]"
  >
    <path :d="shape.hit" :class="styles.hit" />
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

.later .line {
  stroke-dasharray: 8 4;
}

.remade .line {
  stroke-width: 3.5;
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
