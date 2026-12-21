# @platforma-open/milaboratories.samples-and-data

## 2.17.0

### Patch Changes

- ce8f903: The block can now take params onto an existing study: datasets and metadata columns are configured as the params say, while their files, sample groups, barcode rules and values stay with the item of the same id.
- 8e0765a: Update the block SDK (model, UI, test) to 1.97.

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

## 1.26.0

### Minor Changes

- 3bd5ded: Rename a metadata column from its header menu. The new name must be non-empty and must not match another metadata column's name, ignoring case and surrounding spaces. The same check now applies when adding a column, whose suggested name skips names already taken. Before, two columns could share a name and were then exported as one column, losing each other's values. A metadata column is exported under its name, so renaming it changes the column's spec and marks downstream blocks for a re-run. Downstream blocks still find the renamed column, because they reference it by its export name, `metadata.<id>`, which does not change.

## 1.25.0

### Minor Changes

- 2d6050e: Warns, on the metadata page and on every dataset page, when blocks that use data of this block no longer find it — an output it does not export or values it no longer has — and suggests adding the data or reconfiguring those blocks. The warning shows in desktop versions that compute links between blocks.
  Built with SDK 1.88.0 (workflow-tengo 6.20.0, block-tools 2.17.5, tengo-builder 4.1.17).

## 1.24.1

### Patch Changes

- 4eb5952: Importing metadata into a project that has no metadata columns yet no longer asks what to do with each column of the file: every column is added.

## 1.24.0

### Minor Changes

- b9e7578: Add the `TaggedAb1` dataset type for Sanger chromatograms. One `.ab1` file per sample per tag, exported as a `File` column with `pl7.app/fileExtension` `ab1` on axes `[pl7.app/sampleId, pl7.app/sequencing/tag]`. A pattern such as `{{Sample}}_{{:Primer}}.ab1` groups the traces of one sample by the tag that tells them apart, for example the sequencing primer.

## 1.23.0

### Minor Changes

- 34c4c26: Annotate every metadata column with `pl7.app/isDiscreteFilter` and `pl7.app/discreteValues`. Downstream blocks can offer the column as a discrete filter or a grouping property without a read of its data.

## 1.22.0

### Minor Changes

- 6b3367a: Metadata import now decides what to do with every column of the file: add it as a new metadata column, fill an existing column of the project keeping that column's identity, or leave it out. Columns whose name and type match an existing column are pre-set to fill it, so an unchanged import behaves as before. A second mode replaces the project's metadata with the file's columns outright, warning that downstream blocks lose their column selections. Values are no longer written into a column that cannot hold them.

## 1.21.0

### Minor Changes

- fec930a: A dataset with no data now blocks Run: the block reports which datasets are empty instead of silently exporting empty columns. A block with no datasets still runs. This is the state a project template seeds, so a project created from a template cannot be run until files are added.

## 1.20.0

### Minor Changes

- 8c727c9: Export the study setup without its data: template params now always strip datasets and metadata columns down to their configuration, dropping everything keyed by sample or by group (files, sample ids and labels), instead of carrying a fully populated state when every file happened to be a storage reference.

## 1.19.0

### Minor Changes

- 8321901: Migrate to structure v2 and declare a block kind

  The SDK upgrade moves the block onto the current canonical layout (block-tools
  2.14.0, model/ui-vue 1.82.x, workflow-tengo 6.8.2, tengo-builder 4.0.23) and
  switches the software packages from `pl-pkg` to `block-tools software build`.

  The block now declares a kind, whose init-params contract is the study setup a
  project template supplies — the metadata columns the study collects, the name of
  the sample column, and how its datasets are configured — plus whichever of its
  data can be resolved from where the block lands.

  A dataset travels whole when every one of its files is a storage reference
  (`index://` names a storage and a path); a dataset holding any local upload is
  reduced to its configuration with the file slots unset, because an upload handle
  carries a machine-local path signed with the installation's own secret. The
  decision is per dataset rather than per file so that a grouped dataset can never
  arrive with fewer sample groups than file groups, which is the invariant `args`
  enforces. Samples, their labels and their metadata values follow the datasets
  that reference them, so a sample never arrives without the files that created
  it.

  The dataset and metadata types move into the kind package and are re-exported
  from the model, so every existing import keeps resolving. The model also exports
  `templateParamsFor`, the projection itself.

## 1.18.1

### Patch Changes

- 9d96dff: Upgrade SDK

## 1.18.0

