import { cancelBody, fetchLimited, readLimitedResponse } from "@/lib/fetch-safe";

const hits: number[] = [];
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 12;
const MAX_BODY = 2_000_000;

function prune(now: number): void {
  while (hits.length > 0 && now - (hits[0] ?? now) > WINDOW_MS) hits.shift();
}

export function dncpSlots(now = Date.now()): number {
  prune(now);
  return Math.max(0, MAX_PER_WINDOW - hits.length);
}

export function takeDncpSlot(now = Date.now()): boolean {
  if (dncpSlots(now) <= 0) return false;
  hits.push(now);
  return true;
}

export const DNCP_ORIGIN = "https://www.contrataciones.gov.py";

type DncpFailure = { ok: false; status: number; rateLimited: boolean; message: string };
type DncpSuccess<T> = { ok: true; status: number; body: T; remaining: number | null };

const ALLOWED_PATHS = ["/datos/", "/documentos/", "/buscador/licitaciones.csv?"] as const;

export async function dncpText(
  pathAndQuery: string,
  accept = "text/csv,*/*",
): Promise<DncpSuccess<string> | DncpFailure> {
  if (!ALLOWED_PATHS.some((prefix) => pathAndQuery.startsWith(prefix))) {
    return { ok: false, status: 400, rateLimited: false, message: "Blocked path" };
  }
  if (!takeDncpSlot()) {
    return { ok: false, status: 429, rateLimited: true, message: "Local DNCP bucket exhausted (12/min)" };
  }
  try {
    const response = await fetchLimited(`${DNCP_ORIGIN}${pathAndQuery}`, {
      timeoutMs: 20000,
      accept,
    });
    const remainingHeader = response.headers.get("x-ratelimit-remaining");
    const remaining = remainingHeader == null ? null : Number(remainingHeader);
    if (response.status === 429) {
      await cancelBody(response);
      return { ok: false, status: 429, rateLimited: true, message: "DNCP returned 429" };
    }
    if (!response.ok) {
      await cancelBody(response);
      return { ok: false, status: response.status, rateLimited: false, message: `DNCP ${response.status}` };
    }
    const text = await readLimitedResponse(response, MAX_BODY);
    return { ok: true, status: response.status, body: text, remaining: Number.isFinite(remaining) ? remaining : null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "DNCP fetch failed";
    return { ok: false, status: 502, rateLimited: false, message };
  }
}

export async function dncpFetch(pathAndQuery: string): Promise<DncpSuccess<unknown> | DncpFailure> {
  const result = await dncpText(pathAndQuery, "application/json");
  if (!result.ok) return result;
  try {
    return { ...result, body: JSON.parse(result.body) as unknown };
  } catch {
    return { ok: false, status: 502, rateLimited: false, message: "DNCP sent invalid JSON" };
  }
}
