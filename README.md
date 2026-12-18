# DNCP Terminal

Paraguay DNCP and Mercosur procurement tape. The UI reads a process-local SQLite cache. Sync pulls DNCP v3 OCDS (15 req/min unauth), Brazil PNCP + Compras.gov.br material prices, and Uruguay ARCE OCDS RSS releases, with backoff on 429. If feeds stall, the tape stays on the bundled seed dataset and the checked-in DNCP snapshot.

Seed = SEED (synthetic). Snapshot = SNAP (captured DNCP). Reference desks = REF. Live = LIVE after sync. DNCP open data: [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/). Price flags are `DESVÍO … vs MEDIANA` only — see `ETHOS.md`.

Guaraní amounts use a BCP fluctuante cierre when that page parses, otherwise a market PYG rate, otherwise Gs 6,279 per USD. The header field overrides the rate for the server process.

```bash
bun install
bun test
bun run dev
```
