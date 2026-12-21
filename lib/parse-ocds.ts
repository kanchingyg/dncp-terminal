import { classifyFamily } from "@/lib/families";
import { asArray, asNumber, asRecord, asString } from "@/lib/json";
import { displayPartyName, maskSupplierId, maskUyRut } from "@/lib/pii";
import { catmatFitsFamily, extractClassifications } from "@/lib/taxonomy";
import type { Country, LineItem, SourceKind, TenderInsert, TenderStatus } from "@/lib/types";

const DNCP_HOST = "https://www.contrataciones.gov.py";
const ARCE_ORIGIN = "https://www.comprasestatales.gub.uy";

function positiveQty(value: number | null): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

function pygAmount(value: unknown): number | null {
  const record = asRecord(value);
  if (!record) return null;
  const currency = asString(record.currency);
  if (currency && currency !== "PYG") return null;
  const amount = asNumber(record.amount);
  if (amount == null || !Number.isFinite(amount) || amount < 0) return null;
  return amount;
}

function moneyAmount(value: unknown, currency: string): number | null {
  const record = asRecord(value);
  if (!record) return null;
  const code = asString(record.currency);
  if (code && code !== currency) return null;
  const amount = asNumber(record.amount);
  if (amount == null || !Number.isFinite(amount) || amount < 0) return null;
  return amount;
}

export function lineFrom(value: unknown): LineItem | null {
  const record = asRecord(value);
  if (!record) return null;
  const classes = extractClassifications(record);
  const description = asString(record.description) ?? classes.description ?? "Ítem";
  const quantity = positiveQty(asNumber(record.quantity));
  const unitRec = asRecord(record.unit);
  const unit = unitRec ? asString(unitRec.name) : null;
  const unitPricePyg = unitRec ? pygAmount(unitRec.value) : null;
  const classification = asRecord(record.classification);
  const classificationId = classification ? asString(classification.id) : classes.nivel5Id ?? classes.unspscId;
  return {
    description,
    quantity,
    unit,
    unitPricePyg,
    classificationId,
    nivel5Id: classes.nivel5Id,
    unspscId: classes.unspscId,
  };
}

/**
 * `awardActive`: the award row's own OCDS status is "active". DNCP leaves the tender's
 * statusDetails at "En Convocatoria (Abierta)" after its awards are confirmed.
 */
function mapStatus(details: string, ocdsStatus: string, hasAwardValue: boolean, awardActive = false): TenderStatus {
  const text = `${details} ${ocdsStatus}`.toLowerCase();
  if (text.includes("cancel") || text.includes("desiert") || text.includes("anulad")) return "closed";
  if (awardActive) return "awarded";
  if (text.includes("adjudic") || text.includes("complete") || text.includes("award")) return "awarded";
  if (text.includes("abierta") || text.includes("convocatoria") || text.includes("active") || text.includes("tender")) {
    return "open";
  }
  if (hasAwardValue) return "awarded";
  return "open";
}

function convocatoriaUrl(tenderKey: string | null): string | null {
  if (!tenderKey || !/^[A-Za-z0-9-]{6,80}$/.test(tenderKey)) return null;
  return `${DNCP_HOST}/licitaciones/convocatoria/${encodeURIComponent(tenderKey)}.html`;
}

function emptyExtras() {
  return {
    nivel5Id: null as string | null,
    unspscId: null as string | null,
    bidderCount: null as number | null,
  };
}

/** Prefer numberOfTenderers → parties[tenderer] → bids.details. Never count award winners alone. */
export function bidderCountFromRelease(
  compiled: Record<string, unknown>,
  tender: Record<string, unknown>,
): number | null {
  const declared = asNumber(tender.numberOfTenderers);
  if (declared != null && Number.isFinite(declared) && declared >= 0) return Math.floor(declared);

  const parties = asArray(compiled.parties)
    .map(asRecord)
    .filter((row): row is Record<string, unknown> => row != null);
  const tendererParties = parties.filter((party) => {
    const roles = asArray(party.roles).map((role) => (typeof role === "string" ? role.toLowerCase() : ""));
    return roles.includes("tenderer");
  });
  if (tendererParties.length > 0) return tendererParties.length;

  const bids = asRecord(compiled.bids);
  const details = asArray(bids?.details).map(asRecord).filter((row): row is Record<string, unknown> => row != null);
  const names = new Set<string>();
  for (const detail of details) {
    for (const tenderer of asArray(detail.tenderers).map(asRecord)) {
      const name = tenderer ? asString(tenderer.name) ?? asString(tenderer.id) : null;
      if (name) names.add(name);
    }
  }
  if (names.size > 0) return names.size;
  return null;
}

