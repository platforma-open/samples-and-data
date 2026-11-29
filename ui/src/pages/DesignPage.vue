<script lang="ts" setup>
import type { PlId } from "@platforma-open/milaboratories.samples-and-data.model";
import {
  columnNames,
  designPlaceholder,
} from "@platforma-open/milaboratories.samples-and-data.model";
import {
  PlAlert,
  PlBlockPage,
  PlBtnGhost,
  PlBtnPrimary,
  PlBtnSecondary,
  PlDialogModal,
  PlDropdown,
  PlEditableTitle,
  PlIcon24,
  PlLoaderCircular,
  PlSearchField,
  PlTooltip,
} from "@platforma-sdk/ui-vue";
import {
  computed,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  useCssModule,
  useTemplateRef,
} from "vue";
import { useApp } from "../app";
import type { Tool } from "../design-canvas/DesignCanvas.vue";
import DesignCanvas from "../design-canvas/DesignCanvas.vue";
import TensorSidebar from "../design-canvas/TensorSidebar.vue";
import ToolButtons from "../design-canvas/ToolButtons.vue";
import { looseIds } from "../design-canvas/arrows";
import { search } from "../design-canvas/search";
import { tools } from "../design-canvas/tools";
import { useDesignState } from "../design-canvas/useDesignState";

const app = useApp();
const styles = useCssModule();
const designId = computed(() => app.queryParams.id as PlId | undefined);
const index = computed(() =>
  (app.model.data.designs ?? []).findIndex((design) => design.id === designId.value),
);
const design = useDesignState(() => designId.value);
const canvas = useTemplateRef<InstanceType<typeof DesignCanvas>>("canvas");
const searchBox = useTemplateRef<HTMLElement>("searchBox");

const tool = shallowRef<Tool>("pointer");
const query = shallowRef("");
const selected = shallowRef(new Set<string>());
const hovered = shallowRef<string[]>([]);
const deleteOpen = shallowRef(false);
const deleting = shallowRef(false);

const draft = computed(() => design.state.value?.draft);
const names = computed(
  () =>
    new Map(
      (draft.value?.materials ?? [])
        .map((material) =>
          material.name === undefined ? undefined : ([material.id, material.name] as const),
        )
        .filter((entry) => entry !== undefined),
    ),
);
const labels = computed(
  () => new Map([...Object.entries(app.model.data.sampleLabels), ...names.value]),
);

const searchSamples = computed(() => {
  const columns = columnNames(app.model.data.metadata);
  return app.model.data.sampleIds.map((id) => ({
    id,
    label: app.model.data.sampleLabels[id] ?? "",
    meta: Object.fromEntries(
      app.model.data.metadata
        .map((column, at) => [columns[at]!, String(column.data[id] ?? "")] as const)
        .filter(([, value]) => value !== ""),
    ),
  }));
});
const found = computed(() => search(query.value, searchSamples.value, names.value));

const marks = computed(() => {
  const hover = new Map(hovered.value.map((id) => [id, "hover" as const]));
  return new Map([
    ...Array.from(found.value.nodes, (id) => [id, "match" as const] as const),
    ...hover,
  ]);
});

const looseCount = computed(() => (draft.value === undefined ? 0 : looseIds(draft.value).size));

const datasetOptions = computed(() =>
  app.model.data.datasets.map((dataset) => ({ value: dataset.id, label: dataset.label })),
);
const datasetId = computed(() => draft.value?.datasetId ?? app.model.data.datasets[0]?.id);

const conflictText = computed(() => {
  const conflict = design.conflict.value;
  if (conflict === undefined) {
    return [];
  }
  return [
    conflict.removed > 0 ? `${conflict.removed} applied samples are gone.` : "",
    conflict.added > 0 ? `${conflict.added} new samples.` : "",
    conflict.changed ? "Labels or tensors changed." : "",
  ].filter((line) => line !== "");
});

