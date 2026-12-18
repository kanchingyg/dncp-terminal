import { familyLabel } from "@/lib/families";
import { likeContains, pygToUsd, safeHttps } from "@/lib/format";
import { asArray } from "@/lib/json";
import { getDb, medianGroups } from "@/lib/db";
import { displayPartyName, maskSupplierId } from "@/lib/pii";
import { median, MIN_MEDIAN_N, plazoDays, quantile, spreadAssessment } from "@/lib/stats";
import type {
  BenchmarkDto,
  Country,
  FamilyStat,
  FxQuote,
  LineItem,
  ListQuery,
  MedianSource,
  MetaDto,
  PageDto,
  SeriesPoint,
  SourceKind,
  SupplierDto,
  TenderDto,
  TenderStatus,
} from "@/lib/types";
import { isCountry, isSource } from "@/lib/types";
import type { SortKey } from "@/lib/types";

type SqlRow = Record<string, unknown>;

function num(row: SqlRow, key: string): number | null {
  const value = row[key];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  return null;
}

function str(row: SqlRow, key: string): string | null {
  const value = row[key];
  return typeof value === "string" ? value : null;
}

function asStatus(value: string | null): TenderStatus {
  if (value === "open" || value === "awarded" || value === "closed") return value;
  return "closed";
}

function asSource(value: string | null): SourceKind {
  if (value && isSource(value)) return value;
  return "seed";
}

function asCountry(value: string | null): Country {
  if (value && isCountry(value)) return value;
  return "PY";
}

function effectivePyg(native: number | null, pyg: number | null, currency: string | null, fx: FxQuote): number | null {
  if (currency === "BRL" && native != null && fx.brlPerUsd > 0) {
    return (native / fx.brlPerUsd) * fx.pygPerUsd;
  }
  if (currency === "UYU" && native != null && fx.uyuPerUsd > 0) {
    return (native / fx.uyuPerUsd) * fx.pygPerUsd;
  }
  return pyg;
}

function recordUrl(ocid: string, platform: string, convocatoriaUrl: string | null): string | null {
  if (convocatoriaUrl) return safeHttps(convocatoriaUrl);
  if (platform === "DNCP" && /^ocds-[A-Za-z0-9-]+$/.test(ocid)) {
    return safeHttps(
      `https://www.contrataciones.gov.py/datos/api/v3/doc/ocds/record/${encodeURIComponent(ocid)}`,
    );
  }
  if (platform === "ARCE" && /^[\w.-]{4,80}$/.test(ocid)) {
    const releaseId = ocid.startsWith("ocds-yfs5dr-")
      ? `adjudicacion-${ocid.slice("ocds-yfs5dr-".length)}`
      : ocid;
    return safeHttps(`https://www.comprasestatales.gub.uy/ocds/release/${encodeURIComponent(releaseId)}`);
  }
  return null;
}

function asMedianSource(value: string | null): MedianSource | null {
  if (value === "dncp" || value === "seed") return value;
  return null;
}

function parseItems(raw: string | null): LineItem[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return asArray(parsed).flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const record = item as Record<string, unknown>;
      const description = typeof record.description === "string" ? record.description : "Ítem";
      return [
        {
          description,
          quantity: typeof record.quantity === "number" ? record.quantity : null,
          unit: typeof record.unit === "string" ? record.unit : null,
          unitPricePyg: typeof record.unitPricePyg === "number" ? record.unitPricePyg : null,
          classificationId: typeof record.classificationId === "string" ? record.classificationId : null,
          nivel5Id: typeof record.nivel5Id === "string" ? record.nivel5Id : null,
          unspscId: typeof record.unspscId === "string" ? record.unspscId : null,
        },
      ];
    });
  } catch {
    return [];
  }
}

function fxSortParams(fx: FxQuote): number[] {
  const { brlPerUsd, uyuPerUsd, pygPerUsd } = fx;
  return [
    brlPerUsd,
    uyuPerUsd,
    pygPerUsd,
    brlPerUsd,
    uyuPerUsd,
    pygPerUsd,
    brlPerUsd,
    pygPerUsd,
    uyuPerUsd,
    pygPerUsd,
    brlPerUsd,
    pygPerUsd,
    uyuPerUsd,
    pygPerUsd,
  ];
}