### Minor Changes

- eee995c: Adopt the slim from-pack-v2 facade. The published package now carries only the
  block's type surface plus a dependency-free `from-pack-v2` BlockPointer; the
  model/ui/workflow packages are kept as private build-time siblings. Migrated onto
  the published facade SDK toolchain.

## 1.17.5

### Patch Changes

- Updated dependencies [6bf4907]
  - @platforma-open/milaboratories.samples-and-data.ui@2.10.0

## 1.17.4

### Patch Changes

- Updated dependencies [919bf93]
  - @platforma-open/milaboratories.samples-and-data.model@2.8.1
  - @platforma-open/milaboratories.samples-and-data.ui@2.9.3
  - @platforma-open/milaboratories.samples-and-data.workflow@2.7.2

## 1.17.3

### Patch Changes

- Updated dependencies [9fe1afb]
  - @platforma-open/milaboratories.samples-and-data.ui@2.9.2

## 1.17.2

### Patch Changes

- @platforma-open/milaboratories.samples-and-data.workflow@2.7.1

## 1.17.1

### Patch Changes

- Updated dependencies [dbe82e5]
  - @platforma-open/milaboratories.samples-and-data.ui@2.9.1

## 1.17.0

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

### Patch Changes

- Updated dependencies [72cbda6]
- Updated dependencies [5ce12fc]
  - @platforma-open/milaboratories.samples-and-data.workflow@2.7.0
  - @platforma-open/milaboratories.samples-and-data.ui@2.9.0
  - @platforma-open/milaboratories.samples-and-data.model@2.8.0

## 1.16.0

### Minor Changes

- c8d92d5: Migrate to BlockModelV3. Unified `BlockData`; three projection channels — `args` (datasets, metadata, sampleLabels, sampleLabelColumnLabel), `prerunArgs` (datasets, file-handle preprocessing arrays, metadata upload handle), data-only (sampleIds, suggestedImport). Persisted state preserved via `DataModelBuilder.upgradeLegacy`. UI bindings move to `app.model.data`.

### Patch Changes

- Updated dependencies [c8d92d5]
  - @platforma-open/milaboratories.samples-and-data.model@2.7.0
  - @platforma-open/milaboratories.samples-and-data.ui@2.8.0

## 1.15.0

### Minor Changes

- 1f40d80: Samplesheet import in `SyncDatasetDialog` now accepts TSV, CSV, and TXT files in addition to XLSX. The metadata import parser dispatches on file extension, so `.tsv` files are parsed with a tab separator instead of being auto-detected.

### Patch Changes

- Updated dependencies [1f40d80]
  - @platforma-open/milaboratories.samples-and-data.ui@2.7.0

## 1.14.0

### Minor Changes

- d721252: Add remote metadata file import support via PlFileDialog

  Users can now select metadata files from remote storage (S3, cloud storage, etc.) in addition to local files. When a remote file is selected, the backend downloads it via the prerun and makes it available to the UI for parsing. A loading modal shows during download; once ready, the existing ImportMetadataDialog appears for sample matching and import.

### Patch Changes

- Updated dependencies [d721252]
  - @platforma-open/milaboratories.samples-and-data.model@2.6.0
  - @platforma-open/milaboratories.samples-and-data.workflow@2.6.0
  - @platforma-open/milaboratories.samples-and-data.ui@2.6.0

## 1.13.3

### Patch Changes

- 43a5aa6: Fix upload progress reporting and block running state:
  - Split fileImports into main (with progress) and prerun (upload-only) active outputs
  - Add uploadedFiles workflow output to block on upload completion, keeping calculationStatus "Running" until done
- Updated dependencies [43a5aa6]
  - @platforma-open/milaboratories.samples-and-data.model@2.5.3
  - @platforma-open/milaboratories.samples-and-data.ui@2.5.2

## 1.13.2

### Patch Changes

- c130999: Revert v3 model migraion
- Updated dependencies [c130999]
  - @platforma-open/milaboratories.samples-and-data.model@2.5.2
  - @platforma-open/milaboratories.samples-and-data.ui@2.5.2

## 1.13.1

### Patch Changes

- Updated dependencies [1a100d0]
  - @platforma-open/milaboratories.samples-and-data.model@2.5.1
  - @platforma-open/milaboratories.samples-and-data.ui@2.5.1

## 1.13.0

### Minor Changes

- ed17db5: Added subtitle, removed editable title

### Patch Changes

