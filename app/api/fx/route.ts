import { clearManualFx, refreshFx, setManualFx } from "@/lib/fx";
import { json, readJsonBody, sameOriginWrite } from "@/lib/http";
import { asNumber, asRecord } from "@/lib/json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const fx = url.searchParams.get("refresh") === "1" ? await refreshFx(true) : await refreshFx(false);
  return json(fx);
}

export async function POST(request: Request): Promise<Response> {
  if (!sameOriginWrite(request)) return json({ error: "Cross-site write blocked" }, 403);
  const body = await readJsonBody(request, 2000);
  if (!body.ok) return body.response;
  let payload: unknown = {};
  if (body.text.trim()) {
    try {
      payload = JSON.parse(body.text) as unknown;
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
  }
  const record = asRecord(payload) ?? {};
  if (record.reset === true) {
    clearManualFx();
    return json(await refreshFx(true));
  }
  const pyg = asNumber(record.pygPerUsd);
  if (pyg == null) return json({ error: "pygPerUsd required" }, 400);
  try {
    return json(setManualFx(pyg));
  } catch {
    return json({ error: "FX out of range" }, 400);
  }
}
