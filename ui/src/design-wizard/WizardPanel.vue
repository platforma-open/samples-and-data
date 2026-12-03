<script lang="ts" setup>
import type {
  DesignWizardAnswers,
  DesignWizardColumn,
} from "@platforma-open/milaboratories.samples-and-data.model";
import {
  PlBtnGhost,
  PlBtnPrimary,
  PlBtnSecondary,
  PlCheckbox,
  PlChip,
  PlDropdown,
  PlDropdownMulti,
  PlElementList,
  PlIcon24,
  PlSectionSeparator,
  PlTooltip,
} from "@platforma-sdk/ui-vue";
import { computed, useCssModule } from "vue";
import { answersTable, suggestedAnswers } from "./draft";
import type { RoleB } from "./lineage";
import { ROLES_B, ROLE_B_TEXT } from "./lineage";
import { suggestB } from "./suggest";
import { naturalOrder } from "./table";
import type { Sample } from "./toDesign";

const props = defineProps<{
  samples: Sample[];
  columns: string[];
  answers: DesignWizardAnswers;
  invalid: boolean;
}>();
const emit = defineEmits<{
  change: [answers: DesignWizardAnswers];
  apply: [];
  cancel: [];
}>();
const styles = useCssModule();

const table = computed(() => answersTable(props.samples, props.columns, props.answers));
const suggested = computed(() => suggestB(table.value));

const roleOptions = ROLES_B.filter((role) => role !== "condition").map((role) => ({
  value: role,
  label: ROLE_B_TEXT[role][0],
}));

const columnOf = (column: string): DesignWizardColumn =>
  props.answers.columns.find((entry) => entry.column === column)?.answer ?? { role: "label" };
const roleOf = (column: string): RoleB =>
  ROLES_B.find((role) => role === columnOf(column).role) ?? "label";
const menuRole = (column: string) =>
  roleOf(column) === "condition" ? "treatment" : roleOf(column);

const groups = computed(() => {
  const used = props.columns.filter((column) => roleOf(column) !== "label");
  const info = props.columns.filter((column) => roleOf(column) === "label");
  return [
    { title: "", columns: used },
    { title: "Info only", columns: info },
  ].filter((group) => group.columns.length > 0);
});

const hasBaseline = (column: string) => {
  const role = roleOf(column);
  // a series orders its values instead: the input round is dragged to the top of the order list.
  if (role === "label" || role === "copy" || role === "generation" || role === "series") {
    return false;
  }
  return role !== "source" || (columnOf(column).baseline?.length ?? 0) > 0;
};

const change = (answers: Partial<DesignWizardAnswers>) =>
  emit("change", { ...props.answers, ...answers });

function columnsWith(column: string, next: DesignWizardColumn) {
  const entries = props.answers.columns;
  const kept = entries.filter((entry) => entry.column !== column);
  if (next.role === "label") {
    return kept;
  }
  if (kept.length < entries.length) {
    return entries.map((entry) => (entry.column === column ? { column, answer: next } : entry));
  }
  return [...entries, { column, answer: next }];
}
const setColumn = (column: string, next: DesignWizardColumn) =>
  change({ columns: columnsWith(column, next) });

function setRole(column: string, role: RoleB) {
  const { baseline } = columnOf(column);
  const keeps =
    role !== "copy" && role !== "generation" && role !== "series" && baseline !== undefined;
  setColumn(column, { role, ...(keeps && { baseline }) });
}

const values = (column: string) =>
  Array.from(
    new Set(table.value.rows.map((row) => row.meta[column]).filter((value) => value !== undefined)),
  );
const valueOptions = (column: string) => values(column).map((value) => ({ value, label: value }));
const carryOptions = (column: string) => [
  { value: "each", label: "Each on its own" },
  ...valueOptions(column).filter(({ value }) => !columnOf(column).baseline?.includes(value)),
];

const seriesKinds = [
  { value: "selected", label: "A selected part went on" },
  { value: "collected", label: "Sampled again from the same subject" },
];
const seriesKind = (column: string) =>
  columnOf(column).part === "later" ? "collected" : "selected";
function setSeriesKind(column: string, kind: string | undefined) {
  const collected = kind === "collected";
  setColumn(column, {
    ...columnOf(column),
    part: collected ? "later" : "slice",
  });
}

function setCarry(column: string, carry: string | undefined) {
  const { carry: _previous, ...rest } = columnOf(column);
  setColumn(column, { ...rest, ...(carry !== undefined && carry !== "each" && { carry }) });
}

const nests: readonly RoleB[] = ["copy", "fraction", "treatment", "condition"];
const nested = (column: string) => nests.includes(roleOf(column));
const nesting = computed(() =>
  props.answers.columns.map((entry) => entry.column).filter((column) => nested(column)),
);
function setNesting(order: string[]) {
  const slots = order.values();
  change({
    columns: props.answers.columns.map((entry) => {
      if (!nested(entry.column)) {
        return entry;
      }
      const column = slots.next().value!;
      return { column, answer: columnOf(column) };
    }),
  });
}

const orderOf = (column: string) =>
  naturalOrder(
    values(column).filter((value) => !(columnOf(column).baseline ?? []).includes(value)),
    props.answers.orders[column],
  );
const setOrder = (column: string, order: string[]) =>
  change({ orders: { ...props.answers.orders, [column]: order } });

