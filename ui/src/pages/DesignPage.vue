<script lang="ts" setup>
import type {
  DerivedDesign,
  DesignDraft,
  DesignWizardAnswers,
  PlId,
} from "@platforma-open/milaboratories.samples-and-data.model";
import {
  columnNames,
  deriveDesign,
  designPlaceholder,
  designScope,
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
  PlTooltip,
} from "@platforma-sdk/ui-vue";
import { useEventListener } from "@vueuse/core";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  provide,
  shallowRef,
  useCssModule,
  useTemplateRef,
  watch,
} from "vue";
import { useApp } from "../app";
import type { Tool } from "../design-canvas/DesignCanvas.vue";
import DesignCanvas from "../design-canvas/DesignCanvas.vue";
import TensorSidebar from "../design-canvas/TensorSidebar.vue";
import ToolButtons from "../design-canvas/ToolButtons.vue";
import type { MetaPair } from "../design-canvas/details";
import { detailsKey, distinctPairs, shownPairs } from "../design-canvas/details";
import { search } from "../design-canvas/search";
import { onMac, tools } from "../design-canvas/tools";
import { useDesignState } from "../design-canvas/useDesignState";
import WizardPanel from "../design-wizard/WizardPanel.vue";
import { suggestedAnswers, wizardDraft } from "../design-wizard/draft";
import type { Sample } from "../design-wizard/toDesign";
import { countOf } from "../string_utils";

const app = useApp();
const styles = useCssModule();
const designId = app.queryParams.id as PlId | undefined;
const index = computed(() =>
  (app.model.data.designs ?? []).findIndex((design) => design.id === designId),
);
const design = useDesignState(designId);
const shortcuts = onMac
  ? { undo: "⌘Z", redo: "⇧⌘Z", find: "⌘F" }
  : { undo: "Ctrl+Z", redo: "Ctrl+Shift+Z", find: "Ctrl+F" };
const fitMargin = 24;
const canvas = useTemplateRef<InstanceType<typeof DesignCanvas>>("canvas");
const mainBox = useTemplateRef<HTMLElement>("mainBox");
const canvasArea = useTemplateRef<HTMLElement>("canvasArea");
const searchBox = useTemplateRef<HTMLElement>("searchBox");
const topBar = useTemplateRef<HTMLElement>("topBar");
const toolBox = useTemplateRef<HTMLElement>("toolBox");

const tool = shallowRef<Tool>("pointer");
const query = shallowRef("");
const selected = shallowRef(new Set<string>());
const hovered = shallowRef<string[]>([]);
const deleteOpen = shallowRef(false);
const deleting = shallowRef(false);
const wizard = shallowRef<DesignWizardAnswers>();
const preview = shallowRef<DesignDraft>();
const invalid = shallowRef(false);
const wizardBox = useTemplateRef<HTMLElement>("wizardBox");
const wizardOpen = computed(() => wizard.value !== undefined);

const draft = computed(() => design.state.value?.draft);
const shown = computed(() => preview.value ?? draft.value);
const names = computed(
  () =>
    new Map(
      (shown.value?.materials ?? [])
        .map((material) =>
          material.name === undefined ? undefined : ([material.id, material.name] as const),
        )
        .filter((entry) => entry !== undefined),
    ),
);
const labels = computed(
  () => new Map([...Object.entries(app.model.data.sampleLabels), ...names.value]),
);