export const MAX_AWARD_ROWS = 50;

function rowsFromCompiled(compiled: Record<string, unknown>, source: SourceKind): TenderInsert[] {
  const ocid = asString(compiled.ocid);
  if (!ocid) return [];
  const tender = asRecord(compiled.tender) ?? {};
  const buyerRec = asRecord(compiled.buyer);
  const entity = asRecord(tender.procuringEntity);
  const buyer = asString(buyerRec?.name) ?? asString(entity?.name) ?? "Convocante";
  const category = asString(tender.mainProcurementCategoryDetails) ?? "Sin categoría";
  const title = asString(tender.title) ?? ocid;
  const family = classifyFamily(category, title);
  const method = asString(tender.procurementMethodDetails) ?? "";
  const statusDetails = asString(tender.statusDetails) ?? asString(tender.status) ?? "";
  const ocdsStatus = asString(tender.status) ?? "";
  const tenderItems = asArray(tender.items).map(lineFrom).filter((item): item is LineItem => item != null);
  const firstTenderItem = tenderItems[0] ?? null;
  const period = asRecord(tender.tenderPeriod);
  const planning = asRecord(compiled.planning);
  const budgetNode = asRecord(planning?.budget);
  const tenderValue = pygAmount(tender.value);
  const planningValue = budgetNode ? pygAmount(budgetNode.amount) : null;
  const budgetPyg = tenderValue ?? planningValue;
  const publishedAt = asString(tender.datePublished) ?? asString(compiled.date);
  const deadline = period ? asString(period.endDate) : null;
  const tenderKey = asString(tender.id);
  const awards = asArray(compiled.awards)
    .map(asRecord)
    .filter((award): award is Record<string, unknown> => award != null);
  const bidderCount = bidderCountFromRelease(compiled, tender);

  const base = {
    ocid,
    title: title.slice(0, 400),
    buyer: buyer.slice(0, 240),
    category: category.slice(0, 240),
    family,
    method: method.slice(0, 160),
    budgetPyg,
    publishedAt,
    deadline,
    country: "PY" as Country,
    platform: "DNCP",
    source,
    convocatoriaUrl: convocatoriaUrl(tenderKey),
    tenderKey,
    nativeBudget: null,
    nativeAward: null,
    nativeCurrency: null,
    nivel5Id: firstTenderItem?.nivel5Id ?? null,
    unspscId: firstTenderItem?.unspscId ?? null,
    bidderCount,
  };

  if (awards.length === 0) {
    const quantity = positiveQty(firstTenderItem?.quantity ?? null);
    const unitBudget =
      firstTenderItem?.unitPricePyg ??
      (budgetPyg != null && quantity != null ? budgetPyg / quantity : null);
    return [
      {
        ...base,
        id: ocid,
        status: mapStatus(statusDetails, ocdsStatus, false),
        statusDetails,
        awardPyg: null,
        awardDate: null,
        supplierName: null,
        supplierId: null,
        supplierCountry: null,
        unit: firstTenderItem?.unit ?? null,
        quantity,
        unitBudgetPyg: unitBudget != null && Number.isFinite(unitBudget) ? unitBudget : null,
        unitAwardPyg: null,
        itemName: firstTenderItem?.description ?? null,
        role: "tender",
        items: tenderItems.slice(0, 12),
      },
    ];
  }

  // Framework processes can carry thousands of awards (one per item); keep the first
  // MAX_AWARD_ROWS so one process cannot crowd the cache or its family median.
  return awards.slice(0, MAX_AWARD_ROWS).map((award) => {
    const awardId = asString(award.id) ?? "award";
    const suppliers = asArray(award.suppliers).map(asRecord).filter((row): row is Record<string, unknown> => row != null);
    const supplier = suppliers[0] ?? null;
    const awardItems = asArray(award.items).map(lineFrom).filter((item): item is LineItem => item != null);
    const items = awardItems.length > 0 ? awardItems : tenderItems;
    const first = items[0] ?? null;
    const awardPyg = pygAmount(award.value);
    const quantity = positiveQty(first?.quantity ?? firstTenderItem?.quantity ?? null);
    const unitAward =
      first?.unitPricePyg ?? (awardPyg != null && quantity != null ? awardPyg / quantity : null);
    const unitBudget =
      firstTenderItem?.unitPricePyg ??
      (budgetPyg != null && quantity != null ? budgetPyg / quantity : null);
    const supplierId = maskSupplierId(supplier ? asString(supplier.id) : null);
    const supplierName = supplier ? displayPartyName(asString(supplier.name), asString(supplier.id)) : null;
    return {
      ...base,
      id: `${ocid}::${awardId}`,
      status: mapStatus(statusDetails, ocdsStatus, awardPyg != null, asString(award.status) === "active"),
      statusDetails,
      awardPyg,
      awardDate: asString(award.date),
      supplierName,
      supplierId,
      supplierCountry: "PY",
      unit: first?.unit ?? firstTenderItem?.unit ?? null,
      quantity,
      unitBudgetPyg: unitBudget != null && Number.isFinite(unitBudget) ? unitBudget : null,
      unitAwardPyg: unitAward != null && Number.isFinite(unitAward) ? unitAward : null,
      itemName: first?.description ?? firstTenderItem?.description ?? null,
      nivel5Id: first?.nivel5Id ?? base.nivel5Id,
      unspscId: first?.unspscId ?? base.unspscId,
      role: "tender" as const,
      items: items.slice(0, 12),
    };
  });
}

