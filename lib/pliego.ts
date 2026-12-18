import { getDb } from "@/lib/db";
import { dncpFetch } from "@/lib/dncp-limit";
import { asRecord, asString } from "@/lib/json";
import type { PliegoSummary } from "@/lib/types";

function empty(status: PliegoSummary["status"], note: string): PliegoSummary {
  return { status, version: null, template: null, clauses: [], note };
}

function summarize(payload: unknown, version: number): PliegoSummary {
  const clauses: string[] = [];
  let template: string | null = null;
  const walk = (value: unknown, depth: number): void => {
    if (depth > 6 || clauses.length >= 10) return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    const record = asRecord(value);
    if (!record) return;
    const templateName = asString(record.plantilla_nombre);
    if (templateName) template = templateName;
    const title = asString(record.titulo);
    if (title && title.length < 140 && !clauses.includes(title)) clauses.push(title);
    for (const child of Object.values(record)) {
      if (child && typeof child === "object") walk(child, depth + 1);
    }
  };
  walk(payload, 0);
  return {
    status: "ok",
    version,
    template,
    clauses,
    note: "Structured PBC JSON from DNCP documentos/download/pliego. Summary only; the full pliego is not stored.",
  };
}

function readCache(tenderKey: string): PliegoSummary | null {
  const row = getDb().prepare("SELECT summary_json FROM pliego WHERE tender_key = ?").get(tenderKey) as
    | { summary_json?: string }
    | undefined;
  if (!row?.summary_json) return null;
  try {
    const parsed: unknown = JSON.parse(row.summary_json);
    const record = asRecord(parsed);
    if (!record) return null;
    const status = asString(record.status);
    if (status !== "ok" && status !== "missing" && status !== "rate_limited" && status !== "error" && status !== "skipped") {
      return null;
    }
    return {
      status,
      version: typeof record.version === "number" ? record.version : null,
      template: asString(record.template),
      clauses: Array.isArray(record.clauses) ? record.clauses.filter((item): item is string => typeof item === "string").slice(0, 10) : [],
      note: asString(record.note) ?? "",
    };
  } catch {
    return null;
  }
}

function writeCache(tenderKey: string, summary: PliegoSummary): void {
  getDb()
    .prepare(
      "INSERT INTO pliego (tender_key, status, summary_json, fetched_at) VALUES (?, ?, ?, ?) ON CONFLICT(tender_key) DO UPDATE SET status = excluded.status, summary_json = excluded.summary_json, fetched_at = excluded.fetched_at",
    )
    .run(tenderKey, summary.status, JSON.stringify(summary), new Date().toISOString());
}

export async function loadPliego(tenderKey: string | null, source: string): Promise<PliegoSummary> {
  if (!tenderKey || source === "seed" || source === "reference") {
    return empty("skipped", "Seed and reference rows have no DNCP pliego.");
  }
  if (!/^[A-Za-z0-9-]{8,80}$/.test(tenderKey)) {
    return empty("skipped", "Tender key is not a DNCP pliego slug.");
  }
  const cached = readCache(tenderKey);
  if (cached && cached.status !== "rate_limited") return cached;
  for (const version of [2, 1]) {
    const result = await dncpFetch(`/documentos/download/pliego/${tenderKey}/${version}/json`);
    if (!result.ok) {
      if (result.rateLimited) {
        const summary = empty("rate_limited", result.message);
        writeCache(tenderKey, summary);
        return summary;
      }
      if (result.status === 404) continue;
      const summary = empty("error", result.message);
      writeCache(tenderKey, summary);
      return summary;
    }
    const summary = summarize(result.body, version);
    writeCache(tenderKey, summary);
    return summary;
  }
  const missing = empty("missing", "DNCP returned 404 for pliego JSON versions 2 and 1. Offer lines use the OCDS items.");
  writeCache(tenderKey, missing);
  return missing;
}