const sampleRows = computed(() => {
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
const found = computed(() => search(query.value, sampleRows.value, names.value));
const matchIds = computed(() => {
  const placed = new Set(shown.value?.layout.map((place) => place.id));
  return found.value.nodes
    .keys()
    .filter((id) => placed.has(id))
    .toArray();
});
const matchText = computed(() => {
  const count = matchIds.value.length;
  if (count === 0) {
    return "No matches";
  }
  return count === 1 ? "1 match" : `${count} matches`;
});
const matchesSelected = computed(
  () =>
    matchIds.value.length > 0 &&
    matchIds.value.length === selected.value.size &&
    matchIds.value.every((id) => selected.value.has(id)),
);
const toggleMatches = () => canvas.value?.select(matchesSelected.value ? [] : matchIds.value);

const marks = computed(() => {
  const hover = new Map(hovered.value.map((id) => [id, "hover" as const]));
  return new Map([
    ...Array.from(found.value.nodes.keys(), (id) => [id, "match" as const] as const),
    ...hover,
  ]);
});

const metaById = computed(() => new Map(sampleRows.value.map((row) => [row.id, row.meta])));
const shownMaterials = computed(() => shown.value?.materials);
const placedIds = computed(() => (shown.value?.layout ?? []).map((place) => place.id).join("\n"));
const differences = computed(() =>
  shownMaterials.value === undefined
    ? new Map<string, MetaPair[]>()
    : distinctPairs(
        { materials: shownMaterials.value },
        placedIds.value === "" ? [] : placedIds.value.split("\n"),
        metaById.value,
        columnNames(app.model.data.metadata),
      ),
);
provide(
  detailsKey,
  computed(() => ({
    lines: new Map([
      ...differences.value,
      ...found.value.nodes
        .entries()
        .filter(([, pairs]) => pairs.length > 0)
        .map(([id, pairs]) => [id, pairs.slice(0, shownPairs)] as const),
    ]),
    cards: new Map(
      metaById.value
        .entries()
        .map(([id, meta]) => [
          id,
          Object.entries(meta).map(([column, value]) => ({ column, value })),
        ]),
    ),
    query: query.value,
  })),
);

const searchOpen = shallowRef(false);

async function openSearch() {
  searchOpen.value = true;
  await nextTick();
  searchBox.value?.querySelector("input")?.focus();
}

function clearSearch() {
  query.value = "";
  searchBox.value?.querySelector("input")?.focus();
}

function closeSearchIfEmpty() {
  if (query.value === "" && !searchBox.value?.contains(document.activeElement)) {
    searchOpen.value = false;
  }
}

const closeSearchLater = () => requestAnimationFrame(closeSearchIfEmpty);

function onSearchKey(event: KeyboardEvent) {
  if (event.key !== "Escape") {
    return;
  }
  event.stopPropagation();
  if (query.value !== "") {
    query.value = "";
    return;
  }
  (event.target as HTMLElement).blur();
  searchOpen.value = false;
}

watch(query, closeSearchIfEmpty);

const derived = computed<{ design?: DerivedDesign; error?: string }>(() => {
  const current = shown.value;
  if (current === undefined) {
    return {};
  }
  try {
    return { design: deriveDesign(current, app.model.data) };
  } catch (error) {
    return { error: (error as Error).message };
  }
});

const pending = computed(() => {
  const published = derived.value.design?.design;
  const applied = design.applied.value;
  return (
    published !== undefined &&
    (applied === undefined || JSON.stringify(published) !== JSON.stringify(applied.data))
  );
});

const wizardSamples = computed<Sample[]>(() => {
  if (draft.value === undefined) {
    return [];
  }
  const scope = designScope(draft.value, app.model.data).sampleIds;
  return sampleRows.value
    .filter((sample) => scope.has(sample.id))
    .map(({ id, label, meta }) => ({ id, name: label, meta }));
});
const wizardColumns = computed(() =>
  columnNames(app.model.data.metadata).filter((column) =>
    wizardSamples.value.some((sample) => String(sample.meta[column] ?? "").trim() !== ""),
  ),
);

let fitWhenMeasured = false;

async function fitShown() {
  fitWhenMeasured = false;
  await nextTick();
  const area = canvasArea.value?.getBoundingClientRect();
  if (area === undefined) {
    return;
  }
  const wizardWidth = wizardOpen.value ? (wizardBox.value?.offsetWidth ?? 0) : 0;
  const left = Math.max(
    wizardWidth,
    (toolBox.value?.getBoundingClientRect().right ?? area.left) - area.left,
  );
  const top = (topBar.value?.getBoundingClientRect().bottom ?? area.top) - area.top;
  await canvas.value?.fit({
    left: `${left + fitMargin}px`,
    right: `${fitMargin}px`,
    top: `${top + fitMargin}px`,
    bottom: `${fitMargin}px`,
  });
}

let fittedOnce = false;

function onMeasured() {
  if (!fittedOnce || wizardOpen.value || fitWhenMeasured) {
    fittedOnce = true;
    void fitShown();
  }
}

const placedSamples = computed(() => {
  const current = draft.value;
  if (current === undefined) {
    return "";
  }
  const added = new Set(
    current.materials.filter((material) => !material.sequenced).map((material) => material.id),
  );
  return current.layout
    .map((place) => place.id)
    .filter((id) => !added.has(id))
    .sort()
    .join("\n");
});

const idSet = (joined: string) => new Set(joined === "" ? [] : joined.split("\n"));

watch(placedSamples, (next, previous) => {
  if (idSet(next).isSubsetOf(idSet(previous))) {
    void fitShown();
  } else {
    fitWhenMeasured = true;
  }
});

function setAnswers(answers: DesignWizardAnswers) {
  wizard.value = answers;
  try {
    preview.value = wizardDraft(
      wizardSamples.value,
      wizardColumns.value,
      answers,
      draft.value?.datasetId,
    );
    invalid.value = false;
    void fitShown();
  } catch {
    invalid.value = true;
  }
}

function openWizard() {
  const stored = draft.value?.wizard;
  const offered = new Set(wizardColumns.value);
  tool.value = "pointer";
  setAnswers(
    stored === undefined
      ? suggestedAnswers(wizardSamples.value, wizardColumns.value)
      : { ...stored, columns: stored.columns.filter((entry) => offered.has(entry.column)) },
  );
}

const sidebarStorageKey = "design-tensor-panel";
const sidebarWidthKey = "design-tensor-panel-width";
const SIDEBAR_MIN = 320;
const SIDEBAR_MAX = 900;
function storedSidebarWidth(): number {
  const saved = Number(localStorage.getItem(sidebarWidthKey));
  return Number.isFinite(saved) && saved >= SIDEBAR_MIN ? Math.min(saved, SIDEBAR_MAX) : 460;
}
const sidebarWidth = shallowRef(storedSidebarWidth());
function resizeSidebar(width: number) {
  sidebarWidth.value = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(width)));
  try {
    localStorage.setItem(sidebarWidthKey, String(sidebarWidth.value));
  } catch {
    // a browser with storage blocked keeps the width for this session only
  }
}

