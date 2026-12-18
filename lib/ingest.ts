import { deleteOcids, getDb, pruneMemoryCache, refreshMedians, upsertTenders } from "@/lib/db";
import { dncpFetch, dncpSlots } from "@/lib/dncp-limit";
import { cancelBody, fetchLimited, readLimitedResponse } from "@/lib/fetch-safe";
import {
  parseArceRelease,
  parseArceRss,
  parseComprasMaterialPage,
  parsePncpPage,
  parseRecordPackage,
} from "@/lib/parse-ocds";
import { catmatCodesForFamily } from "@/lib/taxonomy";
import type { TenderInsert } from "@/lib/types";

export type SyncResult = {
  ingested: number;
  requests: number;
  rateLimited: boolean;
  message: string;
  remaining: number | null;
};

const COOLDOWN_MS = 15_000;
const JSON_MAX = 2_000_000;
const ARCE_RSS = "https://www.comprasestatales.gub.uy/ocds/rss";
const COMPRAS_MATERIAL =
  "https://dadosabertos.compras.gov.br/modulo-pesquisa-preco/1_consultarMaterial";

let lastSync = 0;
let syncInFlight: Promise<SyncResult> | null = null;

function dayStamp(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function compactDay(date: Date): string {
  return dayStamp(date).replaceAll("-", "");
}

function searchPath(tipo: string, from: string, to: string): string {
  const params = new URLSearchParams({
    tipo_fecha: tipo,
    fecha_desde: from,
    fecha_hasta: to,
    items_per_page: "10",
    page: "1",
    order: "date desc",
  });
  return `/datos/api/v3/doc/search/processes?${params.toString()}`;
}

function ocidsFrom(payload: unknown): string[] {
  return parseRecordPackage(payload, "live")
    .map((row) => row.ocid)
    .filter((ocid, index, all) => all.indexOf(ocid) === index && /^ocds-[A-Za-z0-9-]+$/.test(ocid));
}

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(
  url: string,
  timeoutMs = 15000,
): Promise<{ ok: true; body: unknown } | { ok: false; status: number }> {
  try {
    const response = await fetchLimited(url, {
      timeoutMs,
      accept: "application/json,application/xml,text/xml,*/*",
    });
    if (!response.ok) {
      await cancelBody(response);
      return { ok: false, status: response.status };
    }
    const text = await readLimitedResponse(response, JSON_MAX);
    const type = response.headers.get("content-type") ?? "";
    if (type.includes("json") || text.trimStart().startsWith("{") || text.trimStart().startsWith("[")) {
      return { ok: true, body: JSON.parse(text) as unknown };
    }
    return { ok: true, body: text };
  } catch {
    return { ok: false, status: 502 };
  }
}

async function syncArce(): Promise<{ rows: TenderInsert[]; note: string }> {
  const rss = await fetchJson(ARCE_RSS);
  if (!rss.ok) return { rows: [], note: `ARCE error ${rss.status}` };
  const xml = typeof rss.body === "string" ? rss.body : "";
  if (!xml.toLowerCase().includes("<item")) return { rows: [], note: "ARCE sin novedades" };
  const items = parseArceRss(xml).slice(0, 5);
  const rows: TenderInsert[] = [];
  for (const item of items) {
    try {
      const release = await fetchJson(item.link);
      await pause(200);
      if (!release.ok) continue;
      rows.push(...parseArceRelease(release.body, "live"));
    } catch {
      continue;
    }
  }
  return { rows, note: `ARCE ${rows.length}` };
}

async function syncComprasMaterial(): Promise<{
  rows: TenderInsert[];
  note: string;
}> {
  // Medicamentos and insumos are priced per tablet / syringe in Compras.gov.br,
  // far from their family medians, so sync leaves them out.
  const families = ["mobiliario", "informatica", "limpieza"] as const;
  const rows: TenderInsert[] = [];
  const to = new Date();
  const from = new Date(to.getTime() - 400 * 86_400_000);
  for (const family of families) {
    const codes = catmatCodesForFamily(family).slice(0, 1);
    for (const code of codes) {
      try {
        const params = new URLSearchParams({
          pagina: "1",
          tamanhoPagina: "10",
          tipo: "codigoItemCatalogo",
          codigo: code,
          dataCompraInicio: dayStamp(from),
          dataCompraFim: dayStamp(to),
        });
        const result = await fetchJson(`${COMPRAS_MATERIAL}?${params.toString()}`);
        await pause(200);
        if (!result.ok) continue;
        rows.push(...parseComprasMaterialPage(result.body, family));
      } catch {
        continue;
      }
    }
  }
  return { rows: rows.slice(0, 30), note: `Compras.gov.br ${rows.length}` };
}

async function runSync(): Promise<SyncResult> {
  const now = Date.now();
  if (now - lastSync < COOLDOWN_MS) {
    return {
      ingested: 0,
      requests: 0,
      rateLimited: false,
      message: "Recién se sincronizó. Esperá unos segundos para repetir.",
      remaining: dncpSlots(),
    };
  }
  lastSync = now;
  const to = new Date();
  const from = new Date(to.getTime() - 21 * 86_400_000);
  const fromDay = dayStamp(from);
  const toDay = dayStamp(to);
  let requests = 0;
  let rateLimited = false;
  let remaining: number | null = null;
  const thin: TenderInsert[] = [];
  const rich: TenderInsert[] = [];
  const ocids: string[] = [];

  for (const tipo of ["publicacion_llamado", "adjudicacion"]) {
    const result = await dncpFetch(searchPath(tipo, fromDay, toDay));
    requests += 1;
    if (!result.ok) {
      rateLimited = result.rateLimited || rateLimited;
      if (result.rateLimited) break;
      continue;
    }
    remaining = result.remaining;
    thin.push(...parseRecordPackage(result.body, "live"));
    for (const ocid of ocidsFrom(result.body)) {
      if (!ocids.includes(ocid)) ocids.push(ocid);
    }
    await pause(250);
  }

  const fullIds = ocids.slice(0, 8);
  if (!rateLimited) {
    for (const ocid of fullIds) {
      const result = await dncpFetch(`/datos/api/v3/doc/ocds/record/${encodeURIComponent(ocid)}`);
      requests += 1;
      if (!result.ok) {
        rateLimited = result.rateLimited || rateLimited;
        if (result.rateLimited) break;
        continue;
      }
      remaining = result.remaining;
      rich.push(...parseRecordPackage(result.body, "live"));
      await pause(250);
    }
  }

  let pncpNote = "PNCP sin consultar";
  let brazil: TenderInsert[] = [];
  try {
    const url = `https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao?dataInicial=${compactDay(from)}&dataFinal=${compactDay(to)}&codigoModalidadeContratacao=6&pagina=1&tamanhoPagina=10`;
    const result = await fetchJson(url);
    if (result.ok) {
      brazil = parsePncpPage(result.body, new Date().toISOString());
      pncpNote = `PNCP ${brazil.length}`;
    } else {
      pncpNote = `PNCP error ${result.status}`;
    }
  } catch {
    pncpNote = "PNCP no responde";
  }

  let arceNote = "ARCE sin consultar";
  let arce: TenderInsert[] = [];
  try {
    const arceSync = await syncArce();
    arce = arceSync.rows;
    arceNote = arceSync.note;
  } catch {
    arceNote = "ARCE no responde";
  }

  let materialNote = "Compras.gov.br sin consultar";
  let materials: TenderInsert[] = [];
  try {
    const materialSync = await syncComprasMaterial();
    materials = materialSync.rows;
    materialNote = materialSync.note;
  } catch {
    materialNote = "Compras.gov.br no responde";
  }

  const richOcids = new Set(rich.map((row) => row.ocid));
  const thinKeep = thin.filter((row) => !richOcids.has(row.ocid));
  if (richOcids.size > 0) deleteOcids([...richOcids]);
  const ingested =
    upsertTenders(rich, "replace") +
    upsertTenders(thinKeep, "ignore") +
    upsertTenders(brazil, "replace") +
    upsertTenders(arce, "replace") +
    upsertTenders(materials, "replace");
  if (ingested > 0) refreshMedians(getDb());
  const message = [
    rateLimited ? "Límite de consultas a la DNCP; sincronización parcial." : "Sincronización con la DNCP completa.",
    `${ingested} registros cargados, ${requests} consultas a la DNCP.`,
    pncpNote + ".",
    arceNote + ".",
    materialNote + ".",
    "Los datos SEED siguen visibles. Datos abiertos DNCP: CC-BY 4.0.",
  ].join(" ");
  getDb()
    .prepare(
      `INSERT INTO sync_log (finished_at, requests, ingested, rate_limited, message) VALUES (?, ?, ?, ?, ?)`,
    )
    .run(new Date().toISOString(), requests, ingested, rateLimited ? 1 : 0, message);
  pruneMemoryCache();
  return { ingested, requests, rateLimited, message, remaining };
}

export async function syncProcurement(): Promise<SyncResult> {
  if (syncInFlight) return syncInFlight;
  syncInFlight = runSync().finally(() => {
    syncInFlight = null;
  });
  return syncInFlight;
}
