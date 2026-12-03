<script lang="ts" setup>
import type {
  DesignDraft,
  DesignPlace,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { PlBtnGhost } from "@platforma-sdk/ui-vue";
import type {
  Edge,
  EdgeMouseEvent,
  Node,
  NodeChange,
  NodeDragEvent,
  NodeMouseEvent,
  Padding,
} from "@vue-flow/core";
import { SelectionMode, VueFlow, useVueFlow } from "@vue-flow/core";
import { useEventListener, useTimeoutFn } from "@vueuse/core";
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
import CanvasMenu from "./CanvasMenu.vue";
import type { CanvasNodeData } from "./CanvasNode.vue";
import CanvasNode from "./CanvasNode.vue";
import SnapMarks from "./SnapMarks.vue";
import { arrangeInGrid } from "./arrange";
import type { Arrow, ArrowKind, Refusal } from "./arrows";
import { arrowKey, arrowsOf, looseIds } from "./arrows";
import { busyKey, namingKey } from "./details";
import type { Connected, EditResult } from "./edit";
import {
  addNode,
  connectAll,
  disconnect,
  editEach,
  insertNode,
  move,
  raise,
  reattach,
  remove,
  removeArrows,
  rename,
  reverse,
  setKind,
  setKinds,
  swap,
} from "./edit";
import type { Box, Insets, LinkEnds, Piece, Point } from "./geometry";
import {
  arrowhead,
  buttonSpot,
  contains,
  endsKey,
  facingSides,
  freeArea,
  keepUnmoved,
  linkEnds,
  nodeBox,
  pointBox,
  revealView,
  route,
  routePath,
  sideEnd,
} from "./geometry";
import { hapticOnEnter } from "./haptics";
import { arrangedByArrows, cleanedUp, roomBetween } from "./layered";
import type { Mark } from "./marks";
import { marksKey } from "./marks";
import type { MenuSection } from "./menus";
import { arrowMenu } from "./menus";
import type { Axis, Gap, Grid, GridGap, Guide, SnapTargets } from "./snap";
import { bandGap, boundsOf, gridGaps, gridOf, snap, snapTargets, spread } from "./snap";
import { nodeSize } from "./sync";
import { onMac } from "./tools";
import { tween } from "./tween";

/** The pointer, or an arrow kind to draw. */
export type Tool = "select" | ArrowKind;

const props = defineProps<{
  draft: DesignDraft;
  labels: Map<string, string>;
  tool: Tool;
  mode: "edit" | "view";
  marks: Map<string, Mark>;
  covered: Insets;
}>();
const emit = defineEmits<{
  change: [draft: DesignDraft];
  arrange: [draft: DesignDraft];
  select: [ids: string[]];
  measured: [];
  paneClick: [];
}>();

const refusalText: Record<Refusal, string> = {
  self: "",
  exists: "Already connected.",
  cycle: "This would make a loop.",
  mix: "Multiple arrows into one node must all be Aliquot. Draw any other step through its own node, and pool with Aliquot arrows.",
};
const noticeMs = 5000;
const snapReach = 6;
const leastMove = 0.5;
const revealMargin = 24;
const minZoom = 0.1;
const bar = { size: 32, gap: 8 };

const styles = useCssModule();
const root = useTemplateRef<HTMLElement>("root");
const {
  addSelectedElements,
  applyEdgeChanges,
  dimensions,
  edges: flowEdges,
  findNode,
  fitView,
  getSelectedEdges,
  getSelectedNodes,
  removeSelectedElements,
  screenToFlowCoordinate,
  setCenter,
  setViewport,
  updateNode,
  userSelectionActive,
  viewport,
  zoomIn,
  zoomOut,
} = useVueFlow();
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
watch(
  () => `${selectedIds.value.join("\n")}|${getSelectedEdges.value.length}`,
  () => {
    if (userSelectionActive.value) {
      keepInnerArrows();
    }
  },
);
watch(editing, (on) => {
  if (!on) {
    removeSelectedElements();
  }
});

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

type Drawing = {
  fixed: string;
  moving: "parent" | "child";
  kind: ArrowKind;
  arrow?: Pick<Arrow, "parent" | "child">;
  pointer: Point;
  node?: string;
  refused?: (Refusal | undefined)[];
};
const drawing = shallowRef<Drawing>();
const reattaching = computed(() => {
  const arrow = drawing.value?.arrow;
  return arrow === undefined ? "" : arrowKey(arrow.parent, arrow.child);
});

const shownArrows = computed(() => {
  const placed = new Set(props.draft.layout.map((place) => place.id));
  return new Map(
    arrowsOf(props.draft)
      .filter((arrow) => placed.has(arrow.parent) && placed.has(arrow.child))
      .map((arrow) => [arrowKey(arrow.parent, arrow.child), arrow]),
  );
});

const edges = computed<Edge<CanvasEdgeData>[]>(() =>
  Array.from(shownArrows.value, ([id, arrow]) => ({
    id,
    source: arrow.parent,
    target: arrow.child,
    type: "design",
    data: { kind: arrow.kind },
  })),
);

const notice = shallowRef<{ text: string; at: Point }>();
const hideNotice = useTimeoutFn(() => (notice.value = undefined), noticeMs, { immediate: false });

function localPoint(event: MouseEvent): Point {
  const box = root.value?.getBoundingClientRect();
  return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) };
}