function storedSidebarView() {
  try {
    return localStorage.getItem(sidebarStorageKey) === "collapsed" ? "collapsed" : "open";
  } catch {
    return "open";
  }
}

const sidebarView = shallowRef<"open" | "collapsed">(storedSidebarView());

let centeredWidth: number | undefined;

function followCanvasWidth() {
  const width = canvasArea.value?.offsetWidth;
  if (width === undefined || centeredWidth === undefined) {
    return;
  }
  void canvas.value?.panBy((width - centeredWidth) / 2);
  centeredWidth = width;
}

const centering = new ResizeObserver(followCanvasWidth);
onBeforeUnmount(() => centering.disconnect());

async function toggleSidebar() {
  const area = canvasArea.value;
  const main = mainBox.value;
  sidebarView.value = sidebarView.value === "open" ? "collapsed" : "open";
  try {
    localStorage.setItem(sidebarStorageKey, sidebarView.value);
  } catch (error) {
    console.warn(error);
  }
  if (area === null || main === null) {
    return;
  }
  centeredWidth ??= area.offsetWidth;
  centering.observe(area);
  await nextTick();
  await Promise.allSettled(main.getAnimations().map((transition) => transition.finished));
  if (main.getAnimations().length > 0) {
    return;
  }
  followCanvasWidth();
  centering.disconnect();
  centeredWidth = undefined;
}

function closeWizard() {
  wizard.value = undefined;
  preview.value = undefined;
  invalid.value = false;
  void fitShown();
}

function takeWizardDraft() {
  if (preview.value !== undefined && !invalid.value) {
    design.edit(preview.value);
    void design.save();
  }
  closeWizard();
}

function apply() {
  if (derived.value.error === undefined) {
    design.apply();
  }
}

const datasetOptions = computed(() =>
  app.model.data.datasets.map((dataset) => ({ value: dataset.id, label: dataset.label })),
);
const datasetId = computed(() => draft.value?.datasetId ?? app.model.data.datasets[0]?.id);

const conflictText = computed(() => {
  const conflict = design.conflict.value;
  if (conflict === undefined) {
    return [];
  }
  if (conflict === "invalid") {
    return ["The applied drawing is no longer valid."];
  }
  return [
    conflict.removed > 0 ? `${countOf(conflict.removed, "sample")} removed.` : "",
    conflict.added > 0 ? `${countOf(conflict.added, "sample")} added.` : "",
    conflict.relabeled > 0 ? `${countOf(conflict.relabeled, "sample label")} changed.` : "",
    conflict.changed ? "The result changed." : "",
  ].filter((line) => line !== "");
});

const updateDesigns = (
  change: (designs: NonNullable<typeof app.model.data.designs>) => typeof app.model.data.designs,
) => app.updateData((data) => ({ ...data, designs: change(data.designs ?? []) }));

