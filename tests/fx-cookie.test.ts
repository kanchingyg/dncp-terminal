import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { POST as fxPost } from "@/app/api/fx/route";
import { GET as metaGet } from "@/app/api/meta/route";
import { defaultFx, FX_COOKIE, manualPygFromCookieHeader, parseManualPyg, readCachedFx, withManualFx } from "@/lib/fx";

const post = (body: unknown) =>
  fxPost(
    new Request("http://localhost/api/fx", {
      method: "POST",
      headers: { "sec-fetch-site": "same-origin", "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

describe("per-visitor FX override", () => {
  // Hermetic: the route may refresh the shared quote from BCP; offline in CI or here, it must not matter.
  const realFetch = globalThis.fetch;
  beforeAll(() => {
    globalThis.fetch = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
  });
  afterAll(() => {
    globalThis.fetch = realFetch;
  });

  test("cookie parsing keeps the 1,000–20,000 range", () => {
    expect(parseManualPyg("7100")).toBe(7100);
    expect(parseManualPyg("999")).toBeNull();
    expect(parseManualPyg("abc")).toBeNull();
    expect(manualPygFromCookieHeader(`a=1; ${FX_COOKIE}=7200; b=2`)).toBe(7200);
    expect(manualPygFromCookieHeader("a=1")).toBeNull();
    expect(withManualFx(defaultFx(), null)).toEqual(defaultFx());
    expect(withManualFx(defaultFx(), 7000).source).toBe("manual");
  });

  test("POST sets a cookie and leaves the shared server quote alone", async () => {
    await post({ pygPerUsd: 7300 }); // warm-up: lets the shared quote settle before we compare
    const before = readCachedFx();
    const res = await post({ pygPerUsd: 7300 });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain(`${FX_COOKIE}=7300`);
    expect(((await res.json()) as { pygPerUsd: number }).pygPerUsd).toBe(7300);
    expect(readCachedFx()).toEqual(before);
  });

  test("only the visitor with the cookie sees the manual rate", async () => {
    const withCookie = await metaGet(new Request("http://localhost/api/meta", { headers: { cookie: `${FX_COOKIE}=7300` } }));
    const without = await metaGet(new Request("http://localhost/api/meta"));
    const a = JSON.stringify(await withCookie.json());
    const b = JSON.stringify(await without.json());
    expect(a).toContain("7300");
    expect(b).not.toContain('"pygPerUsd":7300');
  });

  test("out-of-range rate is refused and reset clears the cookie", async () => {
    expect((await post({ pygPerUsd: 62790 })).status).toBe(400);
    const reset = await post({ reset: true });
    expect(reset.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});
