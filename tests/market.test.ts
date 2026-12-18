import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { classifyFamily } from "@/lib/families";
import { parseRate } from "@/lib/format";
import { parseBcpFluctuante, defaultFx } from "@/lib/fx";
import { landedCost } from "@/lib/landed";
import { defaultListQuery } from "@/lib/list-query";
import { parseArceRss, parseRecordPackage } from "@/lib/parse-ocds";
import { companyRuc, displayPartyName, maskContactText, maskUyRut } from "@/lib/pii";
import { familyStats, getMeta, listTenders } from "@/lib/queries";
import { seedTenders } from "@/lib/seed";
import { sourcingCall } from "@/lib/sourcing";
import { formatDesvioBadge, formatDesvioPct, formatMedianBasis, median, MIN_MEDIAN_N, spreadAssessment } from "@/lib/stats";
import { extractClassifications, unspscFromNivel5 } from "@/lib/taxonomy";

const bcpHtml = `
<tfoot>
  <tr>
    <th style="text-align: center;">Cierre 17/12 </th>
    <th style="text-align: center;">6.275,14 </th>
    <th style="text-align: center;">6.280,92 </th>
  </tr>
</tfoot>`;

describe("landed cost", () => {
  test("applies freight, despacho, and IVA 10%", () => {
    const result = landedCost({
      unitFobUsd: 50,
      quantity: 2,
      freightUsd: 10,
      insuranceRate: 0,
      despachoRate: 0.1,
      ivaRate: 0.1,
      pygPerUsd: 6279,
    });
    expect(result).not.toBeNull();
    if (!result) return;
    expect(result.fobUsd).toBe(100);
    expect(result.cifUsd).toBe(110);
    expect(result.dutyUsd).toBeCloseTo(11);
    expect(result.ivaUsd).toBeCloseTo(12.1);
    expect(result.landedUsd).toBeCloseTo(133.1);
    expect(result.landedPyg).toBeCloseTo(133.1 * 6279);
    expect(result.unitLandedPyg).toBeCloseTo((133.1 * 6279) / 2);
  });
});

describe("spread flags", () => {
  test("uses neutral DESVÍO labels only", () => {
    expect(spreadAssessment(130, 100).label).toBe("desvio_alto");
    expect(spreadAssessment(150, 100).label).toBe("desvio_extremo");
    expect(spreadAssessment(80, 100).label).toBe("bajo_mediana");
    expect(spreadAssessment(110, 100).label).toBeNull();
    expect(median([1, 2, 9])).toBe(2);
    expect(formatDesvioBadge(29, 141, "dncp")).toBe("DESVÍO +29.0% vs MEDIANA DNCP 24m, n=141");
    expect(formatDesvioBadge(29, 5, "seed")).toBe("DESVÍO +29.0% vs MEDIANA SEED, n=5");
  });
});

describe("sourcing call", () => {
  test("picks Brazil, local, or a manual bid", () => {
    expect(
      sourcingCall({ status: "open", brUnitLandedPyg: 80, localMedianPyg: 100, budgetUnitPyg: 120 }).call,
    ).toBe("import_brazil");
    expect(
      sourcingCall({ status: "open", brUnitLandedPyg: 110, localMedianPyg: 90, budgetUnitPyg: 120 }).call,
    ).toBe("buy_local");
    expect(
      sourcingCall({ status: "open", brUnitLandedPyg: 140, localMedianPyg: 150, budgetUnitPyg: 100 }).call,
    ).toBe("bid_to_supply");
  });
});

describe("taxonomy and PII", () => {
  test("bridges Nivel 5 to UNSPSC", () => {
    expect(unspscFromNivel5("80101507-036")).toBe("80101507");
    const classes = extractClassifications({
      classification: {
        scheme: "catalogoNivel5DNCP",
        id: "25101507-002",
        description: "Camioneta",
      },
      additionalClassifications: [{ scheme: "UNSPSC", id: "25101507" }],
    });
    expect(classes.nivel5Id).toBe("25101507-002");
    expect(classes.unspscId).toBe("25101507");
  });

  test("masks natural-person contact fields", () => {
    expect(maskContactText("Juan Perez CI 1234567-8 juan@mail.com +595 981 123456")).toContain("[CI omitted]");
    expect(maskContactText("Juan Perez CI 1234567-8 juan@mail.com +595 981 123456")).toContain("[email omitted]");
    expect(maskContactText("Juan Perez CI 1234567-8 juan@mail.com +595 981 123456")).toContain("[phone omitted]");
    expect(displayPartyName("Demo Farma S.A.")).toBe("Demo Farma S.A.");
    expect(displayPartyName("Maria Lopez")).toMatch(/M· Lopez/);
  });
});