/** An open call stops being open at its deadline. SEED dates are synthetic, so they stay as they are. */
const STATUS_SQL = `CASE
      WHEN t.status = 'open' AND t.source != 'seed' AND datetime(t.deadline) < datetime('now') THEN 'closed'
      ELSE t.status
    END`;

/** Compras.gov.br rows without a quantity store the unit price itself; elsewhere a lot total is not a unit price. */
const UNIT_PRICE_PLATFORM = "Compras.gov.br";

/** Unit price in PYG for BRL/UYU lots (÷ qty, NULL when unknown), else stored unit columns. */
const UNIT_COMPARE_SQL = `CASE
      WHEN t.native_currency IN ('BRL', 'UYU')
        AND t.status = 'awarded'
        AND t.native_award IS NOT NULL
      THEN (
        CASE WHEN t.quantity IS NOT NULL AND t.quantity > 0 THEN t.native_award / t.quantity WHEN t.platform = '${UNIT_PRICE_PLATFORM}' THEN t.native_award END
      ) / (CASE WHEN t.native_currency = 'BRL' THEN ? ELSE ? END) * ?
      WHEN t.native_currency IN ('BRL', 'UYU')
        AND t.native_budget IS NOT NULL
      THEN (
        CASE WHEN t.quantity IS NOT NULL AND t.quantity > 0 THEN t.native_budget / t.quantity END
      ) / (CASE WHEN t.native_currency = 'BRL' THEN ? ELSE ? END) * ?
      ELSE COALESCE(t.unit_award_pyg, t.unit_budget_pyg)
    END`;

function toDto(row: SqlRow, fx: FxQuote): TenderDto {
  const currency = str(row, "native_currency");
  const budgetPyg = effectivePyg(num(row, "native_budget"), num(row, "budget_pyg"), currency, fx);
  const awardPyg = effectivePyg(num(row, "native_award"), num(row, "award_pyg"), currency, fx);
  let unitBudgetPyg = num(row, "unit_budget_pyg");
  let unitAwardPyg = num(row, "unit_award_pyg");
  const status = asStatus(str(row, "current_status"));
  if (currency === "BRL" || currency === "UYU") {
    const nativeLot =
      status === "awarded"
        ? num(row, "native_award")
        : (num(row, "native_budget") ?? num(row, "native_award"));
    const qty = num(row, "quantity");
    const unitNative =
      nativeLot != null && qty != null && qty > 0
        ? nativeLot / qty
        : str(row, "platform") === UNIT_PRICE_PLATFORM
          ? nativeLot
          : null;
    const converted = effectivePyg(unitNative, null, currency, fx);
    if (converted != null) {
      if (status === "awarded") unitAwardPyg = converted;
      else unitBudgetPyg = converted;
    }
  }
  const medianPyg = num(row, "median_pyg");
  const medianN = num(row, "median_n");
  const medianSource = asMedianSource(str(row, "median_source"));
  const compare = status === "awarded" ? (unitAwardPyg ?? unitBudgetPyg) : unitBudgetPyg;
  const spread =
    medianN != null && medianN >= MIN_MEDIAN_N ? spreadAssessment(compare, medianPyg) : { pct: null, label: null };
  const family = str(row, "family") ?? "otros";
  const ocid = str(row, "ocid") ?? "";
  const platform = str(row, "platform") ?? "";
  const convocatoriaUrl = safeHttps(str(row, "convocatoria_url"));
  const publishedAt = str(row, "published_at");
  const deadline = str(row, "deadline");
  return {
    id: str(row, "id") ?? "",
    ocid,
    title: str(row, "title") ?? "",
    buyer: str(row, "buyer") ?? "",
    category: str(row, "category") ?? "",
    family,
    familyLabel: familyLabel(family),
    status,
    statusDetails: str(row, "status_details") ?? "",
    method: str(row, "method") ?? "",
    budgetPyg,
    awardPyg,
    budgetUsd: pygToUsd(budgetPyg, fx.pygPerUsd),
    awardUsd: pygToUsd(awardPyg, fx.pygPerUsd),
    publishedAt,
    deadline,
    awardDate: str(row, "award_date"),
    supplierName: displayPartyName(str(row, "supplier_name"), str(row, "supplier_id")),
    supplierId: maskSupplierId(str(row, "supplier_id")),
    country: asCountry(str(row, "country")),
    platform,
    source: asSource(str(row, "source")),
    unit: str(row, "unit"),
    quantity: num(row, "quantity"),
    unitBudgetPyg,
    unitAwardPyg,
    unitBudgetUsd: pygToUsd(unitBudgetPyg, fx.pygPerUsd),
    unitAwardUsd: pygToUsd(unitAwardPyg, fx.pygPerUsd),
    itemName: str(row, "item_name"),
    convocatoriaUrl,
    tenderKey: str(row, "tender_key"),
    spreadPct: spread.pct,
    spreadLabel: spread.label,
    medianPyg,
    medianN,
    medianSource,
    nivel5Id: str(row, "nivel5_id"),
    unspscId: str(row, "unspsc_id"),
    bidderCount: num(row, "bidder_count"),
    plazoDays: plazoDays(publishedAt, deadline),
    recordUrl: recordUrl(ocid, platform, convocatoriaUrl),
  };
}