export function parseRecordPackage(payload: unknown, source: SourceKind): TenderInsert[] {
  const root = asRecord(payload);
  if (!root) return [];
  const records = asArray(root.records);
  const compiledBlocks =
    records.length > 0
      ? records
          .map((record) => asRecord(record)?.compiledRelease ?? record)
          .map(asRecord)
          .filter((row): row is Record<string, unknown> => row != null)
      : [root];
  return compiledBlocks.flatMap((compiled) => rowsFromCompiled(compiled, source));
}

/** PNCP sends Brasília local times without an offset. */
function brasiliaTime(value: string | null): string | null {
  return value && /T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value) ? `${value}-03:00` : value;
}

export function parsePncpPage(payload: unknown, capturedAt: string): TenderInsert[] {
  const root = asRecord(payload);
  if (!root) return [];
  return asArray(root.data).flatMap((entry) => {
    const row = asRecord(entry);
    if (!row) return [];
    const control = asString(row.numeroControlePNCP);
    if (!control || !/^[A-Za-z0-9./-]{4,80}$/.test(control)) return [];
    const title = asString(row.objetoCompra) ?? control;
    const org = asRecord(row.orgaoEntidade);
    const buyer = asString(org?.razaoSocial) ?? "Órgão";
    const family = classifyFamily("", title);
    // 0 means the estimate was not disclosed (sigiloso / não informado), not a free purchase.
    const estimatedRaw = asNumber(row.valorTotalEstimado);
    const estimated = estimatedRaw != null && estimatedRaw > 0 ? estimatedRaw : null;
    const homologated = asNumber(row.valorTotalHomologado);
    const situation = asString(row.situacaoCompraNome) ?? "";
    const awarded = /homolog/i.test(situation);
    const cnpj = asString(org?.cnpj);
    const year = asNumber(row.anoCompra);
    const seq = asNumber(row.sequencialCompra);
    const link =
      cnpj && /^\d{14}$/.test(cnpj) && year && seq && Number.isFinite(year) && Number.isFinite(seq)
        ? `https://pncp.gov.br/app/editais/${encodeURIComponent(cnpj)}/${encodeURIComponent(String(Math.floor(year)))}/${encodeURIComponent(String(Math.floor(seq)))}`
        : null;
    const insert: TenderInsert = {
      id: `pncp:${control}`,
      ocid: control,
      title: title.slice(0, 400),
      buyer: buyer.slice(0, 240),
      category: asString(row.modalidadeNome) ?? "PNCP",
      family,
      status: awarded ? "awarded" : "open",
      statusDetails: situation,
      method: asString(row.modalidadeNome) ?? "PNCP",
      budgetPyg: null,
      awardPyg: null,
      publishedAt: asString(row.dataPublicacaoPncp),
      deadline: brasiliaTime(asString(row.dataEncerramentoProposta)),
      awardDate: awarded ? capturedAt : null,
      supplierName: null,
      supplierId: null,
      supplierCountry: null,
      country: "BR",
      platform: "PNCP",
      source: "live",
      unit: null,
      quantity: null,
      unitBudgetPyg: null,
      unitAwardPyg: null,
      itemName: null,
      convocatoriaUrl: link,
      tenderKey: null,
      role: "tender",
      items: [],
      nativeBudget: estimated != null && Number.isFinite(estimated) ? estimated : null,
      nativeAward: awarded && homologated != null && Number.isFinite(homologated) ? homologated : null,
      nativeCurrency:
        estimated != null || (awarded && homologated != null && Number.isFinite(homologated))
          ? "BRL"
          : null,
      ...emptyExtras(),
    };
    return [insert];
  });
}

