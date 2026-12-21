#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { getDb, refreshMedians } from "@/lib/db";
import { dncpFetch } from "@/lib/dncp-limit";
import { refreshFx } from "@/lib/fx";
import { syncProcurement } from "@/lib/ingest";
import { asArray, asRecord } from "@/lib/json";
import { defaultListQuery, parseListQuery } from "@/lib/list-query";
import { lineFrom, MAX_AWARD_ROWS, parseRecordPackage } from "@/lib/parse-ocds";
import { searchPortal } from "@/lib/portal-search";
import { familyStats, listSuppliers, listTenders } from "@/lib/queries";
import type { LineItem } from "@/lib/types";

const USAGE = `DNCP Terminal CLI. Prints one JSON object to stdout. Exit: 0 ok, 1 failed, 2 bad usage.

  bun cli.ts search <words> [--open] [--since YYYY-MM-DD] [--limit 20] [--amounts]
      Whole DNCP register by title or ID, newest first. --amounts also reads the
      record of the first 8 rows (budget, award, supplier).
  bun cli.ts record <id | ocid>
      One call in full: budget, awards, suppliers, every item with its unit price.
  bun cli.ts list [--q words] [--status open|awarded|closed] [--family id] [--sort key] [--dir asc|desc] [--limit 20]
  bun cli.ts medians
  bun cli.ts suppliers [--q words] [--limit 20]
      Local cache: the checked-in DNCP extract (SNAP). Add --sync to load LIVE
      rows first, --seed to include the synthetic SEED rows (off by default).

DNCP allows 15 requests per minute; wait a minute after "rateLimited": true.`;

type Output = { code: 0 | 1 | 2; body: Record<string, unknown> };

const fail = (code: 1 | 2, error: string, extra: Record<string, unknown> = {}): Output => ({
  code,
  body: { ok: false, error, ...extra },
});
const ok = (body: Record<string, unknown>): Output => ({ code: 0, body: { ok: true, ...body } });

/** Raw item list, uncut: the parser keeps 12 per row for the UI. */
function allItems(payload: unknown): LineItem[] {
  const record = asRecord(asArray(asRecord(payload)?.records)[0]);
  const tender = asRecord(asRecord(record?.compiledRelease)?.tender);
  return asArray(tender?.items)
    .map(lineFrom)
    .filter((item): item is LineItem => item != null);
}

async function readRecord(ref: string) {
  const ocid = /^\d+$/.test(ref) ? `ocds-03ad3f-${ref}-1` : ref;
  const result = await dncpFetch(`/datos/api/v3/doc/ocds/record/${encodeURIComponent(ocid)}`);
  if (!result.ok) return { ok: false as const, message: result.message, rateLimited: result.rateLimited };
  const rows = parseRecordPackage(result.body, "live");
  const first = rows[0];
  if (!first) return { ok: false as const, message: `Sin datos para ${ocid}`, rateLimited: false };
  const awards = rows
    .filter((row) => row.awardPyg != null || row.supplierName != null)
    .map((row) => ({
      supplier: row.supplierName,
      supplierId: row.supplierId,
      amountPyg: row.awardPyg,
      date: row.awardDate,
      status: row.status,
    }));
  return {
    ok: true as const,
    items: allItems(result.body),
    summary: {
      ocid: first.ocid,
      title: first.title,
      buyer: first.buyer,
      category: first.category,
      method: first.method,
      stage: first.statusDetails,
      budgetPyg: first.budgetPyg,
      publishedAt: first.publishedAt,
      deadline: first.deadline,
      bidderCount: first.bidderCount,
      awards,
      awardsTruncated: rows.length >= MAX_AWARD_ROWS,
      url: first.convocatoriaUrl,
    },
  };
}

export async function run(argv: string[]): Promise<Output> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        open: { type: "boolean" },
        since: { type: "string" },
        limit: { type: "string", default: "20" },
        amounts: { type: "boolean" },
        q: { type: "string" },
        status: { type: "string" },
        family: { type: "string" },
        sort: { type: "string" },
        dir: { type: "string" },
        sync: { type: "boolean" },
        seed: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    return fail(2, error instanceof Error ? error.message : "Argumentos inválidos", { usage: USAGE });
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;
  const limit = Number(values.limit);
  if (!Number.isInteger(limit) || limit < 1) return fail(2, "--limit debe ser un entero positivo");
  if (values.help) return ok({ usage: USAGE });

  switch (command) {
    case "search": {
      const words = rest.join(" ").trim();
      if (!words) return fail(2, "Falta el texto a buscar", { usage: USAGE });
      if (values.since && !/^\d{4}-\d{2}-\d{2}$/.test(values.since)) return fail(2, "--since debe ser YYYY-MM-DD");
      const found = await searchPortal(words);
      if (!found.ok) return fail(1, found.message, { rateLimited: found.status === 429 });
      const since = values.since ?? "";
      const matches = found.rows.filter(
        (row) => (!values.open || /abierta/i.test(row.stage)) && (!since || (row.publishedAt ?? "") >= since),
      );
      const rows: Array<Record<string, unknown>> = matches.slice(0, limit);
      let rateLimited = false;
      if (values.amounts) {
        for (const [index, row] of rows.slice(0, 8).entries()) {
          const detail = await readRecord(String(row.id));
          rows[index] = detail.ok
            ? { ...row, budgetPyg: detail.summary.budgetPyg, awards: detail.summary.awards }
            : { ...row, amountError: detail.message };
          if (!detail.ok && detail.rateLimited) {
            rateLimited = true;
            break;
          }
        }
      }
      return ok({ source: "live", query: words, total: matches.length, rateLimited, rows });
    }
    case "record": {
      const ref = rest[0] ?? "";
      if (!/^(\d+|ocds-[A-Za-z0-9-]+)$/.test(ref)) return fail(2, "Falta un ID de licitación u OCID", { usage: USAGE });
      const detail = await readRecord(ref);
      if (!detail.ok) return fail(1, detail.message, { rateLimited: detail.rateLimited });
      return ok({ source: "live", ...detail.summary, itemCount: detail.items.length, items: detail.items });
    }
    case "list":
    case "medians":
    case "suppliers": {
      const db = getDb();
      if (!values.seed) {
        db.exec("DELETE FROM tenders WHERE source = 'seed'");
        refreshMedians(db);
      }
      const sync = values.sync ? await syncProcurement() : null;
      const fx = await refreshFx(false);
      const base = { sync, fx: { pygPerUsd: fx.pygPerUsd, source: fx.source, asOf: fx.asOf } };
      if (command === "medians") return ok({ ...base, rows: familyStats() });
      if (command === "suppliers") return ok({ ...base, ...listSuppliers(values.q ?? "", 1, Math.min(limit, 50), fx) });
      const params = new URLSearchParams({ pageSize: String(limit), country: defaultListQuery().country });
      for (const key of ["q", "status", "family", "sort", "dir"] as const) {
        const value = values[key];
        if (value) params.set(key, value);
      }
      return ok({ ...base, ...listTenders(parseListQuery(params), fx) });
    }
    default:
      return fail(2, command ? `Comando desconocido: ${command}` : "Falta un comando", { usage: USAGE });
  }
}

if (import.meta.main) {
  const { code, body } = await run(process.argv.slice(2));
  console.log(JSON.stringify(body, null, 2));
  process.exitCode = code;
}