const rename = (label: string) =>
  void updateDesigns((designs) =>
    designs.map((item) => (item.id === designId ? { ...item, label } : item)),
  );

async function deleteDesign() {
  deleteOpen.value = false;
  deleting.value = true;
  await updateDesigns((designs) => designs.filter((item) => item.id !== designId));
  await app.allSettled();
  await app.navigateTo("/");
}

function pickDataset(next: PlId | undefined) {
  const current = draft.value;
  if (current !== undefined && next !== undefined && !wizardOpen.value) {
    design.edit({ ...current, datasetId: next });
  }
}

function orderPieces(parent: string, pieces: string[]) {
  const current = draft.value;
  if (current !== undefined && !wizardOpen.value) {
    design.edit({ ...current, pieceOrder: { ...current.pieceOrder, [parent]: pieces } });
  }
}

function orderParts(parts: string[][]) {
  const current = draft.value;
  if (current !== undefined && !wizardOpen.value) {
    design.edit({ ...current, partOrder: parts.flat() });
  }
}

useEventListener(window, "keydown", (event: KeyboardEvent) => {
  if (deleteOpen.value) {
    return;
  }
  if (canvas.value?.menuOpen()) {
    if (event.key === "Escape") {
      canvas.value.cancel();
    }
    return;
  }
  const typing =
    event.target instanceof HTMLElement &&
    event.target.closest("input, textarea, [contenteditable]") !== null;
  const command = event.metaKey || event.ctrlKey;
  if (wizardOpen.value) {
    if (!typing && !command && event.key === "0") {
      void fitShown();
    }
    return;
  }
  if (command && event.key.toLowerCase() === "f") {
    event.preventDefault();
    void openSearch();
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
  } else if (event.key === "Escape" && !canvas.value?.cancel()) {
    tool.value = "pointer";
  } else if (event.key === "0") {
    void fitShown();
  }
});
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
          <div>Apply again to publish the change.</div>
        </template>
      </PlTooltip>
      <PlDropdown
        v-if="datasetOptions.length > 1"
        :class="styles.dataset"
        :model-value="datasetId"
        :options="datasetOptions"
        label="Dataset"
        :disabled="wizardOpen"
        @update:model-value="pickDataset"
      />
      <PlBtnGhost icon="delete-bin" :disabled="wizardOpen" @click="deleteOpen = true">
        Delete design
      </PlBtnGhost>
      <PlBtnGhost icon="generate" :disabled="wizardOpen || draft === undefined" @click="openWizard">
        Wizard
      </PlBtnGhost>
      <PlBtnPrimary
        :disabled="
          wizardOpen ||
          derived.error !== undefined ||
          (!pending && design.conflict.value === undefined)
        "
        @click="apply"
      >
        Apply
      </PlBtnPrimary>
    </template>
    <PlLoaderCircular v-if="deleting" />
    <PlAlert v-else-if="draft === undefined" type="error">This design no longer exists.</PlAlert>
    <div
      v-else-if="shown !== undefined"
      ref="mainBox"
      :class="[styles.main, sidebarView === 'collapsed' && styles.sidebarCollapsed]"
      :style="{ '--sidebar-width': `${sidebarWidth}px` }"
    >
      <div ref="canvasArea" :class="styles.canvas">
        <DesignCanvas
          ref="canvas"
          :draft="shown"
          :labels="labels"
          :tool="tool"
          :mode="wizardOpen ? 'view' : 'edit'"
          :marks="marks"
          @change="design.edit"
          @arrange="design.arrange"
          @select="(ids) => (selected = new Set(ids))"
          @measured="onMeasured"
        />
        <div :class="[styles.chrome, wizardOpen && styles.besideWizard]">
          <div :class="styles.stack">
            <div ref="topBar" :class="[styles.panel, styles.topBar]">
              <div
                ref="searchBox"
                :class="styles.search"
                @keydown="onSearchKey"
                @focusout="closeSearchLater"
              >
                <Transition :enter-from-class="styles.folded" :leave-to-class="styles.folded">
                  <div v-if="searchOpen" :class="styles.reveal">
                    <input
                      v-model="query"
                      :class="styles.query"
                      type="text"
                      spellcheck="false"
                      placeholder="Search samples and values"
                      aria-label="Search samples and values"
                    />
                    <PlTooltip
                      v-if="query.trim() !== ''"
                      position="bottom"
                      :hide="found.columns.length === 0"
                    >
                      <button
                        type="button"
                        :class="styles.count"
                        :aria-pressed="matchesSelected"
                        :disabled="matchIds.length === 0"
                        @click="toggleMatches"
                      >
                        {{ matchText }}
                      </button>
                      <template #tooltip>Also in columns: {{ found.columns.join(", ") }}</template>
                    </PlTooltip>
                    <PlBtnGhost
                      v-if="query !== ''"
                      icon="close"
                      size="small"
                      :class="styles.clear"
                      title="Clear"
                      aria-label="Clear search"
                      @click="clearSearch"
                    />
                  </div>
                </Transition>
                <PlBtnGhost
                  icon="search"
                  size="small"
                  :class="styles.searchButton"
                  :inert="searchOpen"
                  :title="`Search (${shortcuts.find})`"
                  aria-label="Search"
                  @click="openSearch"
                />
              </div>
            </div>
            <div ref="toolBox">
              <ToolButtons
                :class="styles.panel"
                :tool="tool"
                :mode="wizardOpen ? 'view' : 'edit'"
                @pick="(next) => (tool = next)"
              />
            </div>
          </div>
          <div :class="styles.bottom">
            <div :class="[styles.panel, styles.controls]" role="toolbar" aria-label="Canvas">
              <PlBtnGhost
                icon="zoom-out"
                size="small"
                title="Zoom out"
                aria-label="Zoom out"
                @click="canvas?.zoomOut()"
              />
              <PlBtnGhost
                icon="zoom-in"
                size="small"
                title="Zoom in"
                aria-label="Zoom in"
                @click="canvas?.zoomIn()"
              />
              <PlBtnGhost
                icon="maximize"
                size="small"
                title="Fit all (0)"
                aria-label="Fit all"
                @click="fitShown"
              />
              <template v-if="!wizardOpen">
                <div :class="styles.divider" role="separator" aria-orientation="vertical" />
                <PlBtnGhost
                  icon="arrow-left-curved"
                  size="small"
                  :disabled="!design.canUndo.value"
                  :title="`Undo (${shortcuts.undo})`"
                  aria-label="Undo"
                  @click="design.undo"
                />
                <PlBtnGhost
                  icon="arrow-left-curved"
                  size="small"
                  :class="styles.mirrored"
                  :disabled="!design.canRedo.value"
                  :title="`Redo (${shortcuts.redo})`"
                  aria-label="Redo"
                  @click="design.redo"
                />
              </template>
            </div>
            <div :class="[styles.hint, !canvas?.swapping() && styles.idle]" aria-live="polite">
              Click a node to swap with. Esc to cancel.
            </div>
          </div>
        </div>
        <Transition :enter-from-class="styles.hidden" :leave-to-class="styles.hidden">
          <div v-if="wizard !== undefined" ref="wizardBox" :class="styles.wizard">
            <WizardPanel
              :samples="wizardSamples"
              :columns="wizardColumns"
              :answers="wizard"
              :invalid="invalid"
              @change="setAnswers"
              @apply="takeWizardDraft"
              @cancel="closeWizard"
            />
          </div>
        </Transition>
      </div>
      <TensorSidebar
        :class="styles.sidebar"
        :derived="derived.design"
        :error="derived.error"
        :sample-labels="app.model.data.sampleLabels"
        :selected="selected"
        :view="sidebarView"
        @toggle="toggleSidebar"
        @resize="resizeSidebar"
        @hover="(ids) => (hovered = ids)"
        @order-pieces="orderPieces"
        @order-parts="orderParts"
      />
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
.divider {
  inline-size: 1px;
  block-size: 20px;
  margin-inline: 4px;
  background: var(--border-color-div-grey);
}