const updateDesigns = (
  change: (designs: NonNullable<typeof app.model.data.designs>) => typeof app.model.data.designs,
) => app.updateData((data) => ({ ...data, designs: change(data.designs ?? []) }));

const rename = (label: string) =>
  void updateDesigns((designs) =>
    designs.map((item) => (item.id === designId.value ? { ...item, label } : item)),
  );

async function deleteDesign() {
  deleteOpen.value = false;
  deleting.value = true;
  await updateDesigns((designs) => designs.filter((item) => item.id !== designId.value));
  await app.allSettled();
  await app.navigateTo("/");
}

function pickDataset(next: PlId | undefined) {
  const current = draft.value;
  if (current !== undefined && next !== undefined) {
    design.edit({ ...current, datasetId: next });
  }
}

function orderPieces(partitionId: string, pieces: string[]) {
  const current = draft.value;
  if (current !== undefined) {
    const parent = partitionId.slice("partition:".length);
    design.edit({ ...current, pieceOrder: { ...current.pieceOrder, [parent]: pieces } });
  }
}

function orderParts(parts: string[][]) {
  const current = draft.value;
  if (current !== undefined) {
    design.edit({ ...current, partOrder: parts.flat() });
  }
}

function onKey(event: KeyboardEvent) {
  const typing =
    event.target instanceof HTMLElement &&
    event.target.closest("input, textarea, [contenteditable]") !== null;
  const command = event.metaKey || event.ctrlKey;
  if (command && event.key.toLowerCase() === "f") {
    event.preventDefault();
    searchBox.value?.querySelector("input")?.focus();
    return;
  }
  if (typing) {
    if (event.key === "Escape") {
      (event.target as HTMLElement).blur();
    }
    return;
  }
  if (command && event.key.toLowerCase() === "z") {
    event.preventDefault();
    if (event.shiftKey) {
      design.redo();
    } else {
      design.undo();
    }
    return;
  }
  if (command || event.altKey) {
    return;
  }
  const picked = tools.find((item) => item.key === event.key.toLowerCase());
  if (picked !== undefined) {
    tool.value = picked.tool;
  } else if (event.key === "Delete" || event.key === "Backspace") {
    canvas.value?.removeSelected();
  } else if (event.key === "Escape") {
    tool.value = "pointer";
  } else if (event.key === "0") {
    void canvas.value?.fit();
  }
}

onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));
</script>