function notify(refused: Refusal, at: Point) {
  const text = refusalText[refused];
  if (text !== "") {
    notice.value = { text, at };
    hideNotice.start();
  }
}

function apply(result: EditResult, event: MouseEvent) {
  if ("draft" in result) {
    emit("change", result.draft);
    return;
  }
  notify(result.refused, localPoint(event));
}

function setSelectedKind(kind: ArrowKind) {
  const children = Array.from(
    new Set(
      getSelectedEdges.value
        .map((edge) => shownArrows.value.get(edge.id)?.child)
        .filter((child) => child !== undefined),
    ),
  );
  if (!editing.value || children.length === 0) {
    return;
  }
  const result = setKinds(props.draft, children, kind);
  if (result.draft !== props.draft) {
    emit("change", result.draft);
  }
  const index = result.refused.findIndex((reason) => reason !== undefined);
  if (index === -1) {
    return;
  }
  const box = boxOf(children[index]);
  if (box === undefined) {
    return;
  }
  const { x, y, zoom } = viewport.value;
  const top = box.y * zoom + y;
  const bottom = (box.y + box.height) * zoom + y;
  notify(result.refused[index]!, {
    x: (box.x + box.width / 2) * zoom + x,
    y: bottom < (root.value?.clientHeight ?? 0) / 2 ? bottom : top,
  });
}

const boxOf = (id: string | undefined) => nodeBox(findNode(id));

const flowPoint = (event: MouseEvent) =>
  screenToFlowCoordinate({ x: event.clientX, y: event.clientY });

function nodeIdAt(event: MouseEvent) {
  const point = flowPoint(event);
  return props.draft.layout.findLast((place) => {
    const box = boxOf(place.id);
    return box !== undefined && contains(box, point);
  })?.id;
}

function shownArea(): Box {
  const { x: panX, y: panY, zoom } = viewport.value;
  return {
    x: -panX / zoom,
    y: -panY / zoom,
    width: dimensions.value.width / zoom,
    height: dimensions.value.height / zoom,
  };
}

const placedBoxes = computed(
  () =>
    new Map(
      props.draft.layout
        .map((place) => {
          const box = boxOf(place.id);
          if (box === undefined) {
            return undefined;
          }
          return [place.id, box] as const;
        })
        .filter((entry) => entry !== undefined),
    ),
);

const ends = computed<Map<string, LinkEnds>>((previous) =>
  keepUnmoved(
    previous,
    linkEnds(
      placedBoxes.value,
      edges.value.filter((edge) => edge.id !== reattaching.value),
    ),
  ),
);
provide(endsKey, ends);

const targetHaptic = hapticOnEnter("tick");
const refusedHaptic = hapticOnEnter("error");

function stopDrawing() {
  drawing.value = undefined;
  targetHaptic.leave();
  refusedHaptic.leave();
  window.removeEventListener("pointermove", continueDrawing);
  window.removeEventListener("pointerup", finishDrawing);
  window.removeEventListener("pointercancel", stopDrawing);
}

function grabbedEnd(event: PointerEvent): Drawing | undefined {
  const handle =
    event.target instanceof Element ? event.target.closest<SVGElement>("[data-arrow-end]") : null;
  const arrow = shownArrows.value.get(handle?.dataset.arrow ?? "");
  if (handle === null || arrow === undefined) {
    return undefined;
  }
  const moving = handle.dataset.arrowEnd === "parent" ? "parent" : "child";
  return {
    fixed: moving === "parent" ? arrow.child : arrow.parent,
    moving,
    kind: arrow.kind,
    arrow,
    pointer: flowPoint(event),
  };
}

function startDrawing(event: PointerEvent) {
  if (
    !editing.value ||
    swapping.value !== undefined ||
    event.button !== 0 ||
    !(event.target instanceof Element) ||
    event.target.closest(".vue-flow") === null
  ) {
    return;
  }
  const parent = nodeIdAt(event);
  let next = grabbedEnd(event);
  if (next === undefined && props.tool !== "select" && parent !== undefined) {
    next = { fixed: parent, moving: "child", kind: props.tool, pointer: flowPoint(event) };
  }
  if (next === undefined) {
    return;
  }
  event.stopPropagation();
  event.preventDefault();
  drawing.value = next;
  window.addEventListener("pointermove", continueDrawing);
  window.addEventListener("pointerup", finishDrawing);
  window.addEventListener("pointercancel", stopDrawing);
}

