import { asArray, asRecord, asString } from "@/lib/json";

export type ItemClassifications = {
  nivel5Id: string | null;
  unspscId: string | null;
  description: string | null;
};

/** DNCP Nivel 5 id is UNSPSC 8 digits + "-" + 3-digit suffix. */
export function unspscFromNivel5(nivel5Id: string | null | undefined): string | null {
  if (!nivel5Id) return null;
  const match = nivel5Id.trim().match(/^(\d{8})-(\d{3})$/);
  return match?.[1] ?? null;
}

export function isNivel5Id(value: string | null | undefined): value is string {
  return typeof value === "string" && /^\d{8}-\d{3}$/.test(value.trim());
}

export function extractClassifications(item: Record<string, unknown>): ItemClassifications {
  const primary = asRecord(item.classification);
  const extras = asArray(item.additionalClassifications)
    .map(asRecord)
    .filter((row): row is Record<string, unknown> => row != null);

  let nivel5Id: string | null = null;
  let unspscId: string | null = null;
  let description: string | null = null;

  const consider = (node: Record<string, unknown> | null) => {
    if (!node) return;
    const scheme = (asString(node.scheme) ?? "").toLowerCase();
    const id = asString(node.id);
    if (!id) return;
    if (scheme.includes("catalogonivel5") || scheme.includes("nivel5") || isNivel5Id(id)) {
      nivel5Id = id.trim();
      description = asString(node.description) ?? description;
      if (!unspscId) unspscId = unspscFromNivel5(nivel5Id);
    }
    if (scheme === "unspsc" || (/^\d{8}$/.test(id) && !scheme.includes("nivel"))) {
      unspscId = id.trim();
      description = asString(node.description) ?? description;
    }
  };

  consider(primary);
  for (const extra of extras) consider(extra);
  if (!unspscId) unspscId = unspscFromNivel5(nivel5Id);

  return { nivel5Id, unspscId, description };
}

/**
 * Sample CATMAT item codes used to pull Compras.gov.br unit prices by family.
 * Only families with a verified sample mapping are listed; others return [].
 * "informatica" has none: 481608 returned storage systems, priced far above the
 * notebooks, monitors and switches of "Equipos informáticos".
 */
export const FAMILY_CATMAT: Record<string, readonly string[]> = {
  medicamentos: ["275035"],
  "insumos-medicos": ["275035"],
  mobiliario: ["206504", "243756"],
  limpieza: ["399016"],
};

export function catmatCodesForFamily(family: string): string[] {
  return [...(FAMILY_CATMAT[family] ?? [])];
}

/** True when a Compras.gov.br row's own CATMAT code is one we mapped to this family. */
export function catmatFitsFamily(code: string | null | undefined, family: string): boolean {
  if (!code) return false;
  return (FAMILY_CATMAT[family] ?? []).includes(code.trim());
}
