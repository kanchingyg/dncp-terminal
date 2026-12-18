import { readCachedFx } from "@/lib/fx";
import { json } from "@/lib/http";
import { clamp } from "@/lib/format";
import { listSuppliers } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").slice(0, 80);
  const page = clamp(Number(url.searchParams.get("page") ?? "1"), 1, 500);
  const pageSize = clamp(Number(url.searchParams.get("pageSize") ?? "20"), 1, 50);
  return json(listSuppliers(q, page, pageSize, readCachedFx()));
}
