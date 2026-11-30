<script lang="ts" setup>
import type { DesignDraft } from "@platforma-open/milaboratories.samples-and-data.model";
import { showContextMenu } from "@platforma-sdk/ui-vue";
import type {
  Edge,
  EdgeMouseEvent,
  GraphNode,
  Node,
  NodeDragEvent,
  NodeMouseEvent,
  Padding,
} from "@vue-flow/core";
import { VueFlow, useVueFlow } from "@vue-flow/core";
import { useTimeoutFn } from "@vueuse/core";
import {
  computed,
  onBeforeUnmount,
  provide,
  shallowRef,
  useCssModule,
  useTemplateRef,
  watch,
} from "vue";
import type { CanvasEdgeData } from "./CanvasEdge.vue";
import CanvasEdge from "./CanvasEdge.vue";
import type { CanvasNodeData } from "./CanvasNode.vue";
import CanvasNode from "./CanvasNode.vue";
import type { ArrowKind, Refusal } from "./arrows";
import { arrowKey, arrowsOf, connectRefusal, endsOf, looseIds } from "./arrows";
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
import type { Mark } from "./marks";
import { marksKey } from "./marks";
import { nodeSize } from "./sync";

/** The pointer, or an arrow kind to draw. */
export type Tool = "pointer" | ArrowKind;

const props = defineProps<{
  draft: DesignDraft;
  labels: Map<string, string>;
  tool: Tool;
  mode: "edit" | "view";
  marks: Map<string, Mark>;
}>();
const emit = defineEmits<{
  change: [draft: DesignDraft];
  arrange: [draft: DesignDraft];
  select: [ids: string[]];
  measured: [];
}>();

const refusalText: Record<Refusal, string> = {
  self: "",
  exists: "Already connected.",
  cycle: "This would make a loop.",
  kind: "Arrows into a node share one kind.",
  mix: "Only Portion or Remade arrows can merge.",
};
const noticeMs = 3000;

const styles = useCssModule();
const root = useTemplateRef<HTMLElement>("root");
const { findNode, fitView, getSelectedNodes, screenToFlowCoordinate, viewport, zoomIn, zoomOut } =
  useVueFlow();
const editing = computed(() => props.mode === "edit");
provide(
  marksKey,
  computed(() => props.marks),
);

const selectedIds = computed(() => getSelectedNodes.value.map((node) => node.id));
watch(
  () => selectedIds.value.join("\n"),
  () => emit("select", selectedIds.value),
);

const loose = computed(() => looseIds(props.draft));
const unsequenced = computed(
  () =>
    new Set(
      props.draft.materials
        .filter((material) => !material.sequenced)
        .map((material) => material.id),
    ),
);

const sameData = (left: CanvasNodeData, right: CanvasNodeData) =>
  left.label === right.label &&
  left.sequenced === right.sequenced &&
  left.loose === right.loose &&
  left.editable === right.editable;
let nodeData = new Map<string, CanvasNodeData>();

const nodes = computed<Node<CanvasNodeData>[]>(() => {
  const previous = nodeData;
  nodeData = new Map(
    props.draft.layout.map((place) => {
      const sequenced = !unsequenced.value.has(place.id);
      const next: CanvasNodeData = {
        label: props.labels.get(place.id) ?? (sequenced ? "Unnamed sample" : ""),
        sequenced,
        loose: loose.value.has(place.id),
        editable: editing.value,
      };
      const kept = previous.get(place.id);
      return [place.id, kept !== undefined && sameData(kept, next) ? kept : next];
    }),
  );
  return props.draft.layout.map((place, index) => ({
    id: place.id,
    type: "design",
    position: { x: place.x, y: place.y },
    zIndex: index,
    data: nodeData.get(place.id)!,
  }));
});

const edges = computed<Edge<CanvasEdgeData>[]>(() => {
  const placed = new Set(props.draft.layout.map((place) => place.id));
  return arrowsOf(props.draft)
    .filter((arrow) => placed.has(arrow.parent) && placed.has(arrow.child))
    .map((arrow) => {
      const ends = endsOf(props.draft, arrow.parent, arrow.child);
      return {
        id: arrowKey(arrow.parent, arrow.child),
        source: arrow.parent,
        target: arrow.child,
        type: "design",
        data: { kind: arrow.kind, from: ends.from, to: ends.to },
      };
    });
});

const notice = shallowRef<{ text: string; at: Point }>();
const hideNotice = useTimeoutFn(() => (notice.value = undefined), noticeMs, { immediate: false });

function localPoint(event: MouseEvent): Point {
  const box = root.value?.getBoundingClientRect();
  return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) };
}

function apply(result: EditResult, event: MouseEvent) {
  if ("draft" in result) {
    emit("change", result.draft);
    return;
  }
  const text = refusalText[result.refused];
  if (text !== "") {
    notice.value = { text, at: localPoint(event) };
    hideNotice.start();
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

function stopDrawing() {
  drawing.value = undefined;
  window.removeEventListener("pointermove", continueDrawing);
  window.removeEventListener("pointerup", finishDrawing);
  window.removeEventListener("pointercancel", stopDrawing);
}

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
  window.addEventListener("pointerup", finishDrawing);
  window.addEventListener("pointercancel", stopDrawing);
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
  const current = drawing.value;
  stopDrawing();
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
    event,
  );
}

onBeforeUnmount(stopDrawing);

