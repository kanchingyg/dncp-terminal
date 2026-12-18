import { describe, expect, test } from "bun:test";
import { getDb, pruneMemoryCache, upsertTenders } from "@/lib/db";
import { defaultFx } from "@/lib/fx";
import { defaultListQuery } from "@/lib/list-query";
import { parsePncpPage } from "@/lib/parse-ocds";
import { displayPartyName, maskContactText } from "@/lib/pii";
import { listTenders } from "@/lib/queries";
import type { TenderInsert } from "@/lib/types";

function openBrlRow(overrides: Partial<TenderInsert> = {}): TenderInsert {
  return {
    id: "pncp-open-1",
    ocid: "BR-OPEN-1",
    title: "Open BRL notice",
    buyer: "Órgão",
    category: "PNCP",
    family: "informatica",
    status: "open",
    statusDetails: "Divulgada",
    method: "Pregão",
    budgetPyg: null,
    awardPyg: null,
    publishedAt: "2026-06-01T00:00:00Z",
    deadline: "2026-06-15T00:00:00Z",
    awardDate: null,
    supplierName: null,
    supplierId: null,
    supplierCountry: null,
    country: "BR",
    platform: "PNCP",
    source: "live",
    unit: "UN",
    quantity: 10,
    unitBudgetPyg: null,
    unitAwardPyg: null,
    itemName: "Notebook",
    convocatoriaUrl: null,
    tenderKey: null,
    role: "tender",
    items: [],
    nativeBudget: 5000,
    nativeAward: null,
    nativeCurrency: "BRL",
    nivel5Id: null,
    unspscId: null,
    bidderCount: null,
    ...overrides,
  };
}

describe("Engineer Pass 1 · BRL/UYU unit budget + PNCP currency", () => {
  test("open BRL rows expose unitBudgetPyg from native_budget", () => {
    upsertTenders([openBrlRow()], "replace");
    const page = listTenders(
      { ...defaultListQuery(), country: "BR", q: "Open BRL", pageSize: 10 },
      defaultFx(),
    );
    const row = page.rows.find((item) => item.id === "pncp-open-1");
    expect(row).toBeTruthy();
    expect(row?.unitBudgetPyg).not.toBeNull();
    expect(row?.unitBudgetPyg).toBeGreaterThan(0);
    expect(row?.budgetPyg).toBeGreaterThan(0);
  });

  test("PNCP awarded without estimate still sets nativeCurrency BRL", () => {
    const rows = parsePncpPage(
      {
        data: [
          {
            numeroControlePNCP: "12345678000195-1-000099/2026",
            objetoCompra: "Homologado sem estimado",
            orgaoEntidade: { razaoSocial: "Org", cnpj: "12345678000195" },
            anoCompra: 2026,
            sequencialCompra: 99,
            valorTotalHomologado: 1234.5,
            situacaoCompraNome: "Homologada",
            modalidadeNome: "Pregão",
            dataPublicacaoPncp: "2026-01-01",
          },
        ],
      },
      "2026-01-02T00:00:00Z",
    );
    expect(rows[0]?.nativeCurrency).toBe("BRL");
    expect(rows[0]?.nativeAward).toBe(1234.5);
    expect(rows[0]?.nativeBudget).toBeNull();
  });
});

describe("foreign lots without a quantity", () => {
  test("have no unit price and no DESVÍO", () => {
    upsertTenders([openBrlRow({ id: "pncp-no-qty", title: "Lote sin cantidad", quantity: null, nativeBudget: 9_000_000 })], "replace");
    const row = listTenders({ ...defaultListQuery(), country: "BR", q: "Lote sin cantidad" }, defaultFx()).rows[0];
    expect(row?.budgetPyg).toBeGreaterThan(0);
    expect([row?.unitBudgetPyg, row?.spreadPct]).toEqual([null, null]);
  });
});

describe("deadlines", () => {
  test("a live call past its deadline is closed, in the row and in the filter", () => {
    const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    upsertTenders([
      openBrlRow({ id: "past", title: "Plazo prueba", deadline: at(-1) }),
      openBrlRow({ id: "future", title: "Plazo prueba", deadline: at(1) }),
      openBrlRow({ id: "none", title: "Plazo prueba", deadline: null }),
    ], "replace");
    const ids = (status: "open" | "closed") =>
      listTenders({ ...defaultListQuery(), country: "BR", q: "Plazo prueba", status }, defaultFx())
        .rows.map((row) => `${row.id}:${row.status}`).sort();
    expect(ids("open")).toEqual(["future:open", "none:open"]);
    expect(ids("closed")).toEqual(["past:closed"]);
  });

  test("sorting by deadline puts the next one to close first", () => {
    const page = listTenders({ ...defaultListQuery(), country: "BR", q: "Plazo prueba", sort: "deadline", dir: "asc" }, defaultFx());
    expect(page.rows.map((row) => row.id)).toEqual(["future", "past", "none"]);
  });
});

describe("Engineer Pass 1 · memory prune", () => {
  test("pruneMemoryCache caps sync_log, live tenders, and pliego", () => {
    const db = getDb();
    for (let i = 0; i < 60; i += 1) {
      db.prepare(
        `INSERT INTO sync_log (finished_at, requests, ingested, rate_limited, message) VALUES (?, 0, 0, 0, ?)`,
      ).run(`2026-01-01T00:00:${String(i).padStart(2, "0")}Z`, `log-${i}`);
    }
    const live: TenderInsert[] = Array.from({ length: 30 }, (_, i) =>
      openBrlRow({
        id: `live-prune-${i}`,
        ocid: `ocds-live-${i}`,
        title: `Live prune ${i}`,
        publishedAt: `2026-0${(i % 9) + 1}-01T00:00:00Z`,
      }),
    );
    upsertTenders(live, "replace");
    for (let i = 0; i < 10; i += 1) {
      db.prepare(`INSERT OR REPLACE INTO pliego (tender_key, status, summary_json, fetched_at) VALUES (?,?,?,?)`).run(
        `key-${i}`,
        "ok",
        "{}",
        `2026-01-01T00:${String(i).padStart(2, "0")}:00Z`,
      );
    }
    pruneMemoryCache(db);
    const syncCount = (db.prepare(`SELECT COUNT(*) AS n FROM sync_log`).get() as { n: number }).n;
    expect(syncCount).toBeLessThanOrEqual(50);
    const liveCount = (
      db.prepare(`SELECT COUNT(*) AS n FROM tenders WHERE source = 'live'`).get() as { n: number }
    ).n;
    expect(liveCount).toBeLessThanOrEqual(2000);
    const pliegoCount = (db.prepare(`SELECT COUNT(*) AS n FROM pliego`).get() as { n: number }).n;
    expect(pliegoCount).toBeLessThanOrEqual(200);
  });
});

describe("Engineer Pass 1 · corporate RUC in party names", () => {
  test("does not turn ACME S.A. RUC 80012345-6 into a CI omission", () => {
    const name = "ACME S.A. RUC 80012345-6";
    expect(maskContactText(name)).toBe(name);
    expect(displayPartyName(name)).toBe(name);
  });
});