describe("feeds", () => {
  test("parses the BCP cierre mid", () => {
    const quote = parseBcpFluctuante(bcpHtml, 2026);
    expect(quote?.source).toBe("bcp");
    expect(quote?.pygPerUsd).toBeCloseTo((6275.14 + 6280.92) / 2);
    expect(quote?.asOf).toBe("17/12/2026");
    expect(quote?.uyuPerUsd).toBeGreaterThan(0);
  });

  test("reads DNCP record fixtures with Nivel 5", () => {
    const consultoria = JSON.parse(readFileSync(new URL("../data/fixtures/ocds-consultoria.json", import.meta.url), "utf8"));
    const vehiculos = JSON.parse(readFileSync(new URL("../data/fixtures/ocds-vehiculos.json", import.meta.url), "utf8"));
    const open = parseRecordPackage(consultoria, "snapshot");
    const awarded = parseRecordPackage(vehiculos, "snapshot");
    expect(open[0]?.status).toBe("open");
    expect(open[0]?.budgetPyg).toBe(216800004);
    expect(open[0]?.family).toBe("consultoria");
    expect(open[0]?.nivel5Id).toBe("80101507-036");
    expect(open[0]?.unspscId).toBe("80101507");
    expect(awarded.some((row) => row.supplierName === "TOYOTOSHI SA" && row.unitAwardPyg === 495825000)).toBe(true);
    expect(awarded.every((row) => row.status === "awarded")).toBe(true);
    expect(awarded[0]?.nivel5Id).toBe("25101507-002");
  });

  test("parses ARCE RSS item links", () => {
    const xml = `<?xml version="1.0"?><rss><channel>
      <item><guid>adjudicacion-1393946</guid><link>http://www.comprasestatales.gub.uy/ocds/release/adjudicacion-1393946</link><category>award</category></item>
    </channel></rss>`;
    const items = parseArceRss(xml);
    expect(items[0]?.releaseId).toBe("adjudicacion-1393946");
    expect(items[0]?.link).toContain("https://www.comprasestatales.gub.uy/ocds/release/");
  });
});

describe("cache", () => {
  test("serves thousands of indexed rows", () => {
    const seeded = seedTenders().filter((row) => row.role === "tender");
    expect(seeded.length).toBe(2400);
    const fx = defaultFx();
    const page = listTenders(defaultListQuery(), fx);
    expect(page.total).toBeGreaterThan(2400);
    expect(page.rows.length).toBe(40);
    expect(page.rows.every((row) => row.country === "PY")).toBe(true);
    const meta = getMeta(fx);
    expect(meta.counts.seed).toBeGreaterThan(2000);
    expect(meta.counts.snapshot).toBeGreaterThan(0);
    expect(meta.open).toBeGreaterThan(0);
    expect(meta.awarded).toBeGreaterThan(0);
  });
});

describe("manual FX input", () => {
  test("reads Spanish and plain rates", () => {
    expect(["6.300", "6.300,50", "6300,5", "6251.29", "6279"].map(parseRate)).toEqual([6300, 6300.5, 6300.5, 6251.29, 6279]);
    expect(["", "abc", "6,3,1", "-6300"].map(parseRate)).toEqual([null, null, null, null]);
  });
});

describe("family medians", () => {
  test("SPREADS and the tape badge use the same median, n and source (same family and unit)", () => {
    const stats = familyStats();
    expect(stats.length).toBeGreaterThan(10);
    for (const stat of stats) {
      const source = stat.medianSource === "seed" ? "seed" : "all";
      const rows = listTenders({ ...defaultListQuery(), country: "PY", family: stat.family, source, pageSize: 50 }, defaultFx()).rows;
      const row = rows.find((r) => (r.unit ?? "").trim().toLowerCase() === stat.unit);
      expect(row).toBeDefined();
      expect([row?.medianPyg, row?.medianN, row?.medianSource]).toEqual([stat.medianPyg, stat.n, stat.medianSource]);
    }
  });

  test("real rows never get a SEED median, and units never mix", () => {
    const { rows } = listTenders({ ...defaultListQuery(), country: "PY", source: "snapshot", pageSize: 50 }, defaultFx());
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.medianSource).not.toBe("seed");
    const units = new Map<string, string>();
    for (const stat of familyStats()) {
      const key = `${stat.family}|${stat.unit}`;
      expect(units.has(key)).toBe(false);
      units.set(key, stat.unit);
    }
  });
});

