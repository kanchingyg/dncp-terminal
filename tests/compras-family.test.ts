import { describe, expect, test } from "bun:test";
import { getDb, medianGroups, upsertTenders } from "@/lib/db";
import { parseComprasMaterialPage } from "@/lib/parse-ocds";
import { catmatCodesForFamily, catmatFitsFamily } from "@/lib/taxonomy";
import type { TenderInsert } from "@/lib/types";

function materialRow(code: string, description: string, price: number) {
  return {
    precoUnitario: price,
    quantidade: 1,
    codigoItemCatalogo: code,
    idCompra: `C-${code}`,
    descricaoItem: description,
    nomeUasg: "UASG",
    niFornecedor: "12345678000199",
    dataCompra: "2026-06-01",
  };
}

describe("Compras.gov.br rows keep a family only when their CATMAT code fits it", () => {
  test("the storage-array code is no longer the informatica sample", () => {
    expect(catmatCodesForFamily("informatica")).toEqual(["601763"]);
    expect(catmatFitsFamily("481608", "informatica")).toBe(false);
  });

  test("codes that were not what their family said are gone", () => {
    // 275035 steel washer, 399016 lab reagent, 206504 / 243756 no prices.
    for (const [code, family] of [
      ["275035", "medicamentos"],
      ["275035", "insumos-medicos"],
      ["399016", "limpieza"],
      ["206504", "mobiliario"],
      ["243756", "mobiliario"],
    ] as const) {
      expect(catmatFitsFamily(code, family)).toBe(false);
    }
  });

  test("a storage system fetched under informatica lands in otros, which has no reference price", () => {
    const rows = parseComprasMaterialPage(
      { resultado: [materialRow("481608", "Sistema de armazenamento de dados", 480_000)] },
      "informatica",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.family).toBe("otros");
  });

  test("numeric catalog codes, as the live API sends them, are matched too", () => {
    const rows = parseComprasMaterialPage(
      { resultado: [{ ...materialRow("366890", "Mesa escritório", 900), codigoItemCatalogo: 366890 }] },
      "mobiliario",
    );
    expect(rows[0]?.family).toBe("mobiliario");
    expect(rows[0]?.items[0]?.classificationId).toBe("366890");
  });

  test("an idCompra too large for a JS number falls back to idItemCompra, so rows keep distinct ids", () => {
    const rows = parseComprasMaterialPage(
      {
        resultado: [
          { ...materialRow("366890", "Mesa", 900), idCompra: 15590806000922026, idItemCompra: 13478043 },
          { ...materialRow("366890", "Mesa", 950), idCompra: 15590806000922027, idItemCompra: 13478044 },
        ],
      },
      "mobiliario",
    );
    expect(rows.map((row) => row.ocid)).toEqual(["item-13478043", "item-13478044"]);
  });

  test("a row whose code is mapped to the family keeps it", () => {
    const rows = parseComprasMaterialPage(
      { resultado: [materialRow("366890", "Mesa escritório", 900)] },
      "mobiliario",
    );
    expect(rows[0]?.family).toBe("mobiliario");
    expect(catmatFitsFamily(" 366890 ", "mobiliario")).toBe(true);
    expect(catmatFitsFamily(null, "mobiliario")).toBe(false);
  });
});

describe("Compras.gov.br prices per package are skipped", () => {
  test("rows priced per box or package are dropped; single units (UN, COMPR, FR) and rows without the field are kept", () => {
    const rows = parseComprasMaterialPage(
      {
        resultado: [
          { ...materialRow("439626", "Seringa 10 ml", 0.54), idCompra: "U1", siglaUnidadeFornecimento: "UN" },
          { ...materialRow("439626", "Seringa 10 ml", 53), idCompra: "E1", siglaUnidadeFornecimento: "EMB" },
          { ...materialRow("439626", "Seringa 10 ml", 40), idCompra: "C1", siglaUnidadeFornecimento: " cx " },
          { ...materialRow("439626", "Seringa 10 ml", 0.6), idCompra: "N1" },
          { ...materialRow("439626", "Seringa 10 ml", 0.07), idCompra: "T1", siglaUnidadeFornecimento: "COMPR" },
          { ...materialRow("439626", "Seringa 10 ml", 1.35), idCompra: "F1", siglaUnidadeFornecimento: "FR" },
        ],
      },
      "insumos-medicos",
    );
    expect(rows.map((row) => row.ocid)).toEqual(["U1", "N1", "T1", "F1"]);
    expect(rows.every((row) => row.family === "insumos-medicos")).toBe(true);
  });
});

describe("otros has no family median", () => {
  test("unclassified PY awards do not form a median", () => {
    const row: TenderInsert = {
      id: "otros-median-1",
      ocid: "ocds-otros-median-1",
      title: "Ítem sin clasificar",
      buyer: "Entidad",
      category: "Varios",
      family: "otros",
      status: "awarded",
      statusDetails: "Adjudicado",
      method: "Contratación directa",
      budgetPyg: 1_000_000,
      awardPyg: 1_000_000,
      publishedAt: new Date().toISOString(),
      deadline: null,
      awardDate: new Date().toISOString(),
      supplierName: "Proveedor S.A.",
      supplierId: null,
      supplierCountry: "PY",
      country: "PY",
      platform: "DNCP",
      source: "live",
      unit: "Unidad",
      quantity: 1,
      unitBudgetPyg: 1_000_000,
      unitAwardPyg: 1_000_000,
      itemName: "Ítem sin clasificar",
      convocatoriaUrl: null,
      tenderKey: null,
      role: "tender",
      items: [],
      nativeBudget: null,
      nativeAward: null,
      nativeCurrency: "PYG",
      nivel5Id: null,
      unspscId: null,
      bidderCount: null,
    };
    upsertTenders([row], "replace");
    expect(medianGroups(getDb()).has("otros")).toBe(false);
  });
});
