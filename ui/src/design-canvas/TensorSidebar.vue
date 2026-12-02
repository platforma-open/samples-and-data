<script lang="ts" setup>
import type {
  DerivedDesign,
  DesignAnalysis,
  TensorRow,
} from "@platforma-open/milaboratories.samples-and-data.model";
import {
  designAnalysisRows,
  designTensorRows,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { PlBtnGhost } from "@platforma-sdk/ui-vue";
import { computed, ref, shallowRef, useCssModule } from "vue";
import { countOf } from "../string_utils";

const props = defineProps<{
  derived: DerivedDesign | undefined;
  error: string | undefined;
  sampleLabels: Record<string, string>;
  selected: Set<string>;
  view: "open" | "collapsed";
}>();
const emit = defineEmits<{
  toggle: [];
  resize: [width: number];
  hover: [ids: string[]];
  orderPieces: [parent: string, pieces: string[]];
  orderParts: [parts: string[][]];
}>();
const styles = useCssModule();

const rows = computed<TensorRow[]>(() =>
  props.derived === undefined ? [] : designTensorRows(props.derived, props.sampleLabels),
);

// the SDK groups the tensors into the analyses a block runs; nothing here regroups them
const sections = computed<DesignAnalysis[]>(() =>
  props.derived === undefined ? [] : designAnalysisRows(props.derived, rows.value),
);

/** `2 trajectories, 1 panel`: what the list holds, in the order the types are listed. */
const counts = computed(() => {
  const order: TensorRow["type"][] = ["trajectory", "panel", "partition", "recurrence"];
  return order
    .map(
      (type) =>
        [type, sections.value.filter((section) => section.lead.type === type).length] as const,
    )
    .filter(([, count]) => count > 0)
    .map(([type, count]) => countOf(count, type))
    .join(", ");
});

/**
 * The one collapsed line: the column the members are told apart by, which is what picks this
 * analysis out of the list. Where one member has nothing to be told apart from, the axis it runs
 * over says the most. The prefix says which of the two the line holds, since both are columns.
 */
function summary(section: DesignAnalysis): { prefix: string; text: string } {
  if (section.factors.length > 0) return { prefix: "by", text: section.factors.join(" \u00b7 ") };
  return { prefix: "over", text: section.lead.by || "no axis" };
}

/** The pieces a tensor's groups may be reordered by dragging, where it has any. */
const ordering = computed(() => {
  const derived = props.derived;
  const out = new Map<string, { cutMaterial: string | undefined; order: string[][] }>();
  if (derived === undefined) return out;
  for (const row of rows.value) {
    const cutMaterial = derived.order.cutMaterial[row.id];
    const pieces = cutMaterial === undefined ? undefined : derived.order.pieces[cutMaterial];
    const order = row.type === "recurrence" ? derived.order.parts : pieces?.map((piece) => [piece]);
    if (order !== undefined) out.set(row.id, { cutMaterial, order });
  }
  return out;
});

const open = ref(new Set<string>());
function toggle(key: string) {
  const next = new Set(open.value);
  if (!next.delete(key)) next.add(key);
  open.value = next;
}

const membersOf = (section: DesignAnalysis) => section.rows.flatMap((row) => row.members);
const marked = (members: string[]) => members.some((id) => props.selected.has(id));

const dragging = shallowRef<{ tensor: string; from: number }>();

const self = shallowRef<HTMLElement>();
/** Dragging the panel's edge trades width with the canvas, as the 146 panel traded height. */
function startResize(event: PointerEvent) {
  const el = self.value;
  if (el === undefined) return;
  const handle = event.currentTarget as HTMLElement;
  const startX = event.clientX;
  const start = el.offsetWidth;
  handle.setPointerCapture(event.pointerId);
  const move = (moved: PointerEvent) => emit("resize", start + (startX - moved.clientX));
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", () => handle.removeEventListener("pointermove", move), {
    once: true,
  });
}

function drop(row: TensorRow, to: number) {
  const current = dragging.value;
  dragging.value = undefined;
  const found = ordering.value.get(row.id);
  if (current === undefined || current.tensor !== row.id || current.from === to || !found) {
    return;
  }
  const moved = found.order.toSpliced(current.from, 1);
  const next = moved.toSpliced(to, 0, found.order[current.from]!);
  if (row.type === "recurrence") {
    emit("orderParts", next);
  } else if (found.cutMaterial !== undefined) {
    emit("orderPieces", found.cutMaterial, next.flat());
  }
}
</script>

