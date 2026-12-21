# DNCP Terminal — agent notes

## Stack
- Next.js 15 App Router + React 19 + TypeScript strict (`noUncheckedIndexedAccess`)
- Package manager: **Bun** (`bun install`, `bun test`, `bun run dev|build|start`)
- Local cache: Node `node:sqlite` (`DatabaseSync`) in process memory; boot from seed + snapshot fixtures
- UI: `@ui-sdk/react` + `@ui-sdk/core` (do **not** import `@ui-sdk/core/web.css` — radius must stay under our CSS)
- Hosting target for this app: Grok Build `publish-app` (Node). Do not add Wrangler/Workers unless asked.

## Commands
```bash
bun install
bun test
bunx tsc --noEmit
bun run build
bun run start -- -p 3210 -H 127.0.0.1
bun cli.ts --help        # JSON CLI for agents; SEED rows are off unless --seed
```

## Invariants
- Work on `main` unless a human asks for a branch/PR.
- Imports at top of file; exhaustive `switch` with `never` default.
- Smallest correct diff; finish callers/tests/UI verification for the change.
- No secrets in git. DNCP/PNCP/ARCE/Compras.gov.br are public.
- SQLite is **not durable** on publish-app — restart rehydrates seed + snapshot; SYNC fills process memory.
- POST writes require same-origin (`Sec-Fetch-Site` same-origin|none). Cap body size. Sync cooldown 15s. DNCP local bucket 12/min.
- Per-visitor state (the Gs/USD override) lives in a cookie (`fx_pyg`), never in the shared SQLite settings. Server routes read it with `readFx(request)`.

## Live APIs (fixed hosts only — no visitor-controlled URLs)
| Feed | Endpoint |
|------|----------|
| DNCP v3 search | `GET https://www.contrataciones.gov.py/datos/api/v3/doc/search/processes` |
| DNCP portal search (CLI) | `GET https://www.contrataciones.gov.py/buscador/licitaciones.csv?nro_nombre_licitacion=…` |
| DNCP v3 record | `GET .../ocds/record/{ocid}` |
| DNCP pliego JSON | `GET .../documentos/download/pliego/{key}/{version}/json` |
| PNCP notices | `GET https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao` |
| Compras.gov.br material prices | `GET https://dadosabertos.compras.gov.br/modulo-pesquisa-preco/1_consultarMaterial?tipo=codigoItemCatalogo&codigo=…` |
| Uruguay ARCE OCDS RSS | `GET https://www.comprasestatales.gub.uy/ocds/rss` → release links |
| BCP FX | `https://www.bcp.gov.py/webapps/web/cotizacion/referencial-fluctuante` (+ market fallback) |

## Taxonomy
- DNCP Nivel 5: `catalogoNivel5DNCP` id = `UNSPSC_8 + "-" + 3-digit suffix` (also in `additionalClassifications` scheme `UNSPSC`).
- Bridge helpers: `lib/taxonomy.ts`. Store `nivel5_id` / `unspsc_id` on tenders.

## UI rules
- UI copy is Spanish (es-PY), including numbers and dates. Feed badges stay LIVE / SNAP / SEED / REF.
- Bloomberg/OpenBB dark terminal. IBM Plex Mono + Barlow Condensed wordmark.
- **No round pills**: `border-radius: 0` (max 2px). `tests/guardrails.test.ts` fails on `rounded-full` or a larger radius.
- Keyboard: `/` search, `mod+k` command palette, `1–5` panels, `j/k` rows, Enter offer drawer.
- Dense 1px borders, `tabular-nums`, single-line toolbars; ≤800px = card list + bottom dock.
- Badges: LIVE / SNAP / SEED / REF. Statistical flags only — see `ETHOS.md`.

## UI components
Filters use `@ui-sdk/react` Select (via `components/terminal/Pick.tsx`) and SegmentedControl, styled flat in `globals.css` (`.pick-*`, `[data-slot=segmented-control*]`). No native `<select>`.

## Before ui-sdk work
Read `node_modules/@ui-sdk/react/docs/llms.txt`. For a new component, also search `docs/core.md` and read `rendering.md`.

## Legal
Follow `ETHOS.md` (CC-BY 4.0, Ley 7021/2022, Ley 7593/2025, Código Penal Arts. 150–152). Never ship accusatory wording.
