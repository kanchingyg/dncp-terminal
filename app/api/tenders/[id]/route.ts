import { readCachedFx } from "@/lib/fx";
import { json } from "@/lib/http";
import { loadPliego } from "@/lib/pliego";
import { getTender, listBenchmarks } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  let decoded: string;
  try {
    decoded = decodeURIComponent(id);
  } catch {
    return json({ error: "Invalid tender id" }, 400);
  }
  const fx = readCachedFx();
  const found = getTender(decoded, fx);
  if (!found) return json({ error: "Not found" }, 404);
  const benchmarks = listBenchmarks(found.tender.family);
  const pliego = await loadPliego(found.tender.tenderKey, found.tender.source);
  return json({
    tender: found.tender,
    items: found.items,
    benchmarks,
    pliego,
    medianPyg: found.tender.medianPyg,
  });
}
