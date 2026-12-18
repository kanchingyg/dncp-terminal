import type { MedianSource, SpreadLabel } from "@/lib/types";

export const HIGH_SPREAD_PCT = 25;
export const MARGIN_RISK_PCT = 40;
export const BELOW_MEDIAN_PCT = -15;

export const SPREAD_METHOD =
  "DESVÍO = (precio unitario − mediana) / mediana × 100. Mediana de adjudicaciones PY de la misma familia y unidad de medida (DNCP, 24 meses; mínimo 5). Los llamados reales nunca se comparan con la mediana SEED sintética. No es un juicio sobre el oferente.";

function finiteNumbers(values: readonly number[]): number[] {
  return values.filter((value) => typeof value === "number" && Number.isFinite(value));
}

export function median(values: readonly number[]): number | null {
  const sorted = finiteNumbers(values).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    const left = sorted[mid - 1];
    const right = sorted[mid];
    if (left === undefined || right === undefined) return null;
    return (left + right) / 2;
  }
  return sorted[mid] ?? null;
}

export function quantile(values: readonly number[], q: number): number | null {
  const sorted = finiteNumbers(values).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const clamped = Number.isFinite(q) ? Math.min(1, Math.max(0, q)) : 0;
  const index = (sorted.length - 1) * clamped;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  const left = sorted[low];
  const right = sorted[high];
  if (left === undefined || right === undefined) return null;
  if (low === high) return left;
  return left + (right - left) * (index - low);
}

export function spreadAssessment(
  price: number | null,
  med: number | null,
): { pct: number | null; label: SpreadLabel | null } {
  if (price == null || med == null || !Number.isFinite(price) || !Number.isFinite(med) || med <= 0) {
    return { pct: null, label: null };
  }
  const pct = ((price - med) / med) * 100;
  if (!Number.isFinite(pct)) return { pct: null, label: null };
  if (pct >= MARGIN_RISK_PCT) return { pct, label: "desvio_extremo" };
  if (pct >= HIGH_SPREAD_PCT) return { pct, label: "desvio_alto" };
  if (pct <= BELOW_MEDIAN_PCT) return { pct, label: "bajo_mediana" };
  return { pct, label: null };
}

export function formatDesvioBadge(
  pct: number | null,
  n: number | null,
  medianSource: MedianSource | null = "dncp",
): string | null {
  if (pct == null || !Number.isFinite(pct)) return null;
  const sign = pct > 0 ? "+" : "";
  const sample = n != null && n > 0 ? `n=${n}` : "n=?";
  const base = medianSource === "seed" ? "MEDIANA SEED" : "MEDIANA DNCP 24m";
  return `DESVÍO ${sign}${pct.toFixed(1)}% vs ${base}, ${sample}`;
}

/** A median from fewer awards than this is too thin to compare against; no DESVÍO is shown. */
export const MIN_MEDIAN_N = 5;

/** Dense cells split the ETHOS form in two: "+34.0%" over "vs MEDIANA DNCP 24m, n=141". */
export function formatDesvioPct(pct: number | null): string | null {
  const badge = formatDesvioBadge(pct, 1);
  return badge ? badge.slice("DESVÍO ".length, badge.indexOf(" vs ")) : null;
}

export function formatMedianBasis(n: number | null, medianSource: MedianSource | null = "dncp"): string {
  const badge = formatDesvioBadge(0, n, medianSource) ?? "";
  return badge.slice(badge.indexOf("vs "));
}

export function formatOferenteUnico(bidderCount: number | null): string | null {
  if (bidderCount == null || !Number.isFinite(bidderCount) || bidderCount < 1) return null;
  if (bidderCount !== 1) return null;
  return "OFERENTE ÚNICO 1/1";
}

export function formatPlazo(days: number | null): string | null {
  if (days == null || !Number.isFinite(days) || days < 0) return null;
  return `PLAZO ${Math.round(days)}d`;
}

export function plazoDays(publishedAt: string | null, deadline: string | null): number | null {
  if (!publishedAt || !deadline) return null;
  const start = Date.parse(publishedAt);
  const end = Date.parse(deadline);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return (end - start) / 86_400_000;
}