describe("company identity", () => {
  test("companies keep their name and RUC; people stay masked", () => {
    expect(displayPartyName("Cuevas Hermanos", "PY-RUC-80002465-6")).toBe("Cuevas Hermanos");
    expect(displayPartyName("Juan Perez", "PY-RUC-1234567-8")).toBe("J· Perez");
    expect(displayPartyName("Juan Perez", null)).toBe("J· Perez");
    expect(displayPartyName("Cuevas Hermanos CI 1234567", "PY-RUC-80002465-6")).not.toContain("1234567");
    expect(companyRuc("PY-RUC-80002465-6")).toBe("RUC 80002465-6");
    for (const id of ["PY-RUC-[omitted]", "PY-RUC-1234567-8", "[CPF omitted]", "seed-ruc-3", null]) {
      expect(companyRuc(id)).toBeNull();
    }
  });
});

describe("foreign suppliers", () => {
  test("company ids survive and sole traders' RUT does not", () => {
    expect(displayPartyName("CNPJ 24425034000196", "CNPJ 24425034000196")).toBe("CNPJ 24425034000196");
    expect(displayPartyName("ROCHE LTD")).toBe("ROCHE LTD");
    expect(maskUyRut("R211887500011", "EXPRESO MINUANO S.R.L.")).toBe("R211887500011");
    expect(maskUyRut("R216950670013", "SILVA PEREZ HEBERT")).toBe("[RUT omitted]");
    expect(maskContactText("Tel 0981 123456")).toContain("[phone omitted]");
  });
});

describe("families", () => {
  test("match words, not fragments of other words", () => {
    const cases: Array<[string, string]> = [
      ["Reparación y Adecuación de Cubierta de Palacete", "otros"],
      ["Servicio de cobranza con mano de obra", "otros"],
      ["Limpieza de desagüe pluvial", "limpieza"],
      ["Ración para animales", "alimentos"],
      ["Reparación de obras viales", "obras"],
      ["Mantenimiento de red vial", "obras"],
      ["AQUISIÇÃO DE 01 VEÍCULO UTILITÁRIO", "vehiculos"],
      ["Equipamentos para limpeza", "limpieza"],
      ["Materiais elétricos e de iluminação", "electrico"],
      ["Material eléctrico", "electrico"],
      ["Insumos médicos varios", "insumos-medicos"],
      ["Contas de correio eletrônico", "otros"],
    ];
    for (const [title, family] of cases) expect([title, classifyFamily("", title)]).toEqual([title, family]);
    expect(classifyFamily("Servicios de Construccion y Mantenimiento", "Reparación de cubierta")).toBe("obras");
  });
});

describe("dense DESVÍO cell", () => {
  test("splits the ETHOS form without changing its wording", () => {
    expect(formatDesvioPct(29)).toBe("+29.0%");
    expect(formatDesvioPct(-3.84)).toBe("-3.8%");
    expect(formatDesvioPct(null)).toBeNull();
    expect(formatMedianBasis(141, "dncp")).toBe("vs MEDIANA DNCP 24m, n=141");
    expect(formatMedianBasis(5, "seed")).toBe("vs MEDIANA SEED, n=5");
    expect(`DESVÍO ${formatDesvioPct(29)} ${formatMedianBasis(141, "dncp")}`).toBe(formatDesvioBadge(29, 141, "dncp")!);
  });

  test("no DESVÍO on a median thinner than MIN_MEDIAN_N", () => {
    expect(MIN_MEDIAN_N).toBe(5);
    const { rows } = listTenders({ ...defaultListQuery(), country: "all", pageSize: 50 }, defaultFx());
    for (const row of rows) {
      if (row.medianN == null || row.medianN < MIN_MEDIAN_N) expect(row.spreadPct).toBeNull();
    }
  });
});