const ghost = computed(() => {
  const current = drawing.value;
  const source = boxOf(current?.parent);
  if (current === undefined || source === undefined) {
    return undefined;
  }
  const targetBox = boxOf(current.refused === undefined ? current.child : undefined);
  const start = endOf(source, current.from);
  const end =
    targetBox === undefined
      ? { ...current.pointer, normal: { x: 0, y: 0 } }
      : endOf(targetBox, borderFraction(targetBox, current.pointer));
  const { x: offsetX, y: offsetY, zoom } = viewport.value;
  const toScreen = (point: Point) => ({
    x: point.x * zoom + offsetX,
    y: point.y * zoom + offsetY,
  });
  const points = curve(start, end).map(toScreen);
  return {
    path: curvePath(points),
    refused: current.refused,
    tip: points.at(-1)!,
  };
});

const refusal = computed(() => {
  const refused = ghost.value?.refused;
  if (ghost.value === undefined || refused === undefined) {
    return notice.value;
  }
  return { text: refusalText[refused], at: ghost.value.tip };
});

function onDragStop({ nodes: dragged }: NodeDragEvent) {
  const places = new Map(dragged.map((node) => [node.id, node.position]));
  emit("change", raise(move(props.draft, places), new Set(places.keys())));
}

function onNodeClick({ node }: NodeMouseEvent) {
  if (editing.value && props.draft.layout.at(-1)?.id !== node.id) {
    emit("arrange", raise(props.draft, new Set([node.id])));
  }
}

function onEdgeClick({ event, edge }: EdgeMouseEvent) {
  if (editing.value && props.tool !== "pointer" && event instanceof MouseEvent) {
    apply(setKind(props.draft, edge.target, props.tool), event);
  }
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

function nodesMenu(event: MouseEvent, chosen: Set<string>) {
  event.preventDefault();
  if (!editing.value) {
    return;
  }
  const pair = Array.from(chosen);
  const onlySamples = chosen.isDisjointFrom(unsequenced.value);
  const hasArrows = arrowsOf(props.draft).some(
    (arrow) => chosen.has(arrow.parent) || chosen.has(arrow.child),
  );
  const options = [
    ...(pair.length === 2
      ? [{ text: "Swap", cb: () => emit("change", swap(props.draft, pair[0]!, pair[1]!)) }]
      : []),
    ...(!onlySamples || hasArrows
      ? [
          {
            text: onlySamples ? "Remove arrows" : "Delete",
            cb: () => emit("change", remove(props.draft, chosen)),
          },
        ]
      : []),
  ];
  if (options.length > 0) {
    showContextMenu(event, options);
  }
}

function onNodeMenu({ event, node }: NodeMouseEvent) {
  if (event instanceof MouseEvent) {
    const selected = new Set(selectedIds.value);
    nodesMenu(event, selected.has(node.id) ? selected : new Set([node.id]));
  }
}

function onSelectionMenu({ event, nodes: chosen }: { event: MouseEvent; nodes: GraphNode[] }) {
  nodesMenu(event, new Set(chosen.map((node) => node.id)));
}

function onEdgeMenu({ event, edge }: EdgeMouseEvent) {
  event.preventDefault();
  if (!editing.value || !(event instanceof MouseEvent)) {
    return;
  }
  showContextMenu(event, [
    { text: "Reverse", cb: () => apply(reverse(props.draft, edge.source, edge.target), event) },
    { text: "Delete", cb: () => emit("change", disconnect(props.draft, edge.source, edge.target)) },
  ]);
}

function onRename(id: string, name: string) {
  emit("change", rename(props.draft, id, name));
}

defineExpose({
  fit: (padding: Padding) => fitView({ padding, duration: 200 }),
  zoomIn: () => zoomIn({ duration: 150 }),
  zoomOut: () => zoomOut({ duration: 150 }),
  removeSelected: () => {
    if (editing.value && selectedIds.value.length > 0) {
      emit("change", remove(props.draft, new Set(selectedIds.value)));
    }
  },
  cancelDrawing: () => {
    const active = drawing.value !== undefined;
    stopDrawing();
    return active;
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
      only-render-visible-elements
      :min-zoom="0.1"
      :max-zoom="2"
      :delete-key-code="null"
      @nodes-initialized="emit('measured')"
      @node-drag-stop="onDragStop"
      @node-click="onNodeClick"
      @edge-click="onEdgeClick"
      @pane-context-menu="onPaneMenu"
      @node-context-menu="onNodeMenu"
      @selection-context-menu="onSelectionMenu"
      @edge-context-menu="onEdgeMenu"
    >
      <template #node-design="nodeProps">
        <CanvasNode
          :id="nodeProps.id"
          :data="nodeProps.data"
          :selected="nodeProps.selected"
          @rename="(name) => onRename(nodeProps.id, name)"
        />
      </template>
      <template #edge-design="edgeProps">
        <CanvasEdge
          :source="edgeProps.source"
          :target="edgeProps.target"
          :data="edgeProps.data"
          :selected="edgeProps.selected"
        />
      </template>
    </VueFlow>
    <svg v-if="ghost" :class="styles.ghost">
      <path :d="ghost.path" :class="[styles.ghostLine, ghost.refused && styles.refused]" />
    </svg>
    <div
      v-if="refusal !== undefined && refusal.text !== ''"
      :class="styles.refusal"
      :style="{ left: `${refusal.at.x + 12}px`, top: `${refusal.at.y + 12}px` }"
    >
      {{ refusal.text }}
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
