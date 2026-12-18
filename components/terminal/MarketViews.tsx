"use client";

import { useState } from "react";
import { CountryBars, TrendChart, countryColor } from "@/components/terminal/Charts";
import { SourceTag } from "@/components/terminal/format-ui";
import { FAMILIES } from "@/lib/families";
import { formatCompact, formatUsd } from "@/lib/format";
import { maskContactText } from "@/lib/pii";
import type { BenchmarkDto, Country, FamilyStat, SeriesPoint, TenderDto } from "@/lib/types";
import { COUNTRIES } from "@/lib/types";

export function SpreadsView({
  families,
  series,
  family,
  onFamily,
  query,
}: {
  families: FamilyStat[];
  series: SeriesPoint[];
  family: string;
  onFamily: (family: string) => void;
  query: string;
}) {
  const [countries, setCountries] = useState<Country[]>(["PY", "BR"]);
  const filtered = families.filter((row) => {
    if (!query.trim()) return true;
    const text = `${row.label} ${row.family}`.toLowerCase();
    return text.includes(query.trim().toLowerCase());
  });
  const active = filtered.find((row) => row.family === family) ?? filtered[0] ?? null;

  function toggle(country: Country) {
    setCountries((current) => {
      if (current.includes(country)) {
        return current.length === 1 ? current : current.filter((item) => item !== country);
      }
      return [...current, country];
    });
  }

  return (
    <div className="stack" style={{ padding: 8 }}>
      <div className="section-label">FAMILY MEDIANS · PY AWARDS IN CACHE</div>
      <p className="note">
        DESVÍO ≥25% / ≥40% above the family median of PY awards in cache (≈24m). Labels are statistical only — never an accusation.
      </p>
      <div className="table-scroll">
      <table className="family-table">
        <thead>
          <tr>
            <th>Family</th>
            <th className="num">N</th>
            <th className="num">Median</th>
            <th className="num">P25</th>
            <th className="num">P75</th>
            <th className="num">DESV≥25%</th>
            <th className="num">DESV≥40%</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((row) => (
            <tr key={row.family} aria-selected={active?.family === row.family}>
              <td>
                <button type="button" onClick={() => onFamily(row.family)}>{row.label}</button>{" "}
                <span className={row.medianSource === "seed" ? "tag tag-seed" : "tag"}>{row.medianSource === "seed" ? "SEED" : "DNCP"}</span>
              </td>
              <td className="num">{row.n}</td>
              <td className="num">{formatCompact(row.medianPyg)}</td>
              <td className="num">{formatCompact(row.p25Pyg)}</td>
              <td className="num">{formatCompact(row.p75Pyg)}</td>
              <td className="num">{row.desvioAlto}</td>
              <td className="num">{row.desvioExtremo}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className="legend-row">
        {COUNTRIES.map((country) => (
          <button key={country} type="button" aria-pressed={countries.includes(country)} onClick={() => toggle(country)}>
            <i className="swatch" style={{ background: countryColor(country) }} />
            {country}
          </button>
        ))}
        <span className="note">Solid = reference curve. Dashed = PY dataset median.</span>
      </div>
      <TrendChart points={series} countries={countries} />
      {active ? (
        <p className="note">
          {active.label}: median {formatCompact(active.medianPyg)} across {active.n} awarded unit prices ({active.medianSource === "seed" ? "SEED, synthetic" : "DNCP, 24m"}).
        </p>
      ) : (
        <p className="note">No family matches that text.</p>
      )}
    </div>
  );
}

export function CrossView({
  benchmarks,
  notices,
  family,
  onFamily,
  activeCountry,
  onCountry,
}: {
  benchmarks: BenchmarkDto[];
  notices: TenderDto[];
  family: string;
  onFamily: (family: string) => void;
  activeCountry: Country;
  onCountry: (country: Country) => void;
}) {
  const active = benchmarks.find((row) => row.country === activeCountry) ?? benchmarks[0] ?? null;
  return (
    <div className="stack" style={{ padding: 8 }}>
      <div className="section-label">MERCOSUR UNIT REFERENCE</div>
      <div className="command-line" style={{ padding: 0, border: 0 }}>
        <label>
          <span className="sub">Family </span>
          <select aria-label="Benchmark family" value={family} onChange={(event) => onFamily(event.target.value)}>
            {FAMILIES.filter((item) => item.usd).map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="note">
        Bars are reference unit prices unless a row is badged LIVE or SNAP. Chile and Argentina stay reference-only in this build. Uruguay ARCE awards and Brazil PNCP/Compras.gov.br notices sync when available; PNCP rows under the bars are lot totals, not unit prices.
      </p>
      <CountryBars rows={benchmarks} active={activeCountry} onPick={onCountry} />
      {active ? (
        <div className="stack">
          <div className="kv"><span>Desk</span><b>{active.supplierLabel}</b></div>
          <div className="kv"><span>Contact</span><b>{maskContactText(active.contact)}</b></div>
          <div className="kv"><span>Lead</span><b>{active.leadDays}d reference</b></div>
          <div className="kv"><span>Unit</span><b>{formatUsd(active.unitPriceUsd, 2)} / {active.unit}</b></div>
          <div className="kv"><span>Platform</span><b>{active.platform}</b></div>
        </div>
      ) : (
        <p className="note">No reference row for this family.</p>
      )}
      <div className="section-label">LIVE REGIONAL NOTICES</div>
      {notices.length === 0 ? (
        <p className="note">No live Brazil or regional notice in this family yet. Run SYNC to pull a PNCP page.</p>
      ) : (
        notices.map((row) => (
          <div key={row.id} className="kv">
            <span className="clip">
              <SourceTag source={row.source} /> {row.country} {row.title}
            </span>
            <b>{formatCompact(row.awardPyg ?? row.budgetPyg)}</b>
          </div>
        ))
      )}
    </div>
  );
}