- Updated dependencies [ed17db5]
  - @platforma-open/milaboratories.samples-and-data.workflow@2.5.0
  - @platforma-open/milaboratories.samples-and-data.model@2.5.0
  - @platforma-open/milaboratories.samples-and-data.ui@2.5.0

## 1.12.4

### Patch Changes

- @platforma-open/milaboratories.samples-and-data.workflow@2.4.2

## 1.12.3

### Patch Changes

- dc479f3: technical release
- Updated dependencies [dc479f3]
  - @platforma-open/milaboratories.samples-and-data.model@2.4.1
  - @platforma-open/milaboratories.samples-and-data.ui@2.4.3
  - @platforma-open/milaboratories.samples-and-data.workflow@2.4.1

## 1.12.2

### Patch Changes

- Updated dependencies [7c0b1c2]
  - @platforma-open/milaboratories.samples-and-data.ui@2.4.2

## 1.12.1

### Patch Changes

- Updated dependencies [9facd6f]
  - @platforma-open/milaboratories.samples-and-data.ui@2.4.1

## 1.12.0

### Minor Changes

- 4a2bbae: h5 file format support implemented

### Patch Changes

- Updated dependencies [4a2bbae]
  - @platforma-open/milaboratories.samples-and-data.workflow@2.4.0
  - @platforma-open/milaboratories.samples-and-data.model@2.4.0
  - @platforma-open/milaboratories.samples-and-data.ui@2.4.0

## 1.11.1

### Patch Changes

- Updated dependencies [94af1ab]
  - @platforma-open/milaboratories.samples-and-data.workflow@2.3.1

## 1.11.0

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
  - @platforma-open/milaboratories.samples-and-data.workflow@2.3.0
  - @platforma-open/milaboratories.samples-and-data.model@2.3.0
  - @platforma-open/milaboratories.samples-and-data.ui@2.3.0

## 1.10.19

### Patch Changes

- Updated dependencies [5a2804c]
  - @platforma-open/milaboratories.samples-and-data.ui@2.2.2

## 1.10.18

### Patch Changes

- 6c07919: Filter out NaN values from sample list for h5ad files
- Updated dependencies [6c07919]
  - @platforma-open/milaboratories.samples-and-data.model@2.2.1
  - @platforma-open/milaboratories.samples-and-data.ui@2.2.1
  - @platforma-open/milaboratories.samples-and-data.workflow@2.2.1

## 1.10.17

### Patch Changes

- Updated dependencies [8cb1841]
  - @platforma-open/milaboratories.samples-and-data.workflow@2.2.0
  - @platforma-open/milaboratories.samples-and-data.model@2.2.0
  - @platforma-open/milaboratories.samples-and-data.ui@2.2.0

## 1.10.16

### Patch Changes

- Updated dependencies [e8c0255]
  - @platforma-open/milaboratories.samples-and-data.workflow@2.1.0
  - @platforma-open/milaboratories.samples-and-data.model@2.1.0
  - @platforma-open/milaboratories.samples-and-data.ui@2.1.0

## 1.10.15

### Patch Changes

- Updated dependencies [ad22412]
- Updated dependencies [3518b67]
  - @platforma-open/milaboratories.samples-and-data.model@2.0.0
  - @platforma-open/milaboratories.samples-and-data.ui@2.0.0
  - @platforma-open/milaboratories.samples-and-data.workflow@2.0.0

## 1.10.14

### Patch Changes

- 6d75f36: Full SDK update

## 1.10.13

### Patch Changes

- e8faec7: update dependecies
- Updated dependencies [e8faec7]
  - @platforma-open/milaboratories.samples-and-data.model@1.11.2
  - @platforma-open/milaboratories.samples-and-data.ui@1.18.2
  - @platforma-open/milaboratories.samples-and-data.workflow@1.13.2

## 1.10.12

### Patch Changes

- f6437d5: update test dependencies

## 1.10.11

### Patch Changes

- 5e88be4: update dependencies

## 1.10.10

### Patch Changes

- c8d1852: Update sdk (use api v2)
- Updated dependencies [c8d1852]
  - @platforma-open/milaboratories.samples-and-data.model@1.11.1
  - @platforma-open/milaboratories.samples-and-data.ui@1.18.1
  - @platforma-open/milaboratories.samples-and-data.workflow@1.13.1

## 1.10.9

### Patch Changes

- Updated dependencies [e634778]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.13.0
  - @platforma-open/milaboratories.samples-and-data.model@1.11.0
  - @platforma-open/milaboratories.samples-and-data.ui@1.18.0

