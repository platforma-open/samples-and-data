---
"@platforma-open/milaboratories.samples-and-data": patch
"@platforma-open/milaboratories.samples-and-data.workflow": patch
"@platforma-open/milaboratories.samples-and-data.model": patch
"@platforma-open/milaboratories.samples-and-data.ui": patch
"@platforma-open/milaboratories.samples-and-data.kind": patch
---

- Seurat import memory now follows the size of the RDS file: small files no longer wait for a 32 GiB slot, and large files get more than 32 GiB
- A step that runs out of memory now retries up to twice, each time with double the memory
- Small bug fixes and improvements