function arrowEnds(current: Drawing, node?: string): [string | undefined, string | undefined][] {
  const chosen = selectedIds.value;
  const many = current.arrow === undefined && chosen.length > 1;
  if (many && chosen.includes(current.fixed)) {
    return chosen.filter((id) => id !== node).map((id) => [id, node]);
  }
  if (many && node !== undefined && chosen.includes(node)) {
    return chosen.filter((id) => id !== current.fixed).map((id) => [current.fixed, id]);
  }
  return [current.moving === "child" ? [current.fixed, node] : [node, current.fixed]];
}

function attempt(current: Drawing, node: string): Connected {
  if (current.arrow === undefined) {
    return connectAll(
      props.draft,
      arrowEnds(current, node).map(([parent, child]) => ({
        parent: parent!,
        child: child!,
        kind: current.kind,
      })),
    );
  }
  const arrow = current.arrow;
  return editEach(props.draft, [node], (draft, end) => reattach(draft, arrow, current.moving, end));
}

function target(event: PointerEvent, current: Drawing): Pick<Drawing, "node" | "refused"> {
  const node = nodeIdAt(event);
  if (node === undefined || node === current.fixed) {
    return {};
  }
  return { node, refused: attempt(current, node).refused };
}

function continueDrawing(event: PointerEvent) {
  if (drawing.value === undefined) {
    return;
  }
  const { node: _, refused: __, ...rest } = drawing.value;
  const next = target(event, drawing.value);
  drawing.value = { ...rest, pointer: flowPoint(event), ...next };
  const connects = next.refused?.includes(undefined);
  const noted = next.refused?.some((reason) => reason !== undefined && refusalText[reason] !== "");
  if (next.node !== undefined && connects) {
    targetHaptic.enter(next.node);
  } else {
    targetHaptic.leave();
  }
  if (next.node !== undefined && !connects && noted) {
    refusedHaptic.enter(next.node);
  } else {
    refusedHaptic.leave();
  }
}

function finishDrawing(event: PointerEvent) {
  const current = drawing.value;
  stopDrawing();
  if (current === undefined) {
    return;
  }
  const { node } = target(event, current);
  if (node === undefined) {
    return;
  }
  const result = attempt(current, node);
  if (result.draft !== props.draft) {
    emit("change", result.draft);
  }
  const refused = result.refused.find((reason) => reason !== undefined);
  if (refused !== undefined) {
    notify(refused, localPoint(event));
  }
}

onBeforeUnmount(stopDrawing);

const ghost = computed(() => {
  const current = drawing.value;
  if (current === undefined || boxOf(current.fixed) === undefined) {
    return undefined;
  }
  const { x: offsetX, y: offsetY, zoom } = viewport.value;
  const toScreen = (point: Point) => ({
    x: point.x * zoom + offsetX,
    y: point.y * zoom + offsetY,
  });
  const lines = arrowEnds(current, current.node).map(([parent, child], index) => {
    const refused = current.refused?.[index];
    const boxAt = (id: string | undefined) => {
      if (refused !== undefined && id === current.node) {
        return pointBox(current.pointer);
      }
      return boxOf(id) ?? pointBox(current.pointer);
    };
    const [parentBox, childBox] = [boxAt(parent), boxAt(child)];
    const [parentSide, childSide] = facingSides(parentBox, childBox);
    const pieces = route(sideEnd(parentBox, parentSide), sideEnd(childBox, childSide)).map(
      ([start, first, second, end]): Piece => [
        toScreen(start),
        toScreen(first),
        toScreen(second),
        toScreen(end),
      ],
    );
    return {
      path: routePath(pieces),
      head: arrowhead(pieces.at(-1)!),
      refused: refused !== undefined,
    };
  });
  return {
    lines,
    refused: current.refused?.find((reason) => reason !== undefined),
    tip: toScreen(current.pointer),
  };
});

const refusal = computed(() => {
  const refused = ghost.value?.refused;
  if (ghost.value === undefined || refused === undefined) {
    return notice.value;
  }
  return { text: refusalText[refused], at: ghost.value.tip };
});

const refusalOffset = 12;
const refusalPlace = computed(() => {
  const at = refusal.value?.at;
  if (at === undefined) {
    return {};
  }
  const width = root.value?.clientWidth ?? 0;
  const height = root.value?.clientHeight ?? 0;
  return {
    ...(at.x < width / 2
      ? { left: `${at.x + refusalOffset}px` }
      : { right: `${width - at.x + refusalOffset}px` }),
    ...(at.y < height / 2
      ? { top: `${at.y + refusalOffset}px` }
      : { bottom: `${height - at.y + refusalOffset}px` }),
  };
});

