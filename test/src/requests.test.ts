import { awaitStableState, tplTest } from "@platforma-sdk/test";
import { deepStrictEqual } from "node:assert";
import { resolve } from "node:path";

// Build the workflow first. Rendering a plan requires a backend, but runs no jobs.
tplTest.skipIf(!process.env.PL_ADDRESS)(
  "Seurat and H5AD keep one CPU and double RAM on each retry",
  async ({ helper }) => {
    const result = await helper.renderTemplate(
      false,
      {
        type: "from-file",
        path: resolve(
          import.meta.dirname,
          "../../workflow/dist/tengo/tpl/test.requests.test.plj.gz",
        ),
      },
      ["attempts"],
      () => ({}),
    );
    const attempts = await awaitStableState(
      result.computeOutput("attempts", (a) => a?.getDataAsJson()),
      30000,
    );
    const GiB = 2 ** 30;
    deepStrictEqual(attempts, [
      { cpu: 1, h5adCpu: 1, h5adRam: 32 * GiB, small: 4 * GiB, large: 33 * GiB },
      { cpu: 1, h5adCpu: 1, h5adRam: 64 * GiB, small: 8 * GiB, large: 66 * GiB },
      { cpu: 1, h5adCpu: 1, h5adRam: 128 * GiB, small: 16 * GiB, large: 132 * GiB },
    ]);
  },
);
