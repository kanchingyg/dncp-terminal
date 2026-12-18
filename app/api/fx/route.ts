import { FX_COOKIE, parseManualPyg, readFx, refreshFx, withManualFx } from "@/lib/fx";
import { json, readJsonBody, sameOriginWrite } from "@/lib/http";
import { asNumber, asRecord } from "@/lib/json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.searchParams.get("refresh") !== "1") await refreshFx(false);
  else await refreshFx(true);
  return json(readFx(request));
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
    return withCookie(json(await refreshFx(false)), `${FX_COOKIE}=; Path=/; Max-Age=0; SameSite=Strict`);
  }
  const raw = asNumber(record.pygPerUsd);
  if (raw == null) return json({ error: "pygPerUsd required" }, 400);
  const pyg = parseManualPyg(String(raw));
  if (pyg == null) return json({ error: "FX out of range" }, 400);
  // Per-visitor: the rate lives in this browser's cookie, never in shared server state.
  return withCookie(
    json(withManualFx(await refreshFx(false), pyg)),
    `${FX_COOKIE}=${pyg}; Path=/; Max-Age=2592000; SameSite=Strict; HttpOnly`,
  );
}

function withCookie(response: Response, cookie: string): Response {
  response.headers.append("set-cookie", cookie);
  return response;
}
