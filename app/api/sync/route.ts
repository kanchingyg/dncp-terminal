import { syncProcurement } from "@/lib/ingest";
import { json, readJsonBody, sameOriginWrite } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!sameOriginWrite(request)) return json({ error: "Cross-site write blocked" }, 403);
  const body = await readJsonBody(request, 2000);
  if (!body.ok) return body.response;
  const result = await syncProcurement();
  return json(result);
}
