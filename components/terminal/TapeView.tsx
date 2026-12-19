"use client";

import {
  Pagination,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from "@ui-sdk/react/pagination";
import { formatCompact, formatDay, formatUsd, safeHttps } from "@/lib/format";
import { companyRuc } from "@/lib/pii";
import type { TenderDto } from "@/lib/types";
import { formatPlazo } from "@/lib/stats";
import { DesvioCell, SourceTag, StatusTag } from "@/components/terminal/format-ui";

type Props = {
  rows: TenderDto[];
  total: number;
  page: number;
  pageSize: number;
  selected: string | null;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onPage: (page: number) => void;
};

function moneyPair(pyg: number | null, usd: number | null) {
  if (pyg == null) return <div className="num muted">—</div>;
  return (
    <>
      <div className="num">{formatCompact(pyg)}</div>
      <div className="sub num">{formatUsd(usd)}</div>
    </>
  );
}

export function TapeView({ rows, total, page, pageSize, selected, onSelect, onOpen, onPage }: Props) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div>
      <table className="tape-table tape-main">
        <caption className="sub" style={{ captionSide: "top", textAlign: "left", padding: "4px 6px" }}>
          Llamados de Paraguay. El desvío compara el precio unitario con la mediana de adjudicaciones PY de su familia y unidad de medida.
        </caption>
        <thead>
          <tr>
            <th>Estado</th>
            <th>Título</th>
            <th>Convocante</th>
            <th className="num" title="Presupuesto; si ya se adjudicó, también el monto adjudicado">Monto</th>
            <th className="num">Desvío</th>
            <th className="num">Cierre</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              aria-selected={selected === row.id}
              onClick={() => onSelect(row.id)}
              onDoubleClick={() => onOpen(row.id)}
            >
              <td>
                <span className="tag-stack">
                  <StatusTag status={row.status} />
                  <SourceTag source={row.source} />
                </span>
              </td>
              <td>
                <span className="clip">{row.title}</span>
                <span className="sub clip">{row.ocid} · {row.familyLabel}</span>
              </td>
              <td><span className="clip">{row.buyer}</span></td>
              <td>
                {moneyPair(row.budgetPyg, row.budgetUsd)}
                {row.awardPyg != null ? <div className="sub num">adj. {formatCompact(row.awardPyg)}</div> : null}
              </td>
              <td className="num"><DesvioCell row={row} /></td>
              <td className="num">
                <div>{formatDay(row.deadline)}</div>
                <div className="sub">{formatPlazo(row.plazoDays)?.replace("PLAZO ", "plazo ") ?? ""}</div>
              </td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={6}>Ningún llamado con este filtro. Borrá la búsqueda o cambiá la fuente.</td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <div className="tape-cards">
        {rows.map((row) => (
          <button
            key={row.id}
            type="button"
            className="card"
            aria-selected={selected === row.id}
            onClick={() => {
              onSelect(row.id);
              onOpen(row.id);
            }}
          >
            <span className="card-top">
              <span className="card-tags">
                <StatusTag status={row.status} /> <SourceTag source={row.source} />
              </span>
              <span className="sub num">cierra {formatDay(row.deadline)}</span>
            </span>
            <h2>{row.title}</h2>
            <span className="sub clip">{row.buyer} · {row.familyLabel}</span>
            <span className="card-bot">
              <span className="num">
                {formatCompact(row.awardPyg ?? row.budgetPyg)}
                <span className="sub"> {row.awardPyg != null ? "adjudicado" : "presupuesto"}</span>
              </span>
              <div className="rail-desvio"><DesvioCell row={row} /></div>
            </span>
          </button>
        ))}
        {rows.length === 0 ? <p className="note" style={{ padding: 8 }}>Ningún llamado con este filtro.</p> : null}
      </div>
      <div className="pager">
        <Pagination aria-label="Páginas de llamados" page={page} pageCount={pageCount} onPageChange={(next) => onPage(next)}>
          <PaginationList>
            {({ items }) => (
              <>
                <PaginationItem>
                  <PaginationPrevious>ANT.</PaginationPrevious>
                </PaginationItem>
                {items.map((item, index) => (
                  <PaginationItem key={`${String(item)}-${index}`}>
                    {typeof item === "number" ? <PaginationLink page={item} /> : <span className="note">…</span>}
                  </PaginationItem>
                ))}
                <PaginationItem>
                  <PaginationNext>SIG.</PaginationNext>
                </PaginationItem>
              </>
            )}
          </PaginationList>
        </Pagination>
      </div>
    </div>
  );
}

export function RailPreview({
  row,
  onOpen,
}: {
  row: TenderDto | null;
  onOpen: () => void;
}) {
  if (!row) return <p className="note">Elegí un llamado.</p>;
  return (
    <div className="stack">
      <div className="section-label">LLAMADO ELEGIDO</div>
      <h2 className="clip" style={{ fontSize: 14, fontWeight: 500 }}>{row.title}</h2>
      <div className="sub">{row.buyer}</div>
      <div>
        <StatusTag status={row.status} /> <SourceTag source={row.source} /> <span className="tag">{row.platform}</span>
      </div>
      <div className="kv"><span>Presupuesto</span><b>{formatCompact(row.budgetPyg)} · {formatUsd(row.budgetUsd)}</b></div>
      {row.awardPyg != null ? <div className="kv"><span>Adjudicado</span><b>{formatCompact(row.awardPyg)} · {formatUsd(row.awardUsd)}</b></div> : null}
      {row.unitBudgetPyg != null ? <div className="kv"><span>Presupuesto unitario</span><b>{formatCompact(row.unitBudgetPyg)}</b></div> : null}
      {row.unitAwardPyg != null ? <div className="kv"><span>Adjudicado unitario</span><b>{formatCompact(row.unitAwardPyg)}</b></div> : null}
      {row.supplierName ? <div className="kv"><span>Proveedor</span><b className="clip">{row.supplierName}</b></div> : null}
      {companyRuc(row.supplierId) ? <div className="kv"><span>Identificación</span><b>{companyRuc(row.supplierId)}</b></div> : null}
      <div className="section-label">VS. MEDIANA</div>
      <DesvioCell row={row} />
      {formatPlazo(row.plazoDays) ? <div className="kv"><span>Plazo</span><b>{formatPlazo(row.plazoDays)?.replace("PLAZO ", "")}</b></div> : null}
      {safeHttps(row.recordUrl) ? (
        <div className="kv"><span>Registro</span><b><a className="record-link" href={safeHttps(row.recordUrl) ?? undefined} target="_blank" rel="noreferrer">OCDS</a></b></div>
      ) : null}
      {row.unspscId ? <div className="kv"><span>UNSPSC</span><b>{row.unspscId}{row.nivel5Id ? ` · N5 ${row.nivel5Id}` : ""}</b></div> : null}
      <p className="note">
        DESVÍO = (precio unitario − mediana de la familia en la misma unidad) / mediana. Cada familia mezcla especificaciones distintas. Es un dato estadístico, no una conclusión sobre el proveedor. Datos abiertos DNCP: CC-BY 4.0.
      </p>
      <button type="button" onClick={onOpen}>ARMAR OFERTA</button>
    </div>
  );
}