const swapping = shallowRef<string>();

function cancelSwap() {
  const active = swapping.value !== undefined;
  swapping.value = undefined;
  return active;
}

watch(() => [props.tool, editing.value], cancelSwap);

let snapTo: SnapTargets | undefined;
let unsnapped: { ids: string[]; boxes: Box[] } | undefined;
let snapOff = false;
const snapped = shallowRef<{ guides: Guide[]; gaps: Gap[] }>();
const snapOffHeld = (event: { ctrlKey: boolean; metaKey: boolean }) =>
  onMac ? event.metaKey : event.ctrlKey;

function onDragStart({ nodes: dragged }: NodeDragEvent) {
  for (const [index, node] of dragged.entries()) {
    updateNode(node.id, { zIndex: props.draft.layout.length + index });
  }
  const area = shownArea();
  snapTo = snapTargets(placedBoxes.value, new Set(dragged.map((node) => node.id)), {
    x: area.x - nodeSize.width,
    y: area.y - nodeSize.height,
    width: area.width + 2 * nodeSize.width,
    height: area.height + 2 * nodeSize.height,
  });
}

let alignedTo = new Set<string>();

function placeDragged() {
  const current = unsnapped;
  if (snapTo === undefined || current === undefined) {
    return;
  }
  let shift = { x: 0, y: 0 };
  snapped.value = undefined;
  if (!snapOff) {
    const result = snap(snapTo, boundsOf(current.boxes), snapReach / viewport.value.zoom);
    shift = result.shift;
    snapped.value = result;
  }
  const aligned = new Set([
    ...(snapped.value?.guides ?? []).map((guide) => `${guide.axis}:${Math.round(guide.at)}`),
    ...(snapped.value?.gaps ?? []).map(
      (gap) => `${gap.axis}:${Math.round(gap.from)}-${Math.round(gap.to)}`,
    ),
  ]);
  if (!aligned.isSubsetOf(alignedTo)) {
    navigator.playHaptics?.("align");
  }
  alignedTo = aligned;
  for (const [index, id] of current.ids.entries()) {
    const box = current.boxes[index]!;
    updateNode(id, { position: { x: box.x + shift.x, y: box.y + shift.y } });
  }
}

function onDrag({ event, nodes: dragged }: NodeDragEvent) {
  unsnapped = {
    ids: dragged.map((node) => node.id),
    boxes: dragged.map((node) => ({ ...node.position, ...node.dimensions })),
  };
  snapOff = snapOffHeld(event);
  placeDragged();
}

useEventListener(window, ["keydown", "keyup"], (event: KeyboardEvent) => {
  if (unsnapped !== undefined && snapOffHeld(event) !== snapOff) {
    snapOff = !snapOff;
    placeDragged();
  }
});

function onDragStop({ nodes: dragged }: NodeDragEvent) {
  snapTo = undefined;
  unsnapped = undefined;
  snapOff = false;
  snapped.value = undefined;
  alignedTo = new Set();
  const places = new Map(dragged.map((node) => [node.id, node.position]));
  const ids = new Set(places.keys());
  const moved = props.draft.layout.some((place) => {
    const to = places.get(place.id);
    return to !== undefined && Math.hypot(to.x - place.x, to.y - place.y) >= leastMove;
  });
  if (moved) {
    emit("change", raise(move(props.draft, places), ids));
  } else {
    emit("arrange", raise(props.draft, ids));
  }
}

const tidying = shallowRef<{
  stop: () => void;
  to: Map<string, Point>;
  draft: DesignDraft;
}>();

const calmSelection = computed(() => {
  const selected = getSelectedNodes.value;
  if (
    !editing.value ||
    props.tool !== "select" ||
    userSelectionActive.value ||
    drawing.value !== undefined ||
    swapping.value !== undefined ||
    tidying.value !== undefined ||
    selected.length < 2 ||
    selected.some((node) => node.dragging)
  ) {
    return undefined;
  }
  return selected;
});

const arrangeBar = computed(() => {
  const selected = calmSelection.value ?? [];
  const boxes = selected.map((node) => nodeBox(node)).filter((box) => box !== undefined);
  if (boxes.length < 2 || spaced.value !== undefined || menu.value !== undefined) {
    return undefined;
  }
  const { x: panX, y: panY, zoom } = viewport.value;
  const onScreen = (box: Box): Box => ({
    x: box.x * zoom + panX,
    y: box.y * zoom + panY,
    width: box.width * zoom,
    height: box.height * zoom,
  });
  const chosen = new Set(selected.map((node) => node.id));
  const others = props.draft.layout
    .filter((place) => !chosen.has(place.id))
    .map((place) => nodeBox(findNode(place.id)))
    .filter((box) => box !== undefined)
    .map(onScreen);
  const spot = buttonSpot(onScreen(boundsOf(boxes)), others, dimensions.value, bar.size, bar.gap);
  return { left: `${spot.x}px`, top: `${spot.y}px` };
});