## 1.10.8

### Patch Changes

- 3d0d737: Remove tsup build (use vite)
- Updated dependencies [3d0d737]
  - @platforma-open/milaboratories.samples-and-data.model@1.10.1
  - @platforma-open/milaboratories.samples-and-data.ui@1.17.4
  - @platforma-open/milaboratories.samples-and-data.workflow@1.12.4

## 1.10.7

### Patch Changes

- Updated dependencies [1d70af2]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.12.3

## 1.10.6

### Patch Changes

- Updated dependencies [c8a903d]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.12.2

## 1.10.5

### Patch Changes

- Updated dependencies [40ec8d7]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.12.1

## 1.10.4

### Patch Changes

- Updated dependencies [d483670]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.12.0

## 1.10.3

### Patch Changes

- Updated dependencies [540544f]
  - @platforma-open/milaboratories.samples-and-data.ui@1.17.3

## 1.10.2

### Patch Changes

- Updated dependencies [61a4bfe]
  - @platforma-open/milaboratories.samples-and-data.ui@1.17.2

## 1.10.1

### Patch Changes

- Updated dependencies [5463fc6]
  - @platforma-open/milaboratories.samples-and-data.ui@1.17.1

## 1.10.0

### Minor Changes

- 363fcf0: Update dependencies

### Patch Changes

- Updated dependencies [363fcf0]
  - @platforma-open/milaboratories.samples-and-data.model@1.10.0
  - @platforma-open/milaboratories.samples-and-data.ui@1.17.0
  - @platforma-open/milaboratories.samples-and-data.workflow@1.11.0

## 1.9.11

### Patch Changes

- Updated dependencies [7051768]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.10.1

## 1.9.10

### Patch Changes

- Updated dependencies [e39205a]
  - @platforma-open/milaboratories.samples-and-data.ui@1.16.4

## 1.9.9

### Patch Changes

- e93ee43: Updated tags

## 1.9.8

### Patch Changes

- Updated dependencies [468906f]
- Updated dependencies [06a5344]
  - @platforma-open/milaboratories.samples-and-data.model@1.9.1
  - @platforma-open/milaboratories.samples-and-data.ui@1.16.3

## 1.9.7

### Patch Changes

- Updated dependencies [31a78a6]
  - @platforma-open/milaboratories.samples-and-data.ui@1.16.2

## 1.9.6

### Patch Changes

- Updated dependencies [d5a1df7]
  - @platforma-open/milaboratories.samples-and-data.ui@1.16.1

## 1.9.5

### Patch Changes

- 2661a83: chore: fix changelog

## 1.9.4

### Patch Changes

- Updated dependencies [c0b61eb]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.10.0
  - @platforma-open/milaboratories.samples-and-data.model@1.9.0
  - @platforma-open/milaboratories.samples-and-data.ui@1.16.0

## 1.9.3

### Patch Changes

- 1ff5da1: SDK upgrade
- Updated dependencies [1ff5da1]
- Updated dependencies [1ff5da1]
  - @platforma-open/milaboratories.samples-and-data.ui@1.15.0
  - @platforma-open/milaboratories.samples-and-data.model@1.8.3
  - @platforma-open/milaboratories.samples-and-data.workflow@1.9.2

## 1.9.2

### Patch Changes

- 9e94c45: chore: update marketplace score

## 1.9.1

### Patch Changes

- Updated dependencies [d775001]
  - @platforma-open/milaboratories.samples-and-data.ui@1.14.0

## 1.9.0

### Minor Changes

- f398a4c: chore: bump version

## 1.8.8

### Patch Changes

- bd53d5f: chore: bump version

## 1.8.7

### Patch Changes

- e41f100: chore: bump version

## 1.8.6

### Patch Changes

- 0f501b9: Update ui-vue (FileDialog selection supports Ctrl on Windows/Linux)
- Updated dependencies [0f501b9]
  - @platforma-open/milaboratories.samples-and-data.ui@1.13.5

## 1.8.5

### Patch Changes

- 9cb6700: block-tools upgrade, block publication fix, mark-stable cmd

## 1.8.4

### Patch Changes

- aa1dd4e: SDK upgrade: new registry format
- Updated dependencies [aa1dd4e]
  - @platforma-open/milaboratories.samples-and-data.model@1.8.2
  - @platforma-open/milaboratories.samples-and-data.ui@1.13.4
  - @platforma-open/milaboratories.samples-and-data.workflow@1.9.1

