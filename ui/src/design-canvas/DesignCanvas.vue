<script lang="ts" setup>
import type { DesignDraft } from "@platforma-open/milaboratories.samples-and-data.model";
import { showContextMenu } from "@platforma-sdk/ui-vue";
import type {
  Edge,
  EdgeMouseEvent,
  Node,
  NodeDragEvent,
  NodeMouseEvent,
  Padding,
} from "@vue-flow/core";
import { VueFlow, useVueFlow } from "@vue-flow/core";
import { computed, shallowRef, useCssModule, useTemplateRef, watch } from "vue";
import type { CanvasEdgeData } from "./CanvasEdge.vue";
import CanvasEdge from "./CanvasEdge.vue";
import type { CanvasNodeData } from "./CanvasNode.vue";
import CanvasNode from "./CanvasNode.vue";
import type { ArrowKind, Refusal } from "./arrows";
import { arrowKey, arrowsOf, connectRefusal, looseIds } from "./arrows";
import type { EditResult } from "./edit";
import {
  addNode,
  connect,
  disconnect,
  move,
  raise,
  remove,
  rename,
  reverse,
  setKind,
  swap,
} from "./edit";
import type { Point } from "./geometry";
import { borderFraction, curve, curvePath, endOf, nodeBox } from "./geometry";
import { nodeSize } from "./sync";

/** The pointer, or an arrow kind to draw. */
export type Tool = "pointer" | ArrowKind;

const props = defineProps<{
  draft: DesignDraft;
  labels: Map<string, string>;
  tool: Tool;
  mode: "edit" | "view";
  marks: Map<string, "match" | "hover">;
}>();
const emit = defineEmits<{
  change: [draft: DesignDraft];
  select: [ids: string[]];
}>();

const refusalText: Record<Refusal, string> = {
  self: "",
  exists: "Already connected.",
  cycle: "This would make a loop.",
  kind: "Arrows into a node share one kind.",
  mix: "Only Portion or Remade arrows can merge.",
};

const styles = useCssModule();
const root = useTemplateRef<HTMLElement>("root");
const flowId = `design-canvas-${crypto.randomUUID()}`;
const { findNode, fitView, flowToScreenCoordinate, screenToFlowCoordinate, zoomIn, zoomOut } =
  useVueFlow(flowId);
const selected = shallowRef(new Set<string>());
const editing = computed(() => props.mode === "edit");

const loose = computed(() => looseIds(props.draft));
const sequencedIds = computed(() => {
  const unsequenced = new Set(
    props.draft.materials.filter((material) => !material.sequenced).map((material) => material.id),
  );
  return new Set(props.draft.layout.map((place) => place.id).filter((id) => !unsequenced.has(id)));
});

const nodes = computed<Node<CanvasNodeData>[]>(() =>
  props.draft.layout.map((place, index) => ({
    id: place.id,
    type: "design",
    position: { x: place.x, y: place.y },
    zIndex: index,
    selected: selected.value.has(place.id),
    data: {
      label:
        props.labels.get(place.id) ?? (sequencedIds.value.has(place.id) ? "Unnamed sample" : ""),
      sequenced: sequencedIds.value.has(place.id),
      loose: loose.value.has(place.id),
      mark: props.marks.get(place.id) ?? "none",
      editable: editing.value,
    },
  })),
);

const edges = computed<Edge<CanvasEdgeData>[]>(() =>
  arrowsOf(props.draft).map((arrow) => {
    const key = arrowKey(arrow.parent, arrow.child);
    const ends = props.draft.anchors[key] ?? { from: [1, 0.5], to: [0, 0.5] };
    const both =
      props.marks.get(arrow.parent) === "hover" && props.marks.get(arrow.child) === "hover";
    return {
      id: key,
      source: arrow.parent,
      target: arrow.child,
      type: "design",
      data: { kind: arrow.kind, from: ends.from, to: ends.to, mark: both ? "hover" : "none" },
    };
  }),
);

function apply(result: EditResult) {
  if ("draft" in result) {
    emit("change", result.draft);
  }
}

const boxOf = (id: string | undefined) => nodeBox(findNode(id));

const flowPoint = (event: MouseEvent) =>
  screenToFlowCoordinate({ x: event.clientX, y: event.clientY });

function nodeIdAt(event: MouseEvent) {
  const point = flowPoint(event);
  return props.draft.layout.findLast((place) => {
    const box = boxOf(place.id);
    return (
      box !== undefined &&
      point.x >= box.x &&
      point.x <= box.x + box.width &&
      point.y >= box.y &&
      point.y <= box.y + box.height
    );
  })?.id;
}