function orderClause(sort: SortKey, dir: "asc" | "desc"): string {
  const direction = dir === "asc" ? "ASC" : "DESC";
  switch (sort) {
    case "published":
      return `COALESCE(published_at, '') ${direction}`;
    case "deadline":
      // Ascending means "closing soonest": upcoming deadlines first, then past ones.
      return dir === "asc"
        ? `deadline IS NULL, datetime(deadline) < datetime('now'), datetime(deadline) ASC`
        : `deadline IS NULL, datetime(deadline) DESC`;
    case "budget":
      return `sort_budget IS NULL, sort_budget ${direction}`;
    case "award":
      return `sort_award IS NULL, sort_award ${direction}`;
    case "spread":
      return `spread_pct IS NULL, spread_pct ${direction}`;
    default: {
      const exhaustive: never = sort;
      return exhaustive;
    }
  }
}

const SELECT_BODY = `
  SELECT
    inner_row.*,
    CASE
      WHEN inner_row.median_pyg > 0 AND inner_row.unit_compare_pyg > 0 AND inner_row.median_n >= ${MIN_MEDIAN_N}
      THEN (inner_row.unit_compare_pyg - inner_row.median_pyg) * 100.0 / inner_row.median_pyg
      ELSE NULL
    END AS spread_pct
  FROM (
    SELECT
      t.*,
      ${STATUS_SQL} AS current_status,
      m.median_pyg AS median_pyg,
      m.n AS median_n,
      m.median_source AS median_source,
      ${UNIT_COMPARE_SQL} AS unit_compare_pyg,
      CASE
        WHEN t.native_currency = 'BRL' AND t.native_budget IS NOT NULL THEN t.native_budget / ? * ?
        WHEN t.native_currency = 'UYU' AND t.native_budget IS NOT NULL THEN t.native_budget / ? * ?
        ELSE t.budget_pyg
      END AS sort_budget,
      CASE
        WHEN t.native_currency = 'BRL' AND t.native_award IS NOT NULL THEN t.native_award / ? * ?
        WHEN t.native_currency = 'UYU' AND t.native_award IS NOT NULL THEN t.native_award / ? * ?
        ELSE t.award_pyg
      END AS sort_award
    FROM tenders t
    -- Same family and unit; real (LIVE/SNAP/REF) rows never compare with a synthetic SEED median.
    LEFT JOIN family_median m ON m.family = t.family
      AND m.unit = lower(trim(COALESCE(t.unit, '')))
      AND (m.median_source <> 'seed' OR t.source = 'seed')
`;