## 1.8.3

### Patch Changes

- cdb6867: Update sdk model, ui-vue, test
- Updated dependencies [cdb6867]
- Updated dependencies [21ee8ce]
  - @platforma-open/milaboratories.samples-and-data.model@1.8.1
  - @platforma-open/milaboratories.samples-and-data.ui@1.13.3

## 1.8.2

### Patch Changes

- Updated dependencies [d142efb]
- Updated dependencies [c2545a2]
- Updated dependencies [8a0fc95]
  - @platforma-open/milaboratories.samples-and-data.ui@1.13.2

## 1.8.1

### Patch Changes

- Updated dependencies [ef21209]
  - @platforma-open/milaboratories.samples-and-data.ui@1.13.1

## 1.8.0

### Minor Changes

- ebebf39: Trace annotation in the output; SDK upgrade

### Patch Changes

- Updated dependencies [ebebf39]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.9.0
  - @platforma-open/milaboratories.samples-and-data.model@1.8.0
  - @platforma-open/milaboratories.samples-and-data.ui@1.13.0

## 1.7.1

### Patch Changes

- 20db14c: SDK upgrade, minor improvements.
- 499f85f: updated icon and package
- da1d69e: ui-vue 1.10.18
- Updated dependencies [20db14c]
- Updated dependencies [499f85f]
- Updated dependencies [da1d69e]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.8.1
  - @platforma-open/milaboratories.samples-and-data.model@1.7.1
  - @platforma-open/milaboratories.samples-and-data.ui@1.12.1

## 1.7.0

### Minor Changes

- 82e916f: Fasta datasets support + minor UX fixes

### Patch Changes

- Updated dependencies [82e916f]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.8.0
  - @platforma-open/milaboratories.samples-and-data.model@1.7.0
  - @platforma-open/milaboratories.samples-and-data.ui@1.12.0

## 1.6.7

### Patch Changes

- a6d8a0f: Fix for AGGrid and new import button icons
- Updated dependencies [a6d8a0f]
  - @platforma-open/milaboratories.samples-and-data.ui@1.11.4
  - @platforma-open/milaboratories.samples-and-data.model@1.6.2
  - @platforma-open/milaboratories.samples-and-data.workflow@1.7.8

## 1.6.6

### Patch Changes

- ead3b52: Update ui-vue (fixed File Dialog error)

## 1.6.5

### Patch Changes

- ce8663b: SDK upgrade
- Updated dependencies [ce8663b]
- Updated dependencies [ce8663b]
  - @platforma-open/milaboratories.samples-and-data.model@1.6.1
  - @platforma-open/milaboratories.samples-and-data.workflow@1.7.7
  - @platforma-open/milaboratories.samples-and-data.ui@1.11.3

## 1.6.4

### Patch Changes

- c83579f: Add marketplaceRanking 10000 (high enough)
- d824ac6: Update SDK UI
- Updated dependencies [a23294d]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.7.6

## 1.6.3

### Patch Changes

- Updated dependencies [d9b8f93]
  - @platforma-open/milaboratories.samples-and-data.ui@1.11.2

## 1.6.2

### Patch Changes

- f19fca3: Use the new AgGrid theming API
- Updated dependencies [f19fca3]
  - @platforma-open/milaboratories.samples-and-data.ui@1.11.1

## 1.6.1

### Patch Changes

- f31934a: SDK upgrade
- Updated dependencies [82307ca]
- Updated dependencies [f31934a]
  - @platforma-open/milaboratories.samples-and-data.model@1.6.0
  - @platforma-open/milaboratories.samples-and-data.ui@1.11.0
  - @platforma-open/milaboratories.samples-and-data.workflow@1.7.5

## 1.6.0

### Minor Changes

- e35d541: - improved table styles
  - moved dataset creating to a button on the Metadata page

### Patch Changes

- Updated dependencies [e35d541]
  - @platforma-open/milaboratories.samples-and-data.model@1.5.0
  - @platforma-open/milaboratories.samples-and-data.ui@1.10.0

## 1.5.3

### Patch Changes

- Updated dependencies [7e7128f]
  - @platforma-open/milaboratories.samples-and-data.ui@1.9.1

## 1.5.2

### Patch Changes

- 1233dab: SDK upgrade
- Updated dependencies [1233dab]
- Updated dependencies [1233dab]
  - @platforma-open/milaboratories.samples-and-data.ui@1.9.0
  - @platforma-open/milaboratories.samples-and-data.model@1.4.2