type Drawing = {
  parent: string;
  from: [number, number];
  pointer: Point;
  child?: string;
  refused?: Refusal;
};
const drawing = shallowRef<Drawing>();

function startDrawing(event: PointerEvent) {
  const parent = nodeIdAt(event);
  const box = boxOf(parent);
  if (
    !editing.value ||
    props.tool === "pointer" ||
    parent === undefined ||
    box === undefined ||
    event.button !== 0
  ) {
    return;
  }
  event.stopPropagation();
  event.preventDefault();
  drawing.value = {
    parent,
    from: borderFraction(box, flowPoint(event)),
    pointer: flowPoint(event),
  };
  window.addEventListener("pointermove", continueDrawing);
  window.addEventListener("pointerup", finishDrawing, { once: true });
}

function target(event: PointerEvent, current: Drawing): Pick<Drawing, "child" | "refused"> {
  const child = nodeIdAt(event);
  if (child === undefined || child === current.parent || props.tool === "pointer") {
    return {};
  }
  const refused = connectRefusal(props.draft, { parent: current.parent, child, kind: props.tool });
  return { child, ...(refused !== undefined && { refused }) };
}

function continueDrawing(event: PointerEvent) {
  if (drawing.value === undefined) {
    return;
  }
  const { child: _, refused: __, ...rest } = drawing.value;
  drawing.value = { ...rest, pointer: flowPoint(event), ...target(event, drawing.value) };
}

function finishDrawing(event: PointerEvent) {
  window.removeEventListener("pointermove", continueDrawing);
  const current = drawing.value;
  drawing.value = undefined;
  if (current === undefined || props.tool === "pointer") {
    return;
  }
  const { child } = target(event, current);
  const box = boxOf(child);
  if (child === undefined || box === undefined) {
    return;
  }
  apply(
    connect(
      props.draft,
      { parent: current.parent, child, kind: props.tool },
      { from: current.from, to: borderFraction(box, flowPoint(event)) },
    ),
  );
}

const ghost = computed(() => {
  const current = drawing.value;
  const container = root.value?.getBoundingClientRect();
  const source = boxOf(current?.parent);
  if (current === undefined || container === undefined || source === undefined) {
    return undefined;
  }
  const targetBox = boxOf(current.refused === undefined ? current.child : undefined);
  const start = endOf(source, current.from);
  const end =
    targetBox === undefined
      ? { ...current.pointer, normal: { x: 0, y: 0 } }
      : endOf(targetBox, borderFraction(targetBox, current.pointer));
  const toScreen = (point: Point) => {
    const screen = flowToScreenCoordinate(point);
    return { x: screen.x - container.left, y: screen.y - container.top };
  };
  const points = curve(start, end).map(toScreen);
  return {
    path: curvePath(points),
    refused: current.refused,
    tip: points.at(-1)!,
  };
});

function onDragStop({ nodes: dragged }: NodeDragEvent) {
  const places = new Map(dragged.map((node) => [node.id, node.position]));
  emit("change", raise(move(props.draft, places), new Set(places.keys())));
}

function onNodeClick({ node }: NodeMouseEvent) {
  if (editing.value && props.draft.layout.at(-1)?.id !== node.id) {
    emit("change", raise(props.draft, new Set([node.id])));
  }
}

function onEdgeClick({ edge }: EdgeMouseEvent) {
  if (editing.value && props.tool !== "pointer") {
    apply(setKind(props.draft, edge.target, props.tool));
  }
}

const onSelectionChange = ({ nodes: chosen }: { nodes: { id: string }[] }) => onSelection(chosen);

function onSelection(nodesSelected: { id: string }[]) {
  selected.value = new Set(nodesSelected.map((node) => node.id));
  emit("select", Array.from(selected.value));
}

function onPaneMenu(event: MouseEvent) {
  event.preventDefault();
  if (!editing.value) {
    return;
  }
  const at = flowPoint(event);
  showContextMenu(event, [
    {
      text: "Add node",
      cb: () =>
        emit(
          "change",
          addNode(props.draft, {
            id: `node-${crypto.randomUUID()}`,
            x: at.x - nodeSize.width / 2,
            y: at.y - nodeSize.height / 2,
          }),
        ),
    },
  ]);
}

