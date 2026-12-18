import { FAMILIES, platformFor, type FamilyId } from "@/lib/families";
import { fold } from "@/lib/format";
import type { Country, LineItem, TenderInsert } from "@/lib/types";
import { COUNTRIES } from "@/lib/types";

export const SEED_FX = 6279;
export const SEED_ASOF = Date.parse("2026-12-18T15:00:00Z");

const BUYERS = [
  "Hospital Demo Regional",
  "Municipalidad Demo Este",
  "Ministerio Demo de Salud",
  "Gobernación Demo Central",
  "Universidad Demo del Este",
  "Entidad Demo de Obras",
  "Dirección Demo de Compras",
  "Instituto Demo de Abastecimiento",
] as const;

const SUPPLIERS = [
  "Demo Farma S.A.",
  "Demo Insumos S.R.L.",
  "Demo Ande Equipamientos",
  "Demo Vial S.A.",
  "Demo Alimentos del Sur",
  "Demo Combustibles S.A.",
  "Demo Limpieza Industrial",
  "Demo Mobiliario S.R.L.",
  "Demo Motores S.A.",
  "Demo Consultores Asociados",
  "Demo Vigilancia S.R.L.",
  "Demo Eléctrica S.A.",
  "Demo Logística Este",
  "Demo Hospitalaria S.A.",
  "Demo Oficina Central",
  "Demo Red Vial S.R.L.",
  "Demo Nutripy S.A.",
  "Demo Sistema PY",
] as const;

const SUPPLIER_HOMES: Record<(typeof SUPPLIERS)[number], readonly FamilyId[]> = {
  "Demo Farma S.A.": ["medicamentos"],
  "Demo Insumos S.R.L.": ["insumos-medicos"],
  "Demo Ande Equipamientos": ["informatica"],
  "Demo Vial S.A.": ["obras"],
  "Demo Alimentos del Sur": ["alimentos"],
  "Demo Combustibles S.A.": ["combustibles"],
  "Demo Limpieza Industrial": ["limpieza"],
  "Demo Mobiliario S.R.L.": ["mobiliario"],
  "Demo Motores S.A.": ["vehiculos"],
  "Demo Consultores Asociados": ["consultoria"],
  "Demo Vigilancia S.R.L.": ["seguridad"],
  "Demo Eléctrica S.A.": ["electrico"],
  "Demo Logística Este": ["alimentos", "limpieza"],
  "Demo Hospitalaria S.A.": ["medicamentos", "insumos-medicos"],
  "Demo Oficina Central": ["mobiliario", "informatica"],
  "Demo Red Vial S.R.L.": ["obras", "vehiculos"],
  "Demo Nutripy S.A.": ["alimentos"],
  "Demo Sistema PY": ["informatica", "consultoria"],
};

export type BenchmarkInsert = {
  id: string;
  family: string;
  itemName: string;
  country: Country;
  platform: string;
  unit: string;
  unitPriceUsd: number;
  supplierLabel: string;
  contact: string;
  leadDays: number;
  observedOn: string;
  source: "reference";
};

export type MonthlyInsert = {
  family: string;
  country: Country;
  month: string;
  medianUsd: number;
  n: number;
  source: "reference";
};

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly T[], rng: () => number): T {
  const item = items[Math.floor(rng() * items.length)];
  if (item === undefined) throw new Error("empty pick");
  return item;
}