<template>
  <PlBlockPage>
    <template #title>
      <PlEditableTitle
        v-if="design.stored.value !== undefined"
        :model-value="design.stored.value.label"
        :placeholder="designPlaceholder(index)"
        max-width="600px"
        :max-length="40"
        @update:model-value="rename"
      />
    </template>
    <template v-if="design.stored.value !== undefined" #append>
      <PlTooltip v-if="conflictText.length > 0" position="bottom">
        <PlIcon24 name="warning" :class="styles.warning" />
        <template #tooltip>
          <div v-for="line in conflictText" :key="line">{{ line }}</div>
          <div>Fix the drawing and apply again.</div>
        </template>
      </PlTooltip>
      <PlBtnPrimary
        :disabled="
          design.derived.value.error !== undefined ||
          (!design.pending.value && design.conflict.value === undefined)
        "
        @click="design.apply"
      >
        Apply
      </PlBtnPrimary>
      <PlBtnGhost icon="delete-bin" @click="deleteOpen = true">Delete design</PlBtnGhost>
    </template>
    <PlLoaderCircular v-if="deleting" />
    <PlAlert v-else-if="draft === undefined" type="error">This design no longer exists.</PlAlert>
    <div v-else :class="styles.body">
      <div :class="styles.toolbar">
        <ToolButtons :tool="tool" disabled="none" @pick="(next) => (tool = next)" />
        <div :class="styles.divider" />
        <PlBtnGhost
          icon="arrow-left-curved"
          :disabled="!design.canUndo.value"
          title="Undo (⌘Z)"
          @click="design.undo"
        />
        <PlBtnGhost
          icon="arrow-left-curved"
          :class="styles.mirrored"
          :disabled="!design.canRedo.value"
          title="Redo (⇧⌘Z)"
          @click="design.redo"
        />
        <div :class="styles.divider" />
        <PlBtnGhost icon="zoom-out" title="Zoom out" @click="canvas?.zoomOut()" />
        <PlBtnGhost icon="zoom-in" title="Zoom in" @click="canvas?.zoomIn()" />
        <PlBtnGhost icon="maximize" title="Fit all (0)" @click="canvas?.fit()" />
        <span v-if="looseCount > 0" :class="styles.loose" title="Unsequenced nodes with no arrow">
          {{ looseCount }} unconnected
        </span>
        <div :class="styles.spacer" />
        <PlDropdown
          v-if="datasetOptions.length > 1"
          :class="styles.dataset"
          :model-value="datasetId"
          :options="datasetOptions"
          label="Dataset"
          @update:model-value="pickDataset"
        />
      </div>
      <div :class="styles.main">
        <div :class="styles.canvas">
          <DesignCanvas
            ref="canvas"
            :draft="draft"
            :labels="labels"
            :tool="tool"
            mode="edit"
            :marks="marks"
            @change="design.edit"
            @select="(ids) => (selected = new Set(ids))"
          />
          <div ref="searchBox" :class="styles.search">
            <PlSearchField v-model="query" placeholder="Search samples and values (⌘F)" clearable />
            <div v-if="found.columns.length > 0" :class="styles.columns">
              Columns: {{ found.columns.join(", ") }}
            </div>
          </div>
        </div>
        <TensorSidebar
          :class="styles.sidebar"
          :derived="design.derived.value.design"
          :error="design.derived.value.error"
          :sample-labels="app.model.data.sampleLabels"
          :selected="selected"
          @hover="(ids) => (hovered = ids)"
          @order-pieces="orderPieces"
          @order-parts="orderParts"
        />
      </div>
    </div>
    <PlDialogModal v-model="deleteOpen" type="A">
      <template #title>Delete design?</template>
      This removes the design and what it publishes.
      <template #actions>
        <PlBtnPrimary @click="deleteDesign">Delete</PlBtnPrimary>
        <PlBtnSecondary @click="deleteOpen = false">Cancel</PlBtnSecondary>
      </template>
    </PlDialogModal>
  </PlBlockPage>
</template>

<style module>
.body {
  display: flex;
  flex-direction: column;
  block-size: 100%;
  min-block-size: 0;
  gap: 8px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 4px;
}

.divider {
  inline-size: 1px;
  block-size: 24px;
  margin-inline: 6px;
  background: var(--border-color-div-grey);
}

.mirrored :global(svg),
.mirrored :global(.mask-24) {
  transform: scaleX(-1);
}

.spacer {
  flex: 1;
}

.dataset {
  inline-size: 240px;
}

.loose {
  margin-inline-start: 8px;
  color: var(--txt-03);
  font-size: 12px;
}

.warning {
  color: var(--txt-error);
}

.main {
  flex: 1;
  min-block-size: 0;
  display: grid;
  grid-template-columns: 1fr 320px;
  border: 1px solid var(--border-color-div-grey);
  border-radius: 6px;
  overflow: hidden;
}

.canvas {
  position: relative;
  min-inline-size: 0;
}

.search {
  position: absolute;
  inset-block-start: 8px;
  inset-inline-start: 8px;
  inline-size: 280px;
  z-index: 5;
}

.columns {
  margin-block-start: 4px;
  padding: 4px 8px;
  border-radius: 4px;
  background: var(--bg-elevated-01);
  color: var(--txt-02);
  font-size: 12px;
}

.sidebar {
  border-inline-start: 1px solid var(--border-color-div-grey);
}
</style>
