# @platforma-open/milaboratories.samples-and-data.ui

## 2.17.0

### Patch Changes

- 8e0765a: Update the block SDK (model, UI, test) to 1.97.
- Updated dependencies [ce8f903]
- Updated dependencies [8e0765a]
  - @platforma-open/milaboratories.samples-and-data.model@2.17.0

## 2.16.1

### Patch Changes

- @platforma-open/milaboratories.samples-and-data.model@2.16.1

## 2.16.0

### Minor Changes

- 1848f34: Experiment designs.

  - A design page per design: draw how the samples relate on a canvas, or start from the wizard, which suggests a drawing from the sample metadata.
  - The page lists the analyses the drawing gives (trajectories, partitions, panels, recurrence), named by the metadata columns that tell their members apart.
  - Apply publishes the design to the result pool, where analysis blocks can pick it.
  - Run is blocked while an applied design names a removed sample or no longer applies; added samples and changed labels show as a notice on the design page.
  - SDK updated; the h5ad and Seurat sample readers request 1 CPU and 32 GiB.

### Patch Changes

- Updated dependencies [1848f34]
  - @platforma-open/milaboratories.samples-and-data.model@2.16.0

## 2.15.0

### Minor Changes

- a8fa850: New dataset type "Multisample CSV/TSV": long CSV/TSV tables (one file per group, `.gz` supported) where one column names the samples.

  - In the import dialog, pick the sample column; "Import samples" creates one sample per distinct value of that column (read as text; empty and whitespace-only values are skipped; at most 3000 per file). A value found in several files gives one sample per file, labelled "<value> (<file label>)".
  - The dataset exports `pl7.app/sequencing/data/sampleGroups` on `[sampleGroupId, sampleId]` (the sample's value in the file), so an import block can put each sample's rows on the Samples & Data sample axis and its metadata.
  - The import dialog offers only columns every file has, and refuses mixed CSV/TSV files or files whose separator or compression differs from the target dataset's.
  - "Import samples" now counts distinct sample names and shows extraction errors instead of waiting forever (all grouped dataset types).
  - The multiplexing rules column is written in canonical order.
  - SDK updated.

### Patch Changes

- Updated dependencies [a8fa850]
  - @platforma-open/milaboratories.samples-and-data.model@2.15.0

## 2.14.0

### Minor Changes

- fb66386: Export one `pl7.app/label` column for the groups of every grouped dataset (`sampleGroupLabels`) instead of one column per dataset (`dataset.<id>.sampleGroupLabels`). Every grouped dataset shares the `pl7.app/sampleGroupId` axis, and label lookups such as `findLabels` take the first matching column, so blocks downstream of a project with two or more grouped datasets showed "Unlabelled" or raw group IDs for the groups of all but one dataset. The merged column has no `pl7.app/dataset` domain and sits on the plain group axis.

  Fix the import dialog for multisample H5AD and Seurat files:

  - "Parsing files…" now waits for the column list of every selected file. Before, it never cleared for files that had been parsed earlier or whose column list was empty.
  - A file that cannot be read gets an error naming it, and a file with no metadata columns gets a warning. Create stays disabled in both cases.
  - Seurat files added with "+ Add More Files" are now parsed. Before, only the columns of the first files were listed.
  - The list of files to parse is cleared when the dialog closes, instead of growing with every import.
  - Editing the pattern no longer resets the selected type, such as Multisample H5AD, to the type the pattern implies. The type changes only when the pattern implies a different one, for example after changing the file extension or adding a lane placeholder.

  Name the jobs that parse multisample H5AD and Seurat files `parse-h5ad` and `parse-seurat`. The name appears in error messages and, on Kubernetes, in the job name.

  Fix Multisample Seurat RDS import on Docker and Kubernetes backends. The Seurat parsing job failed with "permission denied" because its image ran `main.R` directly, and the file is not executable. The image now runs it with `Rscript`.

### Patch Changes

- @platforma-open/milaboratories.samples-and-data.model@2.14.0

## 2.13.0

### Minor Changes

- 3bd5ded: Rename a metadata column from its header menu. The new name must be non-empty and must not match another metadata column's name, ignoring case and surrounding spaces. The same check now applies when adding a column, whose suggested name skips names already taken. Before, two columns could share a name and were then exported as one column, losing each other's values. A metadata column is exported under its name, so renaming it changes the column's spec and marks downstream blocks for a re-run. Downstream blocks still find the renamed column, because they reference it by its export name, `metadata.<id>`, which does not change.

## 2.12.0

### Minor Changes

- 2d6050e: Warns, on the metadata page and on every dataset page, when blocks that use data of this block no longer find it — an output it does not export or values it no longer has — and suggests adding the data or reconfiguring those blocks. The warning shows in desktop versions that compute links between blocks.
  Built with SDK 1.88.0 (workflow-tengo 6.20.0, block-tools 2.17.5, tengo-builder 4.1.17).

### Patch Changes

- Updated dependencies [2d6050e]
  - @platforma-open/milaboratories.samples-and-data.model@2.12.0

## 2.11.2

### Patch Changes

- 4eb5952: Importing metadata into a project that has no metadata columns yet no longer asks what to do with each column of the file: every column is added.

## 2.11.1

### Patch Changes

- b9e7578: Add the `TaggedAb1` dataset type for Sanger chromatograms. One `.ab1` file per sample per tag, exported as a `File` column with `pl7.app/fileExtension` `ab1` on axes `[pl7.app/sampleId, pl7.app/sequencing/tag]`. A pattern such as `{{Sample}}_{{:Primer}}.ab1` groups the traces of one sample by the tag that tells them apart, for example the sequencing primer.
  - @platforma-open/milaboratories.samples-and-data.model@2.11.1

## 2.11.0

### Minor Changes

- 6b3367a: Metadata import now decides what to do with every column of the file: add it as a new metadata column, fill an existing column of the project keeping that column's identity, or leave it out. Columns whose name and type match an existing column are pre-set to fill it, so an unchanged import behaves as before. A second mode replaces the project's metadata with the file's columns outright, warning that downstream blocks lose their column selections. Values are no longer written into a column that cannot hold them.

## 2.10.3

### Patch Changes

- Updated dependencies [fec930a]
  - @platforma-open/milaboratories.samples-and-data.model@2.11.0

## 2.10.2

### Patch Changes

- Updated dependencies [8c727c9]
  - @platforma-open/milaboratories.samples-and-data.model@2.10.0

## 2.10.1

### Patch Changes

- Updated dependencies [8321901]
  - @platforma-open/milaboratories.samples-and-data.model@2.9.0

## 2.10.0

### Minor Changes

- 6bf4907: Samplesheet import now supports multiple barcode tags. All barcode columns auto-bind and tags can be added, repointed, or removed manually. Previously only a single BarcodeID column could be imported.

## 2.9.3

### Patch Changes

- 919bf93: Migrate the block onto the structurer (`block-tools structure`): adopt the canonical project skeleton (tsconfig, oxlint/oxfmt, turbo, block index, workflow format/vitest), SDK catalog bump (model/ui-vue 1.65→1.79, workflow-tengo 5→6, tengo-builder 3→4, +ts-builder/ts-configs), legacy tooling cleanup (vite/eslint/tsup/vitest), and pin `vue` to `3.5.24`. No user-facing behavior change.
- Updated dependencies [919bf93]
  - @platforma-open/milaboratories.samples-and-data.model@2.8.1

## 2.9.2

### Patch Changes

- 9fe1afb: Fix samplesheet metadata import on `MultiplexedFastq` datasets (MILAB-6274). The import dialog no longer auto-binds every non-File / non-Sample column as a barcode tag — that bug silently dropped metadata columns like `Condition` and `Treatment`. Auto-bind now restricts to columns whose header matches an already-declared tag (case-insensitive substring); unmatched columns flow through the metadata pipeline.

  On a fresh `MultiplexedFastq` dataset with no declared tags, the dialog auto-binds any column whose header contains `barcode` (case-insensitive) as a `BarcodeID` tag. This restores end-to-end compatibility with Miltenyi clonotyping and other demultiplex blocks: operators get one rule per sample without manually authoring tags, the dataset's `multiplexingRules` column emits, and the downstream block runs cleanly.

  Zero-binding imports (metadata-only samplesheets on fresh datasets) are now allowed.

## 2.9.1

### Patch Changes

- dbe82e5: Metadata page Data column now deduplicates dataset labels per sample. With multiplexed datasets that place the same sample in multiple groups, the same dataset chip was rendered once per group; now shown once.

## 2.9.0

### Minor Changes

- 72cbda6: Multiplexed FASTQ: fix sample-group labels and merge same-named samples across file groups.

  - **Sample-group label column now resolves.** The per-dataset `pl7.app/label` column on the `pl7.app/sampleGroupId` axis was being emitted with an empty data map (workflow was reading `dataset.groupLabels` instead of `dataset.content.groupLabels`), which made the SDK render every group id as "Unlabelled" in downstream blocks. Points the column at the right field; downstream consumers (e.g. the Demultiplex FASTQ block) now show real file-group labels.
  - **Samplesheet import deduplicates by sample label.** Importing a samplesheet now reuses an existing sampleId when a sample with that label already exists in the block; only new labels mint a fresh PlId. As a result, the same sample appearing in multiple file groups (shared across pools) is represented by a single block-level sampleId that links to both groups, instead of two parallel sampleIds with identical labels.
  - **Linker axis-keys annotation deduped.** The `pl7.app/axisKeys/1` hint on the sample-groups linker column now lists each sampleId once even when it participates in several groups.

- 5ce12fc: Add per-sample Multiplexing Rules to MultiplexedFastq datasets.

  - **New schema fields** on `DSContentMultiplexedFastq`: `barcodeTags: string[]` (user-declared tag names) and `barcodeRules: BarcodeRule[]` (flat per-sample rules carrying one or more `(tagName -> barcode)` records). Same `(sampleGroupId, sampleId)` pair may appear in multiple rules — those entries represent per-sample alternatives.
  - **New workflow column** `pl7.app/sequencing/multiplexingRules`, axes `[sampleGroupId, sampleId]`, value = JSON-encoded `Array<Record<TagName, Barcode>>`. Annotations: `pl7.app/sequencing/barcodeTags` (JSON array of declared tags) and `pl7.app/sequencing/barcodeNucleotidesOnly` (auto-detected from cell values). Replaces the legacy `pl7.app/sequencing/data/sampleGroups` linker — group membership is now derivable from the cell key set, group display name lives in the existing `pl7.app/label` column on `[sampleGroupId]`. Downstream consumers (Demultiplex FASTQ, Miltenyi clonotyping) must adopt the new column.
  - **DataModelBuilder migration** to `V20260428`: walks every MultiplexedFastq dataset and fills `barcodeTags` / `barcodeRules` defaults. When a project carries a metadata column labelled "Barcode ID", the migration lifts it into a single-tag rule set (`barcodeTags = ["BarcodeID"]`) seeded from `sampleGroups × metadata.data[sampleId]`. The metadata column is left in place.
  - **UI** — new Multiplexing Rules section on the MultiplexedFastq dataset page: tag declaration row (validates `[A-Za-z0-9]+`, auto-reconciles rule keys on add / rename / remove) and a flat rules table (sample-group dropdown, sample dropdown via `getOrCreateSample`, one column per declared tag, remove-row button, "+ Add rule"). Empty barcode cells show a placeholder hint and red-highlight as a hard error; non-nucleotide values show a soft warning.
  - **Samplesheet import** — `ImportSamplesheetDialog` now renders one column-picker dropdown per declared barcode tag instead of the single "Barcode ID" picker. Each imported row becomes one `BarcodeRule` (with `barcodes[tag] = row[selectedColumn]` per tag). When the dataset has no tags declared yet, the dialog blocks import with a "Declare tags first" prompt.

## 2.8.0

### Minor Changes

- c8d92d5: Migrate to BlockModelV3. Unified `BlockData`; three projection channels — `args` (datasets, metadata, sampleLabels, sampleLabelColumnLabel), `prerunArgs` (datasets, file-handle preprocessing arrays, metadata upload handle), data-only (sampleIds, suggestedImport). Persisted state preserved via `DataModelBuilder.upgradeLegacy`. UI bindings move to `app.model.data`.

## 2.7.0

### Minor Changes

- 1f40d80: Samplesheet import in `SyncDatasetDialog` now accepts TSV, CSV, and TXT files in addition to XLSX. The metadata import parser dispatches on file extension, so `.tsv` files are parsed with a tab separator instead of being auto-detected.

## 2.6.0

### Minor Changes

- d721252: Add remote metadata file import support via PlFileDialog

  Users can now select metadata files from remote storage (S3, cloud storage, etc.) in addition to local files. When a remote file is selected, the backend downloads it via the prerun and makes it available to the UI for parsing. A loading modal shows during download; once ready, the existing ImportMetadataDialog appears for sample matching and import.

## 2.5.2

### Patch Changes

- c130999: Revert v3 model migraion

## 2.5.1

### Patch Changes

- 1a100d0: BlockModelV3 migration

## 2.5.0

### Minor Changes

- ed17db5: Added subtitle, removed editable title

## 2.4.3

### Patch Changes

- dc479f3: technical release

## 2.4.2

### Patch Changes

- 7c0b1c2: Fix import of single read fastq datasets without index pattern

## 2.4.1

### Patch Changes

- 9facd6f: Update UI for samplesheet upload for multiplexed fastq datasets

## 2.4.0

### Minor Changes

- 4a2bbae: h5 file format support implemented

## 2.3.0

### Minor Changes

- ae6ef20: Seurat RDS format support

  Added support for importing Seurat objects stored in RDS format, including both single sample and multisample datasets. Users can now import Seurat datasets with one or multiple samples, with automatic sample extraction from metadata columns for multisample files, similar to the existing H5AD support. The block automatically extracts sample identifiers from specified metadata columns and creates grouped datasets for downstream analysis.

  Key features:

  - Import single sample Seurat RDS files (one file per sample)
  - Import multisample Seurat RDS files with multiple samples in one object
  - Automatic sample extraction from metadata columns for multisample files
  - Support for custom sample column names

## 2.2.2

### Patch Changes

- 5a2804c: Add helper to collect read indices from manual patterns and automatically sync `readIndices` when the compiled pattern changes in the import dialog.

## 2.2.1

### Patch Changes

- 6c07919: Filter out NaN values from sample list for h5ad files

## 2.2.0

### Minor Changes

- 8cb1841: Multiplexed FASTQ format support

  Added support for multiplexed FASTQ datasets where multiple samples are sequenced together in a single file set. This format is commonly used in barcoded sequencing experiments.

  Key features:

  - Group-based organization with read indices (R1, R2, etc.) per file group
  - Samplesheet import with file ID, sample ID, and barcode ID columns

## 2.1.0

### Minor Changes

- e8c0255: H5AD input file format support

  - Added new dataset types: H5AD and MultiSampleH5AD to handle single-cell data in AnnData H5AD format
  - H5AD dataset type supports per-sample H5AD files (one sample per file)
  - MultiSampleH5AD dataset type supports multi-sample H5AD files with automatic sample extraction
  - New Python-based parser software for H5AD file processing:
    - Automatic sample detection from anndata.obs columns with configurable sample column name (defaults to "sample", "samples", or "replicate")
  - UI enhancements for H5AD dataset import with sample column name selection
  - Workflow templates for parsing and processing H5AD files with sample grouping support

## 2.0.0

### Major Changes

- 3518b67: Implementation of grouped data

### Minor Changes

- ad22412: Added CellRanger MTX format support

  - Added new CellRangerMTX dataset type to handle three-file CellRanger output (matrix.mtx, features.tsv, barcodes.tsv)
  - Removed old unusable MTX format
  - Added {{CellRangerFileRole}} pattern matcher for file name parsing
  - Automatic normalization of genes.tsv to features.tsv for backward compatibility
  - Support for both compressed (.gz) and uncompressed files
  - Workflow creates PColumn with pl7.app/sc/cellRangerFileRole axis and pl7.app/compression domain

## 1.18.2

### Patch Changes

- e8faec7: update dependecies

## 1.18.1

### Patch Changes

- c8d1852: Update sdk (use api v2)

## 1.18.0

### Minor Changes

- e634778: Support CSV/TSV import

## 1.17.4

### Patch Changes

- 3d0d737: Remove tsup build (use vite)

## 1.17.3

### Patch Changes

- 540544f: Fix breadcrumbs in plFileDialog

## 1.17.2

### Patch Changes

- 61a4bfe: [MILAB-1966] Update ui-sdk (better performance)

## 1.17.1

### Patch Changes

- 5463fc6: Attempt to fix table blinking on big data (result is unknown)

## 1.17.0

### Minor Changes

- 363fcf0: Update dependencies

## 1.16.4

### Patch Changes

- e39205a: [samples-and-data] Automatically resize metadata columns to fit width

## 1.16.3

### Patch Changes

- 468906f: Start decomposing "ImportDatasetDialog"
- 06a5344: [design/review] S&D: Add New Dataset Section

## 1.16.2

### Patch Changes

- 31a78a6: Added column type marker in header

## 1.16.1

### Patch Changes

- d5a1df7: package version update

## 1.16.0

### Minor Changes

- c0b61eb: Initial implementation for tagged datasets

## 1.15.0

### Minor Changes

- 1ff5da1: Multiple small fixes and improvements

### Patch Changes

- 1ff5da1: SDK upgrade

## 1.14.0

### Minor Changes

- d775001: Update AgGrid and add row number column

## 1.13.5

### Patch Changes

- 0f501b9: Update ui-vue (FileDialog selection supports Ctrl on Windows/Linux)

## 1.13.4

### Patch Changes

- aa1dd4e: SDK upgrade: new registry format

## 1.13.3

### Patch Changes

- cdb6867: Update sdk model, ui-vue, test
- 21ee8ce: \*.fq file support fix

## 1.13.2

### Patch Changes

- d142efb: \*.fq extension support for FASTA files
- c2545a2: Block-wide upload progress
- 8a0fc95: Editable title

## 1.13.1

### Patch Changes

- ef21209: Prevent import dialog close if clicked outside.

## 1.13.0

### Minor Changes

- ebebf39: Trace annotation in the output; SDK upgrade

## 1.12.1

### Patch Changes

- 20db14c: SDK upgrade, minor improvements.
- 499f85f: updated icon and package
- da1d69e: ui-vue 1.10.18

## 1.12.0

### Minor Changes

- 82e916f: Fasta datasets support + minor UX fixes

## 1.11.4

### Patch Changes

- a6d8a0f: Fix for AGGrid and new import button icons

## 1.11.3

### Patch Changes

- ce8663b: Fixes import dataset dialog reopen after cancel

## 1.11.2

### Patch Changes

- d9b8f93: Multilate Dataset UI migration to new AgGrid theming API

## 1.11.1

### Patch Changes

- f19fca3: Use the new AgGrid theming API

## 1.11.0

### Minor Changes

- 82307ca: Multilane fastq dataset support

### Patch Changes

- f31934a: SDK upgrade

## 1.10.0

### Minor Changes

- e35d541: - improved table styles
  - moved dataset creating to a button on the Metadata page

## 1.9.1

### Patch Changes

- 7e7128f: update ui: remove last error handling from FileCells

## 1.9.0

### Minor Changes

- 1233dab: All dependencies moved to devDependencies

## 1.8.1

### Patch Changes

- 611c3bf: SDK Upgrade: fixes AGGrid watermark

## 1.8.0

### Minor Changes

- a0ebc60: Metadata import from table

### Patch Changes

- a0ebc60: SDK upgrade
- Updated dependencies [a0ebc60]
  - @platforma-open/milaboratories.samples-and-data.model@1.4.1

## 1.7.0

### Minor Changes

- f5b0ae2: Better file import mechanics.

### Patch Changes

- Updated dependencies [f5b0ae2]
  - @platforma-open/milaboratories.samples-and-data.model@1.4.0

## 1.6.2

### Patch Changes

- 5d8ff43: Buttons moved to context menu in Metadata window; SDK upgrade
- Updated dependencies [5d8ff43]
  - @platforma-open/milaboratories.samples-and-data.model@1.3.2

## 1.6.1

### Patch Changes

- 55bcb4d: SDK upgrade & AgGrid license
- Updated dependencies [55bcb4d]
  - @platforma-open/milaboratories.samples-and-data.model@1.3.1

## 1.6.0

### Minor Changes

- baa9d03: migration to public SDK

### Patch Changes

- b944bf4: integrate new file input component (with progress), fix multiple selection in file dialog
- Updated dependencies [baa9d03]
  - @platforma-open/milaboratories.samples-and-data.model@1.3.0

## 1.5.0

### Minor Changes

- c77f269: bulk file add and many other improvements

### Patch Changes

- Updated dependencies [c77f269]
  - @platforma-open/milaboratories.samples-and-data.model@1.2.0

## 1.4.1

### Patch Changes

- fe31ab8: fixes lens, so that onDisconnect() is called when target part of model desappears

## 1.4.0

### Minor Changes

- dcb139e: migration to newer SDK

### Patch Changes

- 50e7241: SDK upgrade

## 1.3.2

### Patch Changes

- aacaa26: SDK Upgrade
- Updated dependencies [aacaa26]
  - @platforma-open/milaboratories.samples-and-data.model@1.1.1

## 1.3.1

### Patch Changes

- 98a5578: Added space in UI.

## 1.3.0

### Minor Changes

- 01e65cb: Initial release.

### Patch Changes

- Updated dependencies [01e65cb]
  - @platforma-open/milaboratories.samples-and-data.model@1.1.0
