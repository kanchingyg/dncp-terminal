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
import { formatCompact, formatUsd } from "@/lib/format";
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
        Win rate is wins ÷ recorded bids. It stays blank when the cache only has awards, which is the case for the live DNCP feed. Non-PY footprint marks on seed names are reference marks, not foreign awards.
      </p>
      <table className="tape-table">
        <thead>
          <tr>
            <th>Supplier</th>
            <th className="num">Wins</th>
            <th className="num">Win rate</th>
            <th className="num">Volume</th>
            <th>Categories</th>
            <th>Footprint</th>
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
              <td className="num">{row.winRate == null ? "—" : `${(row.winRate * 100).toFixed(1)}%`}</td>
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
              <td colSpan={6}>0 suppliers for this search.</td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <div className="tape-cards">
        {rows.map((row, index) => (
          <div key={`${row.supplierId ?? row.name}-${index}`} className="card">
            <strong className="clip">{row.name}</strong>
            {companyRuc(row.supplierId) ? <div className="sub">{companyRuc(row.supplierId)}</div> : null}
            <div className="sub">{row.wins} wins · {row.winRate == null ? "win rate n/a" : `${(row.winRate * 100).toFixed(1)}%`} · {formatCompact(row.volumePyg)}</div>
            <div className="sub">{row.footprint.join(" · ")} · {row.categories.map(familyLabel).join(", ")}</div>
          </div>
        ))}
      </div>
      <div className="pager">
        <Pagination aria-label="Supplier pages" page={page} pageCount={pageCount} onPageChange={(next) => onPage(next)}>
          <PaginationList>
            {({ items }) => (
              <>
                <PaginationItem><PaginationPrevious>PREV</PaginationPrevious></PaginationItem>
                {items.map((item, index) => (
                  <PaginationItem key={`${String(item)}-${index}`}>
                    {typeof item === "number" ? <PaginationLink page={item} /> : <span>…</span>}
                  </PaginationItem>
                ))}
                <PaginationItem><PaginationNext>NEXT</PaginationNext></PaginationItem>
              </>
            )}
          </PaginationList>
        </Pagination>
      </div>
    </div>
  );
}
