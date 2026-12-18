import { safeHttps } from "@/lib/format";
import {
  formatDesvioBadge,
  formatDesvioPct,
  formatMedianBasis,
  formatOferenteUnico,
  formatPlazo,
  MIN_MEDIAN_N,
  SPREAD_METHOD,
} from "@/lib/stats";
import type { MedianSource, SourceKind, SpreadLabel, TenderDto, TenderStatus } from "@/lib/types";

export function SourceTag({ source }: { source: SourceKind }) {
  const label = source === "reference" ? "REF" : source === "snapshot" ? "SNAP" : source.toUpperCase();
  return <span className={`tag tag-${source}`}>{label}</span>;
}

export function StatusTag({ status }: { status: TenderStatus }) {
  const label = status === "open" ? "ABIERTA" : status === "awarded" ? "ADJUDICADA" : "CERRADA";
  return <span className={`tag tag-${status}`}>{label}</span>;
}

export function SpreadTag({
  label,
  pct,
  medianN,
  medianSource,
  recordUrl,
}: {
  label: SpreadLabel | null;
  pct: number | null;
  medianN?: number | null;
  medianSource?: MedianSource | null;
  recordUrl?: string | null;
}) {
  const badge = formatDesvioBadge(pct, medianN ?? null, medianSource ?? null);
  if (!badge && !label) {
    const why =
      medianN == null
        ? "Sin mediana DNCP en esta familia y unidad"
        : medianN < MIN_MEDIAN_N
          ? `Mediana con n=${medianN} < ${MIN_MEDIAN_N}: no se compara`
          : "Sin precio unitario para comparar";
    return <span className="sub">{why}</span>;
  }
  const tone =
    label === "desvio_extremo" ? "tag-risk" : label === "desvio_alto" ? "tag-spread" : label === "bajo_mediana" ? "tag-below" : "tag";
  const safeUrl = safeHttps(recordUrl ?? null);
  return (
    <span className="num spread-cell">
      {badge ? (
        <span className={`tag ${tone}`} title={SPREAD_METHOD}>
          {badge}
        </span>
      ) : null}
      {safeUrl ? (
        <a className="record-link" href={safeUrl} target="_blank" rel="noreferrer" title="Registro OCDS fuente">
          OCDS
        </a>
      ) : null}
    </span>
  );
}

export function StatFlags({ row, withLinks = true }: { row: TenderDto; withLinks?: boolean }) {
  const unico = formatOferenteUnico(row.bidderCount);
  const plazo = formatPlazo(row.plazoDays);
  return (
    <span className="flag-row">
      <SpreadTag
        label={row.spreadLabel}
        pct={row.spreadPct}
        medianN={row.medianN}
        medianSource={row.medianSource}
        recordUrl={withLinks ? row.recordUrl : null}
      />
      {unico ? (
        <span className="tag tag-below" title="Cantidad de oferentes según el registro OCDS. Dato descriptivo.">
          {unico}
        </span>
      ) : null}
      {plazo ? (
        <span className="tag" title="Días entre publicación y cierre del llamado (OCDS tenderPeriod).">
          {plazo}
        </span>
      ) : null}
      {row.nivel5Id ? (
        <span className="tag" title={`Nivel 5 DNCP → UNSPSC ${row.unspscId ?? "—"}`}>
          N5 {row.nivel5Id}
        </span>
      ) : null}
    </span>
  );
}

function spreadTone(label: SpreadLabel | null): string {
  return label === "desvio_extremo" ? "tone-risk" : label === "desvio_alto" ? "tone-spread" : label === "bajo_mediana" ? "tone-below" : "";
}

/** Dense table/card cell: signed % on top, median basis below. The full badge text is the label. */
export function DesvioCell({ row }: { row: TenderDto }) {
  const pct = formatDesvioPct(row.spreadPct);
  const unico = formatOferenteUnico(row.bidderCount);
  if (!pct) {
    const thin = row.medianN != null && row.medianN > 0 && row.medianN < MIN_MEDIAN_N;
    return (
      <span
        className="desvio-cell"
        title={
          thin
            ? `Mediana con n=${row.medianN}: muy pocas adjudicaciones para comparar.`
            : row.medianN == null
              ? "Todavía no hay adjudicaciones DNCP de esta familia en la misma unidad de medida. Sincronizá más para completar la mediana."
              : undefined
        }
      >
        <span className="num muted">—</span>
        {thin ? <span className="sub num">n={row.medianN} &lt; {MIN_MEDIAN_N}</span> : null}
        {row.medianN == null && row.family !== "otros" ? <span className="sub">sin mediana DNCP</span> : null}
      </span>
    );
  }
  const full = formatDesvioBadge(row.spreadPct, row.medianN ?? null, row.medianSource ?? null) ?? "";
  return (
    <span className="desvio-cell" title={`${full}. ${SPREAD_METHOD}`} aria-label={full}>
      <span className={`desvio-pct num ${spreadTone(row.spreadLabel)}`}>{pct}</span>
      <span className="sub num">{formatMedianBasis(row.medianN ?? null, row.medianSource ?? null)}</span>
      {unico ? <span className="sub tone-below">{unico}</span> : null}
    </span>
  );
}
