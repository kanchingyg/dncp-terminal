import { describe, expect, test } from "bun:test";
import { cancelBody, readLimitedResponse } from "@/lib/fetch-safe";
import { defaultFx, refreshFx } from "@/lib/fx";
import { sameOriginWrite } from "@/lib/http";
import { displayPartyName, maskContactText, maskSupplierId } from "@/lib/pii";
import { foreignNotices, listBenchmarks } from "@/lib/queries";
import { GET as benchmarksGet } from "@/app/api/benchmarks/route";

describe("P0-1 foreignNotices / GET /api/benchmarks", () => {
  test("foreignNotices runs with and without family filter", () => {
    const fx = defaultFx();
    const all = foreignNotices("all", fx);
    const filtered = foreignNotices("medicamentos", fx);
    expect(Array.isArray(all)).toBe(true);
    expect(Array.isArray(filtered)).toBe(true);
    expect(filtered.every((row) => row.country !== "PY")).toBe(true);
    expect(listBenchmarks("medicamentos").length).toBeGreaterThan(0);
  });

  test("GET /api/benchmarks returns 200 with and without family", async () => {
    const withFamily = await benchmarksGet(
      new Request("http://localhost/api/benchmarks?family=medicamentos"),
    );
    const without = await benchmarksGet(new Request("http://localhost/api/benchmarks"));
    expect(withFamily.status).toBe(200);
    expect(without.status).toBe(200);
    const body = (await withFamily.json()) as {
      benchmarks: unknown[];
      notices: unknown[];
    };
    expect(Array.isArray(body.benchmarks)).toBe(true);
    expect(Array.isArray(body.notices)).toBe(true);
  });
});

describe("P0-2 PII masking completions", () => {
  test("masks plain labeled CI 4567890", () => {
    expect(maskContactText("CI 4567890")).toContain("[CI omitted]");
  });

  test("displayPartyName masks CI inside parentheses without corrupting the name", () => {
    expect(displayPartyName("Carlos Gómez (CI 4567890)")).toMatch(/C· G[oó]mez/);
  });

  test("masks personal RUC while preserving corporate 8-digit RUC", () => {
    expect(maskContactText("Juan Pérez RUC 4567890-1")).toContain("[CI omitted]");
    expect(maskContactText("Juan Pérez RUC 4567890-1")).not.toContain("4567890");
    expect(maskContactText("ACME S.A. RUC 80012345-6")).toBe("ACME S.A. RUC 80012345-6");
    expect(displayPartyName("ACME S.A. RUC 80012345-6")).toBe("ACME S.A. RUC 80012345-6");
  });

  test("maskSupplierId masks bare personal RUC/CI forms", () => {
    expect(maskSupplierId("4567890-1")).toBe("[CI omitted]");
    expect(maskSupplierId("1.234.567-8")).toBe("[CI omitted]");
    expect(maskSupplierId("4.567.890-1")).toBe("[CI omitted]");
    expect(maskSupplierId("PY-RUC-4567890-1")).toBe("PY-RUC-[omitted]");
    expect(maskSupplierId("PY-RUC-80012345-6")).toBe("PY-RUC-80012345-6");
    expect(maskSupplierId("80012345-6")).toBe("80012345-6");
    expect(maskSupplierId("80.012.345-6")).toBe("80.012.345-6");
  });

  test("preserves bare and dotted 8-digit corporate RUCs in contact text", () => {
    expect(maskContactText("80012345-6")).toBe("80012345-6");
    expect(maskContactText("RUC 80.012.345-6")).toBe("RUC 80.012.345-6");
    expect(maskContactText("4567890-1")).toBe("[CI omitted]");
    expect(maskContactText("4.567.890-1")).toBe("[CI omitted]");
  });

  test("displayPartyName never turns omitted tokens into initials", () => {
    expect(displayPartyName("Juan Pérez CI 1.234.567")).toMatch(/J· P[eé]rez/);
    expect(displayPartyName("C.I. Nº 4.567.890 - María López")).toMatch(/M· L[oó]pez/);
    expect(displayPartyName("Juan Pérez CI 1.234.567")).not.toMatch(/omitted/i);
    expect(displayPartyName("C.I. Nº 4.567.890 - María López")).not.toMatch(/omitted/i);
    expect(displayPartyName("Juan Perez PY-RUC-1234567-8")).toBe("J· Perez");
  });
});

describe("P2-1 Content-Length cancel", () => {
  test("readLimitedResponse cancels the body before throwing on oversized Content-Length", async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("hello"));
      },
      cancel() {
        cancelled = true;
      },
    });
    const response = new Response(stream, {
      headers: { "content-length": String(5_000_000) },
    });
    await expect(readLimitedResponse(response, 100)).rejects.toThrow(/Content-Length/);
    expect(cancelled).toBe(true);
  });
});

describe("P2-2 FX cooldown gate & Host case", () => {
  test("sameOriginWrite lowercases Host before comparing", () => {
    const req = new Request("http://localhost:3000/api/sync", {
      method: "POST",
      headers: { origin: "http://localhost:3000", host: "LOCALHOST:3000" },
    });
    expect(sameOriginWrite(req)).toBe(true);
  });

  test("refreshFx(true) cooldown applies even when cache source is default", async () => {
    let calls = 0;
    const original = globalThis.fetch;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response("blocked", { status: 500 });
    }) as unknown as typeof fetch;
    try {
      await refreshFx(true);
      const afterFirst = calls;
      expect(afterFirst).toBeGreaterThan(0);
      await refreshFx(true);
      expect(calls).toBe(afterFirst);
    } finally {
      globalThis.fetch = original;
    }
  });

  test("cancelBody is safe on a response without a body", async () => {
    await expect(cancelBody(new Response(null, { status: 204 }))).resolves.toBeUndefined();
  });
});
