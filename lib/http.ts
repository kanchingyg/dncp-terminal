import { readBodyLimited } from "@/lib/fetch-safe";

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export function sameOriginWrite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return true;
  if (site != null) return false;
  const origin = request.headers.get("origin");
  if (origin == null || origin === "null") return false;
  try {
    const originHost = new URL(origin).host;
    const requestHost = request.headers.get("host");
    if (!requestHost) return false;
    return originHost === requestHost.toLowerCase();
  } catch {
    return false;
  }
}

export async function readJsonBody(
  request: Request,
  maxBytes = 2000,
): Promise<{ ok: true; text: string } | { ok: false; response: Response }> {
  const body = await readBodyLimited(request, maxBytes);
  if (!body.ok) return { ok: false, response: json({ error: "Body too large" }, 413) };
  return { ok: true, text: body.text };
}
