import { readCachedFx } from "@/lib/fx";
import { json } from "@/lib/http";
import { familyStats, listSeries } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const family = (url.searchParams.get("family") ?? "medicamentos").slice(0, 40);
  const fx = readCachedFx();
  return json({ families: familyStats(), series: listSeries(family, fx), fx });
}
