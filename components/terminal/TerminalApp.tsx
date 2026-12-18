"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Toolbar, ToolbarButton, ToolbarInput } from "@ui-sdk/react/toolbar";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { CommandPalette, type CommandId } from "@/components/terminal/CommandPalette";
import { CrossView, SpreadsView } from "@/components/terminal/MarketViews";
import { OfferDrawer, type TenderDetail } from "@/components/terminal/OfferDrawer";
import { RailPreview, TapeView } from "@/components/terminal/TapeView";
import { SupplierView } from "@/components/terminal/SupplierView";
import { WatchView } from "@/components/terminal/WatchView";
import { FAMILIES } from "@/lib/families";
import { formatRate, fxSourceLabel, parseRate } from "@/lib/format";
import { listQueryString } from "@/lib/list-query";
import type {
  BenchmarkDto,
  Country,
  FamilyStat,
  FxQuote,
  ListQuery,
  MetaDto,
  PageDto,
  PanelId,
  SeriesPoint,
  SupplierDto,
  TenderDto,
} from "@/lib/types";
import { isCountry, isPanel } from "@/lib/types";

type Props = {
  initial: PageDto<TenderDto>;
  initialMeta: MetaDto;
  initialQuery: ListQuery;
};

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(`La solicitud falló (${response.status})`);
  return (await response.json()) as T;
}