function whereParts(query: ListQuery): { sql: string; params: Array<string | number | null> } {
  const parts = ["t.role = 'tender'"];
  const params: Array<string | number | null> = [];
  if (query.status !== "all") {
    parts.push(`${STATUS_SQL} = ?`);
    params.push(query.status);
  }
  if (query.family !== "all") {
    parts.push("t.family = ?");
    params.push(query.family);
  }
  if (query.source !== "all") {
    parts.push("t.source = ?");
    params.push(query.source);
  }
  if (query.country !== "all") {
    parts.push("t.country = ?");
    params.push(query.country);
  }
  if (query.q.trim()) {
    parts.push("t.search_text LIKE ? ESCAPE '\\'");
    params.push(likeContains(query.q));
  }
  return { sql: parts.join(" AND "), params };
}

export function listTenders(query: ListQuery, fx: FxQuote): PageDto<TenderDto> {
  const db = getDb();
  const where = whereParts(query);
  const fxParams = fxSortParams(fx);
  const countRow = db.prepare(`SELECT COUNT(*) AS n FROM tenders t WHERE ${where.sql}`).get(...where.params) as
    | SqlRow
    | undefined;
  const total = num(countRow ?? {}, "n") ?? 0;
  const offset = (query.page - 1) * query.pageSize;
  const rows = db
    .prepare(
      `${SELECT_BODY} WHERE ${where.sql}) AS inner_row ORDER BY ${orderClause(query.sort, query.dir)} LIMIT ? OFFSET ?`,
    )
    .all(...fxParams, ...where.params, query.pageSize, offset) as SqlRow[];
  return {
    rows: rows.map((row) => toDto(row, fx)),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export function getTender(id: string, fx: FxQuote): { tender: TenderDto; items: LineItem[] } | null {
  const db = getDb();
  const fxParams = fxSortParams(fx);
  const row = db
    .prepare(`${SELECT_BODY} WHERE t.id = ?) AS inner_row`)
    .get(...fxParams, id) as SqlRow | undefined;
  if (!row) return null;
  return { tender: toDto(row, fx), items: parseItems(str(row, "items_json")) };
}

export function listBenchmarks(family: string): BenchmarkDto[] {
  const rows = getDb()
    .prepare(
      `SELECT id, family, item_name, country, platform, unit, unit_price_usd, supplier_label, contact, lead_days, observed_on, source
       FROM benchmarks WHERE family = ? ORDER BY country`,
    )
    .all(family) as SqlRow[];
  return rows.flatMap((row) => {
    const country = str(row, "country");
    if (!country || !isCountry(country)) return [];
    const source = asSource(str(row, "source"));
    return [
      {
        id: str(row, "id") ?? "",
        family: str(row, "family") ?? family,
        itemName: str(row, "item_name") ?? "",
        country,
        platform: str(row, "platform") ?? "",
        unit: str(row, "unit") ?? "",
        unitPriceUsd: num(row, "unit_price_usd") ?? 0,
        supplierLabel: str(row, "supplier_label") ?? "",
        contact: str(row, "contact") ?? "",
        leadDays: num(row, "lead_days") ?? 0,
        observedOn: str(row, "observed_on") ?? "",
        source,
      },
    ];
  });
}

export function listSeries(family: string, fx: FxQuote): SeriesPoint[] {
  const reference = getDb()
    .prepare(
      `SELECT family, country, month, median_usd, n, source FROM monthly_prices WHERE family = ? ORDER BY month, country`,
    )
    .all(family) as SqlRow[];
  const points: SeriesPoint[] = reference.flatMap((row) => {
    const country = str(row, "country");
    if (!country || !isCountry(country)) return [];
    return [
      {
        family,
        country,
        month: str(row, "month") ?? "",
        medianUsd: num(row, "median_usd") ?? 0,
        n: num(row, "n") ?? 0,
        source: "reference" as const,
      },
    ];
  });
  const awards = getDb()
    .prepare(
      `SELECT substr(award_date, 1, 7) AS month, unit_award_pyg AS price
       FROM tenders
       WHERE family = ? AND role = 'tender' AND status = 'awarded' AND country = 'PY'
         AND unit_award_pyg > 0 AND award_date IS NOT NULL`,
    )
    .all(family) as SqlRow[];
  const groups = new Map<string, number[]>();
  for (const row of awards) {
    const month = str(row, "month");
    const price = num(row, "price");
    if (!month || price == null) continue;
    const list = groups.get(month) ?? [];
    list.push(price);
    groups.set(month, list);
  }
  for (const [month, prices] of groups) {
    if (prices.length < 3) continue;
    const mid = median(prices);
    const usd = pygToUsd(mid, fx.pygPerUsd);
    if (usd == null) continue;
    points.push({ family, country: "PY", month, medianUsd: usd, n: prices.length, source: "dataset" });
  }
  return points;
}

export function familyStats(): FamilyStat[] {
  const stats: FamilyStat[] = [];
  for (const { family, unit, source, prices } of medianGroups().values()) {
    const mid = median(prices);
    let alto = 0;
    let extremo = 0;
    for (const price of prices) {
      const spread = spreadAssessment(price, mid);
      if (spread.label === "desvio_alto" || spread.label === "desvio_extremo") alto += 1;
      if (spread.label === "desvio_extremo") extremo += 1;
    }
    stats.push({
      family,
      unit,
      label: familyLabel(family),
      n: prices.length,
      medianSource: source,
      medianPyg: mid,
      p25Pyg: quantile(prices, 0.25),
      p75Pyg: quantile(prices, 0.75),
      desvioAlto: alto,
      desvioExtremo: extremo,
    });
  }
  stats.sort((a, b) => b.n - a.n);
  return stats;
}

export function listSuppliers(q: string, page: number, pageSize: number, fx: FxQuote): PageDto<SupplierDto> {
  const db = getDb();
  const like = q.trim() ? likeContains(q) : "";
  const filter = q.trim() ? "AND search_text LIKE ? ESCAPE '\\'" : "";
  const filterParams = q.trim() ? [like] : [];
  const fxPair = [fx.brlPerUsd, fx.pygPerUsd, fx.uyuPerUsd, fx.pygPerUsd];
  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS n FROM (
         SELECT supplier_name
         FROM tenders
         WHERE supplier_name IS NOT NULL AND supplier_name != '' ${filter}
         GROUP BY supplier_name
         HAVING SUM(CASE WHEN role = 'tender' AND status = 'awarded' THEN 1 ELSE 0 END) > 0
       )`,
    )
    .get(...filterParams) as SqlRow | undefined;
  const total = num(countRow ?? {}, "n") ?? 0;
  const rows = db
    .prepare(
      `SELECT
         supplier_name AS name,
         MAX(supplier_id) AS supplier_id,
         MAX(CASE WHEN supplier_country IS NOT NULL THEN supplier_country END) AS country,
         SUM(CASE WHEN role = 'tender' AND status = 'awarded' THEN 1 ELSE 0 END) AS wins,
         SUM(CASE WHEN role = 'bid' OR (role = 'tender' AND status = 'awarded') THEN 1 ELSE 0 END) AS bids,
         SUM(CASE WHEN role = 'tender' AND status = 'awarded' THEN COALESCE(
           CASE
             WHEN native_currency = 'BRL' AND native_award IS NOT NULL THEN native_award / ? * ?
             WHEN native_currency = 'UYU' AND native_award IS NOT NULL THEN native_award / ? * ?
             ELSE award_pyg
           END
         , 0) ELSE 0 END) AS volume_pyg,
         GROUP_CONCAT(DISTINCT CASE WHEN role = 'tender' THEN family END) AS categories,
         GROUP_CONCAT(DISTINCT country) AS footprint,
         GROUP_CONCAT(DISTINCT source) AS sources
       FROM tenders
       WHERE supplier_name IS NOT NULL AND supplier_name != '' ${filter}
       GROUP BY supplier_name
       HAVING wins > 0
       ORDER BY volume_pyg DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...fxPair, ...filterParams, pageSize, (page - 1) * pageSize) as SqlRow[];
  return {
    rows: rows.map((row) => {
      const wins = num(row, "wins") ?? 0;
      const bids = num(row, "bids") ?? wins;
      const volumePyg = num(row, "volume_pyg") ?? 0;
      const categories = (str(row, "categories") ?? "").split(",").map((part) => part.trim()).filter(Boolean);
      const footprint = (str(row, "footprint") ?? "").split(",").map((part) => part.trim()).filter(Boolean);
      const sources = (str(row, "sources") ?? "")
        .split(",")
        .map((part) => part.trim())
        .filter(isSource);
      return {
        name: displayPartyName(str(row, "name"), str(row, "supplier_id")) ?? str(row, "name") ?? "",
        supplierId: maskSupplierId(str(row, "supplier_id")),
        country: str(row, "country") ?? "",
        wins,
        bids,
        winRate: bids > wins && bids > 0 ? wins / bids : null,
        volumePyg,
        volumeUsd: pygToUsd(volumePyg, fx.pygPerUsd) ?? 0,
        categories,
        footprint,
        sources,
      };
    }),
    total,
    page,
    pageSize,
  };
}

export function foreignNotices(family: string, fx: FxQuote): TenderDto[] {
  const fxParams = fxSortParams(fx);
  const familyClause = family === "all" ? "" : "AND t.family = ?";
  const params = family === "all" ? [] : [family];
  const rows = getDb()
    .prepare(
      `${SELECT_BODY} WHERE t.role = 'tender' AND t.country != 'PY' ${familyClause}) AS inner_row ORDER BY published_at DESC LIMIT 30`,
    )
    .all(...fxParams, ...params) as SqlRow[];
  return rows.map((row) => toDto(row, fx));
}

export function getMeta(fx: FxQuote): MetaDto {
  const db = getDb();
  const counts: MetaDto["counts"] = { live: 0, snapshot: 0, seed: 0, reference: 0 };
  const grouped = db
    .prepare(`SELECT source, COUNT(*) AS n FROM tenders WHERE role = 'tender' GROUP BY source`)
    .all() as SqlRow[];
  for (const row of grouped) {
    const source = str(row, "source");
    if (source && isSource(source)) counts[source] = num(row, "n") ?? 0;
  }
  const open = num(
    (db.prepare(`SELECT COUNT(*) AS n FROM tenders t WHERE role = 'tender' AND ${STATUS_SQL} = 'open'`).get() as SqlRow) ?? {},
    "n",
  );
  const awarded = num(
    (db.prepare(`SELECT COUNT(*) AS n FROM tenders WHERE role = 'tender' AND status = 'awarded'`).get() as SqlRow) ?? {},
    "n",
  );
  const last = db.prepare(`SELECT finished_at, message FROM sync_log ORDER BY id DESC LIMIT 1`).get() as SqlRow | undefined;
  const tickerRows = db
    .prepare(
      `SELECT title, award_pyg, supplier_name, supplier_id, source, native_award, native_currency
       FROM tenders
       WHERE role = 'tender' AND status = 'awarded'
       ORDER BY COALESCE(award_date, published_at) DESC
       LIMIT 8`,
    )
    .all() as SqlRow[];
  return {
    fx,
    counts,
    tenders: counts.live + counts.snapshot + counts.seed + counts.reference,
    open: open ?? 0,
    awarded: awarded ?? 0,
    lastSync: last ? str(last, "finished_at") : null,
    syncMessage: last ? (str(last, "message") ?? "") : "Sin sincronizar. Se muestran los datos SEED y la captura de la DNCP.",
    ticker: tickerRows.map((row) => ({
      title: str(row, "title") ?? "",
      awardPyg: effectivePyg(num(row, "native_award"), num(row, "award_pyg"), str(row, "native_currency"), fx),
      supplier: displayPartyName(str(row, "supplier_name"), str(row, "supplier_id")),
      source: asSource(str(row, "source")),
    })),
  };
}
