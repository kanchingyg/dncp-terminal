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
import { DNCP_LICENSE, DNCP_LICENSE_LABEL, formatCompact, formatUsd, safeHttps, versus } from "@/lib/format";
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
          <NumberInputDecrement aria-label={`Decrease ${label}`}>−</NumberInputDecrement>
          <NumberInputIncrement aria-label={`Increase ${label}`}>+</NumberInputIncrement>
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
    const manualLine = manual == null ? "Manual unit price: blank" : `Manual unit price: Gs ${Math.round(manual)}`;
    const text = [
      "DNCP TERMINAL — offer checklist",
      "Nothing in this note was submitted.",
      `${tender.ocid} ${tender.title}`,
      `Buyer: ${tender.buyer}`,
      `Call: ${decision.title}`,
      decision.reason,
      `FOB unit USD ${unitFob} x ${qty}`,
      `Freight USD ${freight}; insurance ${insurancePct}%; despacho ${despachoPct}%; IVA 10%`,
      `FX ${fx.pygPerUsd} (${fx.source})`,
      `Landed ${formatCompact(landed.landedPyg)} (${formatUsd(landed.landedUsd, 2)})`,
      `Landed unit ${formatCompact(landed.unitLandedPyg)}`,
      budgetUnit != null ? `Vs DNCP unit budget: ${versus(landed.unitLandedPyg, budgetUnit)}` : "No unit budget",
      manualLine,
      bench
        ? `Desk: ${bench.supplierLabel}; ${maskContactText(bench.contact) ?? "—"}; lead ${bench.leadDays}d reference`
        : "No desk",
      `Reviewed pliego: ${checks.pliego ? "yes" : "no"}; qty: ${checks.qty ? "yes" : "no"}; lead: ${checks.lead ? "yes" : "no"}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopyNote("Copied.");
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
          <DrawerClose>CLOSE</DrawerClose>
        </div>
        <DrawerDescription>Manual final price. Nothing is submitted to DNCP.</DrawerDescription>
        {!tender || !detail ? (
          <p className={error ? "err" : "note"}>{error || "Loading record…"}</p>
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
            <div className="section-label">LANDED COST · GS</div>
            <p className="note">
              Landed Gs = (FOB + freight + insurance) × (1 + despacho) × (1 + IVA 10%) × Gs/USD. Despacho is an editable assumption, not a tariff code. Insurance defaults to 0.8% of FOB.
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
              <FieldNumber label="Unit FOB USD" value={unitFob} onChange={setUnitFob} min={0} max={5000000} step={0.01} />
              <FieldNumber label="Quantity" value={qty} onChange={setQty} min={1} max={1000000} step={1} />
              <FieldNumber label="Freight USD" value={freight} onChange={setFreight} min={0} max={5000000} step={1} />
              <FieldNumber label="Insurance % of FOB" value={insurancePct} onChange={setInsurancePct} min={0} max={10} step={0.1} />
              <FieldNumber label="Customs despacho %" value={despachoPct} onChange={setDespachoPct} min={0} max={40} step={0.5} />
              <FieldNumber label="Manual unit price Gs" value={manual} onChange={setManual} min={0} max={100000000000} step={1000} />
            </div>
            <div className="kv"><span>IVA</span><b>10% locked</b></div>
            <div className="kv"><span>FX</span><b>{fx.pygPerUsd.toLocaleString("en-US")} {fx.source.toUpperCase()}</b></div>
            {landed ? (
              <>
                <div className="kv"><span>CIF USD</span><b>{formatUsd(landed.cifUsd, 2)}</b></div>
                <div className="kv"><span>Despacho USD</span><b>{formatUsd(landed.dutyUsd, 2)}</b></div>
                <div className="kv"><span>IVA USD</span><b>{formatUsd(landed.ivaUsd, 2)}</b></div>
                <div className="kv"><span>Landed</span><b>{formatCompact(landed.landedPyg)} · {formatUsd(landed.landedUsd, 2)}</b></div>
                <div className="kv"><span>Landed unit</span><b>{formatCompact(landed.unitLandedPyg)}</b></div>
                <div className="kv">
                  <span>Vs DNCP unit budget</span>
                  <b>{budgetUnit != null ? versus(landed.unitLandedPyg, budgetUnit) : "—"}</b>
                </div>
                <div className="kv">
                  <span>Manual vs budget</span>
                  <b>{manual != null && budgetUnit != null ? versus(manual, budgetUnit) : "Blank"}</b>
                </div>
              </>
            ) : (
              <p className="note">Enter a positive quantity and FX to calculate.</p>
            )}
            {bench ? (
              <p className="note">
                Availability is a reference desk, not a stock check. {bench.supplierLabel}. {maskContactText(bench.contact)}. Lead {bench.leadDays} days. {bench.platform}.
              </p>
            ) : null}
            {tender.nivel5Id || tender.unspscId ? (
              <p className="note">
                Taxonomy: {tender.nivel5Id ? `Nivel5 ${tender.nivel5Id}` : "—"}
                {tender.unspscId ? ` · UNSPSC ${tender.unspscId}` : ""}
              </p>
            ) : null}
            <p className="note">
              DNCP open data licensed{" "}
              <a href={DNCP_LICENSE} target="_blank" rel="noreferrer">{DNCP_LICENSE_LABEL}</a>
              . Manual final price. Nothing is submitted.
            </p>
            <div className="section-label">CHECKLIST</div>
            <label className="check"><input type="checkbox" checked={checks.pliego} onChange={(event) => setChecks({ ...checks, pliego: event.target.checked })} /> Pliego and item specs reviewed</label>
            <label className="check"><input type="checkbox" checked={checks.qty} onChange={(event) => setChecks({ ...checks, qty: event.target.checked })} /> Quantity matches the line</label>
            <label className="check"><input type="checkbox" checked={checks.lead} onChange={(event) => setChecks({ ...checks, lead: event.target.checked })} /> Lead time fits the deadline</label>
            <div className="section-label">PBC</div>
            <p className="note">{detail.pliego.note}</p>
            {detail.pliego.template ? <p>Template: {detail.pliego.template}</p> : null}
            <ul>
              {detail.pliego.clauses.map((clause) => (
                <li key={clause}>{clause}</li>
              ))}
            </ul>
            <div className="section-label">OCDS ITEMS</div>
            {detail.items.length === 0 ? <p className="note">No item lines on this record.</p> : (
              detail.items.map((item, index) => (
                <div key={`${item.description}-${item.classificationId ?? ""}-${index}`} className="kv">
                  <span className="clip">{item.description} · {item.quantity ?? "—"} {item.unit ?? ""}</span>
                  <b>{formatCompact(item.unitPricePyg)}</b>
                </div>
              ))
            )}
            <button type="button" onClick={() => void copyChecklist()}>COPY CHECKLIST</button>
            {copyNote ? <pre className="note" style={{ whiteSpace: "pre-wrap" }}>{copyNote}</pre> : null}
          </div>
        )}
      </DrawerContent>
    </Drawer>
  );
}
