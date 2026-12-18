import type { FxQuote } from "@/lib/types";

export const DEFAULT_PYG_PER_USD = 6279;
export const DEFAULT_BRL_PER_USD = 5.76;
export const DEFAULT_UYU_PER_USD = 41.5;

export const DNCP_LICENSE = "https://creativecommons.org/licenses/by/4.0/";
export const DNCP_LICENSE_LABEL = "CC-BY 4.0";

function decimal(value: number, digits: number): string {
  return new Intl.NumberFormat("es-PY", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
    useGrouping: true,
  }).format(value);
}

export function formatPct(value: number): string {
  return `${decimal(value, 1)}%`;
}

export function formatRate(value: number): string {
  return new Intl.NumberFormat("es-PY", { maximumFractionDigits: 6 }).format(value);
}

export function fxSourceLabel(source: FxQuote["source"]): string {
  switch (source) {
    case "bcp":
      return "BCP";
    case "market":
      return "MERCADO";
    case "manual":
      return "MANUAL";
    case "default":
      return "FIJA";
    default: {
      const exhaustive: never = source;
      return exhaustive;
    }
  }
}

export function formatPyg(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const formatted = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 }).format(Math.round(value));
  return `Gs ${formatted}`;
}

export function formatUsd(value: number | null, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `USD ${decimal(value, digits)}`;
}

export function formatCompact(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}Gs ${decimal(abs / 1_000_000, 0)} M`;
  if (abs >= 1_000_000) return `${sign}Gs ${decimal(abs / 1_000_000, 1)} M`;
  if (abs >= 10_000) return `${sign}Gs ${decimal(abs / 1_000, 0)} mil`;
  return formatPyg(value);
}

/** Read a typed Gs/USD rate: "6.300", "6.300,50", "6300,5" and "6251.29" all work. */
export function parseRate(text: string): number | null {
  const raw = text.trim();
  const plain =
    raw.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, "").replace(",", ".") : raw;
  return /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : null;
}

export function pygToUsd(pyg: number | null, pygPerUsd: number): number | null {
  if (pyg == null || !Number.isFinite(pyg) || !Number.isFinite(pygPerUsd) || pygPerUsd <= 0) return null;
  const usd = pyg / pygPerUsd;
  return Number.isFinite(usd) ? usd : null;
}

export function formatDay(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-PY", {
    day: "2-digit",
    month: "short",
    year: "2-digit",
    timeZone: "America/Asuncion",
  }).format(date);
}

export function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function likeContains(value: string): string {
  const folded = fold(value).replace(/[\\%_]/g, (char) => `\\${char}`);
  return `%${folded}%`;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function safeHttps(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function versus(value: number, base: number): string {
  if (!Number.isFinite(value) || !Number.isFinite(base) || base === 0) return "—";
  const pct = ((value - base) / base) * 100;
  const abs = formatPct(Math.abs(pct));
  if (pct < -0.05) return `${abs} por debajo`;
  if (pct > 0.05) return `${abs} por encima`;
  return "igual a la referencia";
}
