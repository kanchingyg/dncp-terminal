import { describe, expect, test } from "bun:test";
import { readBodyLimited } from "@/lib/fetch-safe";
import { sameOriginWrite, readJsonBody } from "@/lib/http";
import { DEFAULT_PYG_PER_USD, pygToUsd, safeHttps } from "@/lib/format";
import { landedCost } from "@/lib/landed";
import {
  bidderCountFromRelease,
  parseArceRss,
  parseComprasMaterialPage,
  parsePncpPage,
} from "@/lib/parse-ocds";
import { displayPartyName, maskContactText, maskSupplierId } from "@/lib/pii";
import {
  formatDesvioBadge,
  formatOferenteUnico,
  median,
  quantile,
  spreadAssessment,
} from "@/lib/stats";
import { catmatCodesForFamily } from "@/lib/taxonomy";

describe("P0-1 SSRF / ReDoS ARCE RSS", () => {
  test("splits items linearly, strips CDATA, rejects foreign hosts, caps at 50", () => {
    const evil = Array.from({ length: 60 }, (_, i) => {
      if (i === 3) {
        return `<item><guid><![CDATA[adjudicacion-evil]]></guid><link>https://evil.example/ocds/x</link></item>`;
      }
      return `<item><guid>adjudicacion-${i}</guid><link>https://www.comprasestatales.gub.uy/ocds/release/adjudicacion-${i}</link></item>`;
    }).join("");
    const xml = `<?xml version="1.0"?><rss><channel>${evil}</channel></rss>`;
    const items = parseArceRss(xml);
    expect(items.length).toBe(50);
    expect(items.every((item) => item.link.startsWith("https://www.comprasestatales.gub.uy/ocds/"))).toBe(true);
    expect(items.some((item) => item.releaseId === "adjudicacion-evil")).toBe(false);
  });

  test("rejects non-/ocds/ paths even on the allowlisted host", () => {
    const xml = `<?xml version="1.0"?><rss><channel>
      <item><guid>adjudicacion-1</guid><link>https://www.comprasestatales.gub.uy/admin</link></item>
      <item><guid>adjudicacion-2</guid><link>https://www.comprasestatales.gub.uy/ocds/release/adjudicacion-2</link></item>
    </channel></rss>`;
    const items = parseArceRss(xml);
    expect(items).toHaveLength(1);
    expect(items[0]?.releaseId).toBe("adjudicacion-2");
  });
});

describe("P0-2 PII Ley 7593/2025", () => {
  test("masks dotted CI, C.I./Nº labels, short PY RUC, and CPF", () => {
    expect(maskContactText("C.I. Nº 1.234.567")).toContain("[CI omitted]");
    expect(maskContactText("CI N° 12.345.678-9")).toContain("[CI omitted]");
    expect(maskContactText("doc 4.567.890")).toContain("[CI omitted]");
    expect(maskSupplierId("PY-RUC-1234567-8")).toBe("PY-RUC-[omitted]");
    expect(maskSupplierId("PY-RUC-80003128-8")).toBe("PY-RUC-80003128-8");
    expect(maskSupplierId("12345678901")).toBe("[CPF omitted]");
    expect(maskSupplierId("CNPJ 12345678901")).toBe("[CPF omitted]");
    expect(maskSupplierId("12345678000195")).toBe("CNPJ 12345678000195");
  });

  test("does not treat RUC alone as a legal-entity hint; strips noise before name check", () => {
    expect(displayPartyName("Juan Perez (RUC)")).toMatch(/J· Perez/);
    expect(displayPartyName("Demo Farma S.A.")).toBe("Demo Farma S.A.");
    expect(displayPartyName("n/a Maria Lopez")).toMatch(/M· Lopez/);
  });
});

describe("P1-2 body / response limits", () => {
  test("readBodyLimited rejects oversized POST bodies with a hard cap", async () => {
    const big = "x".repeat(2500);
    const request = new Request("http://localhost/api/sync", {
      method: "POST",
      body: big,
      headers: { "content-type": "text/plain", "content-length": String(big.length) },
    });
    const limited = await readBodyLimited(request, 2000);
    expect(limited.ok).toBe(false);
    const jsonBody = await readJsonBody(
      new Request("http://localhost/api/sync", {
        method: "POST",
        body: big,
        headers: { "content-length": String(big.length) },
      }),
      2000,
    );
    expect(jsonBody.ok).toBe(false);
    if (!jsonBody.ok) expect(jsonBody.response.status).toBe(413);
  });
});

describe("P1-1 CSRF sameOriginWrite", () => {
  test("requires Origin host to match Host", () => {
    const good = new Request("http://localhost:3000/api/sync", {
      method: "POST",
      headers: { origin: "http://localhost:3000", host: "localhost:3000" },
    });
    const bad = new Request("http://localhost:3000/api/sync", {
      method: "POST",
      headers: { origin: "https://evil.example", host: "localhost:3000" },
    });
    const nullOrigin = new Request("http://localhost:3000/api/sync", {
      method: "POST",
      headers: { origin: "null", host: "localhost:3000" },
    });
    expect(sameOriginWrite(good)).toBe(true);
    expect(sameOriginWrite(bad)).toBe(false);
    expect(sameOriginWrite(nullOrigin)).toBe(false);
  });

  test("trusts sec-fetch-site same-origin / none", () => {
    const req = new Request("http://localhost:3000/api/sync", {
      method: "POST",
      headers: { "sec-fetch-site": "same-origin", origin: "https://evil.example", host: "localhost:3000" },
    });
    expect(sameOriginWrite(req)).toBe(true);
  });
});