const selectionGrid = computed(() => {
  const selected = calmSelection.value;
  if (selected === undefined) {
    return undefined;
  }
  const boxes = selected.map((node) => nodeBox(node)).filter((box) => box !== undefined);
  const grid = gridOf(boxes);
  if (grid === undefined || boxes.length !== selected.length) {
    return undefined;
  }
  return { ids: selected.map((node) => node.id), boxes, grid };
});

const overGrid = shallowRef(false);

function trackHover(event: PointerEvent) {
  const boxes = selectionGrid.value?.boxes;
  if (boxes === undefined) {
    overGrid.value = false;
    return;
  }
  overGrid.value = contains(boundsOf(boxes), flowPoint(event));
}

type Spacing = {
  ids: string[];
  boxes: Box[];
  grid: Grid;
  axis: Axis;
  pointer: number;
  gap: number;
};
let spacing: Spacing | undefined;
const spaced = shallowRef<{ axis: Axis; gap: number }>();

const placeNodes = (places: Map<string, Point>) => {
  for (const [id, position] of places) {
    updateNode(id, { position });
  }
};

function placeGrid(current: Spacing, gap: number) {
  const spreadOut = spread(current.boxes, current.grid, current.axis, gap);
  const places = new Map(current.ids.map((id, index) => [id, spreadOut[index]!]));
  placeNodes(places);
  return places;
}

function stopSpacing() {
  spacing = undefined;
  spaced.value = undefined;
  window.removeEventListener("pointermove", moveGap);
  window.removeEventListener("pointerup", dropGap);
  window.removeEventListener("pointercancel", cancelSpacing);
}

function grabGap(gap: GridGap, event: PointerEvent) {
  const current = selectionGrid.value;
  if (current === undefined || event.button !== 0) {
    return;
  }
  event.stopPropagation();
  event.preventDefault();
  closeMenu();
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  spacing = {
    ...current,
    axis: gap.axis,
    pointer: flowPoint(event)[gap.axis],
    gap: bandGap(current.boxes, current.grid, gap.axis, gap.band),
  };
  window.addEventListener("pointermove", moveGap);
  window.addEventListener("pointerup", dropGap);
  window.addEventListener("pointercancel", cancelSpacing);
}

function moveGap(event: PointerEvent) {
  if (spacing === undefined) {
    return;
  }
  const axis = spacing.axis;
  const gap = Math.max(0, Math.round(spacing.gap + flowPoint(event)[axis] - spacing.pointer));
  spaced.value = { axis, gap };
  placeGrid(spacing, gap);
}

function dropGap() {
  const current = spacing;
  const gap = spaced.value?.gap;
  stopSpacing();
  if (current === undefined || gap === undefined) {
    return;
  }
  const places = placeGrid(current, gap);
  const moved = current.ids.some((id, index) => {
    const place = places.get(id)!;
    return place.x !== current.boxes[index]!.x || place.y !== current.boxes[index]!.y;
  });
  if (moved) {
    emit("change", move(props.draft, places));
  }
}

function cancelSpacing() {
  const current = spacing;
  stopSpacing();
  if (current === undefined) {
    return false;
  }
  for (const [index, id] of current.ids.entries()) {
    const box = current.boxes[index]!;
    updateNode(id, { position: { x: box.x, y: box.y } });
  }
  return true;
}

onBeforeUnmount(stopSpacing);

const spacingHandles = computed(() => {
  const current = selectionGrid.value;
  const axis = spaced.value?.axis;
  if (current === undefined || (!overGrid.value && axis === undefined)) {
    return [];
  }
  const gaps = gridGaps(current.boxes, current.grid);
  return axis === undefined ? gaps : gaps.filter((gap) => gap.axis === axis);
});

const shownGaps = computed(() =>
  spaced.value === undefined ? (snapped.value?.gaps ?? []) : spacingHandles.value,
);

function stopTidying() {
  const current = tidying.value;
  tidying.value = undefined;
  current?.stop();
  return current;
}

function finishTidying() {
  placeNodes(stopTidying()?.to ?? new Map());
}

watch(
  () => props.draft,
  (draft) => {
    if (draft !== tidying.value?.draft) {
      stopTidying();
    }
  },
);
onBeforeUnmount(stopTidying);

