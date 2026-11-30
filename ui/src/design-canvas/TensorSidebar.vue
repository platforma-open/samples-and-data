<script lang="ts" setup>
import type {
  DerivedDesign,
  TensorRow,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { designTensorRows } from "@platforma-open/milaboratories.samples-and-data.model";
import { PlBtnGhost } from "@platforma-sdk/ui-vue";
import { computed, ref, shallowRef, useCssModule } from "vue";
import { countOf } from "../string_utils";
import type { ComparisonSection } from "./comparisons";
import { comparisonSections } from "./comparisons";

const props = defineProps<{
  derived: DerivedDesign | undefined;
  error: string | undefined;
  sampleLabels: Record<string, string>;
  selected: Set<string>;
  view: "open" | "collapsed";
}>();
const emit = defineEmits<{
  toggle: [];
  hover: [ids: string[]];
  orderPieces: [parent: string, pieces: string[]];
  orderParts: [parts: string[][]];
}>();
const styles = useCssModule();

const rows = computed<TensorRow[]>(() =>
  props.derived === undefined ? [] : designTensorRows(props.derived, props.sampleLabels),
);

const sections = computed(() => comparisonSections(rows.value));

/** `2 trajectories, 1 panel`: what the design holds, in the order the types are listed. */
const counts = computed(() => {
  const order: TensorRow["type"][] = ["trajectory", "panel", "partition", "recurrence"];
  return order
    .map((type) => [type, rows.value.filter((row) => row.type === type).length] as const)
    .filter(([, count]) => count > 0)
    .map(([type, count]) => countOf(count, type))
    .join(", ");
});

/** The one collapsed line: where a trajectory runs from and to, or how wide a panel is. */
function summary(row: TensorRow): string {
  const count = row.groups.length;
  if (row.type !== "trajectory") return countOf(count, "arm");
  const ends = [row.groups[0]?.name, row.groups[count - 1]?.name].filter(Boolean).join(" → ");
  return count > 2 ? `${ends} (${count} positions)` : ends;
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

const membersOf = (section: ComparisonSection) => section.rows.flatMap((row) => row.members);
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
  <aside v-if="props.view === 'collapsed'" :class="[styles.root, styles.strip]">
    <PlBtnGhost
      icon="expand-left"
      size="small"
      title="Show comparisons"
      aria-label="Show comparisons"
      aria-expanded="false"
      @click="emit('toggle')"
    />
    <span :title="counts">{{ rows.length }}</span>
  </aside>
  <aside v-else :class="styles.root">
    <header :class="styles.header">
      <h2 :class="styles.name">Comparisons</h2>
      <span :class="styles.note">{{ counts }}</span>
      <PlBtnGhost
        icon="expand-right"
        size="small"
        title="Hide comparisons"
        aria-label="Hide comparisons"
        aria-expanded="true"
        @click="emit('toggle')"
      />
    </header>
    <div :class="styles.body">
      <p v-if="props.error !== undefined" :class="styles.error" :data-error="props.error">
        No comparisons: this drawing is not a valid design.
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
                   sample id, which names nothing to a reader. The columns beside this one say
                   which comparison it is. -->
              {{
                section.rows.length > 1
                  ? countOf(section.rows.length, section.lead.type)
                  : section.lead.type
              }}
            </span>
            <span :class="styles.note">{{ section.lead.by || "no axis" }}</span>
            <span :class="styles.summary">
              <span v-if="section.arms.length > 0" :class="styles.chip">{{
                section.arms.join(" · ")
              }}</span>
              {{ summary(section.lead) }}
            </span>
            <span :class="styles.note">
              {{
                [
                  ...(section.factors.length ? ["one per " + section.factors.join(" · ")] : []),
                  ...section.shared.map(([column, value]) => `${column}: ${value}`),
                ].join(", ")
              }}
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
              <span :class="styles.kind">{{ row.type }}</span>
              <span :class="styles.note">{{ row.factorValues }}</span>
              <span :class="styles.groups">
                <template v-for="(group, slot) in row.groups" :key="slot">
                  <span v-if="slot > 0 && row.type === 'trajectory'" :class="styles.note">
                    &#8594;
                  </span>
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
  display: flex;
  flex-direction: column;
  min-block-size: 0;
  color: var(--txt-01);
  font-size: 13px;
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
  grid-template-columns: 104px minmax(72px, 128px) 1fr minmax(0, 28%);
  gap: 12px;
  align-items: center;
  padding: 4px 12px;
  cursor: pointer;
}

/* a collapsed comparison stays on one line however long its labels are */
.row > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.summary {
  font-size: 13px;
}

.row:hover {
  background: var(--bg-base-light, #f2f3f5);
}

.row.child {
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
