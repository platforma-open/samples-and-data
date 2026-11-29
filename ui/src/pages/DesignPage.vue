<script lang="ts" setup>
import { designLabel } from "@platforma-open/milaboratories.samples-and-data.model";
import { PlBlockPage } from "@platforma-sdk/ui-vue";
import { computed } from "vue";
import { useApp } from "../app";

const app = useApp();
const designs = computed(() => app.model.data.designs ?? []);
const index = computed(() => designs.value.findIndex((design) => design.id === app.queryParams.id));
const title = computed(() => {
  const design = designs.value[index.value];
  return design === undefined ? "" : designLabel(design, index.value);
});
</script>

<template>
  <PlBlockPage>
    <template #title>{{ title }}</template>
  </PlBlockPage>
</template>
