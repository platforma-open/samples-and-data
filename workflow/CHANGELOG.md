# @platforma-open/milaboratories.samples-and-data.workflow

## 2.17.0

## 2.16.1

### Patch Changes

- a3719f9: Update workflow SDK

## 2.16.0

### Minor Changes

- 1848f34: Experiment designs.

  - A design page per design: draw how the samples relate on a canvas, or start from the wizard, which suggests a drawing from the sample metadata.
  - The page lists the analyses the drawing gives (trajectories, partitions, panels, recurrence), named by the metadata columns that tell their members apart.
  - Apply publishes the design to the result pool, where analysis blocks can pick it.
  - Run is blocked while an applied design names a removed sample or no longer applies; added samples and changed labels show as a notice on the design page.
  - SDK updated; the h5ad and Seurat sample readers request 1 CPU and 32 GiB.

## 2.15.0

### Minor Changes

- a8fa850: New dataset type "Multisample CSV/TSV": long CSV/TSV tables (one file per group, `.gz` supported) where one column names the samples.

  - In the import dialog, pick the sample column; "Import samples" creates one sample per distinct value of that column (read as text; empty and whitespace-only values are skipped; at most 3000 per file). A value found in several files gives one sample per file, labelled "<value> (<file label>)".
  - The dataset exports `pl7.app/sequencing/data/sampleGroups` on `[sampleGroupId, sampleId]` (the sample's value in the file), so an import block can put each sample's rows on the Samples & Data sample axis and its metadata.
  - The import dialog offers only columns every file has, and refuses mixed CSV/TSV files or files whose separator or compression differs from the target dataset's.
  - "Import samples" now counts distinct sample names and shows extraction errors instead of waiting forever (all grouped dataset types).
  - The multiplexing rules column is written in canonical order.
  - SDK updated.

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

- Updated dependencies [fb66386]
  - @platforma-open/milaboratories.samples-and-data.parse-seurat@1.1.6

## 2.7.7

### Patch Changes

- 2d6050e: Warns, on the metadata page and on every dataset page, when blocks that use data of this block no longer find it — an output it does not export or values it no longer has — and suggests adding the data or reconfiguring those blocks. The warning shows in desktop versions that compute links between blocks.
  Built with SDK 1.88.0 (workflow-tengo 6.20.0, block-tools 2.17.5, tengo-builder 4.1.17).

## 2.7.6

### Patch Changes

- b9e7578: Add the `TaggedAb1` dataset type for Sanger chromatograms. One `.ab1` file per sample per tag, exported as a `File` column with `pl7.app/fileExtension` `ab1` on axes `[pl7.app/sampleId, pl7.app/sequencing/tag]`. A pattern such as `{{Sample}}_{{:Primer}}.ab1` groups the traces of one sample by the tag that tells them apart, for example the sequencing primer.

## 2.7.5

### Patch Changes

- 34c4c26: Annotate every metadata column with `pl7.app/isDiscreteFilter` and `pl7.app/discreteValues`. Downstream blocks can offer the column as a discrete filter or a grouping property without a read of its data.

## 2.7.4

### Patch Changes

- Updated dependencies [8321901]
  - @platforma-open/milaboratories.samples-and-data.parse-h5ad@1.1.6
  - @platforma-open/milaboratories.samples-and-data.parse-seurat@1.1.5

## 2.7.3

### Patch Changes

- Updated dependencies [9d96dff]
  - @platforma-open/milaboratories.samples-and-data.parse-seurat@1.1.4
  - @platforma-open/milaboratories.samples-and-data.parse-h5ad@1.1.5

## 2.7.2

### Patch Changes

- 919bf93: Migrate the block onto the structurer (`block-tools structure`): adopt the canonical project skeleton (tsconfig, oxlint/oxfmt, turbo, block index, workflow format/vitest), SDK catalog bump (model/ui-vue 1.65→1.79, workflow-tengo 5→6, tengo-builder 3→4, +ts-builder/ts-configs), legacy tooling cleanup (vite/eslint/tsup/vitest), and pin `vue` to `3.5.24`. No user-facing behavior change.
- Updated dependencies [919bf93]
  - @platforma-open/milaboratories.samples-and-data.parse-h5ad@1.1.4
  - @platforma-open/milaboratories.samples-and-data.parse-seurat@1.1.3

## 2.7.1

### Patch Changes

- Updated dependencies [36f4458]
  - @platforma-open/milaboratories.samples-and-data.parse-seurat@1.1.2

## 2.7.0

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

## 2.6.0

### Minor Changes

- d721252: Add remote metadata file import support via PlFileDialog

  Users can now select metadata files from remote storage (S3, cloud storage, etc.) in addition to local files. When a remote file is selected, the backend downloads it via the prerun and makes it available to the UI for parsing. A loading modal shows during download; once ready, the existing ImportMetadataDialog appears for sample matching and import.

## 2.5.0

### Minor Changes

- ed17db5: Added subtitle, removed editable title

## 2.4.2

### Patch Changes

- Updated dependencies [47cb5bb]
  - @platforma-open/milaboratories.samples-and-data.parse-h5ad@1.1.3

## 2.4.1

### Patch Changes

- dc479f3: technical release
- Updated dependencies [dc479f3]
  - @platforma-open/milaboratories.samples-and-data.parse-h5ad@1.1.2
  - @platforma-open/milaboratories.samples-and-data.parse-seurat@1.1.1

## 2.4.0

### Minor Changes

- 4a2bbae: h5 file format support implemented

## 2.3.1

### Patch Changes

- 94af1ab: Add 'sampleColumnName' annotation to sample group axes annotation

## 2.3.0

### Minor Changes

- ae6ef20: Seurat RDS format support

  Added support for importing Seurat objects stored in RDS format, including both single sample and multisample datasets. Users can now import Seurat datasets with one or multiple samples, with automatic sample extraction from metadata columns for multisample files, similar to the existing H5AD support. The block automatically extracts sample identifiers from specified metadata columns and creates grouped datasets for downstream analysis.

  Key features:

  - Import single sample Seurat RDS files (one file per sample)
  - Import multisample Seurat RDS files with multiple samples in one object
  - Automatic sample extraction from metadata columns for multisample files
  - Support for custom sample column names

### Patch Changes

- Updated dependencies [ae6ef20]
  - @platforma-open/milaboratories.samples-and-data.parse-seurat@1.1.0

## 2.2.1

### Patch Changes

- 6c07919: Filter out NaN values from sample list for h5ad files
- Updated dependencies [6c07919]
  - @platforma-open/milaboratories.samples-and-data.parse-h5ad@1.1.1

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

### Patch Changes

- Updated dependencies [e8c0255]
  - @platforma-open/milaboratories.samples-and-data.parse-h5ad@1.1.0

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

## 1.13.2

### Patch Changes

- e8faec7: update dependecies

## 1.13.1

### Patch Changes

- c8d1852: Update sdk (use api v2)

## 1.13.0

### Minor Changes

- e634778: Support CSV/TSV import

## 1.12.4

### Patch Changes

- 3d0d737: Remove tsup build (use vite)

## 1.12.3

### Patch Changes

- 1d70af2: Update SDK dependency to get fresh bugfixes

## 1.12.2

### Patch Changes

- c8a903d: chore: update deps

## 1.12.1

### Patch Changes

- 40ec8d7: bump dependencies: compact template compilation

## 1.12.0

### Minor Changes

- d483670: Save dataset samplesIds in axisKeys annotation

## 1.11.0

### Minor Changes

- 363fcf0: Update dependencies

## 1.10.1

### Patch Changes

- 7051768: don't export samples for UI, it greatly saves network and storage

## 1.10.0

### Minor Changes

- c0b61eb: Initial implementation for tagged datasets

## 1.9.2

### Patch Changes

- 1ff5da1: SDK upgrade

## 1.9.1

### Patch Changes

- aa1dd4e: SDK upgrade: new registry format

## 1.9.0

### Minor Changes

- ebebf39: Trace annotation in the output; SDK upgrade

## 1.8.1

### Patch Changes

- 20db14c: SDK upgrade, minor improvements.

## 1.8.0

### Minor Changes

- 82e916f: Fasta datasets support + minor UX fixes

## 1.7.8

### Patch Changes

- a6d8a0f: Fix for AGGrid and new import button icons

## 1.7.7

### Patch Changes

- ce8663b: SDK upgrade

## 1.7.6

### Patch Changes

- a23294d: Minor fix for pl7.app/readIndices annotation in exported columns

## 1.7.5

### Patch Changes

- f31934a: SDK upgrade

## 1.7.4

### Patch Changes

- a0ebc60: SDK upgrade

## 1.7.3

### Patch Changes

- 5d8ff43: Buttons moved to context menu in Metadata window; SDK upgrade

## 1.7.2

### Patch Changes

- 55bcb4d: SDK upgrade & AgGrid license

## 1.7.1

### Patch Changes

- f5a8f97: SDK upgrade

## 1.7.0

### Minor Changes

- baa9d03: migration to public SDK

## 1.6.0

### Minor Changes

- c77f269: bulk file add and many other improvements
- Json export fix

## 1.5.0

### Minor Changes

- dcb139e: migration to newer SDK
- 50e7241: Fix for PColumn key formatting

## 1.4.2

### Patch Changes

- 16806b1: Fix for export spec & SDK upgrades
- aacaa26: SDK Upgrade

## 1.4.1

### Patch Changes

- 98a5578: Added space in UI.

## 1.4.0

### Minor Changes

- 6ca9efb: multilate fastq support
- bc952ca: propper resource data for PColumnData/ResourceMap resources

## 1.3.0

### Minor Changes

- 35b5cf6: sdk upgrade

## 1.2.0

### Minor Changes

- a333776: kind: "PColumn" added to all PColumn export specs

## 1.1.0

### Minor Changes

- 01e65cb: Initial release.