function onNodeMenu({ event, node }: NodeMouseEvent) {
  event.preventDefault();
  if (!editing.value || !(event instanceof MouseEvent)) {
    return;
  }
  const chosen = selected.value.has(node.id) ? selected.value : new Set([node.id]);
  const pair = Array.from(chosen);
  showContextMenu(event, [
    ...(pair.length === 2
      ? [{ text: "Swap", cb: () => emit("change", swap(props.draft, pair[0]!, pair[1]!)) }]
      : []),
    { text: "Delete", cb: () => emit("change", remove(props.draft, chosen)) },
  ]);
}

function onEdgeMenu({ event, edge }: EdgeMouseEvent) {
  event.preventDefault();
  if (!editing.value || !(event instanceof MouseEvent)) {
    return;
  }
  showContextMenu(event, [
    { text: "Reverse", cb: () => apply(reverse(props.draft, edge.source, edge.target)) },
    { text: "Delete", cb: () => emit("change", disconnect(props.draft, edge.source, edge.target)) },
  ]);
}

function onRename(id: string, name: string) {
  emit("change", rename(props.draft, id, name));
}

watch(
  () => props.draft.layout,
  (layout) => {
    const present = new Set(layout.map((place) => place.id));
    if (!selected.value.isSubsetOf(present)) {
      onSelection(Array.from(selected.value.intersection(present), (id) => ({ id })));
    }
  },
);

defineExpose({
  fit: (padding: Padding = 24) => fitView({ padding, duration: 200 }),
  zoomIn: () => zoomIn({ duration: 150 }),
  zoomOut: () => zoomOut({ duration: 150 }),
  removeSelected: () => {
    if (editing.value && selected.value.size > 0) {
      emit("change", remove(props.draft, selected.value));
    }
  },
});
</script>

<template>
  <div
    ref="root"
    :class="[styles.root, props.tool !== 'pointer' && editing && styles.drawing]"
    @pointerdown.capture="startDrawing"
  >
    <VueFlow
      :id="flowId"
      :class="styles.flow"
      :nodes="nodes"
      :edges="edges"
      :nodes-draggable="editing && props.tool === 'pointer'"
      :nodes-connectable="false"
      :elements-selectable="editing"
      :elevate-nodes-on-select="false"
      :selection-key-code="editing ? true : null"
      multi-selection-key-code="Shift"
      :pan-on-drag="editing ? [1] : true"
      pan-on-scroll
      zoom-on-pinch
      :min-zoom="0.1"
      :max-zoom="2"
      :delete-key-code="null"
      @node-drag-stop="onDragStop"
      @node-click="onNodeClick"
      @edge-click="onEdgeClick"
      @selection-change="onSelectionChange"
      @pane-context-menu="onPaneMenu"
      @node-context-menu="onNodeMenu"
      @edge-context-menu="onEdgeMenu"
    >
      <template #node-design="nodeProps">
        <CanvasNode v-bind="nodeProps" @rename="(name) => onRename(nodeProps.id, name)" />
      </template>
      <template #edge-design="edgeProps">
        <CanvasEdge v-bind="edgeProps" />
      </template>
    </VueFlow>
    <svg v-if="ghost" :class="styles.ghost">
      <path :d="ghost.path" :class="[styles.ghostLine, ghost.refused && styles.refused]" />
    </svg>
    <div
      v-if="ghost?.refused && refusalText[ghost.refused] !== ''"
      :class="styles.refusal"
      :style="{ left: `${ghost.tip.x + 12}px`, top: `${ghost.tip.y + 12}px` }"
    >
      {{ refusalText[ghost.refused] }}
    </div>
  </div>
</template>

<style>
@import "@vue-flow/core/dist/style.css";
</style>

<style module>
.root {
  position: relative;
  inline-size: 100%;
  block-size: 100%;
}

.flow {
  inline-size: 100%;
  block-size: 100%;
}

.drawing :global(.vue-flow__node) {
  cursor: crosshair;
}

.ghost {
  position: absolute;
  z-index: 4;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  pointer-events: none;
}

.ghostLine {
  fill: none;
  stroke: var(--border-color-focus);
  stroke-width: 1.5;
}

.refused {
  stroke: var(--txt-error);
  stroke-dasharray: 4 4;
}

.refusal {
  position: absolute;
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--bg-elevated-01);
  border: 1px solid var(--border-color-error);
  color: var(--txt-error);
  font-size: 12px;
  pointer-events: none;
  white-space: nowrap;
}
</style>
