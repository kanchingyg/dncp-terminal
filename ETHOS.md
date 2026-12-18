# DNCP Terminal — legal & product ethos

## Open data license
- Paraguayan DNCP v3 OCDS open data is used under **Creative Commons Attribution 4.0** ([CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
- Attribute DNCP in the UI (ticker / offer drawer). Do not strip provenance badges (LIVE / SNAP / SEED / REF).

## Neutrality (Código Penal PY Arts. 150–152; Ley 7021/2022)
Statistical distance is **not** an accusation. Forbidden in product copy, badges, tooltips, comments, and commit messages:

- sobreprecio, corrupto, corrupción, direccionado, fraude, fraudulento, soborno, cartel, amañado, irregular (as moral judgment)

Allowed, required form for price distance:

- `DESVÍO +X.X% vs MEDIANA DNCP 24m, n=N`
- Tooltip must state the formula: `(precio − mediana) / mediana × 100` on PY awarded unit prices in the family cache window
- Link to the source OCDS record when available
- Dense table rows and phone cards may split this string under a `Desvío` column header: `+X.X%` over `vs MEDIANA DNCP 24m, n=N`. The full string stays in the cell's tooltip and `aria-label` and in the detail panel.
- A real (LIVE/SNAP/REF) row is never compared with a synthetic SEED median, and medians never mix units of measure.
- No DESVÍO when the median rests on fewer than 5 awards (`MIN_MEDIAN_N` in `lib/stats.ts`); the cell shows `n=N < 5` instead.

Other descriptive flags (facts from the record, not moral claims):

- `OFERENTE ÚNICO 1/1` — bidder count from OCDS awards/suppliers
- `PLAZO Xd` — days from publication to tenderPeriod end

Sourcing calls stay operational only: **Importar de Brasil**, **Comprar local**, **Ofertar**. Never imply wrongdoing.

## Personal data (Ley Nº 7593/2025)
- Mask or omit natural-person CI numbers, personal phones, and personal emails in supplier/contact display (`lib/pii.ts`).
- Legal entities (S.A., S.R.L., E.A.S., etc.) and public buyers may remain visible.
- Natural-person-looking names may be shortened; never re-surface stripped contact fields.

## Methodology honesty
- SEED rows are synthetic. SNAP is a captured DNCP extract. REF desks are not registered bidders.
- Family medians mix specifications; caption every spread surface with that caveat.
- Armador de Ofertas is human-in-the-loop: blank manual price until typed; no auto-submission to DNCP.
