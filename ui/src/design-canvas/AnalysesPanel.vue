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
import { PlBtnGhost, PlIcon24, PlMaskIcon16, PlTooltip } from "@platforma-sdk/ui-vue";
import { useElementSize } from "@vueuse/core";
import { computed, nextTick, shallowRef, useCssModule, useTemplateRef, watch } from "vue";
import { countOf } from "../string_utils";
import SortableChips from "./SortableChips.vue";

const props = defineProps<{
  derived: DerivedDesign | undefined;
  error: string | undefined;
  sampleLabels: Record<string, string>;
  selected: Set<string>;
  view: "open" | "closed";
  width: number;
  surfaceClass: string;
  picked: string | undefined;
  chips: "sortable" | "fixed";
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

const kindText: Record<TensorRow["type"], string> = {
  trajectory:
    "Materials that each descend from the one before through selection, such as successive rounds. A clone's frequency can be compared across steps to see what was enriched.",
  panel:
    "Aliquots of one material, each of which underwent its own downstream treatment. Since they share a start, a clone can be compared across them.",
  partition:
    "The pieces of one separation, such as sort gates or concentration bins. Together they make up the parent, so a clone's shares across the pieces add up to its total.",
  recurrence:
    "Materials that don't share a starting point. Only whether a clone appears in more than one can be compared, not its frequency.",
};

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

const header = useTemplateRef("header");
watch(
  () => props.view,
  async (view) => {
    if (!header.value?.contains(document.activeElement)) {
      return;
    }
    await nextTick();
    header.value
      ?.querySelector<HTMLElement>(`.${view === "open" ? styles.close : styles.title}`)
      ?.focus();
  },
);

const open = shallowRef(new Set<string>());
function toggle(key: string) {
  const next = new Set(open.value);
  if (!next.delete(key)) next.add(key);
  open.value = next;
}

function closeOnEsc(event: KeyboardEvent) {
  if (props.view === "closed") {
    return;
  }
  event.stopPropagation();
  emit("toggle");
}

const membersOf = (section: DesignAnalysis) => section.rows.flatMap((row) => row.members);
const marked = (members: string[]) => members.some((id) => props.selected.has(id));

function move(row: TensorRow, from: number, to: number) {
  const found = ordering.value.get(row.id);
  if (from === to || found === undefined) {
    return;
  }
  const moved = found.order.toSpliced(from, 1);
  const next = moved.toSpliced(to, 0, found.order[from]!);
  if (row.type === "recurrence") {
    emit("orderParts", next);
  } else if (found.cutMaterial !== undefined) {
    emit("orderPieces", found.cutMaterial, next.flat());
  }
}
</script>

<template>
  <div :class="styles.root">
    <section
      :class="[props.surfaceClass, styles.panel, props.view === 'open' && styles.opened]"
      :style="{
        '--open-width': `${props.width}px`,
        '--closed-width': `${buttonSize.width.value}px`,
        '--closed-height': `${buttonSize.height.value}px`,
      }"
      aria-label="Analyses"
      @keydown.esc="closeOnEsc"
    >
      <header ref="header" :class="styles.header">
        <span :class="styles.lead" />
        <button
          ref="button"
          type="button"
          :class="styles.title"
          :disabled="props.view === 'open'"
          v-bind="props.view === 'closed' ? { title: 'Show analyses' } : {}"
          :aria-expanded="props.view === 'open'"
          @click="emit('toggle')"
        >
          <PlIcon24 name="analytics" :size="18" />
          <span :class="styles.label">
            Analyses
            <span v-if="sections.length > 0" :class="styles.badge" :title="counts">{{
              sections.length
            }}</span>
          </span>
        </button>
        <PlBtnGhost
          icon="close"
          size="small"
          :class="styles.close"
          title="Hide analyses (Esc)"
          aria-label="Hide analyses"
          :inert="props.view === 'closed'"
          @click="emit('toggle')"
        />
      </header>
      <p
        v-if="props.error !== undefined"
        :class="styles.error"
        :data-error="props.error"
        :inert="props.view === 'closed'"
      >
        This drawing is not a valid design.
      </p>
      <p v-else-if="sections.length === 0" :class="styles.empty" :inert="props.view === 'closed'">
        {{
          Object.keys(props.sampleLabels).length === 0
            ? "No samples in this dataset."
            : "No analyses in this design."
        }}
      </p>
      <ol v-else :class="styles.list" :inert="props.view === 'closed'">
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
                <PlMaskIcon16
                  name="chevron-right"
                  :class="[styles.chevron, open.has(section.key) && styles.down]"
                />
              </button>
              {{ section.lead.type }}
              <PlTooltip class="info" position="top" @click.stop>
                <template #tooltip>{{ kindText[section.lead.type] }}</template>
              </PlTooltip>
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
              <SortableChips
                :class="styles.groups"
                :groups="row.groups"
                :flow="row.type === 'trajectory' ? 'sequence' : 'set'"
                :mode="props.chips === 'sortable' && ordering.has(row.id) ? 'sortable' : 'fixed'"
                @move="(from, to) => move(row, from, to)"
              />
            </li>
          </template>
        </template>
      </ol>
    </section>
  </div>