const AsuncionClock = memo(function AsuncionClock() {
  const [clock, setClock] = useState("");
  useEffect(() => {
    const tick = () => {
      setClock(
        new Intl.DateTimeFormat("es-PY", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hourCycle: "h23",
          timeZone: "America/Asuncion",
        }).format(new Date()),
      );
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return <span className="clock">{clock || "—"}</span>;
});

export function TerminalApp({ initial, initialMeta, initialQuery }: Props) {
  const [panel, setPanel] = useState<PanelId>("tape");
  const [query, setQuery] = useState(initialQuery);
  const [q, setQ] = useState(initialQuery.q);
  const [rows, setRows] = useState(initial.rows);
  const [total, setTotal] = useState(initial.total);
  const [meta, setMeta] = useState(initialMeta);
  const [fx, setFx] = useState<FxQuote>(initialMeta.fx);
  const [fxDraft, setFxDraft] = useState(formatRate(initialMeta.fx.pygPerUsd));
  const [selected, setSelected] = useState<string | null>(initial.rows[0]?.id ?? null);
  const [detail, setDetail] = useState<TenderDetail | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [suppliers, setSuppliers] = useState<PageDto<SupplierDto>>({ rows: [], total: 0, page: 1, pageSize: 20 });
  const [supplierPage, setSupplierPage] = useState(1);
  const [families, setFamilies] = useState<FamilyStat[]>([]);
  const [series, setSeries] = useState<SeriesPoint[]>([]);
  const [benchmarks, setBenchmarks] = useState<BenchmarkDto[]>([]);
  const [notices, setNotices] = useState<TenderDto[]>([]);
  const [origin, setOrigin] = useState<Country>("BR");
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const skipInitialTapeFetch = useRef(true);

  const marketFamily = query.family !== "all" ? query.family : (detail?.tender.family ?? "medicamentos");

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery((current) => {
        if (current.q === q) return current;
        return { ...current, q, page: 1 };
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    setSupplierPage(1);
  }, [query.q]);

  useEffect(() => {
    if (skipInitialTapeFetch.current) {
      skipInitialTapeFetch.current = false;
      return;
    }
    const params = listQueryString(query);
    const controller = new AbortController();
    void fetch(`/api/tenders?${params}`, { signal: controller.signal })
      .then((response) => readJson<PageDto<TenderDto>>(response))
      .then((page) => {
        setRows(page.rows);
        setTotal(page.total);
        setError("");
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "No se pudieron cargar los llamados");
      });
    return () => controller.abort();
  }, [query, fx.pygPerUsd]);

  // The drawer can hold a tender that is not on this tape page (opened from WATCH).
  useEffect(() => {
    if (drawer) return;
    setSelected((current) => (rows.some((row) => row.id === current) ? current : (rows[0]?.id ?? null)));
  }, [rows, drawer]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    void fetch(`/api/tenders/${encodeURIComponent(selected)}`, { signal: controller.signal })
      .then((response) => readJson<TenderDetail>(response))
      .then((body) => {
        setDetail(body);
        setError("");
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "No se pudo cargar el registro");
      });
    return () => controller.abort();
  }, [selected, fx.pygPerUsd, fx.source]);

  useEffect(() => {
    if (panel !== "suppliers") return;
    const controller = new AbortController();
    const params = new URLSearchParams({ q: query.q, page: String(supplierPage), pageSize: "20" });
    void fetch(`/api/suppliers?${params}`, { signal: controller.signal })
      .then((response) => readJson<PageDto<SupplierDto>>(response))
      .then(setSuppliers)
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "No se pudieron cargar los proveedores");
      });
    return () => controller.abort();
  }, [panel, query.q, supplierPage, fx.pygPerUsd]);

  useEffect(() => {
    if (panel !== "spreads" && panel !== "cross") return;
    const controller = new AbortController();
    void Promise.all([
      fetch(`/api/stats?family=${encodeURIComponent(marketFamily)}`, { signal: controller.signal }).then((response) =>
        readJson<{ families: FamilyStat[]; series: SeriesPoint[] }>(response),
      ),
      fetch(`/api/benchmarks?family=${encodeURIComponent(marketFamily)}`, { signal: controller.signal }).then((response) =>
        readJson<{ benchmarks: BenchmarkDto[]; notices: TenderDto[] }>(response),
      ),
    ])
      .then(([stats, market]) => {
        setFamilies(stats.families);
        setSeries(stats.series);
        setBenchmarks(market.benchmarks);
        setNotices(market.notices);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "No se pudieron cargar las medianas");
      });
    return () => controller.abort();
  }, [panel, marketFamily, fx.pygPerUsd]);

  function move(delta: number) {
    if (panel !== "tape") return;
    const index = rows.findIndex((row) => row.id === selected);
    const next = rows[Math.min(rows.length - 1, Math.max(0, index < 0 ? 0 : index + delta))];
    if (next) setSelected(next.id);
  }

  useShortcut("1", () => setPanel("tape"));
  useShortcut("2", () => setPanel("spreads"));
  useShortcut("3", () => setPanel("cross"));
  useShortcut("4", () => setPanel("suppliers"));
  useShortcut("5", () => setPanel("watch"));
  useShortcut("j", () => move(1), { repeat: true });
  useShortcut("k", () => move(-1), { repeat: true });
  useShortcut(
    "enter",
    () => {
      if (selected) setDrawer(true);
    },
    {
      when: () =>
        panel === "tape" &&
        !(
          document.activeElement instanceof HTMLElement &&
          document.activeElement.closest("button, a, [role='tab'], [role='button']")
        ),
    },
  );
  useShortcut("/", () => {
    document.getElementById("tape-search")?.focus();
  });
  useShortcut("mod+k", () => setPalette(true));

  async function refreshMeta() {
    const next = await readJson<MetaDto>(await fetch("/api/meta"));
    setMeta(next);
    setFx(next.fx);
    setFxDraft(formatRate(next.fx.pygPerUsd));
  }

  async function syncNow() {
    setSyncing(true);
    setError("");
    try {
      const result = await readJson<{ message?: string }>(await fetch("/api/sync", { method: "POST" }));
      setMeta((current) => ({ ...current, syncMessage: result.message ?? current.syncMessage }));
      setQuery((current) => ({ ...current }));
      await refreshMeta();
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : "No se pudo sincronizar");
    } finally {
      setSyncing(false);
    }
  }

  async function commitFx() {
    const value = parseRate(fxDraft);
    if (value === fx.pygPerUsd) return;
    if (value == null || value < 1000 || value > 20000) {
      setFxDraft(formatRate(fx.pygPerUsd));
      setError("Gs/USD debe estar entre 1.000 y 20.000");
      return;
    }
    try {
      const next = await readJson<FxQuote>(
        await fetch("/api/fx", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ pygPerUsd: value }),
        }),
      );
      setFx(next);
      setFxDraft(formatRate(next.pygPerUsd));
      setError("");
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : "No se pudo cambiar la cotización");
    }
  }

  function runCommand(id: CommandId) {
    switch (id) {
      case "go-tape":
        setPanel("tape");
        break;
      case "go-spreads":
        setPanel("spreads");
        break;
      case "go-cross":
        setPanel("cross");
        break;
      case "go-suppliers":
        setPanel("suppliers");
        break;
      case "go-watch":
        setPanel("watch");
        break;
      case "sync":
        void syncNow();
        break;
      case "focus":
        document.getElementById("tape-search")?.focus();
        break;
      case "fx-reset":
        void fetch("/api/fx", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reset: true }),
        })
          .then((response) => readJson<FxQuote>(response))
          .then((next) => {
            setFx(next);
            setFxDraft(formatRate(next.pygPerUsd));
          })
          .catch(() => setError("No se pudo quitar la cotización manual"));
        break;
      default: {
        const exhaustive: never = id;
        return exhaustive;
      }
    }
  }

  const selectedRow =
    rows.find((row) => row.id === selected) ?? (detail?.tender.id === selected ? detail.tender : null);

  const placeholder =
    panel === "suppliers" ? "Buscar proveedor" : panel === "spreads" ? "Filtrar familias" : "Título, convocante u OCID";

  // Each control shows only on the panels it changes.
  const onTape = panel === "tape";
  const usesSearch = onTape || panel === "spreads" || panel === "suppliers";
  const usesFamily = onTape || panel === "spreads"; // Mercosur has its own family picker

  return (
    <main className="app">
      <Tabs value={panel} onValueChange={(next) => { if (next && isPanel(next)) setPanel(next); }}>
        <header className="top">
          <h1 className="wordmark">DNCP <span>TERMINAL</span></h1>
          <TabsList aria-label="Paneles" className="station-tabs">
            <TabsTab value="tape">LLAMADOS</TabsTab>
            <TabsTab value="spreads">MEDIANAS</TabsTab>
            <TabsTab value="cross">MERCOSUR</TabsTab>
            <TabsTab value="suppliers">PROVEEDORES</TabsTab>
            <TabsTab value="watch">SEGUIR</TabsTab>
          </TabsList>
          <div className="top-spacer" />
          <label className="fx-box">
            <span className="fx-label">Gs/USD</span>
            <input
              aria-label="Guaraníes por dólar"
              inputMode="decimal"
              value={fxDraft}
              onChange={(event) => setFxDraft(event.target.value)}
              onBlur={() => void commitFx()}
              onKeyDown={(event) => {
                if (event.key === "Enter") void commitFx();
              }}
            />
            <span>{fxSourceLabel(fx.source)}</span>
          </label>
          <AsuncionClock />
          <button type="button" onClick={() => void syncNow()} disabled={syncing} aria-busy={syncing}>
            {syncing ? "SINC…" : "SINC"}
          </button>
          <button type="button" onClick={() => setPalette(true)}>
            CMD
          </button>
        </header>
        {usesSearch || usesFamily ? (
        <div className="command-line">
          {usesSearch || onTape ? (
          <Toolbar aria-label="Filtros" className="filters">
            {usesSearch ? (
            <ToolbarInput
              id="tape-search"
              aria-label="Buscar"
              placeholder={placeholder}
              value={q}
              onChange={(event) => setQ(event.target.value)}
            />
            ) : null}
            {onTape ? (
            <>
            <ToolbarButton aria-pressed={query.status === "all"} onClick={() => setQuery({ ...query, status: "all", page: 1 })}>
              TODAS
            </ToolbarButton>
            <ToolbarButton aria-pressed={query.status === "open"} onClick={() => setQuery({ ...query, status: "open", page: 1 })}>
              ABIERTAS
            </ToolbarButton>
            <ToolbarButton aria-pressed={query.status === "awarded"} onClick={() => setQuery({ ...query, status: "awarded", page: 1 })}>
              ADJUDICADAS
            </ToolbarButton>
            </>
            ) : null}
          </Toolbar>
          ) : null}
          {usesFamily ? (
          <select
            aria-label="Familia"
            value={query.family}
            onChange={(event) => setQuery({ ...query, family: event.target.value, page: 1 })}
          >
            <option value="all">Todas las familias</option>
            {FAMILIES.map((family) => (
              <option key={family.id} value={family.id}>{family.label}</option>
            ))}
          </select>
          ) : null}
          {onTape ? (
          <>
          <select
            aria-label="Fuente"
            value={query.source}
            onChange={(event) => {
              const source = event.target.value;
              if (source === "all" || source === "live" || source === "snapshot" || source === "seed" || source === "reference") {
                setQuery({ ...query, source, page: 1 });
              }
            }}
          >
            <option value="all">Todas las fuentes</option>
            <option value="live">LIVE · en vivo</option>
            <option value="snapshot">SNAP · captura</option>
            <option value="seed">SEED · sintético</option>
            <option value="reference">REF · referencia</option>
          </select>
          <select
            aria-label="País"
            value={query.country}
            onChange={(event) => {
              const country = event.target.value;
              setQuery({
                ...query,
                country: country === "all" || isCountry(country) ? country : "PY",
                page: 1,
              });
            }}
          >
            <option value="PY">PY</option>
            <option value="all">Todos</option>
            <option value="BR">BR</option>
            <option value="CL">CL</option>
            <option value="UY">UY</option>
            <option value="AR">AR</option>
          </select>
          <select
            aria-label="Orden"
            value={`${query.sort}:${query.dir}`}
            onChange={(event) => {
              const [sort, dir] = event.target.value.split(":");
              if (
                (sort === "published" || sort === "deadline" || sort === "budget" || sort === "award" || sort === "spread") &&
                (dir === "asc" || dir === "desc")
              ) {
                setQuery({ ...query, sort, dir, page: 1 });
              }
            }}
          >
            <option value="published:desc">Publicación</option>
            <option value="deadline:asc">Cierre</option>
            <option value="budget:desc">Presupuesto</option>
            <option value="award:desc">Adjudicado</option>
            <option value="spread:desc">Desvío</option>
          </select>
          <span className="count num">{total.toLocaleString("es-PY")} {total === 1 ? "resultado" : "resultados"}</span>
          </>
          ) : null}
        </div>
        ) : null}
        {error ? <p className="err" style={{ padding: "2px 8px" }}>{error}</p> : null}
        <div className="workspace">
          <div className="main-pane">
            <TabsPanel value="tape">
              <TapeView
                rows={rows}
                total={total}
                page={query.page}
                pageSize={query.pageSize}
                selected={selected}
                onSelect={setSelected}
                onOpen={(id) => {
                  setSelected(id);
                  setDrawer(true);
                }}
                onPage={(page) => setQuery({ ...query, page })}
              />
            </TabsPanel>
            <TabsPanel value="spreads">
              <SpreadsView
                families={families}
                series={series}
                family={marketFamily}
                query={q}
                onFamily={(family) => setQuery({ ...query, family, page: 1 })}
              />
            </TabsPanel>
            <TabsPanel value="cross">
              <CrossView
                benchmarks={benchmarks}
                notices={notices}
                family={marketFamily}
                onFamily={(family) => setQuery({ ...query, family, page: 1 })}
                activeCountry={origin}
                onCountry={setOrigin}
              />
            </TabsPanel>
            <TabsPanel value="suppliers">
              <SupplierView
                rows={suppliers.rows}
                total={suppliers.total}
                page={supplierPage}
                pageSize={suppliers.pageSize}
                onPage={setSupplierPage}
              />
            </TabsPanel>
            <TabsPanel value="watch">
              <WatchView
                onOpen={(id) => {
                  setSelected(id);
                  setDrawer(true);
                }}
              />
            </TabsPanel>
          </div>
          <aside className="rail">
            <RailPreview
              row={selectedRow}
              onOpen={() => {
                if (selected) setDrawer(true);
              }}
            />
            <p className="note" style={{ marginTop: 8 }}>{meta.syncMessage}</p>
          </aside>
        </div>
      </Tabs>
      <footer className="ticker" aria-hidden="true">
        <div className="ticker-track">
          <span>
            SEED {meta.counts.seed} · SNAP {meta.counts.snapshot} · LIVE {meta.counts.live} · REF {meta.counts.reference}
            {" · "}Gs/USD {fxSourceLabel(fx.source)} {formatRate(fx.pygPerUsd)}
            {" · "}{fx.note}
          </span>
          {meta.ticker.map((item, index) => (
            <span key={`${item.title}-${item.awardPyg ?? 0}-${item.supplier ?? ""}-${index}`}>
              {item.source.toUpperCase()} {item.supplier ?? "—"} {item.title}
            </span>
          ))}
          <span className="legend">
            / BUSCAR · CTRL+K CMD · 1-5 PANELES · J/K FILA · ENTER OFERTA · Datos DNCP CC-BY 4.0 · Ley 7021/2022 · Datos personales ocultos, Ley 7593/2025
          </span>
        </div>
      </footer>
      <OfferDrawer open={drawer} onOpenChange={setDrawer} detail={detail?.tender.id === selected ? detail : null} error={error} fx={fx} />
      <CommandPalette open={palette} onOpenChange={setPalette} onRun={runCommand} />
    </main>
  );
}