.mirrored :global(.mask-24) {
  transform: scaleX(-1);
}

.dataset {
  inline-size: 220px;
  margin-inline-start: 8px;

  @media (width < 1100px) {
    inline-size: 160px;
  }
}

.warning {
  --icon-color: var(--txt-03);
}

.main {
  --motion: 150ms ease-out;
  /* a starting width for the analyses table; the panel's edge drags it wider */
  --sidebar-width: 460px;
  --strip-width: 36px;

  block-size: 100%;
  display: grid;
  grid-template-columns: 1fr var(--sidebar-width);
  border: 1px solid var(--border-color-div-grey);
  border-radius: 6px;
  overflow: clip;
  transition: grid-template-columns var(--motion);

  @media (prefers-reduced-motion: reduce) {
    --motion: 0s;
  }
}

.sidebarCollapsed {
  grid-template-columns: 1fr var(--strip-width);
}

.canvas {
  --wizard-width: min(400px, 60%);

  position: relative;
  min-inline-size: 0;
  overflow: clip;
}

.chrome {
  position: absolute;
  z-index: 5;
  inset: 0;
  pointer-events: none;

  & > * {
    position: absolute;
    max-inline-size: calc(100% - 16px);
    pointer-events: auto;
  }
}

.besideWizard {
  inset-inline-start: var(--wizard-width);
}

