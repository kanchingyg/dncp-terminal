"use client";

import { useEffect, useState } from "react";
import { FAMILIES, familyLabel } from "@/lib/families";
import { formatCompact } from "@/lib/format";
import { listQueryString } from "@/lib/list-query";
import type { PageDto, TenderDto } from "@/lib/types";
import { SourceTag, StatusTag } from "@/components/terminal/format-ui";

export type WatchLine = { id: string; query: string; family: string };

const STORAGE_KEY = "dncp-terminal-watches";

const SUGGESTED: WatchLine[] = [
  { id: "sug-consultoria", query: "", family: "consultoria" },
  { id: "sug-vehiculos", query: "", family: "vehiculos" },
  { id: "sug-limpieza", query: "bolsa", family: "limpieza" },
];

function loadWatches(): WatchLine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const record = item as { id?: unknown; query?: unknown; family?: unknown };
      if (typeof record.id !== "string" || typeof record.query !== "string" || typeof record.family !== "string") return [];
      return [{ id: record.id, query: record.query, family: record.family }];
    });
  } catch {
    return [];
  }
}

export function WatchView({ onOpen }: { onOpen: (id: string) => void }) {
  const [lines, setLines] = useState<WatchLine[]>([]);
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState("all");
  const [matches, setMatches] = useState<Record<string, TenderDto[]>>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setLines(loadWatches());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      // Private browsing / quota — watches stay in-memory for this session.
    }
  }, [lines, ready]);

  const shown = [...lines, ...SUGGESTED.filter((item) => !lines.some((line) => line.family === item.family && line.query === item.query))];

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const next: Record<string, TenderDto[]> = {};
      try {
        await Promise.all(
          shown.map(async (line) => {
            const params = listQueryString({
              q: line.query,
              status: "open",
              family: line.family,
              source: "all",
              country: "PY",
              sort: "deadline",
              dir: "asc",
              page: 1,
              pageSize: 8,
            });
            try {
              const response = await fetch(`/api/tenders?${params}`, { signal: controller.signal });
              if (!response.ok) return;
              const body = (await response.json()) as PageDto<TenderDto>;
              next[line.id] = body.rows;
            } catch {
              if (controller.signal.aborted) return;
            }
          }),
        );
      } catch {
        if (controller.signal.aborted) return;
      }
      if (!controller.signal.aborted) setMatches(next);
    })();
    return () => controller.abort();
  }, [shown.map((line) => `${line.id}:${line.query}:${line.family}`).join("|")]);

  function addLine() {
    const line: WatchLine = { id: crypto.randomUUID(), query: query.trim(), family };
    setLines((current) => [...current, line]);
    setQuery("");
  }

  return (
    <div className="stack" style={{ padding: 8 }}>
      <div className="section-label">LÍNEAS DE PRODUCTO</div>
      <p className="note">Las líneas quedan guardadas en este navegador. Abrir un llamado arma un borrador de oferta; no se presenta nada.</p>
      <div className="watch-form">
        <input aria-label="Línea de producto" placeholder="Línea de producto" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select aria-label="Familia a seguir" value={family} onChange={(event) => setFamily(event.target.value)}>
          <option value="all">Todas las familias</option>
          {FAMILIES.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
        <button type="button" onClick={addLine}>AGREGAR</button>
      </div>
      {shown.map((line) => {
        const saved = lines.some((item) => item.id === line.id);
        const rows = matches[line.id] ?? [];
        const familyName = line.family === "all" ? "Todas las familias" : familyLabel(line.family);
        const label = line.query || familyName;
        return (
          <section key={line.id}>
            <div className="kv">
              <span>{saved ? "SEGUIDA" : "SUGERIDA"} · {label}{line.query ? ` · ${familyName}` : ""}</span>
              <b>
                {rows.length} {rows.length === 1 ? "abierta" : "abiertas"}{" "}
                {saved ? (
                  <button type="button" onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))}>QUITAR</button>
                ) : (
                  <button type="button" onClick={() => setLines((current) => [...current, { ...line, id: crypto.randomUUID() }])}>SEGUIR</button>
                )}
              </b>
            </div>
            {rows.map((row) => (
              <button key={row.id} type="button" className="card" onClick={() => onOpen(row.id)}>
                <span className="card-top">
                  <span><StatusTag status={row.status} /> <SourceTag source={row.source} /></span>
                  <span>{formatCompact(row.budgetPyg)}</span>
                </span>
                <h2>{row.title}</h2>
                <span className="sub clip">{row.buyer}</span>
              </button>
            ))}
            {rows.length === 0 ? <p className="note">No hay llamados abiertos para esta línea.</p> : null}
          </section>
        );
      })}
    </div>
  );
}