function gridPlaces() {
  const selected = getSelectedNodes.value
    .map((node) => {
      const box = nodeBox(node);
      if (box === undefined) {
        return undefined;
      }
      return { id: node.id, box };
    })
    .filter((entry) => entry !== undefined);
  const places = arrangeInGrid(selected.map(({ box }) => box));
  return new Map(selected.map(({ id }, index) => [id, places[index]!]));
}

function arrangeSelected() {
  const byArrows = arrangedByArrows(props.draft, new Set(selectedIds.value));
  const draft = move(
    props.draft,
    byArrows === undefined
      ? gridPlaces()
      : new Map(byArrows.map((place) => [place.id, { x: place.x, y: place.y }])),
  );
  if (shiftedPlaces(draft.layout).length > 0) {
    glideTo(draft);
  }
}

function shiftedPlaces(layout: DesignPlace[]) {
  const before = new Map(props.draft.layout.map((place) => [place.id, place]));
  return layout
    .map((place) => {
      const old = before.get(place.id);
      if (old === undefined || Math.hypot(place.x - old.x, place.y - old.y) < leastMove) {
        return undefined;
      }
      return { id: place.id, from: findNode(place.id)?.position ?? old, to: place };
    })
    .filter((shift) => shift !== undefined);
}

function glideTo(draft: DesignDraft) {
  const shifted = shiftedPlaces(draft.layout);
  stopTidying();
  emit("change", draft);
  if (shifted.length === 0) {
    return;
  }
  const to = new Map(shifted.map(({ id, to }) => [id, { x: to.x, y: to.y }]));
  const stop = tween(
    new Map(shifted.map(({ id, from }) => [id, { x: from.x, y: from.y }])),
    to,
    placeNodes,
    () => (tidying.value = undefined),
  );
  tidying.value = { stop, to, draft };
}

function reveal(boxes: Box[]) {
  if (boxes.length === 0) {
    return;
  }
  const current = viewport.value;
  const next = revealView(
    boundsOf(boxes),
    current,
    freeArea(dimensions.value, props.covered, revealMargin),
    minZoom,
  );
  if (next.x !== current.x || next.y !== current.y || next.zoom !== current.zoom) {
    void setViewport(next, { duration: 200 });
  }
}

function cleanUp() {
  const draft = { ...props.draft, layout: cleanedUp(props.draft) };
  if (shiftedPlaces(draft.layout).length === 0) {
    return;
  }
  glideTo(draft);
  reveal(
    draft.layout
      .map((place) => {
        const node = findNode(place.id);
        if (node === undefined) {
          return undefined;
        }
        return { x: place.x, y: place.y, ...node.dimensions };
      })
      .filter((box) => box !== undefined),
  );
}

function onNodesChange(changes: NodeChange[]) {
  const places = new Map(
    changes
      .map((change) =>
        change.type === "position" && !change.dragging && change.position !== undefined
          ? ([change.id, change.position] as const)
          : undefined,
      )
      .filter((entry) => entry !== undefined),
  );
  if (editing.value && places.size > 0) {
    emit("change", move(props.draft, places));
  }
}

function onNodeClick({ node }: NodeMouseEvent) {
  const first = swapping.value;
  if (first !== undefined) {
    cancelSwap();
    if (first !== node.id && props.draft.layout.some((place) => place.id === first)) {
      emit("change", swap(props.draft, first, node.id));
    }
    return;
  }
  if (editing.value && props.draft.layout.at(-1)?.id !== node.id) {
    emit("arrange", raise(props.draft, new Set([node.id])));
  }
}

function keepInnerArrows() {
  const inside = new Set(selectedIds.value);
  const wanted = (edge: Edge) => inside.has(edge.source) && inside.has(edge.target);
  applyEdgeChanges(
    flowEdges.value
      .filter((edge) => (edge.selected ?? false) !== wanted(edge))
      .map((edge) => ({ id: edge.id, type: "select", selected: wanted(edge) })),
  );
}

function onEdgeClick({ event, edge }: EdgeMouseEvent) {
  if (editing.value && props.tool !== "select" && event instanceof MouseEvent) {
    apply(setKind(props.draft, edge.target, props.tool), event);
  }
}

const menu = shallowRef<{ id: number; sections: MenuSection[]; at: Point; bounds: DOMRect }>();

function showMenu(event: MouseEvent, sections: MenuSection[]) {
  const shown = sections.filter((section) => section.items.length > 0);
  const bounds = root.value?.getBoundingClientRect();
  if (shown.length === 0 || bounds === undefined) {
    return;
  }
  menu.value = {
    id: (menu.value?.id ?? 0) + 1,
    sections: shown,
    at: { x: event.clientX, y: event.clientY },
    bounds,
  };
}

function closeMenu() {
  const open = menu.value !== undefined;
  menu.value = undefined;
  return open;
}

