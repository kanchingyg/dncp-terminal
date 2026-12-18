import { safeHttps } from "@/lib/format";
import {
  formatDesvioBadge,
  formatOferenteUnico,
  formatPlazo,
  SPREAD_METHOD,
} from "@/lib/stats";
import type { MedianSource, SourceKind, SpreadLabel, TenderDto, TenderStatus } from "@/lib/types";

export function SourceTag({ source }: { source: SourceKind }) {
  const label = source === "reference" ? "REF" : source === "snapshot" ? "SNAP" : source.toUpperCase();
  return <span className={`tag tag-${source}`}>{label}</span>;
}

export function StatusTag({ status }: { status: TenderStatus }) {
  const label = status === "open" ? "OPEN" : status === "awarded" ? "AWARDED" : "CLOSED";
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
  if (!badge && !label) return <span className="num">—</span>;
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
        <span className="tag tag-below" title="Conteo de oferentes en el release OCDS. Hecho descriptivo, no una imputación.">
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
