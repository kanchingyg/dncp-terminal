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

export async function dncpFetch(pathAndQuery: string): Promise<
  | { ok: true; status: number; body: unknown; remaining: number | null }
  | { ok: false; status: number; rateLimited: boolean; message: string }
> {
  if (!pathAndQuery.startsWith("/datos/") && !pathAndQuery.startsWith("/documentos/")) {
    return { ok: false, status: 400, rateLimited: false, message: "Blocked path" };
  }
  if (!takeDncpSlot()) {
    return { ok: false, status: 429, rateLimited: true, message: "Local DNCP bucket exhausted (12/min)" };
  }
  try {
    const response = await fetchLimited(`${DNCP_ORIGIN}${pathAndQuery}`, {
      timeoutMs: 20000,
      accept: "application/json",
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
    const body: unknown = JSON.parse(text);
    return { ok: true, status: response.status, body, remaining: Number.isFinite(remaining) ? remaining : null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "DNCP fetch failed";
    return { ok: false, status: 502, rateLimited: false, message };
  }
}