</template>

<style module>
.root {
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

.panel {
  --fade: 75ms;

  box-sizing: border-box;
  inline-size: calc(var(--closed-width) + 2px);
  block-size: calc(var(--closed-height) + 2px);
  max-inline-size: 100%;
  max-block-size: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  overflow: clip;
  pointer-events: auto;
  interpolate-size: allow-keywords;
  transition:
    inline-size var(--motion),
    block-size var(--motion);

  & > * {
    flex: none;
    inline-size: calc(var(--open-width) - 2px);
  }

  @media (prefers-reduced-motion: reduce) {
    --fade: 0s;
  }
}

.opened {
  inline-size: var(--open-width);
  block-size: auto;
}

.header {
  position: relative;
  display: flex;
  border-block-end: 1px solid var(--border-color-div-grey);
}

.lead {
  flex-grow: 1;
  transition: flex-grow var(--motion);

  .opened & {
    flex-grow: 0;
  }
}

.title {
  block-size: var(--control-size);
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 var(--icon-inset);
  border: none;
  border-radius: var(--edge-radius);
  background: none;
  color: var(--txt-01);
  font: 600 var(--font-size-base) / 16px var(--font-family-base);
  white-space: nowrap;
  cursor: pointer;

  &:hover:enabled {
    background: var(--btn-sec-hover-grey);
  }

  &:disabled {
    cursor: default;
  }
}

.label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

:global(.pl-btn-ghost).close {
  position: absolute;
  inset-block-start: 0;
  inset-inline-end: 0;
  border-radius: 0 var(--edge-radius) 0 0;
  opacity: 0;
  visibility: hidden;
  transition:
    opacity var(--fade),
    visibility var(--fade);

  .opened & {
    opacity: 1;
    visibility: visible;
    transition-delay: var(--fade);
  }
}

.list {
  flex: 0 1 auto;
  min-block-size: 0;
  margin: 0;
  padding: 0;
  overflow-y: hidden;
  list-style: none;
  transition: overflow-y var(--motion);
  transition-behavior: allow-discrete;
  transition-timing-function: step-start;

  .opened & {
    overflow-y: auto;
    transition-timing-function: step-end;
  }
}

.row {
  display: grid;
  grid-template-columns: minmax(116px, auto) minmax(0, 1fr);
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

  & :global(.info) {
    vertical-align: text-bottom;
  }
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
  vertical-align: -3px;
  cursor: pointer;
}

.chevron {
  transition: transform var(--motion);
}

.down {
  transform: rotate(90deg);
}

.row + .row {
  border-block-start: 1px solid var(--border-color-div-grey);
}

.row > .groups {
  overflow: visible;
  white-space: normal;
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