function stripCdata(value: string): string {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1").trim();
}

function tagText(block: string, tag: string): string | null {
  const open = block.toLowerCase().indexOf(`<${tag}`);
  if (open < 0) return null;
  const start = block.indexOf(">", open);
  if (start < 0) return null;
  const close = block.toLowerCase().indexOf(`</${tag}>`, start + 1);
  if (close < 0) return null;
  return stripCdata(block.slice(start + 1, close));
}

/** Linear RSS item split — no nested `[\s\S]*?` ReDoS. Cap at 50 items. */
export function parseArceRss(xml: string): Array<{ releaseId: string; link: string; category: string }> {
  const items: Array<{ releaseId: string; link: string; category: string }> = [];
  const lower = xml.toLowerCase();
  let cursor = 0;
  while (items.length < 50) {
    const openRel = lower.indexOf("<item", cursor);
    if (openRel < 0) break;
    const openEnd = xml.indexOf(">", openRel);
    if (openEnd < 0) break;
    const closeRel = lower.indexOf("</item>", openEnd + 1);
    if (closeRel < 0) break;
    const block = xml.slice(openEnd + 1, closeRel);
    cursor = closeRel + 7;
    const guid = tagText(block, "guid");
    const linkRaw = tagText(block, "link");
    const category = tagText(block, "category") ?? "";
    const releaseId = (guid || linkRaw?.split("/").pop() || "").trim();
    if (!releaseId || !/^[\w.-]{4,80}$/.test(releaseId)) continue;
    const built = `${ARCE_ORIGIN}/ocds/release/${encodeURIComponent(releaseId)}`;
    const candidate = linkRaw?.startsWith("http") ? linkRaw.replace(/^http:\/\//i, "https://") : built;
    try {
      const parsed = new URL(candidate);
      if (parsed.origin !== ARCE_ORIGIN) continue;
      if (!parsed.pathname.startsWith("/ocds/")) continue;
      items.push({
        releaseId,
        link: `${ARCE_ORIGIN}/ocds/release/${encodeURIComponent(releaseId)}`,
        category,
      });
    } catch {
      continue;
    }
  }
  return items;
}

export function parseArceRelease(payload: unknown, source: SourceKind = "live"): TenderInsert[] {
  const root = asRecord(payload);
  if (!root) return [];
  const releases = asArray(root.releases).map(asRecord).filter((row): row is Record<string, unknown> => row != null);
  const out: TenderInsert[] = [];
  for (const release of releases) {
    const ocid = asString(release.ocid) ?? asString(release.id);
    if (!ocid || !/^[\w.-]{4,80}$/.test(ocid)) continue;
    const tender = asRecord(release.tender) ?? {};
    const buyerRec = asRecord(release.buyer);
    const buyer = asString(buyerRec?.name) ?? "Organismo";
    const awards = asArray(release.awards).map(asRecord).filter((row): row is Record<string, unknown> => row != null);
    // Clarifications and amendments ("aclar_llamado-…", tag tenderUpdate) carry no title or
    // awards; as rows they would replace the real tender, which shares their id.
    if (!asString(tender.title) && awards.length === 0) continue;
    const title = asString(tender.title) ?? asString(release.id) ?? ocid;
    // ARCE titles are generic ("Licitación Abreviada 27590/2027"): classify on what is bought.
    const itemText = asArray(tender.items)
      .map((item) => asString(asRecord(item)?.description) ?? "")
      .join(" ");
    const family = classifyFamily(
      `${asString(tender.mainProcurementCategory) ?? ""} ${asString(tender.description) ?? ""} ${itemText}`,
      title,
    );
    const period = asRecord(tender.tenderPeriod);
    const publishedAt = asString(tender.datePublished) ?? asString(release.date);
    const deadline = period ? asString(period.endDate) : null;
    const releaseId = asString(release.id);
    const link =
      releaseId && /^[\w.-]{4,80}$/.test(releaseId)
        ? `${ARCE_ORIGIN}/ocds/release/${encodeURIComponent(releaseId)}`
        : null;
    const bidderCount = bidderCountFromRelease(release, tender);

    if (awards.length === 0) {
      out.push({
        id: `arce:${ocid}`,
        ocid,
        title: title.slice(0, 400),
        buyer: buyer.slice(0, 240),
        category: asString(tender.procurementMethodDetails) ?? "ARCE",
        family,
        status: mapStatus("", asString(tender.status) ?? "tender", false),
        statusDetails: asString(tender.status) ?? "ARCE",
        method: asString(tender.procurementMethodDetails) ?? "ARCE",
        budgetPyg: null,
        awardPyg: null,
        publishedAt,
        deadline,
        awardDate: null,
        supplierName: null,
        supplierId: null,
        supplierCountry: null,
        country: "UY",
        platform: "ARCE",
        source,
        unit: null,
        quantity: null,
        unitBudgetPyg: null,
        unitAwardPyg: null,
        itemName: null,
        convocatoriaUrl: link,
        tenderKey: null,
        role: "tender",
        items: [],
        nativeBudget: moneyAmount(tender.value, "UYU"),
        nativeAward: null,
        nativeCurrency: "UYU",
        ...emptyExtras(),
        bidderCount,
      });
      continue;
    }

    for (const award of awards) {
      const awardId = asString(award.id) ?? "award";
      const suppliers = asArray(award.suppliers).map(asRecord).filter((row): row is Record<string, unknown> => row != null);
      const supplier = suppliers[0] ?? null;
      const items = asArray(award.items)
        .map((item) => {
          const record = asRecord(item);
          if (!record) return null;
          const unitRec = asRecord(record.unit);
          const unitValue = unitRec ? moneyAmount(unitRec.value, "UYU") : null;
          const description = asString(record.description) ?? "Ítem";
          return {
            description,
            quantity: positiveQty(asNumber(record.quantity)),
            unit: unitRec ? asString(unitRec.name) : null,
            unitPricePyg: null,
            classificationId: asString(asRecord(record.classification)?.id),
            nivel5Id: null,
            unspscId: null,
            unitPriceUyu: unitValue,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row != null);
      const first = items[0] ?? null;
      const nativeAward =
        moneyAmount(award.value, "UYU") ??
        (first?.unitPriceUyu != null && first.quantity != null
          ? first.unitPriceUyu * first.quantity
          : first?.unitPriceUyu ?? null);
      out.push({
        id: `arce:${ocid}::${awardId}`,
        ocid,
        title: title.slice(0, 400),
        buyer: buyer.slice(0, 240),
        category: asString(tender.procurementMethodDetails) ?? "ARCE",
        family,
        status: "awarded",
        statusDetails: asString(award.status) ?? "award",
        method: asString(tender.procurementMethodDetails) ?? "ARCE",
        budgetPyg: null,
        awardPyg: null,
        publishedAt,
        deadline,
        awardDate: asString(award.date),
        supplierName: displayPartyName(supplier ? asString(supplier.name) : null),
        supplierId: supplier ? maskUyRut(asString(supplier.id), asString(supplier.name)) : null,
        supplierCountry: "UY",
        country: "UY",
        platform: "ARCE",
        source,
        unit: first?.unit ?? null,
        quantity: first?.quantity ?? null,
        unitBudgetPyg: null,
        unitAwardPyg: null,
        itemName: first?.description ?? null,
        convocatoriaUrl: link,
        tenderKey: null,
        role: "tender",
        items: items.map(({ unitPriceUyu: _u, ...rest }) => rest).slice(0, 12),
        nativeBudget: moneyAmount(tender.value, "UYU"),
        nativeAward,
        nativeCurrency: "UYU",
        ...emptyExtras(),
        bidderCount,
      });
    }
  }
  return out;
}

const PACKAGE_UNITS = new Set(["EMB", "CX", "CAIXA", "PCT", "PACOTE", "FD", "FARDO", "KIT", "CJ", "JG"]);

function catalogCode(value: unknown): string | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
  const text = asString(value)?.trim();
  return text ? text : null;
}

export function parseComprasMaterialPage(payload: unknown, family: string): TenderInsert[] {
  const root = asRecord(payload);
  if (!root) return [];
  const rows = asArray(root.resultado);
  return rows.flatMap((entry, index) => {
    try {
      const row = asRecord(entry);
      if (!row) return [];
      const unit = asNumber(row.precoUnitario);
      if (unit == null || !Number.isFinite(unit) || unit <= 0) return [];
      // A price per box or package is not comparable with a unit median. Single items
      // come as UN, COMPR (tablet), FR (bottle), AMP, …; packages as the codes below.
      const supplyUnit = asString(row.siglaUnidadeFornecimento)?.trim().toUpperCase();
      if (supplyUnit && PACKAGE_UNITS.has(supplyUnit)) return [];
      // The API sends catalog codes as numbers; older payloads used strings.
      const code = catalogCode(row.codigoItemCatalogo) ?? catalogCode(row.codigoItem) ?? `row-${index}`;
      // idCompra is a 17-digit number, past what a JS number holds exactly; idItemCompra fits.
      const itemId = catalogCode(row.idItemCompra);
      const idCompra = asString(row.idCompra) ?? catalogCode(row.idCompra) ?? (itemId ? `item-${itemId}` : code);
      const title = asString(row.descricaoItem) ?? `Item ${code}`;
      const qty = positiveQty(asNumber(row.quantidade));
      const date = asString(row.dataCompra) ?? asString(row.dataHoraAtualizacaoCompra);
      const supplierRaw = asString(row.niFornecedor);
      const supplierId = maskSupplierId(supplierRaw);
      const supplierName =
        supplierRaw && supplierRaw.replace(/\D/g, "").length === 11
          ? "[CPF omitted]"
          : supplierId;
      // nativeAward is the lot total when qty known, else the unit price — queries divide totals by qty once.
      const nativeAward = qty != null ? unit * qty : unit;
      const insert: TenderInsert = {
        id: `catmat:${idCompra}:${code}:${index}`,
        ocid: String(idCompra),
        title: title.slice(0, 400),
        buyer: asString(row.nomeUasg) ?? "UASG",
        category: asString(row.forma) ?? "CATMAT",
        // A row whose code is not mapped to the family has no comparable reference price.
        family: catmatFitsFamily(code, family) ? family : "otros",
        status: "awarded",
        statusDetails: "Compras.gov.br material price",
        method: asString(row.forma) ?? "pesquisa-preco",
        budgetPyg: null,
        awardPyg: null,
        publishedAt: date,
        deadline: null,
        awardDate: date,
        supplierName,
        supplierId,
        supplierCountry: "BR",
        country: "BR",
        platform: "Compras.gov.br",
        source: "live",
        unit: "UN",
        quantity: qty,
        unitBudgetPyg: null,
        unitAwardPyg: null,
        itemName: title.slice(0, 240),
        convocatoriaUrl: null,
        tenderKey: null,
        role: "tender",
        items: [
          {
            description: title.slice(0, 240),
            quantity: qty,
            unit: "UN",
            unitPricePyg: null,
            classificationId: code,
            nivel5Id: null,
            unspscId: null,
          },
        ],
        nativeBudget: null,
        nativeAward,
        nativeCurrency: "BRL",
        ...emptyExtras(),
        bidderCount: null,
      };
      return [insert];
    } catch {
      return [];
    }
  });
}
