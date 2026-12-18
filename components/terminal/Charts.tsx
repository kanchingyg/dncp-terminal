import type { BenchmarkDto, Country, SeriesPoint } from "@/lib/types";
import { formatUsd } from "@/lib/format";

const COLOR: Record<Country, string> = {
  PY: "#f5a623",
  BR: "#3ecf8e",
  CL: "#79c0ff",
  UY: "#7fd1d1",
  AR: "#e07a5f",
};

export function TrendChart({ points, countries }: { points: SeriesPoint[]; countries: readonly Country[] }) {
  const shown = points.filter((point) => countries.includes(point.country));
  const months = [...new Set(shown.map((point) => point.month))].sort();
  const values = shown.map((point) => point.medianUsd).filter((value) => value > 0);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 1;
  const span = max - min || 1;
  const width = 640;
  const height = 200;
  const pad = 28;
  const xAt = (month: string) => {
    const index = Math.max(0, months.indexOf(month));
    const denom = Math.max(1, months.length - 1);
    return pad + (index / denom) * (width - pad * 2);
  };
  const yAt = (value: number) => height - pad - ((value - min) / span) * (height - pad * 2);
  const seriesKeys = countries.flatMap((country) =>
    (["reference", "dataset"] as const).map((source) => ({ country, source })),
  );

  return (
    <svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Evolución del precio unitario por familia">
      <line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} stroke="#2a3138" />
      {seriesKeys.map(({ country, source }) => {
        const rows = shown
          .filter((point) => point.country === country && point.source === source)
          .sort((a, b) => a.month.localeCompare(b.month));
        if (rows.length < 2) return null;
        const d = rows.map((point) => `${xAt(point.month)},${yAt(point.medianUsd)}`).join(" ");
        return (
          <polyline
            key={`${country}-${source}`}
            fill="none"
            stroke={COLOR[country]}
            strokeWidth={source === "dataset" ? 1.25 : 1.6}
            strokeDasharray={source === "dataset" ? "4 3" : undefined}
            points={d}
          />
        );
      })}
      {months.filter((_, index) => index % 3 === 0).map((month) => (
        <text key={month} x={xAt(month)} y={height - 8} fill="#93a0aa" fontSize="10" textAnchor="middle">
          {month.slice(2)}
        </text>
      ))}
      <text x={pad} y={14} fill="#93a0aa" fontSize="10">
        {formatUsd(max, 2)}
      </text>
      <text x={pad} y={height - pad - 4} fill="#93a0aa" fontSize="10">
        {formatUsd(min, 2)}
      </text>
    </svg>
  );
}

export function CountryBars({
  rows,
  active,
  onPick,
}: {
  rows: BenchmarkDto[];
  active: Country;
  onPick: (country: Country) => void;
}) {
  const max = Math.max(...rows.map((row) => row.unitPriceUsd), 1);
  return (
    <div className="bars" role="group" aria-label="Precio unitario por país">
      {rows.map((row) => (
        <button
          key={row.id}
          type="button"
          className={active === row.country ? "bar on" : "bar"}
          onClick={() => onPick(row.country)}
          aria-pressed={active === row.country}
        >
          <span>{row.country}</span>
          <span className="bar-track" aria-hidden="true">
            <span className="bar-fill" style={{ width: `${(row.unitPriceUsd / max) * 100}%`, background: COLOR[row.country] }} />
          </span>
          <span className="num">{formatUsd(row.unitPriceUsd, 2)}</span>
          <span className={`tag tag-${row.source}`}>{row.source === "reference" ? "REF" : row.source}</span>
        </button>
      ))}
    </div>
  );
}

export function countryColor(country: Country): string {
  return COLOR[country];
}
