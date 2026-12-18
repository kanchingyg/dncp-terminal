import { clamp, fold } from "@/lib/format";
import { isCountry, isSource, type ListQuery, type SortKey } from "@/lib/types";

const STATUSES = ["all", "open", "awarded", "closed"] as const;

function isStatus(value: string): value is ListQuery["status"] {
  return (STATUSES as readonly string[]).includes(value);
}

function isSort(value: string): value is SortKey {
  switch (value) {
    case "published":
    case "deadline":
    case "budget":
    case "award":
    case "spread":
      return true;
    default:
      return false;
  }
}

export function defaultListQuery(): ListQuery {
  return {
    q: "",
    status: "all",
    family: "all",
    source: "all",
    country: "PY",
    sort: "published",
    dir: "desc",
    page: 1,
    pageSize: 40,
  };
}

export function parseListQuery(search: URLSearchParams): ListQuery {
  const base = defaultListQuery();
  const q = (search.get("q") ?? "").trim().slice(0, 80);
  const statusRaw = search.get("status") ?? base.status;
  const sourceRaw = search.get("source") ?? base.source;
  const countryRaw = search.get("country") ?? base.country;
  const sortRaw = search.get("sort") ?? base.sort;
  const dirRaw = search.get("dir") ?? base.dir;
  const status: ListQuery["status"] = isStatus(statusRaw) ? statusRaw : base.status;
  const source: ListQuery["source"] =
    sourceRaw === "all" || isSource(sourceRaw) ? (sourceRaw === "all" ? "all" : sourceRaw) : base.source;
  const country: ListQuery["country"] =
    countryRaw === "all" || isCountry(countryRaw) ? (countryRaw === "all" ? "all" : countryRaw) : base.country;
  const family = (search.get("family") ?? "all").slice(0, 40);
  const sort = isSort(sortRaw) ? sortRaw : base.sort;
  const dir = dirRaw === "asc" ? "asc" : "desc";
  const page = clamp(Number(search.get("page") ?? "1"), 1, 500);
  const pageSize = clamp(Number(search.get("pageSize") ?? "40"), 1, 50);
  return { q: fold(q) === "" ? "" : q, status, family, source, country, sort, dir, page, pageSize };
}

export function listQueryString(query: ListQuery): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  params.set("status", query.status);
  params.set("family", query.family);
  params.set("source", query.source);
  params.set("country", query.country);
  params.set("sort", query.sort);
  params.set("dir", query.dir);
  params.set("page", String(query.page));
  params.set("pageSize", String(query.pageSize));
  return params.toString();
}
