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
 * CATMAT item codes used to pull Compras.gov.br unit prices by family, one per
 * family, each matching the family's first reference item. Checked against the
 * Compras.gov.br catalog (4_consultarItemMaterial) and price API on 2026-12-18:
 *
 *   267778  PARACETAMOL, comprimido 500 mg                 (290 prices / 400 days)
 *   439626  SERINGA, polipropileno, 10 ml                  (349)
 *   601763  NOTEBOOK, tela superior a 14 pol, 4–8 GB RAM   (42)
 *   366890  MESA ESCRITÓRIO, estrutura tubo aço, tampo MDF (20)
 *   449798  DETERGENTE, lavagem de louças                  (382)
 *
 * The earlier samples were not what their family said: 481608 is a 1 PB storage
 * array, 275035 a steel washer, 399016 a lab reagent, and 206504 / 243756 return
 * no prices. Re-check a code against the catalog before adding it here.
 */
export const FAMILY_CATMAT: Record<string, readonly string[]> = {
  medicamentos: ["267778"],
  "insumos-medicos": ["439626"],
  informatica: ["601763"],
  mobiliario: ["366890"],
  limpieza: ["449798"],
};

export function catmatCodesForFamily(family: string): string[] {
  return [...(FAMILY_CATMAT[family] ?? [])];
}

/** True when a Compras.gov.br row's own CATMAT code is one we mapped to this family. */
export function catmatFitsFamily(code: string | null | undefined, family: string): boolean {
  if (!code) return false;
  return (FAMILY_CATMAT[family] ?? []).includes(code.trim());
}