function setBaseline(column: string, baseline: string[]) {
  const { baseline: before = [], ...rest } = columnOf(column);
  const freed = before.filter((value) => !baseline.includes(value));
  change({
    columns: columnsWith(column, { ...rest, ...(baseline.length > 0 && { baseline }) }),
    ...(freed.length > 0 && {
      orders: { ...props.answers.orders, [column]: [...freed, ...orderOf(column)] },
    }),
  });
}

const reset = () => emit("change", suggestedAnswers(props.samples, props.columns));
</script>

<template>
  <div :class="styles.root">
    <h2 :class="['text-subtitle-m', styles.title]">Wizard</h2>
    <PlBtnGhost icon="close" title="Cancel" :class="styles.close" @click="emit('cancel')" />
    <div :class="styles.body">
      <p v-if="props.columns.length === 0" :class="styles.note">No metadata for these samples.</p>
      <section v-if="nesting.length > 1" :class="styles.group">
        <PlSectionSeparator compact>Split order, outer first</PlSectionSeparator>
        <PlElementList
          :items="nesting"
          disable-removing
          disable-expanding
          disable-toggling
          disable-pinning
          @update:items="setNesting"
        >
          <template #item-title="{ item }">{{ item }}</template>
        </PlElementList>
      </section>
      <section v-for="group in groups" :key="group.title" :class="styles.group">
        <PlSectionSeparator v-if="group.title !== ''" compact>{{ group.title }}</PlSectionSeparator>
        <div v-for="column in group.columns" :key="column" :class="styles.card">
          <div :class="styles.name">{{ column }}</div>
          <PlDropdown
            :model-value="menuRole(column)"
            :options="roleOptions"
            label="Role"
            @update:model-value="(role) => role !== undefined && setRole(column, role)"
          >
            <template #tooltip>{{ ROLE_B_TEXT[roleOf(column)][1] }}</template>
          </PlDropdown>
          <template v-if="roleOf(column) === 'series' || roleOf(column) === 'generation'">
            <span :class="styles.note">Order, earliest first</span>
            <PlElementList
              :items="orderOf(column)"
              disable-removing
              disable-expanding
              disable-toggling
              disable-pinning
              @update:items="(order) => setOrder(column, order)"
            >
              <template #item-title="{ item }">{{ item }}</template>
            </PlElementList>
          </template>
          <div v-else :class="styles.values">
            <PlChip v-for="value in values(column).slice(0, 8)" :key="value" small>
              {{ value }}
            </PlChip>
            <PlChip v-if="values(column).length > 8" small>
              +{{ values(column).length - 8 }}
            </PlChip>
          </div>
          <PlDropdownMulti
            v-if="hasBaseline(column)"
            :model-value="columnOf(column).baseline ?? []"
            :options="valueOptions(column)"
            label="Input values"
            placeholder="None"
            @update:model-value="(baseline) => setBaseline(column, baseline)"
          >
            <template #tooltip>
              Values from before this step, such as the input library or round 0.
            </template>
          </PlDropdownMulti>
          <PlCheckbox
            v-if="roleOf(column) === 'treatment' || roleOf(column) === 'condition'"
            :model-value="roleOf(column) === 'condition'"
            @update:model-value="
              (ramp) =>
                setColumn(column, { ...columnOf(column), role: ramp ? 'condition' : 'treatment' })
            "
          >
            Values follow one another in one arm
          </PlCheckbox>
          <PlDropdown
            v-if="roleOf(column) === 'series'"
            :model-value="seriesKind(column)"
            :options="seriesKinds"
            label="Each step"
            @update:model-value="(kind) => setSeriesKind(column, kind)"
          />
          <PlDropdown
            v-if="roleOf(column) === 'fraction'"
            :model-value="columnOf(column).carry ?? 'each'"
            :options="carryOptions(column)"
            label="Went on to the next round"
            @update:model-value="(carry) => setCarry(column, carry)"
          />
        </div>
      </section>
    </div>
    <footer :class="styles.actions">
      <PlBtnPrimary :disabled="props.invalid" @click="emit('apply')">Use draft</PlBtnPrimary>
      <PlBtnSecondary title="Reset to suggestion" @click="reset">Reset</PlBtnSecondary>
      <PlTooltip position="top" :class="!props.invalid && styles.hidden">
        <PlIcon24 name="warning" :class="styles.warning" />
        <template #tooltip>These answers make no valid design.</template>
      </PlTooltip>
    </footer>
  </div>
</template>

<style module>
.root {
  position: relative;
  display: flex;
  flex-direction: column;
  block-size: 100%;
  background: var(--bg-elevated-01);
  border-inline-end: 1px solid var(--border-color-div-grey);
}

.title {
  margin: 0;
  padding: 24px;
}

:global(.pl-btn-ghost).close {
  position: absolute;
  inset-block-start: 12px;
  inset-inline-end: 12px;
}

.body {
  flex: 1;
  min-block-size: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--ic-02) transparent;
  scrollbar-gutter: stable;
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 16px 24px;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--border-color-div-grey);
  border-radius: var(--border-radius);
}

.name {
  font-weight: 600;
}

.note {
  margin: 0;
  color: var(--txt-03);
}

.values {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.actions {
  display: flex;
  align-items: center;
  gap: 6px;
  min-block-size: 88px;
  padding-inline: 24px;

  & > button {
    flex: 0 1 160px;
    min-inline-size: 0;
  }
}

.warning {
  --icon-color: var(--txt-error);
}

.hidden {
  visibility: hidden;
}
</style>
