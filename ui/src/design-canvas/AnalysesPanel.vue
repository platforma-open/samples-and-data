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
import { PlBtnGhost, PlIcon24 } from "@platforma-sdk/ui-vue";
import { useElementSize } from "@vueuse/core";
import { computed, ref, shallowRef, useCssModule, useTemplateRef } from "vue";
import { countOf } from "../string_utils";

const props = defineProps<{
  derived: DerivedDesign | undefined;
  error: string | undefined;
  sampleLabels: Record<string, string>;
  selected: Set<string>;
  view: "open" | "closed";
  width: number;
  surfaceClass: string;
  picked: string | undefined;
}>();
const emit = defineEmits<{
  toggle: [];
  hover: [ids: string[]];
  pick: [key: string, ids: string[]];
  orderPieces: [parent: string, pieces: string[]];
  orderParts: [parts: string[][]];
}>();
const styles = useCssModule();
const buttonSize = useElementSize(useTemplateRef("button"), undefined, { box: "border-box" });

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
  if (section.factors.length > 0) return { prefix: "by", text: section.factors.join(" · ") };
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
  <div :class="styles.root">
    <div
      ref="button"
      :class="[props.surfaceClass, styles.button, props.view === 'open' && styles.covered]"
    >
      <PlBtnGhost
        icon="analytics"
        size="small"
        reverse
        :class="styles.toggle"
        title="Show analyses"
        aria-expanded="false"
        @click="emit('toggle')"
      >
        Analyses
        <span v-if="sections.length > 0" :class="styles.badge" :title="counts">{{
          sections.length
        }}</span>
      </PlBtnGhost>
    </div>
    <Transition
      :enter-from-class="styles.folded"
      :leave-active-class="styles.leaving"
      :leave-to-class="styles.folded"
    >
      <section
        v-if="props.view === 'open'"
        :class="[props.surfaceClass, styles.panel]"
        :style="{
          '--open-width': `${props.width}px`,
          '--closed-width': `${buttonSize.width.value}px`,
          '--closed-height': `${buttonSize.height.value}px`,
        }"
        aria-label="Analyses"
        @keydown.esc.stop="emit('toggle')"
      >
        <header :class="styles.header">
          <PlIcon24 name="analytics" :size="18" />
          <h3 :class="styles.title">Analyses</h3>
          <span v-if="sections.length > 0" :class="styles.badge" :title="counts">{{
            sections.length
          }}</span>
          <PlBtnGhost
            icon="close"
            size="small"
            :class="styles.close"
            title="Hide analyses (Esc)"
            aria-label="Hide analyses"
            aria-expanded="true"
            @click="emit('toggle')"
          />
        </header>
        <p v-if="props.error !== undefined" :class="styles.error" :data-error="props.error">
          This drawing is not a valid design.
        </p>
        <p v-else-if="sections.length === 0" :class="styles.empty">No samples in this dataset.</p>
        <ol v-else :class="styles.list">
          <template v-for="section in sections" :key="section.key">
            <li
              :class="[
                styles.row,
                marked(membersOf(section)) && styles.active,
                props.picked === section.key && styles.picked,
              ]"
              @click="emit('pick', section.key, membersOf(section))"
              @mouseenter="emit('hover', membersOf(section))"
              @mouseleave="emit('hover', [])"
            >
              <span :class="styles.kind">
                <button
                  type="button"
                  :class="styles.expand"
                  :title="open.has(section.key) ? 'Hide the values' : 'Show the values'"
                  :aria-expanded="open.has(section.key)"
                  @click.stop="toggle(section.key)"
                >
                  {{ open.has(section.key) ? "▾" : "▸" }}
                </button>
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
                :class="[
                  styles.row,
                  styles.child,
                  marked(row.members) && styles.active,
                  props.picked === row.id && styles.picked,
                ]"
                @click="emit('pick', row.id, row.members)"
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
      </section>
    </Transition>
  </div>
</template>

<style module>
.root {
  --fade: 75ms;

  position: absolute;
  z-index: 5;
  inset: 8px 8px 8px auto;
  max-inline-size: calc(100% - 16px);
  display: grid;
  grid-template: minmax(0, 1fr) / auto;
  justify-items: end;
  align-items: start;
  pointer-events: none;
  color: var(--txt-01);
  font-size: 13px;

  & > * {
    grid-area: 1 / 1;
    pointer-events: auto;
  }

  @media (prefers-reduced-motion: reduce) {
    --fade: 0s;
  }
}

.badge {
  box-sizing: border-box;
  min-inline-size: 18px;
  padding-inline: 5px;
  border-radius: 9px;
  background: var(--bg-elevated-02);
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  text-align: center;
}

.toggle .badge {
  margin-inline-start: 6px;
}

:global(.pl-btn-ghost).toggle {
  border-radius: var(--edge-radius);
}

.panel {
  box-sizing: border-box;
  inline-size: var(--open-width);
  max-inline-size: 100%;
  max-block-size: 100%;
  display: flex;
  flex-direction: column;
  overflow: clip;
  clip-path: inset(-32px round calc(var(--edge-radius) + 1px));
  transition: clip-path var(--motion);

  & > * {
    transition: opacity var(--fade) ease-out var(--fade);
  }
}

.leaving > * {
  transition-delay: 0s;
}

.folded {
  clip-path: inset(
    0 0 calc(100% - var(--closed-height)) calc(100% - var(--closed-width)) round
      calc(var(--edge-radius) + 1px)
  );

  & > * {
    opacity: 0;
  }
}

.button {
  z-index: 2;
  transition:
    opacity var(--fade) ease-out var(--fade),
    visibility var(--fade) var(--fade);
}

.covered {
  opacity: 0;
  visibility: hidden;
  transition-delay: 0s;
}

.header {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  padding-inline-start: var(--icon-inset);
  border-block-end: 1px solid var(--border-color-div-grey);
}

.title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}

:global(.pl-btn-ghost).close {
  margin-inline-start: auto;
  border-radius: 0 var(--edge-radius) 0 0;
}

.list {
  min-block-size: 0;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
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
  font-weight: 500;
  text-transform: capitalize;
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

.note {
  color: var(--txt-03);
}

.row:hover {
  background: var(--btn-sec-hover-grey);
}

.row.child {
  grid-template-columns: minmax(0, 1fr);
  padding-inline-start: 32px;
}

.row.active {
  background: var(--color-active-select);
}

.row.picked {
  box-shadow: inset 3px 0 var(--border-color-focus);
}

.expand {
  padding: 0;
  border: none;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.row + .row {
  border-block-start: 1px solid var(--border-color-div-grey);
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
  background: var(--bg-base-light);
  font-size: 12px;
  white-space: nowrap;
}

.draggable {
  cursor: grab;
}

.error,
.empty {
  margin: 0;
  padding: 8px 12px;
}

.error {
  color: var(--txt-error);
}

.empty {
  color: var(--txt-03);
}
</style>
