import { DatabaseSync } from "node:sqlite";
import { fold } from "@/lib/format";
import { median } from "@/lib/stats";
import { seedBenchmarks, seedMonthly, seedTenders, type BenchmarkInsert, type MonthlyInsert } from "@/lib/seed";
import { snapshotRows } from "@/lib/snapshot";
import type { MedianSource, TenderInsert } from "@/lib/types";

const globalDb = globalThis as unknown as { __dncpDb?: DatabaseSync };

function insertTender(db: DatabaseSync, row: TenderInsert, mode: "replace" | "ignore"): void {
  const search = fold(
    [row.title, row.buyer, row.ocid, row.supplierName ?? "", row.itemName ?? "", row.category, row.family].join(" "),
  );
  const verb = mode === "ignore" ? "INSERT OR IGNORE" : "INSERT OR REPLACE";
  db.prepare(
    `${verb} INTO tenders (
      id, ocid, title, buyer, category, family, status, status_details, method,
      budget_pyg, award_pyg, published_at, deadline, award_date,
      supplier_name, supplier_id, supplier_country, country, platform, source,
      unit, quantity, unit_budget_pyg, unit_award_pyg, item_name,
      convocatoria_url, tender_key, role, items_json, search_text,
      native_budget, native_award, native_currency,
      nivel5_id, unspsc_id, bidder_count
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    row.id,
    row.ocid,
    row.title,
    row.buyer,
    row.category,
    row.family,
    row.status,
    row.statusDetails,
    row.method,
    row.budgetPyg,
    row.awardPyg,
    row.publishedAt,
    row.deadline,
    row.awardDate,
    row.supplierName,
    row.supplierId,
    row.supplierCountry,
    row.country,
    row.platform,
    row.source,
    row.unit,
    row.quantity,
    row.unitBudgetPyg,
    row.unitAwardPyg,
    row.itemName,
    row.convocatoriaUrl,
    row.tenderKey,
    row.role,
    JSON.stringify(row.items),
    search,
    row.nativeBudget,
    row.nativeAward,
    row.nativeCurrency,
    row.nivel5Id,
    row.unspscId,
    row.bidderCount,
  );
}

export type MedianGroup = { family: string; unit: string; source: MedianSource; prices: number[] };

/** Unit of measure as medians compare it: "Metros cuadrados" and "metros cuadrados " are one unit. */
export const UNIT_KEY_SQL = "lower(trim(COALESCE(unit, '')))";

/**
 * The prices behind each median, keyed by family **and unit of measure** (a price per m² is never
 * compared with a price per month): DNCP awards of the last 24 months, or SEED when there are none.
 * "otros" gets no median: unclassified items are not comparable with each other.
 */
export function medianGroups(db: DatabaseSync = getDb()): Map<string, MedianGroup> {
  const cutoff = new Date(Date.now() - 24 * 30 * 86_400_000).toISOString();
  const rows = db
    .prepare(
      `SELECT family, ${UNIT_KEY_SQL} AS unit, unit_award_pyg AS price, source = 'seed' AS is_seed
       FROM tenders
       WHERE role = 'tender' AND status = 'awarded' AND country = 'PY' AND family <> 'otros'
         AND source IN ('live', 'snapshot', 'seed')
         AND unit_award_pyg IS NOT NULL AND unit_award_pyg > 0
         AND COALESCE(award_date, published_at, '') >= ?
       ORDER BY is_seed`,
    )
    .all(cutoff) as Array<{ family?: string; unit?: string; price?: number; is_seed?: number }>;
  const groups = new Map<string, MedianGroup>();
  for (const row of rows) {
    if (typeof row.family !== "string" || typeof row.price !== "number" || !Number.isFinite(row.price)) continue;
    const source: MedianSource = row.is_seed ? "seed" : "dncp";
    const unit = typeof row.unit === "string" ? row.unit : "";
    const key = `${row.family}\u0000${unit}`;
    const group = groups.get(key) ?? { family: row.family, unit, source, prices: [] };
    if (group.source === source) group.prices.push(row.price);
    groups.set(key, group);
  }
  return groups;
}

export function refreshMedians(db: DatabaseSync = getDb()): void {
  const groups = medianGroups(db);
  db.exec("DELETE FROM family_median");
  const insert = db.prepare(
    "INSERT INTO family_median (family, unit, median_pyg, n, median_source) VALUES (?, ?, ?, ?, ?)",
  );
  for (const { family, unit, source, prices } of groups.values()) {
    const mid = median(prices);
    if (mid != null) insert.run(family, unit, mid, prices.length, source);
  }
}

function insertBenchmark(db: DatabaseSync, row: BenchmarkInsert): void {
  db.prepare(
    `INSERT OR REPLACE INTO benchmarks (
      id, family, item_name, country, platform, unit, unit_price_usd,
      supplier_label, contact, lead_days, observed_on, source
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    row.id,
    row.family,
    row.itemName,
    row.country,
    row.platform,
    row.unit,
    row.unitPriceUsd,
    row.supplierLabel,
    row.contact,
    row.leadDays,
    row.observedOn,
    row.source,
  );
}

function insertMonthly(db: DatabaseSync, row: MonthlyInsert): void {
  db.prepare(
    `INSERT OR REPLACE INTO monthly_prices (family, country, month, median_usd, n, source)
     VALUES (?,?,?,?,?,?)`,
  ).run(row.family, row.country, row.month, row.medianUsd, row.n, row.source);
}

function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tenders (
      id TEXT PRIMARY KEY,
      ocid TEXT NOT NULL,
      title TEXT NOT NULL,
      buyer TEXT NOT NULL,
      category TEXT NOT NULL,
      family TEXT NOT NULL,
      status TEXT NOT NULL,
      status_details TEXT NOT NULL,
      method TEXT NOT NULL,
      budget_pyg REAL,
      award_pyg REAL,
      published_at TEXT,
      deadline TEXT,
      award_date TEXT,
      supplier_name TEXT,
      supplier_id TEXT,
      supplier_country TEXT,
      country TEXT NOT NULL,
      platform TEXT NOT NULL,
      source TEXT NOT NULL,
      unit TEXT,
      quantity REAL,
      unit_budget_pyg REAL,
      unit_award_pyg REAL,
      item_name TEXT,
      convocatoria_url TEXT,
      tender_key TEXT,
      role TEXT NOT NULL,
      items_json TEXT NOT NULL,
      search_text TEXT NOT NULL,
      native_budget REAL,
      native_award REAL,
      native_currency TEXT,
      nivel5_id TEXT,
      unspsc_id TEXT,
      bidder_count INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_tenders_status ON tenders(status);
    CREATE INDEX IF NOT EXISTS idx_tenders_family ON tenders(family);
    CREATE INDEX IF NOT EXISTS idx_tenders_published ON tenders(published_at);
    CREATE INDEX IF NOT EXISTS idx_tenders_country ON tenders(country);
    CREATE TABLE IF NOT EXISTS family_median (
      family TEXT NOT NULL,
      unit TEXT NOT NULL,
      median_pyg REAL NOT NULL,
      n INTEGER NOT NULL,
      median_source TEXT NOT NULL,
      PRIMARY KEY (family, unit)
    );
    CREATE TABLE IF NOT EXISTS benchmarks (
      id TEXT PRIMARY KEY,
      family TEXT NOT NULL,
      item_name TEXT NOT NULL,
      country TEXT NOT NULL,
      platform TEXT NOT NULL,
      unit TEXT NOT NULL,
      unit_price_usd REAL NOT NULL,
      supplier_label TEXT NOT NULL,
      contact TEXT NOT NULL,
      lead_days INTEGER NOT NULL,
      observed_on TEXT NOT NULL,
      source TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS monthly_prices (
      family TEXT NOT NULL,
      country TEXT NOT NULL,
      month TEXT NOT NULL,
      median_usd REAL NOT NULL,
      n INTEGER NOT NULL,
      source TEXT NOT NULL,
      PRIMARY KEY (family, country, month, source)
    );
    CREATE TABLE IF NOT EXISTS pliego (
      tender_key TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      finished_at TEXT NOT NULL,
      requests INTEGER NOT NULL,
      ingested INTEGER NOT NULL,
      rate_limited INTEGER NOT NULL,
      message TEXT NOT NULL
    );
  `);
}

export function upsertTenders(rows: TenderInsert[], mode: "replace" | "ignore" = "replace"): number {
  const db = getDb();
  db.exec("BEGIN");
  try {
    for (const row of rows) insertTender(db, row, mode);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return rows.length;
}

export function deleteOcids(ocids: readonly string[]): void {
  const db = getDb();
  const statement = db.prepare("DELETE FROM tenders WHERE ocid = ? AND source != 'seed'");
  db.exec("BEGIN");
  try {
    for (const ocid of ocids) statement.run(ocid);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Cap unbounded :memory: tables after sync so the process footprint stays bounded. */
export function pruneMemoryCache(db: DatabaseSync = getDb()): void {
  db.exec(`
    DELETE FROM sync_log
    WHERE id NOT IN (SELECT id FROM sync_log ORDER BY id DESC LIMIT 50);
    DELETE FROM tenders
    WHERE source = 'live'
      AND rowid NOT IN (
        SELECT rowid FROM tenders
        WHERE source = 'live'
        ORDER BY COALESCE(award_date, published_at, '') DESC, rowid DESC
        LIMIT 2000
      );
    DELETE FROM pliego
    WHERE tender_key NOT IN (
      SELECT tender_key FROM pliego ORDER BY fetched_at DESC LIMIT 200
    );
  `);
}

export function getDb(): DatabaseSync {
  if (globalDb.__dncpDb) return globalDb.__dncpDb;
  const db = new DatabaseSync(":memory:");
  migrate(db);
  const rows = [...seedTenders(), ...snapshotRows()];
  db.exec("BEGIN");
  try {
    for (const row of rows) insertTender(db, row, "replace");
    for (const row of seedBenchmarks()) insertBenchmark(db, row);
    for (const row of seedMonthly()) insertMonthly(db, row);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  refreshMedians(db);
  globalDb.__dncpDb = db;
  return db;
}
