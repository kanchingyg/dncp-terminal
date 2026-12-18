import { describe, expect, test } from "bun:test";
import { MAX_AWARD_ROWS, parseArceRelease, parsePncpPage, parseRecordPackage } from "@/lib/parse-ocds";

// Shapes copied from live DNCP, PNCP and ARCE responses on 2026-12-18 (trimmed).

function dncpRecord(awards: Array<Record<string, unknown>>) {
  return {
    records: [
      {
        ocid: "ocds-03ad3f-480932",
        compiledRelease: {
          ocid: "ocds-03ad3f-480932",
          tender: {
            id: "480932-suministro",
            title: "Suministro de Bolsas para Residuos comunes",
            status: "active",
            statusDetails: "En Convocatoria (Abierta)",
            tenderPeriod: { endDate: "2026-07-07T10:00:00-04:00" },
          },
          awards,
        },
      },
    ],
  };
}

function award(id: string, status: string) {
  return {
    id,
    status,
    statusDetails: "confirmada",
    date: "2026-10-14T11:56:21-04:00",
    value: { amount: 545_000, currency: "PYG" },
    suppliers: [{ id: "PY-RUC-80000000-1", name: "IN DESIGN S.R.L." }],
    items: [{ description: "Bolsa de residuo 100 l", quantity: 10, unit: { name: "Unidad", value: { amount: 54_500, currency: "PYG" } } }],
  };
}

describe("DNCP awards while the tender still says Abierta", () => {
  test("an active award is awarded; a pending one keeps the tender's status", () => {
    const rows = parseRecordPackage(dncpRecord([award("a1", "active"), award("a2", "pending")]), "live");
    expect(rows.map((row) => [row.id, row.status])).toEqual([
      ["ocds-03ad3f-480932::a1", "awarded"],
      ["ocds-03ad3f-480932::a2", "open"],
    ]);
    expect(rows[0]?.unitAwardPyg).toBe(54_500);
  });

  test("a cancelled tender stays closed even with an active award", () => {
    const payload = dncpRecord([award("a1", "active")]);
    const tender = payload.records[0]!.compiledRelease.tender as Record<string, unknown>;
    tender.statusDetails = "Cancelada";
    expect(parseRecordPackage(payload, "live")[0]?.status).toBe("closed");
  });

  test(`a framework process with thousands of awards yields at most ${MAX_AWARD_ROWS} rows`, () => {
    const many = Array.from({ length: 8_563 }, (_, i) => award(`a${i}`, "active"));
    const rows = parseRecordPackage(dncpRecord(many), "live");
    expect(rows).toHaveLength(MAX_AWARD_ROWS);
    expect(rows[0]?.id).toBe("ocds-03ad3f-480932::a0");
  });
});

describe("PNCP estimated value of 0", () => {
  test("is read as not disclosed, not as a zero budget", () => {
    const rows = parsePncpPage(
      {
        data: [
          {
            numeroControlePNCP: "05149083000107-1-000043/2026",
            objetoCompra: "AQUISIÇÃO DE EQUIPAMENTOS E MATERIAIS PERMANENTES",
            valorTotalEstimado: 0,
            situacaoCompraNome: "Divulgada no PNCP",
            orgaoEntidade: { cnpj: "05149083000107", razaoSocial: "Município" },
          },
          {
            numeroControlePNCP: "82827148000169-1-000085/2026",
            objetoCompra: "REGISTRO DE PREÇO MATERIAL ELÉTRICO",
            valorTotalEstimado: 656_339.6,
            situacaoCompraNome: "Divulgada no PNCP",
            orgaoEntidade: { cnpj: "82827148000169", razaoSocial: "Município" },
          },
        ],
      },
      "2026-12-18T00:00:00Z",
    );
    expect(rows.map((row) => [row.nativeBudget, row.nativeCurrency])).toEqual([
      [null, null],
      [656_339.6, "BRL"],
    ]);
  });
});

describe("ARCE releases", () => {
  test("a clarification release without title or awards produces no row", () => {
    const rows = parseArceRelease({
      releases: [
        {
          ocid: "ocds-yfs5dr-1395794",
          id: "aclar_llamado-1395794-1",
          tag: ["tenderUpdate"],
          tender: { id: "1395794", hasEnquiries: true, amendments: [{ description: "Aclaración" }] },
        },
      ],
    });
    expect(rows).toEqual([]);
  });

  test("a generic title is classified by the description and items", () => {
    const rows = parseArceRelease({
      releases: [
        {
          ocid: "ocds-yfs5dr-1396000",
          id: "llamado-1396000",
          tag: ["tender"],
          tender: {
            title: "Compra Directa 90237/2026",
            description: "Adquisición de artículos de limpieza",
            status: "active",
            items: [{ description: "DETERGENTE LÍQUIDO 5 L" }],
            tenderPeriod: { endDate: "2026-12-24T11:00:00Z" },
          },
        },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.family).toBe("limpieza");
    expect(rows[0]?.title).toBe("Compra Directa 90237/2026");
  });
});
