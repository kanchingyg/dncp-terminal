import { getDb } from "@/lib/db";
import { cancelBody, fetchLimited, readLimitedResponse } from "@/lib/fetch-safe";
import { DEFAULT_BRL_PER_USD, DEFAULT_PYG_PER_USD, DEFAULT_UYU_PER_USD, formatRate } from "@/lib/format";
import type { FxQuote } from "@/lib/types";

const BCP_URL = "https://www.bcp.gov.py/webapps/web/cotizacion/referencial-fluctuante";
const MARKET_URL = "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json";
const FRESH_MS = 30 * 60 * 1000;
const FORCE_COOLDOWN_MS = 10_000;
const HTML_MAX = 512_000;
const JSON_MAX = 2_000_000;

let fxInFlight: Promise<FxQuote> | null = null;
let lastForcedAt = 0;

export function parseEsNumber(value: string): number | null {
  const parsed = Number(value.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseBcpFluctuante(html: string, year: number): FxQuote | null {
  const match = html.match(
    /Cierre\s+(\d{1,2}\/\d{1,2})\s*<\/th>\s*<th[^>]*>\s*([\d.]+,\d+)\s*<\/th>\s*<th[^>]*>\s*([\d.]+,\d+)/i,
  );
  if (!match) return null;
  const day = match[1];
  const buyRaw = match[2];
  const sellRaw = match[3];
  if (!day || !buyRaw || !sellRaw) return null;
  const buy = parseEsNumber(buyRaw);
  const sell = parseEsNumber(sellRaw);
  if (buy == null || sell == null) return null;
  const mid = (buy + sell) / 2;
  if (mid < 4000 || mid > 20000) return null;
  return {
    pygPerUsd: Math.round(mid * 100) / 100,
    brlPerUsd: DEFAULT_BRL_PER_USD,
    uyuPerUsd: DEFAULT_UYU_PER_USD,
    source: "bcp",
    asOf: `${day}/${year}`,
    note: "BCP mercado fluctuante, cierre: promedio de compra y venta.",
  };
}

function readSetting(key: string): string | null {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(key) as
    | { value?: string }
    | undefined;
  return typeof row?.value === "string" ? row.value : null;
}

function writeSetting(key: string, value: string): void {
  getDb().prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

export function defaultFx(): FxQuote {
  return {
    pygPerUsd: DEFAULT_PYG_PER_USD,
    brlPerUsd: DEFAULT_BRL_PER_USD,
    uyuPerUsd: DEFAULT_UYU_PER_USD,
    source: "default",
    asOf: "default",
    note: "Referencia fija de 6.279 Gs/USD. Todavía no se pudo leer la cotización en vivo.",
  };
}

export function readCachedFx(): FxQuote {
  const pyg = Number(readSetting("fx_pyg") ?? "");
  const brl = Number(readSetting("fx_brl") ?? "");
  const uyu = Number(readSetting("fx_uyu") ?? "");
  const source = readSetting("fx_source");
  const asOf = readSetting("fx_asof") ?? "default";
  const note = readSetting("fx_note") ?? defaultFx().note;
  const brlPerUsd = Number.isFinite(brl) && brl > 0 ? brl : DEFAULT_BRL_PER_USD;
  const uyuPerUsd = Number.isFinite(uyu) && uyu > 0 ? uyu : DEFAULT_UYU_PER_USD;
  if ((source === "bcp" || source === "market") && pyg >= 1000 && pyg <= 20000) {
    return {
      pygPerUsd: pyg,
      brlPerUsd,
      uyuPerUsd,
      source,
      asOf,
      note,
    };
  }
  return defaultFx();
}

function persist(quote: FxQuote): void {
  writeSetting("fx_pyg", String(quote.pygPerUsd));
  writeSetting("fx_brl", String(quote.brlPerUsd));
  writeSetting("fx_uyu", String(quote.uyuPerUsd));
  writeSetting("fx_source", quote.source);
  writeSetting("fx_asof", quote.asOf);
  writeSetting("fx_note", quote.note);
  writeSetting("fx_fetched_at", String(Date.now()));
}

async function fetchText(url: string, maxBytes: number): Promise<string> {
  const response = await fetchLimited(url, {
    timeoutMs: 4000,
    accept: "text/html,application/json",
  });
  if (!response.ok) {
    await cancelBody(response);
    throw new Error(`FX ${response.status}`);
  }
  return readLimitedResponse(response, maxBytes);
}

async function fetchMarket(): Promise<FxQuote> {
  const body = await fetchText(MARKET_URL, JSON_MAX);
  const parsed: unknown = JSON.parse(body);
  if (!parsed || typeof parsed !== "object") throw new Error("market shape");
  const record = parsed as { date?: unknown; usd?: unknown };
  const usd = record.usd;
  if (!usd || typeof usd !== "object") throw new Error("market usd");
  const pyg = (usd as { pyg?: unknown }).pyg;
  const brl = (usd as { brl?: unknown }).brl;
  const uyu = (usd as { uyu?: unknown }).uyu;
  if (typeof pyg !== "number" || pyg < 1000 || pyg > 20000) throw new Error("market pyg");
  const brlPerUsd = typeof brl === "number" && brl > 0 ? brl : DEFAULT_BRL_PER_USD;
  const uyuPerUsd = typeof uyu === "number" && uyu > 0 ? uyu : DEFAULT_UYU_PER_USD;
  return {
    pygPerUsd: Math.round(pyg * 100) / 100,
    brlPerUsd: Math.round(brlPerUsd * 10000) / 10000,
    uyuPerUsd: Math.round(uyuPerUsd * 10000) / 10000,
    source: "market",
    asOf: typeof record.date === "string" ? record.date : "market",
    note: "Cotización de mercado. No se pudo leer la página del BCP.",
  };
}

async function refreshFxOnce(force: boolean): Promise<FxQuote> {
  const cached = readCachedFx();
  const fetchedAt = Number(readSetting("fx_fetched_at") ?? "0");
  if (!force && cached.source !== "default" && Date.now() - fetchedAt < FRESH_MS) return cached;
  if (force && Date.now() - lastForcedAt < FORCE_COOLDOWN_MS) {
    return cached;
  }
  if (force) lastForcedAt = Date.now();
  try {
    const html = await fetchText(BCP_URL, HTML_MAX);
    const bcp = parseBcpFluctuante(html, new Date().getFullYear());
    if (!bcp) throw new Error("bcp parse");
    let brl = cached.brlPerUsd;
    let uyu = cached.uyuPerUsd;
    try {
      const market = await fetchMarket();
      brl = market.brlPerUsd;
      uyu = market.uyuPerUsd;
      if (market.pygPerUsd > 0 && bcp.source === "bcp") {
        bcp.note = `BCP mercado fluctuante, cierre ${bcp.asOf}. BRL ${formatRate(brl)} y UYU ${formatRate(uyu)} por USD, cotización de mercado.`;
      }
    } catch {
      brl = DEFAULT_BRL_PER_USD;
      uyu = DEFAULT_UYU_PER_USD;
    }
    const quote = { ...bcp, brlPerUsd: brl, uyuPerUsd: uyu };
    persist(quote);
    return quote;
  } catch {
    try {
      const market = await fetchMarket();
      persist(market);
      return market;
    } catch {
      return cached;
    }
  }
}

export async function refreshFx(force = false): Promise<FxQuote> {
  if (fxInFlight) return fxInFlight;
  fxInFlight = refreshFxOnce(force).finally(() => {
    fxInFlight = null;
  });
  return fxInFlight;
}

/** Per-visitor Gs/USD override, kept in a cookie so one visitor's rate never changes another's. */
export const FX_COOKIE = "fx_pyg";

export function parseManualPyg(raw: string | null | undefined): number | null {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1000 && n <= 20000 ? n : null;
}

export function manualPygFromCookieHeader(header: string | null): number | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === FX_COOKIE) return parseManualPyg(v.join("="));
  }
  return null;
}

export function withManualFx(base: FxQuote, pyg: number | null): FxQuote {
  if (pyg == null) return base;
  return { ...base, pygPerUsd: pyg, source: "manual", asOf: "manual", note: "Cotización cargada a mano en este navegador." };
}

/** Cached server quote with this request's cookie override applied. */
export function readFx(request: Request): FxQuote {
  return withManualFx(readCachedFx(), manualPygFromCookieHeader(request.headers.get("cookie")));
}
