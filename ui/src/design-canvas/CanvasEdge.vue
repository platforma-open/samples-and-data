<script lang="ts" setup>
import { computed, inject, useCssModule } from "vue";
import type { ArrowKind } from "./arrows";
import {
  arrowhead,
  doubleCut,
  endsKey,
  headSize,
  linePath,
  outward,
  route,
  routeAt,
  routePath,
  wavyPoints,
} from "./geometry";
import { marksKey } from "./marks";

/** What a canvas arrow carries. */
export type CanvasEdgeData = { kind: ArrowKind };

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

const shape = computed(() => {
  const placed = ends?.value.get(props.id);
  if (placed === undefined) {
    return undefined;
  }
  const base = outward(placed.to, headSize);
  const pieces = route(placed.from, base);
  const path = routePath(pieces);
  return {
    path,
    line: props.data.kind === "later" ? linePath(wavyPoints(pieces)) : path,
    hit: `${path} L ${placed.to.x} ${placed.to.y}`,
    head: arrowhead([base, placed.to], headSize),
    middle: routeAt(pieces, 0.5),
    ...(props.data.kind === "remade" && {
      cut: doubleCut(pieces)
        .map((stroke) => linePath(stroke))
        .join(" "),
    }),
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
    <path :d="shape.line" :class="styles.line" />
    <path v-if="shape.cut !== undefined" :d="shape.cut" :class="styles.line" />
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
  stroke-width: 1.4;
  stroke-linejoin: round;
}

.slice .line {
  stroke-dasharray: 6 4;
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
