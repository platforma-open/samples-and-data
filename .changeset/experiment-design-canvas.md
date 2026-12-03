---
"@platforma-open/milaboratories.samples-and-data": minor
"@platforma-open/milaboratories.samples-and-data.model": minor
"@platforma-open/milaboratories.samples-and-data.ui": minor
"@platforma-open/milaboratories.samples-and-data.workflow": minor
---

Experiment designs.

- A design page per design: draw how the samples relate on a canvas, or start from the wizard, which suggests a drawing from the sample metadata.
- The page lists the analyses the drawing gives (trajectories, partitions, panels, recurrence), named by the metadata columns that tell their members apart.
- Apply publishes the design to the result pool, where analysis blocks can pick it.
- Run is blocked while an applied design names a removed sample or no longer applies; added samples and changed labels show as a notice on the design page.
- SDK updated; the h5ad and Seurat sample readers request 1 CPU and 32 GiB.
