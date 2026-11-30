<script lang="ts" setup>
import type {
  DerivedDesign,
  TensorRow,
} from "@platforma-open/milaboratories.samples-and-data.model";
import {
  designTensorRows,
  naturalCompare,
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
  hover: [ids: string[]];
  orderPieces: [parent: string, pieces: string[]];
  orderParts: [parts: string[][]];
}>();
const styles = useCssModule();

const sections: { type: TensorRow["type"]; title: string }[] = [
  { type: "trajectory", title: "Trajectories" },
  { type: "panel", title: "Panels" },
  { type: "partition", title: "Partitions" },
  { type: "recurrence", title: "Recurrence" },
];

type Item = {
  row: TensorRow;
  title: string;
  members: string[];
  cutMaterial: string | undefined;
  order: string[][] | undefined;
};

const items = computed<Item[]>(() => {
  const derived = props.derived;
  if (derived === undefined) {
    return [];
  }
  return designTensorRows(derived, props.sampleLabels).map((row) => {
    const cutMaterial = derived.order.cutMaterial[row.id];
    const pieces = cutMaterial === undefined ? undefined : derived.order.pieces[cutMaterial];
    const order = row.type === "recurrence" ? derived.order.parts : pieces?.map((piece) => [piece]);
    const names = row.groups.map((group) => group.name);
    let title = names.join(" · ");
    if (row.type === "trajectory") {
      // two arms off one pool give trajectories with the same first and last position, so
      // the end label is what tells them apart
      const arm = row.end.map(([, value]) => value).join(" · ");
      title = `${names[0] ?? ""} → ${names.at(-1) ?? ""}${arm === "" ? "" : ` · ${arm}`}`;
    } else if (row.type === "recurrence") {
      title = countOf(names.length, "part");
    }
    return { row, title, members: [...row.members, ...(order?.flat() ?? [])], cutMaterial, order };
  });
});

/** What is true of this tensor beyond the axis its groups differ by. */
const holds = (row: TensorRow): [string, string][] => [...row.constant, ...row.end];

const open = ref(new Set<string>());
function toggle(id: string) {
  const next = new Set(open.value);
  if (!next.delete(id)) next.add(id);
  open.value = next;
}

const grouped = computed(() =>
  sections
    .map((section) => ({
      ...section,
      items: items.value
        .filter((item) => item.row.type === section.type)
        .toSorted((left, right) => naturalCompare(left.title, right.title)),
    }))
    .filter((section) => section.items.length > 0),
);

const marked = (item: Item) => item.members.some((id) => props.selected.has(id));

const dragging = shallowRef<{ tensor: string; from: number }>();

function drop(item: Item, to: number) {
  const current = dragging.value;
  dragging.value = undefined;
  if (
    current === undefined ||
    current.tensor !== item.row.id ||
    current.from === to ||
    item.order === undefined
  ) {
    return;
  }
  const moved = item.order.toSpliced(current.from, 1);
  const next = moved.toSpliced(to, 0, item.order[current.from]!);
  if (item.row.type === "recurrence") {
    emit("orderParts", next);
  } else if (item.cutMaterial !== undefined) {
    emit("orderPieces", item.cutMaterial, next.flat());
  }
}
</script>

<template>
  <aside v-if="props.view === 'collapsed'" :class="[styles.root, styles.strip]">
    <PlBtnGhost
      icon="expand-left"
      size="small"
      title="Show tensors"
      aria-label="Show tensors"
      aria-expanded="false"
      @click="emit('toggle')"
    />
    <span :title="countOf(items.length, 'tensor')">{{ items.length }}</span>
  </aside>
  <aside v-else :class="styles.root">
    <header :class="styles.header">
      <h2 :class="styles.name">
        Tensors <span :class="styles.count">{{ items.length }}</span>
      </h2>
      <PlBtnGhost
        icon="expand-right"
        size="small"
        title="Hide tensors"
        aria-label="Hide tensors"
        aria-expanded="true"
        @click="emit('toggle')"
      />
    </header>
    <div :class="styles.body">
      <p v-if="props.error !== undefined" :class="styles.error" :data-error="props.error">
        This drawing is not a valid design.
      </p>
      <p v-else-if="grouped.length === 0" :class="styles.empty">No samples in this dataset.</p>
      <section v-for="section in grouped" :key="section.type" :class="styles.section">
        <h3 :class="styles.heading">{{ section.title }} ({{ section.items.length }})</h3>
        <div
          v-for="item in section.items"
          :key="item.row.id"
          :class="[styles.tensor, marked(item) && styles.marked]"
          @mouseenter="emit('hover', item.members)"
          @mouseleave="emit('hover', [])"
        >
          <button
            type="button"
            :class="styles.summary"
            :aria-expanded="open.has(item.row.id)"
            @click="toggle(item.row.id)"
          >
            <span :class="[styles.chevron, open.has(item.row.id) && styles.chevronOpen]"
              >&#9656;</span
            >
            <span :class="styles.summaryText">
              <span :class="styles.title">{{ item.title }}</span>
              <span v-if="item.row.by !== ''" :class="styles.by">by {{ item.row.by }}</span>
              <span v-if="holds(item.row).length > 0" :class="styles.holds">
                <span v-for="[column, value] in holds(item.row)" :key="column" :class="styles.hold">
                  {{ column }}: {{ value }}
                </span>
              </span>
            </span>
            <span :class="styles.count">{{ item.row.groups.length }}</span>
          </button>
          <ol v-if="open.has(item.row.id)" :class="styles.groups">
            <li
              v-for="(group, slot) in item.row.groups"
              :key="slot"
              :class="[styles.group, item.order && styles.draggable]"
              :draggable="item.order !== undefined"
              @dragstart="dragging = { tensor: item.row.id, from: slot }"
              @dragover.prevent
              @drop.prevent="drop(item, slot)"
            >
              {{ group.name }}
            </li>
          </ol>
        </div>
      </section>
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
  align-items: center;
  gap: 8px;
  padding: 6px 4px 6px 12px;
  border-block-end: 1px solid var(--border-color-div-grey);
}

.name {
  flex: 1;
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.count {
  color: var(--txt-03);
  font-weight: 500;
}

.body {
  flex: 1;
  min-block-size: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 12px;
  overflow-y: auto;
}

.strip {
  align-items: center;
  gap: 8px;
  padding-block: 6px;
  color: var(--txt-03);
}

.heading {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--txt-02);
  text-transform: uppercase;
}

.section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tensor {
  padding: 6px 8px;
  border: 1px solid var(--border-color-div-grey);
  border-radius: 6px;

  &:hover {
    border-color: var(--border-color-focus);
  }
}

.marked {
  background: var(--color-active-select);
}

.title {
  font-weight: 600;
}

.by {
  color: var(--txt-03);
  font-size: 12px;
}

.summary {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.summaryText {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.chevron {
  font-size: 10px;
  line-height: 18px;
  color: var(--txt-03);
  transition: transform 0.12s ease;
}

.chevronOpen {
  transform: rotate(90deg);
}

@media (prefers-reduced-motion: reduce) {
  .chevron {
    transition: none;
  }
}

.holds {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-top: 4px;
}

.hold {
  color: var(--txt-03);
  font-size: 12px;
  white-space: nowrap;
}

.groups {
  margin: 4px 0 0;
  padding-inline-start: 18px;
  color: var(--txt-02);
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
