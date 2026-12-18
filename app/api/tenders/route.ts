import { readCachedFx, refreshFx } from "@/lib/fx";
import { json } from "@/lib/http";
import { parseListQuery } from "@/lib/list-query";
import { listTenders } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const query = parseListQuery(url.searchParams);
  const fx = url.searchParams.get("freshFx") === "1" ? await refreshFx(false) : readCachedFx();
  return json(listTenders(query, fx));
}
