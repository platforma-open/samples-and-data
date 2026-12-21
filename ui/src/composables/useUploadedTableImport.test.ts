import type { BlobHandleAndSize, ImportFileHandle } from "@platforma-sdk/model";
import { beforeEach, expect, it, vi } from "vitest";
import { nextTick, ref, shallowRef } from "vue";
import { useUploadedTableImport } from "./useUploadedTableImport";

const getContent = vi.hoisted(() => vi.fn<() => Promise<Uint8Array>>());
vi.mock("@platforma-sdk/model", () => ({
  getRawPlatformaInstance: () => ({ blobDriver: { getContent } }),
  getFileNameFromHandle: (handle: string) => handle,
}));
const a = "a.csv" as ImportFileHandle;
const b = "b.csv" as ImportFileHandle;
const csv = new TextEncoder().encode("sample,group\nB,one\n");

function setup() {
  const handle = ref<ImportFileHandle>();
  const error = ref<string>();
  const file = shallowRef<{ source: ImportFileHandle; file: BlobHandleAndSize }>();
  const dialog = useUploadedTableImport({
    getHandle: () => handle.value,
    setHandle: (value) => {
      handle.value = value;
    },
    getFile: () => file.value,
    getError: () => error.value,
  });
  dialog.handleFileSelected([a]);
  async function deliver(source: ImportFileHandle, size = csv.length) {
    file.value = {
      source,
      file: { handle: ("blob-" + source) as BlobHandleAndSize["handle"], size },
    };
    await nextTick();
    await nextTick();
  }
  return { ...dialog, handle, error, deliver };
}

beforeEach(() => {
  getContent.mockReset().mockResolvedValue(csv);
});

it("rejects a zero-byte export before downloading", async () => {
  const d = setup();
  await d.deliver(a, 0);
  expect(getContent).not.toHaveBeenCalled();
  expect(d.importState.errorMessage?.title).toBe("Table is empty");
  expect(d.handle.value).toBeUndefined();
  expect(d.importPending.value).toBe(false);
});

it("checks the size before download and again on the received bytes", async () => {
  const d = setup();
  await d.deliver(a, 5_000_001);
  expect(d.importState.errorMessage?.title).toBe("File is too big");
  expect(getContent).not.toHaveBeenCalled();
  d.clearErrorMessage();
  d.handleFileSelected([b]);
  getContent.mockResolvedValueOnce(new Uint8Array(5_000_001));
  await d.deliver(b);
  expect(getContent).toHaveBeenCalledOnce();
  expect(d.importState.errorMessage?.title).toBe("File is too big");
  expect(d.handle.value).toBeUndefined();
});

it("reports a prerun error without waiting for an export", async () => {
  const d = setup();
  d.error.value = "Storage unavailable";
  await nextTick();
  expect(d.importState.errorMessage?.message).toBe("Storage unavailable");
  expect(d.handle.value).toBeUndefined();
  expect(d.importPending.value).toBe(false);
});

it("allows retrying the same file after a download fails", async () => {
  const d = setup();
  getContent.mockRejectedValueOnce(new Error("Download failed"));
  await d.deliver(a);
  expect(d.importState.errorMessage?.message).toBe("Download failed");
  expect(d.handle.value).toBeUndefined();
  d.clearErrorMessage();
  d.handleFileSelected([a]);
  await nextTick();
  await nextTick();
  expect(d.importState.importCandidate?.data.rows).toEqual([["B", "one"]]);
});

it("ignores an old export delivered after a new selection", async () => {
  const d = setup();
  d.onImportClose();
  d.handleFileSelected([b]);
  await d.deliver(a);
  expect(getContent).not.toHaveBeenCalled();
  expect(d.importPending.value).toBe(true);
  await d.deliver(b);
  expect(d.importState.importCandidate?.data.rows).toEqual([["B", "one"]]);
});

it.each(["resolve", "reject"] as const)("ignores a cancelled download on %s", async (outcome) => {
  const d = setup();
  const old = Promise.withResolvers<Uint8Array>();
  getContent.mockReturnValueOnce(old.promise);
  await d.deliver(a);
  expect(getContent).toHaveBeenCalledOnce();
  d.onImportClose();
  d.handleFileSelected([b]);
  await nextTick();
  if (outcome === "resolve") old.resolve(csv);
  else old.reject(new Error("Cancelled"));
  await nextTick();
  expect(d.importState.importCandidate).toBeUndefined();
  expect(d.importState.errorMessage).toBeUndefined();
  expect(d.handle.value).toBe(b);
  await d.deliver(b);
  expect(d.importState.importCandidate?.data.rows).toEqual([["B", "one"]]);
});
