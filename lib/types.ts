export const COUNTRIES = ["PY", "BR", "CL", "UY", "AR"] as const;
export type Country = (typeof COUNTRIES)[number];

export const SOURCES = ["live", "snapshot", "seed", "reference"] as const;
export type SourceKind = (typeof SOURCES)[number];

export const TENDER_STATUSES = ["open", "awarded", "closed"] as const;
export type TenderStatus = (typeof TENDER_STATUSES)[number];

export const ROLES = ["tender", "bid", "presence"] as const;
export type TenderRole = (typeof ROLES)[number];

export const PANELS = ["tape", "spreads", "cross", "suppliers", "watch"] as const;
export type PanelId = (typeof PANELS)[number];

export const SORTS = ["published", "deadline", "budget", "award", "spread"] as const;
export type SortKey = (typeof SORTS)[number];

export type SpreadLabel = "desvio_alto" | "desvio_extremo" | "bajo_mediana";

export type MedianSource = "dncp" | "seed";

export type SourcingCall = "import_brazil" | "buy_local" | "bid_to_supply";

export type LineItem = {
  description: string;
  quantity: number | null;
  unit: string | null;
  unitPricePyg: number | null;
  classificationId: string | null;
  nivel5Id: string | null;
  unspscId: string | null;
};

export type TenderInsert = {
  id: string;
  ocid: string;
  title: string;
  buyer: string;
  category: string;
  family: string;
  status: TenderStatus;
  statusDetails: string;
  method: string;
  budgetPyg: number | null;
  awardPyg: number | null;
  publishedAt: string | null;
  deadline: string | null;
  awardDate: string | null;
  supplierName: string | null;
  supplierId: string | null;
  supplierCountry: string | null;
  country: Country;
  platform: string;
  source: SourceKind;
  unit: string | null;
  quantity: number | null;
  unitBudgetPyg: number | null;
  unitAwardPyg: number | null;
  itemName: string | null;
  convocatoriaUrl: string | null;
  tenderKey: string | null;
  role: TenderRole;
  items: LineItem[];
  nativeBudget: number | null;
  nativeAward: number | null;
  nativeCurrency: string | null;
  nivel5Id: string | null;
  unspscId: string | null;
  bidderCount: number | null;
};

export type TenderDto = {
  id: string;
  ocid: string;
  title: string;
  buyer: string;
  category: string;
  family: string;
  familyLabel: string;
  status: TenderStatus;
  statusDetails: string;
  method: string;
  budgetPyg: number | null;
  awardPyg: number | null;
  budgetUsd: number | null;
  awardUsd: number | null;
  publishedAt: string | null;
  deadline: string | null;
  awardDate: string | null;
  supplierName: string | null;
  supplierId: string | null;
  country: Country;
  platform: string;
  source: SourceKind;
  unit: string | null;
  quantity: number | null;
  unitBudgetPyg: number | null;
  unitAwardPyg: number | null;
  unitBudgetUsd: number | null;
  unitAwardUsd: number | null;
  itemName: string | null;
  convocatoriaUrl: string | null;
  tenderKey: string | null;
  spreadPct: number | null;
  spreadLabel: SpreadLabel | null;
  medianPyg: number | null;
  medianN: number | null;
  medianSource: MedianSource | null;
  nivel5Id: string | null;
  unspscId: string | null;
  bidderCount: number | null;
  plazoDays: number | null;
  recordUrl: string | null;
};

export type PageDto<T> = {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
};

export type FxQuote = {
  pygPerUsd: number;
  brlPerUsd: number;
  uyuPerUsd: number;
  source: "bcp" | "market" | "manual" | "default";
  asOf: string;
  note: string;
};

export type FamilyStat = {
  family: string;
  /** Unit of measure the median is in (lower-case; "" when the source gave none). */
  unit: string;
  label: string;
  n: number;
  medianSource: MedianSource;
  medianPyg: number | null;
  p25Pyg: number | null;
  p75Pyg: number | null;
  desvioAlto: number;
  desvioExtremo: number;
};

export type SeriesPoint = {
  family: string;
  country: Country;
  month: string;
  medianUsd: number;
  n: number;
  source: "reference" | "dataset";
};

export type BenchmarkDto = {
  id: string;
  family: string;
  itemName: string;
  country: Country;
  platform: string;
  unit: string;
  unitPriceUsd: number;
  supplierLabel: string;
  contact: string;
  leadDays: number;
  observedOn: string;
  source: SourceKind;
};

export type SupplierDto = {
  name: string;
  supplierId: string | null;
  country: string;
  wins: number;
  bids: number;
  winRate: number | null;
  volumePyg: number;
  volumeUsd: number;
  categories: string[];
  footprint: string[];
  sources: SourceKind[];
};

export type PliegoSummary = {
  status: "ok" | "missing" | "rate_limited" | "error" | "skipped";
  version: number | null;
  template: string | null;
  clauses: string[];
  note: string;
};

export type MetaDto = {
  fx: FxQuote;
  counts: Record<SourceKind, number>;
  tenders: number;
  open: number;
  awarded: number;
  lastSync: string | null;
  syncMessage: string;
  ticker: Array<{ title: string; awardPyg: number | null; supplier: string | null; source: SourceKind }>;
};

export type ListQuery = {
  q: string;
  status: "all" | TenderStatus;
  family: string;
  source: "all" | SourceKind;
  country: "all" | Country;
  sort: SortKey;
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
};

export function isCountry(value: string): value is Country {
  return (COUNTRIES as readonly string[]).includes(value);
}

export function isSource(value: string): value is SourceKind {
  return (SOURCES as readonly string[]).includes(value);
}

export function isPanel(value: string): value is PanelId {
  return (PANELS as readonly string[]).includes(value);
}