.panel {
  --edge-radius: 7px;
  --control-size: 36px;
  --icon-size: 18px;
  --icon-inset: calc((var(--control-size) - var(--icon-size)) / 2);

  background: var(--bg-elevated-01);
  border: 1px solid var(--border-color-div-grey);
  border-radius: calc(var(--edge-radius) + 1px);
  box-shadow: var(--shadow-m);

  & :global(.pl-btn-ghost.small) {
    --button-height: var(--control-size);
    --main-padding: 0 var(--icon-inset);
  }

  & :global(.pl-btn-ghost.small svg) {
    inline-size: var(--icon-size);
    block-size: var(--icon-size);
  }
}

.stack {
  inset-block-start: 8px;
  inset-inline-start: 8px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  pointer-events: none;

  & > * {
    max-inline-size: 100%;
    pointer-events: auto;
  }
}

.topBar {
  box-sizing: border-box;
  display: flex;
}

.bottom {
  inset-block-end: 8px;
  inset-inline-start: 8px;
  display: flex;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
}

.controls {
  display: flex;
  align-items: center;
  pointer-events: auto;

  & > :global(.pl-btn-ghost) {
    border-radius: 0;

    &:first-child {
      border-start-start-radius: var(--edge-radius);
      border-end-start-radius: var(--edge-radius);
    }

    &:last-child {
      border-start-end-radius: var(--edge-radius);
      border-end-end-radius: var(--edge-radius);
    }
  }
}

.hint {
  padding: 4px 10px;
  border-radius: 4px;
  background: var(--bg-elevated-01);
  border: 1px solid var(--border-color-focus);
  color: var(--txt-01);
  font-size: 12px;
}

.idle {
  visibility: hidden;
}

.search {
  display: grid;
  min-inline-size: 0;
}

:global(.pl-btn-ghost).searchButton {
  grid-area: 1 / 1;
  border-radius: var(--edge-radius);
  transition: background-color var(--motion);
}

.reveal {
  grid-area: 1 / 1;
  display: grid;
  grid-template-columns: var(--control-size) 1fr auto auto;
  align-items: center;
  inline-size: 320px;
  max-inline-size: 100%;
  overflow: clip;
  transition:
    inline-size var(--motion),
    opacity var(--motion);
}

.folded {
  inline-size: var(--control-size);
  opacity: 0;
  transition-timing-function: ease-in;
}

.query {
  grid-column: 2;
  min-inline-size: 0;
  block-size: var(--control-size);
  padding: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--txt-01);
  font: inherit;
  font-size: 13px;
  caret-color: var(--border-color-focus);

  &::placeholder {
    color: var(--txt-03);
  }
}

.count {
  block-size: var(--control-size);
  padding-inline: var(--icon-inset);
  border: none;
  background: transparent;
  color: var(--txt-02);
  font: inherit;
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;

  &:hover:enabled:not([aria-pressed="true"]) {
    background: var(--btn-sec-hover-grey);
  }

  &[aria-pressed="true"] {
    background: var(--color-active-select);
    color: var(--txt-01);
  }

  &:disabled {
    cursor: default;
  }
}

:global(.pl-btn-ghost).clear {
  border-radius: 0 var(--edge-radius) var(--edge-radius) 0;
}

.wizard {
  position: absolute;
  z-index: 6;
  inset-block: 0;
  inset-inline-start: 0;
  inline-size: var(--wizard-width);
  transition: transform var(--motion);
}

.hidden {
  transform: translateX(-100%);
}

.sidebar {
  box-sizing: border-box;
  inline-size: var(--sidebar-width);
  border-inline-start: 1px solid var(--border-color-div-grey);
}

.sidebarCollapsed .sidebar {
  inline-size: var(--strip-width);
}
</style>
