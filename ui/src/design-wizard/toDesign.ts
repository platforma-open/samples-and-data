import type {
  DesignEdge,
  DesignMaterial,
} from "@platforma-open/milaboratories.samples-and-data.model";
import type { FromSpec, StudySpec, Table } from "./table";

/** A sample as the wizard reads it: its id, its label, and its metadata by column name. */
export type Sample = { id: string; name: string; meta: Record<string, string | number> };

/** The block's samples as the wizard's input table: one row per sample, blanks left out. */
export function wizardTable(
  name: string,
  columns: string[],
  samples: Sample[],
  orders: Record<string, string[]>,
): Table {
  return {
    slug: "",
    name,
    columns,
    rows: samples.map((sample) => ({
      id: sample.id,
      meta: Object.fromEntries(
        Object.entries(sample.meta)
          .map(([column, value]) => [column, String(value)] as const)
          .filter(([, value]) => value.trim() !== ""),
      ),
    })),
    orders,
  };
}

const edge = (from: FromSpec): DesignEdge =>
  from.part === "whole"
    ? { part: "whole", ...(from.step !== undefined && { step: from.step }) }
    : { part: from.part };

/** The wizard's graph as stored materials: samples keep their ids, other nodes become shadows. */
export function designMaterials(spec: StudySpec): DesignMaterial[] {
  const shadows = new Map(
    Object.entries(spec.materials)
      .filter(([, material]) => material.meta === undefined)
      .map(([id], at) => [id, `shadow-${at + 1}`]),
  );
  const idOf = (id: string) => shadows.get(id) ?? id;
  return Object.entries(spec.materials).map(([id, material]) => {
    const hint = id.startsWith("~") ? id.slice(1, id.lastIndexOf("#")) : "";
    const name = /^[^=|]+=[^=|]+$/.test(hint) ? hint.replace("=", " ") : undefined;
    const from = material.from;
    return {
      id: idOf(id),
      sequenced: material.meta !== undefined,
      ...(name !== undefined && { name }),
      ...(from !== undefined && {
        from: { of: Array.isArray(from.of) ? from.of.map(idOf) : idOf(from.of), ...edge(from) },
      }),
    };
  });
}
