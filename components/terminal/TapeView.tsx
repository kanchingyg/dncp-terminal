"use client";

import {
  Pagination,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from "@ui-sdk/react/pagination";
import { formatCompact, formatDay, formatUsd } from "@/lib/format";
import { companyRuc } from "@/lib/pii";
import type { TenderDto } from "@/lib/types";
import { SourceTag, StatFlags, StatusTag } from "@/components/terminal/format-ui";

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
          Paraguay tape. Spread is the unit price versus the family median of PY awards in this cache.
        </caption>
        <thead>
          <tr>
            <th>Status</th>
            <th>Title</th>
            <th>Buyer</th>
            <th className="num">Budget</th>
            <th className="num">Award</th>
            <th className="num">Vs median</th>
            <th>Deadline</th>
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
                <StatusTag status={row.status} /> <SourceTag source={row.source} />
              </td>
              <td>
                <span className="clip">{row.title}</span>
                <span className="sub clip">{row.ocid} · {row.familyLabel}</span>
              </td>
              <td><span className="clip">{row.buyer}</span></td>
              <td>{moneyPair(row.budgetPyg, row.budgetUsd)}</td>
              <td>{moneyPair(row.awardPyg, row.awardUsd)}</td>
              <td><StatFlags row={row} /></td>
              <td className="num">{formatDay(row.deadline)}</td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={7}>0 rows for this filter. Clear the query or switch source.</td>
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
              <span>
                <StatusTag status={row.status} /> <SourceTag source={row.source} />
              </span>
              <StatFlags row={row} withLinks={false} />
            </span>
            <h2>{row.title}</h2>
            <span className="sub clip">{row.buyer} · {row.familyLabel}</span>
            <span className="card-bot">
              <span>{formatCompact(row.budgetPyg)}</span>
              <span>{row.awardPyg != null ? formatCompact(row.awardPyg) : "No award"}</span>
            </span>
          </button>
        ))}
        {rows.length === 0 ? <p className="note" style={{ padding: 8 }}>0 rows for this filter.</p> : null}
      </div>
      <div className="pager">
        <Pagination aria-label="Tape pages" page={page} pageCount={pageCount} onPageChange={(next) => onPage(next)}>
          <PaginationList>
            {({ items }) => (
              <>
                <PaginationItem>
                  <PaginationPrevious>PREV</PaginationPrevious>
                </PaginationItem>
                {items.map((item, index) => (
                  <PaginationItem key={`${String(item)}-${index}`}>
                    {typeof item === "number" ? <PaginationLink page={item} /> : <span className="note">…</span>}
                  </PaginationItem>
                ))}
                <PaginationItem>
                  <PaginationNext>NEXT</PaginationNext>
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
  if (!row) return <p className="note">Select a row.</p>;
  return (
    <div className="stack">
      <div className="section-label">LINKED RECORD</div>
      <h2 className="clip" style={{ fontSize: 14, fontWeight: 500 }}>{row.title}</h2>
      <div className="sub">{row.buyer}</div>
      <div>
        <StatusTag status={row.status} /> <SourceTag source={row.source} /> <span className="tag">{row.platform}</span>
      </div>
      <div className="kv"><span>Budget</span><b>{formatCompact(row.budgetPyg)} · {formatUsd(row.budgetUsd)}</b></div>
      <div className="kv"><span>Award</span><b>{formatCompact(row.awardPyg)} · {formatUsd(row.awardUsd)}</b></div>
      <div className="kv"><span>Unit budget</span><b>{formatCompact(row.unitBudgetPyg)}</b></div>
      <div className="kv"><span>Unit award</span><b>{formatCompact(row.unitAwardPyg)}</b></div>
      <div className="kv"><span>Supplier</span><b className="clip">{row.supplierName ?? "—"}</b></div>
      {companyRuc(row.supplierId) ? <div className="kv"><span>Supplier ID</span><b>{companyRuc(row.supplierId)}</b></div> : null}
      <div className="kv"><span>Vs mediana</span><b><StatFlags row={row} /></b></div>
      {row.unspscId ? <div className="kv"><span>UNSPSC</span><b>{row.unspscId}{row.nivel5Id ? ` · N5 ${row.nivel5Id}` : ""}</b></div> : null}
      <p className="note">
        DESVÍO is (unit price − family median) / median. Family buckets mix specifications. Labels are statistical only — not a finding about a supplier. DNCP open data: CC-BY 4.0.
      </p>
      <button type="button" onClick={onOpen}>ARMAR OFERTA</button>
    </div>
  );
}
