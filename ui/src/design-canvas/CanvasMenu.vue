<script lang="ts" setup>
import { DropdownListItem } from "@milaboratories/uikit";
import { useEventListener } from "@vueuse/core";
import { onBeforeUnmount, onMounted, shallowRef, useCssModule, useTemplateRef } from "vue";
import type { Point } from "./geometry";
import type { MenuItem, MenuSection } from "./menus";

const props = defineProps<{
  sections: MenuSection[];
  at: Point;
  bounds: DOMRect;
}>();
const emit = defineEmits<{ close: [] }>();
const styles = useCssModule();
const root = useTemplateRef<HTMLElement>("root");
const place = shallowRef({ left: `${props.at.x}px`, top: `${props.at.y}px` });
const focusedBefore = document.activeElement;

onBeforeUnmount(() => {
  const focused = document.activeElement;
  if (
    focusedBefore instanceof HTMLElement &&
    (focused === document.body || root.value?.contains(focused))
  ) {
    focusedBefore.focus({ preventScroll: true });
  }
});

function onFocusOut(event: FocusEvent) {
  if (!(event.relatedTarget instanceof Node) || !root.value?.contains(event.relatedTarget)) {
    emit("close");
  }
}

onMounted(() => {
  const menu = root.value;
  if (menu === null) {
    return;
  }
  menu.showPopover();
  const { width, height } = menu.getBoundingClientRect();
  const { left, top, right, bottom } = props.bounds;
  place.value = {
    left: `${Math.max(left, Math.min(props.at.x, right - width))}px`,
    top: `${Math.max(top, Math.min(props.at.y, bottom - height))}px`,
  };
  menu.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
});

useEventListener(
  document,
  "pointerdown",
  (event) => {
    if (root.value !== null && !event.composedPath().includes(root.value)) {
      emit("close");
    }
  },
  { capture: true },
);

function choose(item: MenuItem) {
  emit("close");
  item.run();
}
</script>

<template>
  <div
    ref="root"
    popover="manual"
    role="menu"
    focusgroup="menu"
    tabindex="-1"
    :class="styles.root"
    :style="place"
    @keydown.esc.stop.prevent="emit('close')"
    @focusout="onFocusOut"
    @contextmenu.prevent
  >
    <template v-for="(section, index) in props.sections" :key="index">
      <div v-if="index > 0" role="separator" :class="styles.separator" />
      <div v-if="section.title !== undefined" :class="styles.title">{{ section.title }}</div>
      <div
        v-for="item in section.items"
        :key="item.text"
        :role="item.checked === undefined ? 'menuitem' : 'menuitemradio'"
        :aria-checked="item.checked"
        tabindex="0"
        :class="styles.item"
        @click="choose(item)"
        @keydown.enter.prevent="choose(item)"
        @keydown.space.prevent="choose(item)"
      >
        <DropdownListItem
          :option="{ label: item.text, value: item.text }"
          :is-selected="item.checked ?? false"
          :is-hovered="false"
          size="small"
        />
      </div>
    </template>
  </div>
</template>

<style module>
.root {
  position: fixed;
  inset: auto;
  margin: 0;
  min-inline-size: 180px;
  padding: 4px 0;
  border: 1px solid var(--border-color-div-grey);
  border-radius: 6px;
  background: var(--bg-elevated-01);
  box-shadow: var(--shadow-m);
  color: var(--txt-01);
  font-family: var(--font-family-base);
}

.item {
  outline: none;

  &:focus-visible :global(.dropdown-list-item) {
    background-color: var(--btn-sec-hover-grey);
  }
}

.title {
  padding: 8px 12px 2px;
  color: var(--txt-03);
  font-size: 12px;
  font-weight: 600;
}

.separator {
  block-size: 1px;
  margin-block: 4px;
  background: var(--border-color-div-grey);
}
</style>
