import type { BlobHandleAndSize, ImportFileHandle } from "@platforma-sdk/model";
import { getFileNameFromHandle, getRawPlatformaInstance } from "@platforma-sdk/model";
import { computed, reactive, ref, watch } from "vue";
import { readFileForImport, type ImportResult } from "../dataimport";

export const DEFAULT_TABLE_FILE_EXTENSIONS = ["xlsx", "csv", "tsv", "txt"] as const;
const MAX_FILE_SIZE = 5_000_000;

type UploadedTableSource = {
  getHandle: () => ImportFileHandle | undefined;
  setHandle: (handle: ImportFileHandle | undefined) => void;
  getFile: () => { source: ImportFileHandle; file: BlobHandleAndSize | undefined } | undefined;
  getError: () => string | undefined;
};

export function useUploadedTableImport(source: UploadedTableSource) {
  const fileDialogOpened = ref(false);
  const importState = reactive<{
    importCandidate?: ImportResult;
    errorMessage?: { title: string; message?: string };
  }>({});

  function fail(title: string, message?: string) {
    importState.errorMessage = { title, message };
    source.setHandle(undefined);
  }

  function emptyTable() {
    fail("Table is empty", "The file does not contain any data to import.");
  }

  watch(
    source.getError,
    (error) => {
      if (error !== undefined && source.getHandle() && !importState.importCandidate)
        fail("Error importing table", error);
    },
    { immediate: true },
  );

  const file = computed(() => {
    const output = source.getFile();
    return output?.source === source.getHandle() ? output?.file : undefined;
  });

  // Observe primitive values so unrelated model snapshots do not restart a download.
  watch(
    [source.getHandle, () => file.value?.handle, () => file.value?.size],
    async ([handle, blob, size], _, onCleanup) => {
      if (!handle || !blob || importState.importCandidate) return;
      if (size === 0) return emptyTable();
      if (size !== undefined && size > MAX_FILE_SIZE) return fail("File is too big");

      // A cancelled or replaced request can still finish after the next selection.
      let cancelled = false;
      onCleanup(() => {
        cancelled = true;
      });
      try {
        const bytes = await getRawPlatformaInstance().blobDriver.getContent(blob);
        if (cancelled || source.getHandle() !== handle) return;
        if (bytes.length === 0) return emptyTable();
        if (bytes.length > MAX_FILE_SIZE) return fail("File is too big");
        const candidate = readFileForImport(bytes, getFileNameFromHandle(handle));
        if (!candidate.data.columns.length || !candidate.data.rows.length) return emptyTable();
        importState.importCandidate = candidate;
      } catch (error) {
        if (!cancelled && source.getHandle() === handle)
          fail("Error reading table", error instanceof Error ? error.message : String(error));
      }
    },
    { immediate: true },
  );

  function onImportClose() {
    importState.importCandidate = undefined;
    source.setHandle(undefined);
  }

  return {
    importState,
    importPending: computed(
      () =>
        source.getHandle() !== undefined &&
        !importState.importCandidate &&
        !importState.errorMessage,
    ),
    fileDialogOpened,
    openFileDialog() {
      fileDialogOpened.value = true;
    },
    handleFileSelected(files: ImportFileHandle[]) {
      if (files.length) source.setHandle(files[0]);
    },
    onImportClose,
    clearErrorMessage() {
      importState.errorMessage = undefined;
    },
  };
}