function irand(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function noise(rng: () => number): number {
  const u1 = Math.max(rng(), 1e-6);
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(Math.PI * 2 * u2);
  return Math.min(1.35, Math.max(0.75, Math.exp(z * 0.08)));
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function quantityFor(family: FamilyId, rng: () => number): number {
  switch (family) {
    case "medicamentos":
      return irand(rng, 400, 8000);
    case "insumos-medicos":
      return irand(rng, 1000, 50000);
    case "informatica":
      return irand(rng, 2, 40);
    case "obras":
      return irand(rng, 800, 25000);
    case "alimentos":
      return irand(rng, 500, 20000);
    case "combustibles":
      return irand(rng, 2000, 80000);
    case "limpieza":
      return irand(rng, 200, 15000);
    case "mobiliario":
      return irand(rng, 5, 120);
    case "vehiculos":
      return irand(rng, 1, 8);
    case "consultoria":
      return irand(rng, 4, 18);
    case "seguridad":
      return irand(rng, 6, 24);
    case "electrico":
      return irand(rng, 20, 800);
    case "otros":
      return irand(rng, 1, 20);
    default: {
      const exhaustive: never = family;
      return exhaustive;
    }
  }
}

function leadDays(country: Country): number {
  switch (country) {
    case "PY":
      return 7;
    case "BR":
      return 18;
    case "CL":
      return 21;
    case "UY":
      return 16;
    case "AR":
      return 20;
    default: {
      const exhaustive: never = country;
      return exhaustive;
    }
  }
}

export function seedTenders(): TenderInsert[] {
  const rng = mulberry32(0x434e4450);
  const rows: TenderInsert[] = [];
  const wins = new Map<string, number>();
  const priced = FAMILIES.filter((family) => family.usd);
  let n = 0;
  for (const family of priced) {
    const usd = family.usd;
    if (!usd) continue;
    for (let i = 0; i < 200; i += 1) {
      n += 1;
      const item = pick(family.items, rng);
      const buyer = pick(BUYERS, rng);
      const roster = SUPPLIERS.filter((name) => SUPPLIER_HOMES[name].includes(family.id));
      const supplier = pick(roster, rng);
      const qty = quantityFor(family.id, rng);
      const baseUsd = usd.PY * noise(rng);
      const outlier = rng() < 0.1;
      const unitUsd = outlier ? baseUsd * (1.35 + rng() * 0.55) : baseUsd;
      const unitAward = Math.round(unitUsd * SEED_FX);
      const unitBudget = Math.round(baseUsd * (1.08 + rng() * 0.1) * SEED_FX);
      const open = rng() < 0.35;
      const publishedMs = open
        ? SEED_ASOF - irand(rng, 1, 40) * 86_400_000
        : SEED_ASOF - irand(rng, 20, 520) * 86_400_000;
      const deadlineMs = open
        ? SEED_ASOF + irand(rng, 4, 50) * 86_400_000
        : publishedMs + irand(rng, 12, 30) * 86_400_000;
      const awardMs = publishedMs + irand(rng, 14, 40) * 86_400_000;
      const items: LineItem[] = [
        {
          description: item,
          quantity: qty,
          unit: family.unit,
          unitPricePyg: open ? unitBudget : unitAward,
          classificationId: null,
          nivel5Id: null,
          unspscId: null,
        },
      ];
      rows.push({
        id: `seed-py-${family.id}-${i}`,
        ocid: `seed-py-${family.id}-${i}`,
        title: `Adquisición de ${item} — lote ${n}`,
        buyer,
        category: family.label,
        family: family.id,
        status: open ? "open" : "awarded",
        statusDetails: open ? "Seed · convocatoria abierta" : "Seed · adjudicada",
        method: "Seed dataset",
        budgetPyg: unitBudget * qty,
        awardPyg: open ? null : unitAward * qty,
        publishedAt: iso(publishedMs),
        deadline: iso(Math.min(deadlineMs, open ? deadlineMs : SEED_ASOF)),
        awardDate: open ? null : iso(Math.min(awardMs, SEED_ASOF - 86_400_000)),
        supplierName: open ? null : supplier,
        supplierId: open ? null : `seed-ruc-${SUPPLIERS.findIndex((name) => name === supplier)}`,
        supplierCountry: open ? null : "PY",
        country: "PY",
        platform: "DNCP",
        source: "seed",
        unit: family.unit,
        quantity: qty,
        unitBudgetPyg: unitBudget,
        unitAwardPyg: open ? null : unitAward,
        itemName: item,
        convocatoriaUrl: null,
        tenderKey: null,
        role: "tender",
        items,
        nativeBudget: null,
        nativeAward: null,
        nativeCurrency: null,
        nivel5Id: null,
        unspscId: null,
        bidderCount: open ? null : 1 + (rng() < 0.12 ? 0 : irand(rng, 1, 4)),
      });
      if (!open) wins.set(supplier, (wins.get(supplier) ?? 0) + 1);
    }
  }

  for (const [supplier, count] of wins) {
    const extra = Math.max(2, Math.round(count * 0.55));
    for (let i = 0; i < extra; i += 1) {
      const family = pick(priced, rng);
      rows.push({
        id: `seed-bid-${fold(supplier)}-${i}`,
        ocid: `seed-bid-${fold(supplier)}-${i}`,
        title: `Oferta no adjudicada · ${supplier}`,
        buyer: pick(BUYERS, rng),
        category: family.label,
        family: family.id,
        status: "closed",
        statusDetails: "Seed · oferta no adjudicada",
        method: "Seed dataset",
        budgetPyg: null,
        awardPyg: null,
        publishedAt: iso(SEED_ASOF - irand(rng, 30, 400) * 86_400_000),
        deadline: null,
        awardDate: null,
        supplierName: supplier,
        supplierId: `seed-ruc-${SUPPLIERS.findIndex((name) => name === supplier)}`,
        supplierCountry: "PY",
        country: "PY",
        platform: "DNCP",
        source: "seed",
        unit: family.unit,
        quantity: null,
        unitBudgetPyg: null,
        unitAwardPyg: null,
        itemName: family.label,
        convocatoriaUrl: null,
        tenderKey: null,
        role: "bid",
        items: [],
        nativeBudget: null,
        nativeAward: null,
        nativeCurrency: null,
        nivel5Id: null,
        unspscId: null,
        bidderCount: null,
      });
    }
  }

  const footprint = SUPPLIERS.slice(0, 4);
  const abroad: Country[] = ["BR", "CL", "UY", "AR"];
  footprint.forEach((supplier, index) => {
    const country = abroad[index];
    if (!country) return;
    rows.push({
      id: `seed-foot-${index}`,
      ocid: `seed-foot-${index}`,
      title: `Marca de referencia · ${supplier}`,
      buyer: "Mesa de referencia",
      category: "Reference",
      family: "informatica",
      status: "closed",
      statusDetails: "Marca de referencia, no es una adjudicación",
      method: "Reference",
      budgetPyg: null,
      awardPyg: null,
      publishedAt: iso(SEED_ASOF),
      deadline: null,
      awardDate: null,
      supplierName: supplier,
      supplierId: `seed-ruc-${index}`,
      supplierCountry: country,
      country,
      platform: platformFor(country),
      source: "reference",
      unit: null,
      quantity: null,
      unitBudgetPyg: null,
      unitAwardPyg: null,
      itemName: null,
      convocatoriaUrl: null,
      tenderKey: null,
      role: "presence",
      items: [],
      nativeBudget: null,
      nativeAward: null,
      nativeCurrency: null,
      nivel5Id: null,
      unspscId: null,
      bidderCount: null,
    });
  });

  return rows;
}

export function seedBenchmarks(): BenchmarkInsert[] {
  const rows: BenchmarkInsert[] = [];
  for (const family of FAMILIES) {
    if (!family.usd) continue;
    for (const country of COUNTRIES) {
      const price = family.usd[country];
      rows.push({
        id: `ref-${family.id}-${country}`,
        family: family.id,
        itemName: family.items[0] ?? family.label,
        country,
        platform: platformFor(country),
        unit: family.unit,
        unitPriceUsd: price,
        supplierLabel: `Mesa de referencia · ${country}`,
        contact: "Referencia del portal, no es un oferente registrado",
        leadDays: leadDays(country),
        observedOn: "2026-12-01",
        source: "reference",
      });
    }
  }
  return rows;
}

export function seedMonthly(): MonthlyInsert[] {
  const rows: MonthlyInsert[] = [];
  for (const family of FAMILIES) {
    if (!family.usd) continue;
    for (const country of COUNTRIES) {
      const base = family.usd[country];
      for (let i = 0; i < 18; i += 1) {
        const date = new Date(Date.UTC(2025, 6 + i, 1));
        const drift = 1 + i * 0.003;
        const wave = 1 + 0.015 * Math.sin(i / 3);
        rows.push({
          family: family.id,
          country,
          month: date.toISOString().slice(0, 7),
          medianUsd: Math.round(base * drift * wave * 100) / 100,
          n: 0,
          source: "reference",
        });
      }
    }
  }
  return rows;
}
