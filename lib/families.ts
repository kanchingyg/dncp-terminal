import type { Country } from "@/lib/types";

export const FAMILY_IDS = [
  "medicamentos",
  "insumos-medicos",
  "informatica",
  "obras",
  "alimentos",
  "combustibles",
  "limpieza",
  "mobiliario",
  "vehiculos",
  "consultoria",
  "seguridad",
  "electrico",
  "otros",
] as const;

export type FamilyId = (typeof FAMILY_IDS)[number];

export type FamilyDef = {
  id: FamilyId;
  label: string;
  unit: string;
  items: readonly string[];
  /** Reference unit price in USD. Absent for the unclassified bucket. */
  usd?: Record<Country, number>;
};

export const FAMILIES: readonly FamilyDef[] = [
  {
    id: "medicamentos",
    label: "Medicamentos",
    unit: "Unidad",
    items: ["Paracetamol 500 mg", "Amoxicilina 500 mg", "Solución fisiológica 500 ml"],
    usd: { PY: 4.2, BR: 2.8, CL: 3.4, UY: 3.6, AR: 3.1 },
  },
  {
    id: "insumos-medicos",
    label: "Insumos médicos",
    unit: "Unidad",
    items: ["Guante de nitrilo", "Jeringa 10 ml", "Mascarilla quirúrgica"],
    usd: { PY: 0.18, BR: 0.09, CL: 0.12, UY: 0.13, AR: 0.11 },
  },
  {
    id: "informatica",
    label: "Equipos informáticos",
    unit: "Unidad",
    items: ["Notebook 14 pulgadas", "Monitor 24 pulgadas", "Switch 24 puertos"],
    usd: { PY: 920, BR: 740, CL: 810, UY: 860, AR: 790 },
  },
  {
    id: "obras",
    label: "Obras viales",
    unit: "m2",
    items: ["Carpeta asfáltica", "Regularización de calzada", "Hormigón de pavimento"],
    usd: { PY: 48, BR: 36, CL: 42, UY: 44, AR: 33 },
  },
  {
    id: "alimentos",
    label: "Alimentos",
    unit: "kg",
    items: ["Arroz pulido", "Aceite vegetal", "Poroto"],
    usd: { PY: 1.15, BR: 0.82, CL: 0.95, UY: 1.02, AR: 0.78 },
  },
  {
    id: "combustibles",
    label: "Combustibles",
    unit: "litro",
    items: ["Gasoil", "Nafta", "Aceite lubricante"],
    usd: { PY: 1.25, BR: 1.05, CL: 1.18, UY: 1.32, AR: 1.08 },
  },
  {
    id: "limpieza",
    label: "Limpieza",
    unit: "Unidad",
    items: ["Bolsa de residuo 100 l", "Detergente 5 l", "Papel higiénico"],
    usd: { PY: 0.42, BR: 0.28, CL: 0.33, UY: 0.36, AR: 0.3 },
  },
  {
    id: "mobiliario",
    label: "Mobiliario",
    unit: "Unidad",
    items: ["Escritorio operativo", "Silla fija", "Estantería metálica"],
    usd: { PY: 180, BR: 120, CL: 150, UY: 160, AR: 130 },
  },
  {
    id: "vehiculos",
    label: "Vehículos",
    unit: "Unidad",
    items: ["Camioneta doble cabina", "Utilitario", "Motocicleta"],
    usd: { PY: 28500, BR: 24200, CL: 26800, UY: 27400, AR: 23100 },
  },
  {
    id: "consultoria",
    label: "Consultoría",
    unit: "Mes",
    items: ["Consultoría contable", "Consultoría de obras", "Asistencia técnica"],
    usd: { PY: 2100, BR: 1800, CL: 2000, UY: 1900, AR: 1400 },
  },
  {
    id: "seguridad",
    label: "Seguridad",
    unit: "Mes",
    items: ["Vigilancia física", "Monitoreo", "Custodia de predio"],
    usd: { PY: 980, BR: 720, CL: 840, UY: 900, AR: 650 },
  },
  {
    id: "electrico",
    label: "Material eléctrico",
    unit: "Unidad",
    items: ["Cable de cobre", "Tablero", "Luminaria LED"],
    usd: { PY: 12.5, BR: 8.4, CL: 10.2, UY: 11, AR: 9.1 },
  },
  {
    id: "otros",
    label: "Otros",
    unit: "Unidad",
    items: ["Ítem sin clasificar"],
  },
];

/** Spanish and Portuguese stems. Short ones need a word start: "ración" is inside "reparación", "obra" inside "cobranza". */
const RULES: ReadonlyArray<{ family: FamilyId; test: RegExp }> = [
  { family: "vehiculos", test: /veh[ií]cul|ve[ií]cul/i },
  { family: "medicamentos", test: /medicament|farmac/i },
  { family: "insumos-medicos", test: /insumos? m[eé]d|hospital|quir[uú]rg/i },
  { family: "limpieza", test: /limpi?eza|residuo/i },
  { family: "informatica", test: /inform[aá]t|comput|software|licencia/i },
  { family: "alimentos", test: /aliment|v[ií]vere|(?<!\p{L})raci[oó]n/iu },
  { family: "combustibles", test: /combust|diesel|nafta|carbur/i },
  { family: "consultoria", test: /consultor/i },
  { family: "seguridad", test: /seguridad|vigilanc/i },
  { family: "mobiliario", test: /mobili/i },
  { family: "electrico", test: /el[eé]c?tric/i },
  { family: "obras", test: /(?<!\p{L})(?<!mano de )(?<!mão de )obra|construc|asfalt|ingenier|(?<!\p{L})vial/iu },
];

function familyById(id: string): FamilyDef | null {
  return FAMILIES.find((family) => family.id === id) ?? null;
}

export function familyLabel(id: string): string {
  return familyById(id)?.label ?? id;
}

export function classifyFamily(category: string, title: string): FamilyId {
  const text = `${category} ${title}`;
  for (const rule of RULES) {
    if (rule.test.test(text)) return rule.family;
  }
  return "otros";
}

export function platformFor(country: Country): string {
  switch (country) {
    case "PY":
      return "DNCP";
    case "BR":
      return "PNCP";
    case "CL":
      return "Mercado Público";
    case "UY":
      return "ARCE";
    case "AR":
      return "Compr.ar";
    default: {
      const exhaustive: never = country;
      return exhaustive;
    }
  }
}