<template>
  <aside v-if="props.view === 'collapsed'" :class="[styles.root, styles.strip]">
    <PlBtnGhost
      icon="expand-left"
      size="small"
      title="Show analyses"
      aria-label="Show analyses"
      aria-expanded="false"
      @click="emit('toggle')"
    />
    <span :title="counts">{{ rows.length }}</span>
  </aside>
  <aside v-else ref="self" :class="styles.root">
    <div
      :class="styles.resizer"
      title="Drag to resize"
      role="separator"
      aria-orientation="vertical"
      @pointerdown="startResize"
    />
    <header :class="styles.header">
      <h2 :class="styles.name">Analyses</h2>
      <span :class="styles.note">{{ counts }}</span>
      <PlBtnGhost
        icon="expand-right"
        size="small"
        title="Hide analyses"
        aria-label="Hide analyses"
        aria-expanded="true"
        @click="emit('toggle')"
      />
    </header>
    <div :class="styles.body">
      <p v-if="props.error !== undefined" :class="styles.error" :data-error="props.error">
        No analyses: this drawing is not a valid design.
      </p>
      <p v-else-if="sections.length === 0" :class="styles.empty">No samples in this dataset.</p>
      <ol v-else :class="styles.list">
        <template v-for="section in sections" :key="section.key">
          <li
            :class="[styles.row, marked(membersOf(section)) && styles.active]"
            :title="open.has(section.key) ? 'Hide the values' : 'Show the values'"
            @click="toggle(section.key)"
            @mouseenter="emit('hover', membersOf(section))"
            @mouseleave="emit('hover', [])"
          >
            <span :class="styles.kind">
              {{ open.has(section.key) ? "▾" : "▸" }}
              <!-- the kind, never the id: an id is built from the materials and reads as a
                   sample id, which names nothing to a reader. One analysis is one line however
                   many tensors it holds; the columns beside this one say which analysis it is. -->
              {{ section.lead.type }}
            </span>
            <span :class="styles.summary">
              <span :class="styles.prefix">{{ summary(section).prefix }}</span>
              {{ summary(section).text }}
            </span>
            <span :class="styles.under">
              <span v-if="section.shared.length > 0" :class="styles.shared">
                <span :class="styles.prefix">all</span>
                {{ section.shared.map(([column, value]) => `${column}: ${value}`).join(", ") }}
              </span>
            </span>
          </li>
          <template v-if="open.has(section.key)">
            <li
              v-for="row in section.rows"
              :key="row.id"
              :class="[styles.row, styles.child, marked(row.members) && styles.active]"
              @mouseenter="emit('hover', row.members)"
              @mouseleave="emit('hover', [])"
            >
              <span v-if="row.factorValues !== ''" :class="styles.note">{{
                row.factorValues
              }}</span>
              <span :class="styles.groups">
                <template v-for="(group, slot) in row.groups" :key="slot">
                  <span v-if="slot > 0 && row.type === 'trajectory'" :class="styles.arrow"
                    >&#8594;</span
                  >
                  <span
                    :class="[styles.chip, ordering.has(row.id) && styles.draggable]"
                    :draggable="ordering.has(row.id)"
                    :title="group.samples.join(', ')"
                    @dragstart="dragging = { tensor: row.id, from: slot }"
                    @dragover.prevent
                    @drop.prevent="drop(row, slot)"
                    >{{ group.name }}</span
                  >
                </template>
              </span>
            </li>
          </template>
        </template>
      </ol>
    </div>
  </aside>
</template>

<style module>
.root {
  position: relative;
  display: flex;
  flex-direction: column;
  min-block-size: 0;
  color: var(--txt-01);
  font-size: 13px;
}

.resizer {
  position: absolute;
  inset-block: 0;
  inset-inline-start: -3px;
  inline-size: 7px;
  cursor: col-resize;
  touch-action: none;
}

.header {
  display: flex;
  gap: 12px;
  align-items: baseline;
  padding: 6px 4px 6px 12px;
  border-block-end: 1px solid var(--border-color-div-grey);
}

.name {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.note {
  flex: 1;
  font-weight: 400;
  color: var(--txt-03);
  font-size: 13px;
}

.body {
  flex: 1;
  min-block-size: 0;
  display: flex;
  flex-direction: column;
  padding: 12px;
  overflow-y: auto;
}

.strip {
  align-items: center;
  gap: 8px;
  padding-block: 6px;
  color: var(--txt-03);
}

.list {
  flex: 1;
  margin: 0;
  padding: 4px 0;
  overflow: auto;
  list-style: none;
  border: 1px solid var(--border-color-div-grey);
  border-radius: 6px;
}

.row {
  display: grid;
  grid-template-columns: minmax(84px, auto) minmax(0, 1fr);
  gap: 2px 12px;
  align-items: baseline;
  padding: 5px 12px;
  cursor: pointer;
}

/* the kind runs down the left of the table; everything else lines up beside it */
.kind {
  grid-row: span 2;
}

/* a collapsed analysis stays on one line however long its labels are */
.row > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* the axis and what holds still share the second line, under the summary */
.under {
  display: flex;
  gap: 8px;
  min-inline-size: 0;
}

.under > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.summary {
  font-size: 13px;
}

/* the system's word, set apart from the column names beside it: small capitals in the faintest
   text colour, so the columns read as the content */
.prefix {
  margin-inline-end: 4px;
  color: var(--txt-03);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.shared {
  color: var(--txt-02);
}

.row:hover {
  background: var(--bg-base-light, #f2f3f5);
}

.row.child {
  grid-template-columns: minmax(0, 1fr);
  padding-inline-start: 32px;
  font-size: 13px;
}

.row.active {
  background: var(--color-active-select);
}

.row + .row {
  border-block-start: 1px solid var(--border-color-div-grey);
}

.kind {
  font-size: 13px;
  font-weight: 500;
  text-transform: capitalize;
}

/* the opened values are the one place labels may wrap */
.groups {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  overflow: visible;
  white-space: normal;
}

/* sized to its glyph: a growing arrow spreads the chips across the row and reads as a gap */
.arrow {
  color: var(--txt-03);
}

.chip {
  padding: 1px 8px;
  border-radius: 10px;
  background: var(--bg-base-light, #f2f3f5);
  font-size: 12px;
  white-space: nowrap;
}

.draggable {
  cursor: grab;
}

.error {
  color: var(--txt-error);
}

.empty {
  color: var(--txt-03);
}
</style>