describe("P1-3 Compras.gov.br unit price stored as lot total", () => {
  test("nativeAward is unit × qty so queries divide once", () => {
    const rows = parseComprasMaterialPage(
      {
        resultado: [
          {
            precoUnitario: 100,
            quantidade: 5,
            codigoItemCatalogo: "366890",
            idCompra: "C1",
            descricaoItem: "Mesa escritório",
            nomeUasg: "UASG",
            niFornecedor: "12345678901",
            dataCompra: "2026-01-01",
          },
        ],
      },
      "mobiliario",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.nativeAward).toBe(500);
    expect(rows[0]?.quantity).toBe(5);
    expect(rows[0]?.bidderCount).toBeNull();
    expect(rows[0]?.supplierId).toBe("[CPF omitted]");
  });
});

describe("P1-4 bidderCount", () => {
  test("uses numberOfTenderers, then tenderer parties, never award winners alone", () => {
    expect(
      bidderCountFromRelease({}, { numberOfTenderers: 4 }),
    ).toBe(4);
    expect(
      bidderCountFromRelease(
        {
          parties: [
            { name: "A", roles: ["tenderer"] },
            { name: "B", roles: ["tenderer"] },
            { name: "C", roles: ["supplier"] },
          ],
        },
        {},
      ),
    ).toBe(2);
    expect(
      bidderCountFromRelease(
        {
          awards: [{ suppliers: [{ name: "Only Winner" }] }],
        },
        {},
      ),
    ).toBeNull();
    expect(formatOferenteUnico(null)).toBeNull();
    expect(formatOferenteUnico(1)).toBe("OFERENTE ÚNICO 1/1");
    expect(formatOferenteUnico(3)).toBeNull();
  });
});

describe("P1-5 NaN / Infinity guards", () => {
  test("landedCost and pygToUsd reject non-finite inputs", () => {
    expect(
      landedCost({
        unitFobUsd: Number.NaN,
        quantity: 1,
        freightUsd: 0,
        insuranceRate: 0,
        despachoRate: 0,
        ivaRate: 0.1,
        pygPerUsd: DEFAULT_PYG_PER_USD,
      }),
    ).toBeNull();
    expect(pygToUsd(Number.POSITIVE_INFINITY, DEFAULT_PYG_PER_USD)).toBeNull();
    expect(pygToUsd(1000, 0)).toBeNull();
    expect(pygToUsd(6279, DEFAULT_PYG_PER_USD)).toBe(1);
  });
});

describe("P1-6 median seed badge", () => {
  test("seed medians never use MEDIANA DNCP 24m wording", () => {
    expect(formatDesvioBadge(10, 3, "seed")).toBe("DESVÍO +10.0% vs MEDIANA SEED, n=3");
    expect(formatDesvioBadge(10, 3, "dncp")).toBe("DESVÍO +10.0% vs MEDIANA DNCP 24m, n=3");
  });
});

describe("P2 safeHttps / PNCP encode / stats / qty / CATMAT", () => {
  test("safeHttps drops non-https", () => {
    expect(safeHttps("https://www.contrataciones.gov.py/x")).toContain("https://");
    expect(safeHttps("http://evil.example")).toBeNull();
    expect(safeHttps("javascript:alert(1)")).toBeNull();
  });

  test("PNCP builds encoded https links only for valid CNPJ/year/seq", () => {
    const rows = parsePncpPage(
      {
        data: [
          {
            numeroControlePNCP: "12345678000195-1-000001/2026",
            objetoCompra: "Serviço",
            orgaoEntidade: { razaoSocial: "Org", cnpj: "12345678000195" },
            anoCompra: 2026,
            sequencialCompra: 1,
            valorTotalEstimado: 10,
            situacaoCompraNome: "Divulgada",
            modalidadeNome: "Pregão",
            dataPublicacaoPncp: "2026-01-01",
          },
        ],
      },
      "2026-01-02T00:00:00Z",
    );
    expect(rows[0]?.convocatoriaUrl).toBe(
      "https://pncp.gov.br/app/editais/12345678000195/2026/1",
    );
  });

  test("median/quantile ignore non-finite and clamp q", () => {
    expect(median([1, Number.NaN, 3, Number.POSITIVE_INFINITY, 2])).toBe(2);
    expect(quantile([1, 2, 3, 4], -1)).toBe(1);
    expect(quantile([1, 2, 3, 4], 2)).toBe(4);
    expect(spreadAssessment(Number.NaN, 100).pct).toBeNull();
  });

  test("CATMAT map returns empty for unmapped families", () => {
    expect(catmatCodesForFamily("mobiliario").length).toBeGreaterThan(0);
    expect(catmatCodesForFamily("combustibles")).toEqual([]);
    expect(catmatCodesForFamily("otros")).toEqual([]);
  });

  test("decodeURIComponent URIError is catchable for tender ids", () => {
    expect(() => decodeURIComponent("%E0%A4%A")).toThrow(URIError);
  });
});
