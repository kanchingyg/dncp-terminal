/** Bounded external fetches: no silent redirects, capped response bodies. */

export async function cancelBody(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

export async function readLimitedResponse(response: Response, maxBytes: number): Promise<string> {
  const declared = response.headers.get("content-length");
  if (declared != null) {
    const size = Number(declared);
    if (Number.isFinite(size) && size > maxBytes) {
      await cancelBody(response);
      throw new Error(`Response Content-Length ${size} exceeds ${maxBytes}`);
    }
  }
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(`Response body exceeds ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export async function readBodyLimited(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; tooLarge: true }> {
  const declared = request.headers.get("content-length");
  if (declared != null) {
    const size = Number(declared);
    if (Number.isFinite(size) && size > maxBytes) return { ok: false, tooLarge: true };
  }
  const reader = request.body?.getReader();
  if (!reader) return { ok: true, text: "" };
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return { ok: false, tooLarge: true };
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

export async function fetchLimited(
  url: string,
  options: {
    timeoutMs: number;
    headers?: HeadersInit;
    accept?: string;
  },
): Promise<Response> {
  return fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(options.timeoutMs),
    headers: {
      accept: options.accept ?? "application/json,text/html,*/*",
      "user-agent": "DNCP-Terminal/1.0 (public procurement research)",
      ...options.headers,
    },
  });
}
