"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@ui-sdk/react/drawer";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "@ui-sdk/react/number-input";
import { DNCP_LICENSE, DNCP_LICENSE_LABEL, formatCompact, formatPyg, formatRate, formatUsd, fxSourceLabel, safeHttps, versus } from "@/lib/format";
import { maskContactText } from "@/lib/pii";
import { landedCost } from "@/lib/landed";
import { sourcingCall } from "@/lib/sourcing";
import type { BenchmarkDto, Country, FxQuote, LineItem, PliegoSummary, TenderDto } from "@/lib/types";
import { SourceTag, StatusTag } from "@/components/terminal/format-ui";

export type TenderDetail = {
  tender: TenderDto;
  items: LineItem[];
  benchmarks: BenchmarkDto[];
  pliego: PliegoSummary;
  medianPyg: number | null;
};

function FieldNumber({
  label,
  value,
  onChange,
  min,
  max,
  step,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min: number;
  max: number;
  step: number;
}) {
  return (
    <label className="stack">
      <span className="sub">{label}</span>
      <NumberInput value={value} min={min} max={max} step={step} onValueChange={(next) => onChange(next)}>
        <NumberInputGroup className="num-line">
          <NumberInputControl aria-label={label} />
          <NumberInputDecrement aria-label={`Bajar ${label}`}>−</NumberInputDecrement>
          <NumberInputIncrement aria-label={`Subir ${label}`}>+</NumberInputIncrement>
        </NumberInputGroup>
      </NumberInput>
    </label>
  );
}