## 1.5.1

### Patch Changes

- Updated dependencies [611c3bf]
  - @platforma-open/milaboratories.samples-and-data.ui@1.8.1

## 1.5.0

### Minor Changes

- a0ebc60: Metadata import from table

### Patch Changes

- a0ebc60: SDK upgrade
- Updated dependencies [a0ebc60]
- Updated dependencies [a0ebc60]
  - @platforma-open/milaboratories.samples-and-data.ui@1.8.0
  - @platforma-open/milaboratories.samples-and-data.model@1.4.1
  - @platforma-open/milaboratories.samples-and-data.workflow@1.7.4

## 1.4.1

### Patch Changes

- 01ffba4: ui-vue@1.7.1 (includes fixes)

## 1.4.0

### Minor Changes

- f5b0ae2: Better file import mechanics.

### Patch Changes

- Updated dependencies [f5b0ae2]
  - @platforma-open/milaboratories.samples-and-data.model@1.4.0
  - @platforma-open/milaboratories.samples-and-data.ui@1.7.0

## 1.3.4

### Patch Changes

- c343c1e: fix for build script

## 1.3.3

### Patch Changes

- 55bcb4d: SDK upgrade & AgGrid license
- Updated dependencies [55bcb4d]
  - @platforma-open/milaboratories.samples-and-data.ui@1.6.1
  - @platforma-open/milaboratories.samples-and-data.model@1.3.1
  - @platforma-open/milaboratories.samples-and-data.workflow@1.7.2

## 1.3.2

### Patch Changes

- 5c5ef29: change the organization logo image

## 1.3.1

### Patch Changes

- f5a8f97: SDK upgrade
- Updated dependencies [f5a8f97]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.7.1

## 1.3.0

### Minor Changes

- baa9d03: migration to public SDK

### Patch Changes

- Updated dependencies [b944bf4]
- Updated dependencies [baa9d03]
  - @platforma-open/milaboratories.samples-and-data.ui@1.6.0
  - @platforma-open/milaboratories.samples-and-data.workflow@1.7.0
  - @platforma-open/milaboratories.samples-and-data.model@1.3.0

## 1.2.0

### Minor Changes

- c77f269: bulk file add and many other improvements

### Patch Changes

- Updated dependencies [c77f269]
- Updated dependencies
  - @platforma-open/milaboratories.samples-and-data.model@1.2.0
  - @platforma-open/milaboratories.samples-and-data.ui@1.5.0
  - @platforma-open/milaboratories.samples-and-data.workflow@1.6.0

## 1.1.7

### Patch Changes

- 0f0fbf2: SDK upgrade
- Updated dependencies [fe31ab8]
  - @platforma-open/milaboratories.samples-and-data.ui@1.4.1

## 1.1.6

### Patch Changes

- Updated dependencies [dcb139e]
- Updated dependencies [50e7241]
- Updated dependencies [50e7241]
  - @platforma-open/milaboratories.samples-and-data.ui@1.4.0
  - @platforma-open/milaboratories.samples-and-data.workflow@1.5.0

## 1.1.5

### Patch Changes

- 16806b1: Fix for export spec & SDK upgrades
- aacaa26: SDK Upgrade
- Updated dependencies [16806b1]
- Updated dependencies [aacaa26]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.4.2
  - @platforma-open/milaboratories.samples-and-data.model@1.1.1
  - @platforma-open/milaboratories.samples-and-data.ui@1.3.2

## 1.1.4

### Patch Changes

- Updated dependencies [98a5578]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.4.1
  - @platforma-open/milaboratories.samples-and-data.ui@1.3.1

## 1.1.3

### Patch Changes

- Updated dependencies [6ca9efb]
- Updated dependencies [bc952ca]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.4.0

## 1.1.2

### Patch Changes

- Updated dependencies [35b5cf6]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.3.0

## 1.1.1

### Patch Changes

- Updated dependencies [a333776]
  - @platforma-open/milaboratories.samples-and-data.workflow@1.2.0

## 1.1.0

### Minor Changes

- 01e65cb: Initial release.

### Patch Changes

- Updated dependencies [01e65cb]
  - @platforma-open/milaboratories.samples-and-data.model@1.1.0
  - @platforma-open/milaboratories.samples-and-data.ui@1.3.0
  - @platforma-open/milaboratories.samples-and-data.workflow@1.1.0
