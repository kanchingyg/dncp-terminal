# DNCP Terminal

A dense, keyboard-first terminal for Paraguayan public procurement (DNCP) with Mercosur price references. Spanish UI (es-PY). Next.js + an in-process SQLite cache. No accounts, no database to run.

## What it does

| Panel | Shows | Built from |
|-------|-------|-----------|
| **Llamados** | Calls for tender: status, buyer, budget, award, DESVÍO vs the family median, deadline and plazo | DNCP v3 OCDS (+ SEED/SNAP when offline) |
| **Medianas** | Per-family median unit price (P25/P75), how many awards sit ≥25 % and ≥40 % above it | PY awards, last 24 months |
| **Mercosur** | Brazil, Uruguay and reference desks next to the PY median | PNCP, Compras.gov.br, ARCE, REF |
| **Proveedores** | Supplier wins and totals (natural persons masked) | Awards in the cache |
| **Seguir** | Saved searches | Browser storage |
| **Armador de ofertas** | Landed cost (FOB + freight + insurance, customs, IVA, FX) beside the PY median, to price a bid by hand | User input + medians |

Keys: `/` search, `mod+k` commands, `1–5` panels, `j/k` rows, `Enter` opens the offer drawer.

## Why

DNCP publishes every call and award as open data (CC-BY 4.0), but comparing a price to what the state usually pays takes a spreadsheet per family. This puts that distance next to every call so a supplier can decide whether to bid and at what price. It is a statistical aid, not an audit: see `ETHOS.md` for the wording rules.

## How it works

1. **Boot.** The process loads a synthetic SEED dataset and a checked-in DNCP SNAP extract into `node:sqlite` in memory.
2. **Sync** (`SINC` button → `POST /api/sync`, same-origin only, 15 s cooldown):
   - DNCP: two searches (calls and awards, last 21 days), then up to 8 full OCDS records (≤ 10 requests). A local bucket allows 12 requests/min (DNCP allows 15 unauthenticated). A 429 stops DNCP for the rest of that sync, no retry; the result says "partial".
   - PNCP (Brazil): one page of 10 pregão eletrônico notices.
   - Compras.gov.br: unit prices for one checked CATMAT item each in mobiliario, informática and limpieza (`lib/taxonomy.ts`), at most 30 rows; prices per box/package are skipped.
   - ARCE (Uruguay): 5 releases from the OCDS RSS.
3. **Medians.** Per family **and unit of measure** (m² is never compared with months), the median **awarded unit price** from PY DNCP awards in the last 24 months. SEED rows may use a SEED median; real rows (LIVE/SNAP/REF) only ever compare with a DNCP median, so a fresh sync often shows "sin mediana DNCP" until enough awards of that unit are cached. The `otros` family has no median.
4. **DESVÍO** = `(unit price − family median) / median × 100`. Shown as `DESVÍO +X.X% vs MEDIANA DNCP 24m, n=N`; table rows split it as `+X.X%` over `vs MEDIANA …, n=N`. Amber ≥ 25 %, red ≥ 40 %, cyan ≤ −15 %. No DESVÍO when the median rests on fewer than **5** awards.
5. **FX.** BCP "referencial fluctuante" close → else a public market rate → else a fixed Gs 6,279/USD (labelled FIJA). The header field overrides it for **your browser only** (an `fx_pyg` cookie, 30 days, 1,000–20,000 Gs/USD); other visitors keep the live rate.

## Limitations (read before trusting a number)

- **Families mix specifications.** Even within one unit, a family median compares a 10 ml syringe with a 50 ml one. A large DESVÍO means "look closer", nothing more.
- **Unit price needs a quantity.** Lots without a usable quantity get no unit price and no DESVÍO.
- **SEED is synthetic.** DESVÍO against a SEED median is a demo, not a market fact. Sync to get DNCP medians.
- **Thin cache.** A sync pulls ~8 full records, not the whole register; medians fill in over repeated syncs. Restarting the process drops LIVE rows (back to SEED + SNAP).
- **One process = one cache.** Two instances do not share synced data or the DNCP rate bucket.
- **Compras.gov.br coverage** is 3 families × 1 item. Medicines and medical supplies are excluded on purpose (`lib/ingest.ts` explains why).
- **No auto-submission.** The offer drawer never sends anything to DNCP.

## Source and platform limits

| Source | Limit that matters | Handling |
|--------|-------------------|----------|
| DNCP v3 API | 15 requests/min unauthenticated; 429 beyond | 12/min local bucket, stop on 429, partial result |
| DNCP records | Some lots lack quantity/unit; statuses lag awards | Active award counts as awarded unless the call is cancelled; ≤ 50 award rows per record |
| PNCP | Zero/blank `valorTotalEstimado` on some notices | Treated as no budget |
| Compras.gov.br `1_consultarMaterial` | `tamanhoPagina` must be ≥ 10; codes and IDs arrive as numbers or strings | Parser accepts both; package-unit prices dropped |
| ARCE RSS | Some releases have no title and no awards | Skipped |
| BCP / market FX | Hosts may be unreachable from the server's network | Falls back to the next rate and labels it |
| Hosting (publish-app, Node) | No durable disk | SQLite is in memory by design |

## Run

```bash
bun install
bun test                 # unit + guardrails
bunx tsc --noEmit
bun run dev              # or: bun run build && bun run start -- -p 3210
```

`tests/guardrails.test.ts` enforces the `ETHOS.md` wording ban, the no-round-pills rule from `AGENTS.md`, the 12/min DNCP bucket and the fixed host allowlist.

## CLI for agents

`bun cli.ts <command>` prints one JSON object and needs no install or running server. `bun cli.ts --help` lists every flag.

```bash
bun cli.ts search courier --since 2026-01-01 --amounts   # whole DNCP register, by title or ID
bun cli.ts record 477290                                 # budget, awards, suppliers, every item's unit price
bun cli.ts list --sync --status open --sort deadline --dir asc
bun cli.ts medians --sync
bun cli.ts suppliers --sync
```

`search` and `record` read DNCP live. `list`, `medians` and `suppliers` read the local cache: SNAP by default, LIVE with `--sync`, and SEED only with `--seed`. Exit code 0 is ok, 1 failed, 2 bad usage. Each run has its own request bucket, so leave a minute between large runs.

## HTTP API (read-only except sync)

`GET /api/tenders`, `/api/tenders/{id}`, `/api/stats?family=`, `/api/benchmarks?family=`, `/api/suppliers?q=`, `/api/meta`, `/api/fx`; `POST /api/sync`, `POST /api/fx` (same-origin, capped body).

DNCP open data: [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/). Badges: LIVE (synced), SNAP (captured DNCP), SEED (synthetic), REF (reference desk).
