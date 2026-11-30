<script lang="ts" setup>
import type {
  DerivedDesign,
  TensorRow,
} from "@platforma-open/milaboratories.samples-and-data.model";
import {
  designTensorRows,
  naturalCompare,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { computed, shallowRef, useCssModule } from "vue";
import { countOf } from "../string_utils";

const props = defineProps<{
  derived: DerivedDesign | undefined;
  error: string | undefined;
  sampleLabels: Record<string, string>;
  selected: Set<string>;
}>();
const emit = defineEmits<{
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
  cut: string | undefined;
  order: string[][] | undefined;
};

const items = computed<Item[]>(() => {
  const derived = props.derived;
  if (derived === undefined) {
    return [];
  }
  return designTensorRows(derived, props.sampleLabels).map((row) => {
    const cut = derived.order.cuts[row.id];
    const pieces = cut === undefined ? undefined : derived.order.pieces[cut];
    const order = row.type === "recurrence" ? derived.order.parts : pieces?.map((piece) => [piece]);
    const names = row.groups.map((group) => group.name);
    let title = names.join(" · ");
    if (row.type === "trajectory") {
      title = `${names[0] ?? ""} → ${names.at(-1) ?? ""}`;
    } else if (row.type === "recurrence") {
      title = countOf(names.length, "part");
    }
    return { row, title, members: [...row.members, ...(order?.flat() ?? [])], cut, order };
  });
});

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
  } else if (item.cut !== undefined) {
    emit("orderPieces", item.cut, next.flat());
  }
}
</script>

<template>
  <aside :class="styles.root">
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
        <div :class="styles.title">{{ item.title }}</div>
        <div v-if="item.row.by !== ''" :class="styles.by">by {{ item.row.by }}</div>
        <ol :class="styles.groups">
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
  </aside>
</template>

<style module>
.root {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 12px;
  overflow-y: auto;
  font-size: 13px;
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