provide(
  busyKey,
  computed(
    () =>
      drawing.value !== undefined ||
      swapping.value !== undefined ||
      menu.value !== undefined ||
      spaced.value !== undefined ||
      tidying.value !== undefined,
  ),
);

function onPaneMenu(event: MouseEvent) {
  event.preventDefault();
  if (!editing.value) {
    return;
  }
  const at = flowPoint(event);
  showMenu(event, [
    {
      items: [
        {
          text: "Add node",
          run: () =>
            emit(
              "change",
              addNode(props.draft, {
                id: `node-${crypto.randomUUID()}`,
                x: at.x - nodeSize.width / 2,
                y: at.y - nodeSize.height / 2,
              }),
            ),
        },
        ...(props.draft.layout.length > 1 ? [{ text: "Clean up", run: cleanUp }] : []),
      ],
    },
  ]);
}

function onNodeMenu({ event, node }: NodeMouseEvent) {
  event.preventDefault();
  if (!editing.value || !(event instanceof MouseEvent)) {
    return;
  }
  const selected = new Set(selectedIds.value);
  const chosen = selected.has(node.id) ? selected : new Set([node.id]);
  if (chosen !== selected) {
    addSelectedElements([node]);
  }
  const deletable = chosen.intersection(unsequenced.value);
  showMenu(event, [
    {
      items: [
        ...(chosen.size === 1
          ? [{ text: "Swap with…", run: () => (swapping.value = node.id) }]
          : [{ text: "Arrange", run: arrangeSelected }]),
        ...(deletable.size > 0
          ? [{ text: "Delete", run: () => emit("change", remove(props.draft, deletable)) }]
          : []),
      ],
    },
  ]);
}

const inserted = shallowRef<string>();
const naming = shallowRef<string>();
provide(namingKey, naming);
// Vue Flow hides a node until it is measured, and a hidden name field cannot take focus.
watch(
  () => boxOf(inserted.value),
  (box) => {
    const node = findNode(inserted.value);
    if (box === undefined || node === undefined) {
      return;
    }
    removeSelectedElements();
    addSelectedElements([node]);
    naming.value = node.id;
    inserted.value = undefined;
    const area = shownArea();
    const far = { x: box.x + box.width, y: box.y + box.height };
    if (!contains(area, box) || !contains(area, far)) {
      void setCenter(box.x + box.width / 2, box.y + box.height / 2, {
        zoom: viewport.value.zoom,
        duration: 200,
      });
    }
  },
);

function insertAt(arrow: Arrow) {
  const room = roomBetween(props.draft, arrow.parent, arrow.child);
  inserted.value = `node-${crypto.randomUUID()}`;
  glideTo(
    insertNode({ ...props.draft, layout: room.layout }, arrow, {
      id: inserted.value,
      ...room.at,
    }),
  );
}

function onEdgeMenu({ event, edge }: EdgeMouseEvent) {
  event.preventDefault();
  const arrow = shownArrows.value.get(edge.id);
  if (!editing.value || !(event instanceof MouseEvent) || arrow === undefined) {
    return;
  }
  addSelectedElements([edge]);
  showMenu(
    event,
    arrowMenu(arrow.kind, {
      reverse: () => apply(reverse(props.draft, arrow.parent, arrow.child), event),
      insertNode: () => insertAt(arrow),
      setKind: (kind) => apply(setKind(props.draft, arrow.child, kind), event),
      remove: () => emit("change", disconnect(props.draft, arrow.parent, arrow.child)),
    }),
  );
}

function onRename(id: string, name: string) {
  emit("change", rename(props.draft, id, name));
}

defineExpose({
  fit: (padding: Padding) => fitView({ padding, duration: 200 }),
  reveal: (ids: string[]) => reveal(ids.map(boxOf).filter((box) => box !== undefined)),
  zoomIn: () => zoomIn({ duration: 150 }),
  zoomOut: () => zoomOut({ duration: 150 }),
  select: (ids: string[]) => {
    removeSelectedElements();
    addSelectedElements(ids.map((id) => findNode(id)).filter((node) => node !== undefined));
  },
  removeSelected: () => {
    if (!editing.value) {
      return;
    }
    const arrows = getSelectedEdges.value
      .map((edge) => shownArrows.value.get(edge.id))
      .filter((arrow) => arrow !== undefined);
    emit("change", remove(removeArrows(props.draft, arrows), new Set(selectedIds.value)));
  },
  cancel: () => {
    const active = drawing.value !== undefined;
    stopDrawing();
    return [closeMenu(), cancelSwap(), cancelSpacing(), active].includes(true);
  },
  setSelectedKind,
  menuOpen: () => menu.value !== undefined,
  swapping: () => swapping.value !== undefined,
});
</script>