export function OfferDrawer({
  open,
  onOpenChange,
  detail,
  error,
  fx,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: TenderDetail | null;
  error: string;
  fx: FxQuote;
}) {
  const tender = detail?.tender ?? null;
  const benchmarks = detail?.benchmarks ?? [];
  const [origin, setOrigin] = useState<Country>("BR");
  const [unitFob, setUnitFob] = useState<number | null>(0);
  const [qty, setQty] = useState<number | null>(1);
  const [freight, setFreight] = useState<number | null>(0);
  const [insurancePct, setInsurancePct] = useState<number | null>(0.8);
  const [despachoPct, setDespachoPct] = useState<number | null>(8);
  const [manual, setManual] = useState<number | null>(null);
  const [checks, setChecks] = useState({ pliego: false, qty: false, lead: false });
  const [copyNote, setCopyNote] = useState("");

  useEffect(() => {
    if (!tender) return;
    const brazil = benchmarks.find((row) => row.country === "BR") ?? benchmarks[0];
    const fob = brazil?.unitPriceUsd ?? 0;
    const quantity = tender.quantity && tender.quantity > 0 ? tender.quantity : 1;
    setOrigin(brazil?.country ?? "BR");
    setUnitFob(fob);
    setQty(quantity);
    setFreight(Math.round(fob * quantity * 0.06 * 100) / 100);
    setInsurancePct(0.8);
    setDespachoPct(8);
    setManual(null);
    setChecks({ pliego: false, qty: false, lead: false });
    setCopyNote("");
  }, [tender?.id, benchmarks]);

  const bench = benchmarks.find((row) => row.country === origin) ?? null;
  const landed = useMemo(() => {
    if (unitFob == null || qty == null || freight == null || insurancePct == null || despachoPct == null) return null;
    return landedCost({
      unitFobUsd: unitFob,
      quantity: qty,
      freightUsd: freight,
      insuranceRate: insurancePct / 100,
      despachoRate: despachoPct / 100,
      ivaRate: 0.1,
      pygPerUsd: fx.pygPerUsd,
    });
  }, [unitFob, qty, freight, insurancePct, despachoPct, fx.pygPerUsd]);

  const decision = tender
    ? sourcingCall({
        status: tender.status,
        brUnitLandedPyg: origin === "BR" ? (landed?.unitLandedPyg ?? null) : null,
        localMedianPyg: detail?.medianPyg ?? tender.medianPyg,
        budgetUnitPyg: tender.unitBudgetPyg,
      })
    : null;

  const budgetUnit = tender?.unitBudgetPyg ?? null;
  const link = safeHttps(tender?.convocatoriaUrl ?? null);

  async function copyChecklist() {
    if (!tender || !landed || !decision) return;
    const manualLine = manual == null ? "Precio unitario manual: sin cargar" : `Precio unitario manual: ${formatPyg(manual)}`;
    const text = [
      "DNCP TERMINAL — lista de control de la oferta",
      "Nada de esta nota fue presentado.",
      `${tender.ocid} ${tender.title}`,
      `Convocante: ${tender.buyer}`,
      `Sugerencia: ${decision.title}`,
      decision.reason,
      `FOB unitario ${formatUsd(unitFob, 2)} x ${qty}`,
      `Flete ${formatUsd(freight, 2)}; seguro ${insurancePct}%; despacho ${despachoPct}%; IVA 10%`,
      `Gs/USD ${formatRate(fx.pygPerUsd)} (${fxSourceLabel(fx.source)})`,
      `Costo puesto ${formatCompact(landed.landedPyg)} (${formatUsd(landed.landedUsd, 2)})`,
      `Costo puesto unitario ${formatCompact(landed.unitLandedPyg)}`,
      budgetUnit != null ? `Vs. presupuesto unitario DNCP: ${versus(landed.unitLandedPyg, budgetUnit)}` : "Sin presupuesto unitario",
      manualLine,
      bench
        ? `Mesa: ${bench.supplierLabel}; ${maskContactText(bench.contact) ?? "—"}; entrega ${bench.leadDays} días, referencia`
        : "Sin mesa de referencia",
      `Pliego revisado: ${checks.pliego ? "sí" : "no"}; cantidad: ${checks.qty ? "sí" : "no"}; entrega: ${checks.lead ? "sí" : "no"}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopyNote("Copiado.");
    } catch {
      setCopyNote(text);
    }
  }

  return (
    <Drawer open={open} onOpenChange={(next) => onOpenChange(next)} side="right" driver="pointer">
      <DrawerBackdrop className="backdrop" />
      <DrawerContent className="offer-sheet" initialFocus="content">
        <div className="offer-head">
          <DrawerTitle>ARMADOR DE OFERTAS</DrawerTitle>
          <DrawerClose>CERRAR</DrawerClose>
        </div>
        <DrawerDescription>El precio final lo cargás vos. No se presenta nada a la DNCP.</DrawerDescription>
        {!tender || !detail ? (
          <p className={error ? "err" : "note"}>{error || "Cargando el llamado…"}</p>
        ) : (
          <div className="stack">
            <h2 className="clip">{tender.title}</h2>
            <div>
              <StatusTag status={tender.status} /> <SourceTag source={tender.source} /> <span className="tag">{tender.familyLabel}</span>
            </div>
            <div className="sub">{tender.buyer} · {tender.ocid}</div>
            {link ? <a href={link} target="_blank" rel="noreferrer">Convocatoria</a> : null}
            {decision ? (
              <div className={`call call-${decision.call}`}>
                {decision.title}
                <p>{decision.reason}</p>
              </div>
            ) : null}
            <div className="section-label">COSTO PUESTO EN PARAGUAY · GS</div>
            <p className="note">
              Costo puesto = (FOB + flete + seguro) × (1 + despacho) × (1 + IVA 10%) × Gs/USD. El despacho es un supuesto editable, no una partida arancelaria. El seguro arranca en 0,8% del FOB.
            </p>
            <div className="legend-row">
              {benchmarks.map((row) => (
                <button key={row.id} type="button" aria-pressed={origin === row.country} onClick={() => {
                  setOrigin(row.country);
                  setUnitFob(row.unitPriceUsd);
                }}>
                  {row.country} {formatUsd(row.unitPriceUsd, 2)}
                </button>
              ))}
            </div>
            <div className="grid-2">
              <FieldNumber label="FOB unitario USD" value={unitFob} onChange={setUnitFob} min={0} max={5000000} step={0.01} />
              <FieldNumber label="Cantidad" value={qty} onChange={setQty} min={1} max={1000000} step={1} />
              <FieldNumber label="Flete USD" value={freight} onChange={setFreight} min={0} max={5000000} step={1} />
              <FieldNumber label="Seguro % del FOB" value={insurancePct} onChange={setInsurancePct} min={0} max={10} step={0.1} />
              <FieldNumber label="Despacho aduanero %" value={despachoPct} onChange={setDespachoPct} min={0} max={40} step={0.5} />
              <FieldNumber label="Precio unitario manual Gs" value={manual} onChange={setManual} min={0} max={100000000000} step={1000} />
            </div>
            <div className="kv"><span>IVA</span><b>10% fijo</b></div>
            <div className="kv"><span>Gs/USD</span><b>{formatRate(fx.pygPerUsd)} {fxSourceLabel(fx.source)}</b></div>
            {landed ? (
              <>
                <div className="kv"><span>CIF USD</span><b>{formatUsd(landed.cifUsd, 2)}</b></div>
                <div className="kv"><span>Despacho USD</span><b>{formatUsd(landed.dutyUsd, 2)}</b></div>
                <div className="kv"><span>IVA USD</span><b>{formatUsd(landed.ivaUsd, 2)}</b></div>
                <div className="kv"><span>Costo puesto</span><b>{formatCompact(landed.landedPyg)} · {formatUsd(landed.landedUsd, 2)}</b></div>
                <div className="kv"><span>Costo puesto unitario</span><b>{formatCompact(landed.unitLandedPyg)}</b></div>
                <div className="kv">
                  <span>Vs. presupuesto unitario DNCP</span>
                  <b>{budgetUnit != null ? versus(landed.unitLandedPyg, budgetUnit) : "—"}</b>
                </div>
                <div className="kv">
                  <span>Manual vs. presupuesto</span>
                  <b>{manual != null && budgetUnit != null ? versus(manual, budgetUnit) : "Sin cargar"}</b>
                </div>
              </>
            ) : (
              <p className="note">Cargá una cantidad y una cotización mayores a cero para calcular.</p>
            )}
            {bench ? (
              <p className="note">
                {bench.supplierLabel}: dato de referencia, no confirma stock. {maskContactText(bench.contact)}. Entrega {bench.leadDays} días. {bench.platform}.
              </p>
            ) : null}
            {tender.nivel5Id || tender.unspscId ? (
              <p className="note">
                Clasificación: {tender.nivel5Id ? `Nivel 5 ${tender.nivel5Id}` : "—"}
                {tender.unspscId ? ` · UNSPSC ${tender.unspscId}` : ""}
              </p>
            ) : null}
            <p className="note">
              Datos abiertos de la DNCP con licencia{" "}
              <a href={DNCP_LICENSE} target="_blank" rel="noreferrer">{DNCP_LICENSE_LABEL}</a>
              . El precio final lo cargás vos. No se presenta nada.
            </p>
            <div className="section-label">LISTA DE CONTROL</div>
            <label className="check"><input type="checkbox" checked={checks.pliego} onChange={(event) => setChecks({ ...checks, pliego: event.target.checked })} /> Revisé el pliego y las especificaciones</label>
            <label className="check"><input type="checkbox" checked={checks.qty} onChange={(event) => setChecks({ ...checks, qty: event.target.checked })} /> La cantidad coincide con el ítem</label>
            <label className="check"><input type="checkbox" checked={checks.lead} onChange={(event) => setChecks({ ...checks, lead: event.target.checked })} /> La entrega entra en el plazo</label>
            <div className="section-label">PBC</div>
            <p className="note">{detail.pliego.note}</p>
            {detail.pliego.template ? <p>Plantilla: {detail.pliego.template}</p> : null}
            <ul>
              {detail.pliego.clauses.map((clause) => (
                <li key={clause}>{clause}</li>
              ))}
            </ul>
            <div className="section-label">ÍTEMS OCDS</div>
            {detail.items.length === 0 ? <p className="note">Este llamado no tiene ítems.</p> : (
              detail.items.map((item, index) => (
                <div key={`${item.description}-${item.classificationId ?? ""}-${index}`} className="kv">
                  <span className="clip">{item.description} · {item.quantity ?? "—"} {item.unit ?? ""}</span>
                  <b>{formatCompact(item.unitPricePyg)}</b>
                </div>
              ))
            )}
            <button type="button" onClick={() => void copyChecklist()}>COPIAR LISTA</button>
            {copyNote ? <pre className="note" style={{ whiteSpace: "pre-wrap" }}>{copyNote}</pre> : null}
          </div>
        )}
      </DrawerContent>
    </Drawer>
  );
}
