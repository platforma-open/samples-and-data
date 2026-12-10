---
"@platforma-open/milaboratories.samples-and-data": patch
"@platforma-open/milaboratories.samples-and-data.workflow": patch
"@platforma-open/milaboratories.samples-and-data.model": patch
"@platforma-open/milaboratories.samples-and-data.ui": patch
"@platforma-open/milaboratories.samples-and-data.kind": patch
---

- Seurat import memory now follows the size of the RDS file: small files no longer wait for a 32 GiB slot, and large files get more than 32 GiB
- Small bug fixes and improvements
