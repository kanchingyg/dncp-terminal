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
      <div className="section-label">MEDIANAS POR FAMILIA · ADJUDICACIONES PY</div>
      <p className="note">
        Adjudicaciones con DESVÍO ≥25% y ≥40% sobre la mediana de su familia y unidad en los últimos 24 meses. Cada familia mezcla especificaciones distintas. Es un dato estadístico, no un juicio.
      </p>
      <div className="table-scroll">
      <table className="family-table">
        <thead>
          <tr>
            <th>Familia</th>
            <th className="num">N</th>
            <th className="num">Mediana</th>
            <th className="num">P25</th>
            <th className="num">P75</th>
            <th className="num">DESV≥25%</th>
            <th className="num">DESV≥40%</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((row) => (
            <tr key={`${row.family}|${row.unit}`} aria-selected={active === row}>
              <td>
                <button type="button" onClick={() => onFamily(row.family)}>{row.label}</button>{" "}
                <span className={row.medianSource === "seed" ? "tag tag-seed" : "tag"}>{row.medianSource === "seed" ? "SEED" : "DNCP"}</span>
                <span className="sub" style={{ display: "block" }}>por {row.unit || "unidad sin indicar"}</span>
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
        <span className="note">Línea llena: curva de referencia. Punteada: mediana de los datos PY.</span>
      </div>
      <TrendChart points={series} countries={countries} />
      {active ? (
        <p className="note">
          {active.label} (por {active.unit || "unidad sin indicar"}): mediana {formatCompact(active.medianPyg)} sobre {active.n} precios unitarios adjudicados ({active.medianSource === "seed" ? "SEED, sintéticos" : "DNCP, 24 meses"}).
        </p>
      ) : (
        <p className="note">Ninguna familia coincide con la búsqueda.</p>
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
      <div className="section-label">PRECIO UNITARIO DE REFERENCIA · MERCOSUR</div>
      <div className="command-line" style={{ padding: 0, border: 0 }}>
        <label>
          <span className="sub">Familia </span>
          <select aria-label="Familia de referencia" value={family} onChange={(event) => onFamily(event.target.value)}>
            {FAMILIES.map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="note">
        Las barras son precios unitarios de referencia, salvo las marcadas LIVE o SNAP. Chile y Argentina solo tienen referencia. Uruguay (ARCE) y Brasil (PNCP, Compras.gov.br) se actualizan al sincronizar. Los montos de PNCP debajo de las barras son totales del lote, no precios unitarios.
      </p>
      <CountryBars rows={benchmarks} active={activeCountry} onPick={onCountry} />
      {active ? (
        <div className="stack">
          <div className="kv"><span>Mesa</span><b>{active.supplierLabel}</b></div>
          <div className="kv"><span>Contacto</span><b>{maskContactText(active.contact)}</b></div>
          <div className="kv"><span>Entrega</span><b>{active.leadDays} días, referencia</b></div>
          <div className="kv"><span>Unidad</span><b>{formatUsd(active.unitPriceUsd, 2)} / {active.unit}</b></div>
          <div className="kv"><span>Plataforma</span><b>{active.platform}</b></div>
        </div>
      ) : (
        <p className="note">Esta familia no tiene precio de referencia.</p>
      )}
      <div className="section-label">LLAMADOS DE LA REGIÓN</div>
      {notices.length === 0 ? (
        <p className="note">Todavía no hay llamados de la región en esta familia. Tocá SINC para traerlos.</p>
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