<template>
  <div
    ref="root"
    :class="[
      styles.root,
      props.tool !== 'select' && editing && styles.drawing,
      swapping !== undefined && styles.swapping,
    ]"
    @pointerdown.capture="
      (event) => {
        finishTidying();
        startDrawing(event);
      }
    "
    @keydown.capture="finishTidying"
    @pointermove="trackHover"
    @pointerleave="overGrid = false"
  >
    <VueFlow
      :nodes="nodes"
      :edges="edges"
      :nodes-draggable="editing && props.tool === 'select'"
      :nodes-connectable="false"
      :elements-selectable="editing"
      :elevate-nodes-on-select="false"
      :selection-key-code="editing ? true : null"
      :selection-mode="SelectionMode.Partial"
      multi-selection-key-code="Shift"
      :pan-on-drag="editing ? [1] : true"
      pan-on-scroll
      zoom-on-pinch
      :min-zoom="minZoom"
      :max-zoom="2"
      :delete-key-code="null"
      @nodes-initialized="emit('measured')"
      @node-drag-start="onDragStart"
      @node-drag="onDrag"
      @node-drag-stop="onDragStop"
      @nodes-change="onNodesChange"
      @node-click="onNodeClick"
      @edge-click="onEdgeClick"
      @pane-click="
        cancelSwap();
        emit('paneClick');
      "
      @pane-context-menu="onPaneMenu"
      @node-context-menu="onNodeMenu"
      @edge-context-menu="onEdgeMenu"
      @move-start="closeMenu"
      @selection-end="keepInnerArrows"
    >
      <template #node-design="nodeProps">
        <CanvasNode
          :id="nodeProps.id"
          :data="nodeProps.data"
          :selected="nodeProps.selected"
          :dragging="nodeProps.dragging"
          @rename="(name) => onRename(nodeProps.id, name)"
        />
      </template>
      <template #edge-design="edgeProps">
        <CanvasEdge
          :id="edgeProps.id"
          :source="edgeProps.source"
          :target="edgeProps.target"
          :data="edgeProps.data"
          :selected="edgeProps.selected"
          :editable="editing"
        />
      </template>
    </VueFlow>
    <SnapMarks
      :guides="snapped?.guides ?? []"
      :gaps="shownGaps"
      :handles="spacingHandles"
      :viewport="viewport"
      @grab="grabGap"
    />
    <PlBtnGhost
      v-if="arrangeBar"
      :class="styles.arrange"
      :style="arrangeBar"
      icon="template"
      size="small"
      title="Arrange"
      aria-label="Arrange"
      @click="arrangeSelected"
    />
    <svg v-if="ghost" :class="styles.ghost">
      <g v-for="(line, index) in ghost.lines" :key="index" :class="line.refused && styles.refused">
        <path :d="line.path" :class="styles.ghostLine" />
        <path :d="line.head" :class="styles.ghostHead" />
      </g>
    </svg>
    <div
      v-if="refusal !== undefined && refusal.text !== ''"
      :class="styles.refusal"
      :style="refusalPlace"
    >
      {{ refusal.text }}
    </div>
    <CanvasMenu
      v-if="menu !== undefined"
      :key="menu.id"
      :sections="menu.sections"
      :at="menu.at"
      :bounds="menu.bounds"
      @close="closeMenu"
    />
  </div>
</template>

<style>
@import "@vue-flow/core/dist/style.css";
</style>

<style module>
.root {
  --notice-layer: 7;

  position: relative;
  inline-size: 100%;
  block-size: 100%;
}

.drawing :global(.vue-flow__node) {
  cursor: crosshair;
}

.swapping :global(.vue-flow__node) {
  cursor: alias;
}

.root :global(.vue-flow__selection) {
  background: color-mix(in srgb, var(--border-color-focus) 8%, transparent);
  border: 1px solid var(--border-color-focus);
}

.root :global(.vue-flow__nodesselection-rect) {
  display: none;
}

:global(.pl-btn-ghost).arrange {
  position: absolute;
  z-index: 5;
  background: var(--bg-elevated-01);
  border-radius: 8px;
  box-shadow: var(--shadow-m);
}

.ghost {
  --ghost-color: var(--border-color-focus);
  position: absolute;
  z-index: 4;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  pointer-events: none;
}

.ghostLine {
  fill: none;
  stroke: var(--ghost-color);
  stroke-width: 1.5;
}

.ghostHead {
  fill: var(--ghost-color);
}

.refused {
  --ghost-color: var(--txt-error);

  & .ghostLine {
    stroke-dasharray: 4 4;
  }
}

.refusal {
  position: absolute;
  z-index: var(--notice-layer);
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--bg-elevated-01);
  border: 1px solid var(--border-color-error);
  color: var(--txt-error);
  font-size: 12px;
  pointer-events: none;
  inline-size: max-content;
  max-inline-size: 320px;
}
</style>
