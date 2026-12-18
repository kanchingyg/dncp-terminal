"use client";

import {
  Pagination,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from "@ui-sdk/react/pagination";
import { familyLabel } from "@/lib/families";
import { formatCompact, formatPct, formatUsd } from "@/lib/format";
import { companyRuc } from "@/lib/pii";
import type { SupplierDto } from "@/lib/types";
import { SourceTag } from "@/components/terminal/format-ui";

export function SupplierView({
  rows,
  total,
  page,
  pageSize,
  onPage,
}: {
  rows: SupplierDto[];
  total: number;
  page: number;
  pageSize: number;
  onPage: (page: number) => void;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div>
      <p className="note" style={{ padding: "6px 8px" }}>
        Tasa = adjudicaciones ÷ ofertas registradas. Queda vacía cuando solo hay adjudicaciones, como en los datos en vivo de la DNCP. En los proveedores SEED, los países fuera de PY son marcas de referencia, no adjudicaciones.
      </p>
      <table className="tape-table">
        <thead>
          <tr>
            <th>Proveedor</th>
            <th className="num">Adjudic.</th>
            <th className="num">Tasa</th>
            <th className="num">Volumen</th>
            <th>Familias</th>
            <th>Países</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.supplierId ?? row.name}-${index}`}>
              <td>
                <span className="clip">{row.name}</span>
                <span className="sub">
                  {row.sources.map((source) => (
                    <SourceTag key={source} source={source} />
                  ))}{" "}
                  {companyRuc(row.supplierId)}
                </span>
              </td>
              <td className="num">{row.wins}</td>
              <td className="num">{row.winRate == null ? "—" : formatPct(row.winRate * 100)}</td>
              <td className="num">
                {formatCompact(row.volumePyg)}
                <div className="sub">{formatUsd(row.volumeUsd)}</div>
              </td>
              <td>{row.categories.map(familyLabel).join(", ")}</td>
              <td>{row.footprint.join(" · ") || row.country}</td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={6}>Ningún proveedor coincide con la búsqueda.</td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <div className="tape-cards">
        {rows.map((row, index) => (
          <div key={`${row.supplierId ?? row.name}-${index}`} className="card">
            <strong className="clip">{row.name}</strong>
            {companyRuc(row.supplierId) ? <div className="sub">{companyRuc(row.supplierId)}</div> : null}
            <div className="sub">{row.wins} {row.wins === 1 ? "adjudicación" : "adjudicaciones"} · {row.winRate == null ? "sin tasa" : formatPct(row.winRate * 100)} · {formatCompact(row.volumePyg)}</div>
            <div className="sub">{row.footprint.join(" · ")} · {row.categories.map(familyLabel).join(", ")}</div>
          </div>
        ))}
      </div>
      <div className="pager">
        <Pagination aria-label="Páginas de proveedores" page={page} pageCount={pageCount} onPageChange={(next) => onPage(next)}>
          <PaginationList>
            {({ items }) => (
              <>
                <PaginationItem><PaginationPrevious>ANT.</PaginationPrevious></PaginationItem>
                {items.map((item, index) => (
                  <PaginationItem key={`${String(item)}-${index}`}>
                    {typeof item === "number" ? <PaginationLink page={item} /> : <span>…</span>}
                  </PaginationItem>
                ))}
                <PaginationItem><PaginationNext>SIG.</PaginationNext></PaginationItem>
              </>
            )}
          </PaginationList>
        </Pagination>
      </div>
    </div>
  );
}
