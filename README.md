# DNCP Terminal

Paraguay DNCP and Mercosur procurement tape. The UI reads a process-local SQLite cache. Sync pulls DNCP v3 OCDS, Brazil PNCP notices + Compras.gov.br unit prices for mobiliario, informática and limpieza (one checked CATMAT item each, listed in `lib/taxonomy.ts`; prices per box or package are skipped), and Uruguay ARCE OCDS RSS releases. DNCP allows 15 req/min unauthenticated; the app keeps its own 12/min bucket and a 15 s cooldown between syncs, and stops asking DNCP for the rest of a sync on a 429 (no retry), reporting it as partial. If feeds stall, the tape stays on the bundled seed dataset and the checked-in DNCP snapshot.

Seed = SEED (synthetic). Snapshot = SNAP (captured DNCP). Reference desks = REF. Live = LIVE after sync. DNCP open data: [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/). Price flags are `DESVÍO … vs MEDIANA` only — see `ETHOS.md`.

Guaraní amounts use a BCP fluctuante cierre when that page parses, otherwise a market PYG rate, otherwise Gs 6,279 per USD. The header field overrides the rate for the server process.

```bash
bun install
bun test
bunx tsc --noEmit
bun run dev
```

`tests/guardrails.test.ts` enforces the `ETHOS.md` wording ban and the no-round-pills rule from `AGENTS.md` over `app/`, `components/` and `lib/`.
