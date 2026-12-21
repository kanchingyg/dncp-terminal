import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { dncpFetch, dncpSlots, takeDncpSlot } from "@/lib/dncp-limit";

const ROOT = join(import.meta.dir, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = join(ROOT, dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(relative(ROOT, path));
    return /\.(ts|tsx|css)$/.test(name) ? [path] : [];
  });
}

const PRODUCT = [...sourceFiles("app"), ...sourceFiles("components"), ...sourceFiles("lib"), join(ROOT, "cli.ts")];

describe("ETHOS.md neutrality", () => {
  // Forbidden in product copy, badges, tooltips and comments. Matched as word starts, any case.
  const FORBIDDEN = /\b(sobreprecio|corrupt|corrupci[oó]n|direccionad|fraude|fraudulent|soborno|cartel|amañad|irregular)/iu;

  test("no product source uses accusatory wording", () => {
    const hits = PRODUCT.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) => (FORBIDDEN.test(line) ? [`${relative(ROOT, file)}:${i + 1}: ${line.trim()}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});

describe("AGENTS.md UI rules", () => {
  test("no round pills: no rounded-full and no border-radius above 2px", () => {
    const hits = PRODUCT.flatMap((file) => {
      const text = readFileSync(file, "utf8");
      const out: string[] = [];
      if (text.includes("rounded-full")) out.push(`${relative(ROOT, file)}: rounded-full`);
      for (const m of text.matchAll(/border-?radius\s*[:=]\s*["'{]?\s*([^;"'}\n]+)/gi)) {
        const value = (m[1] ?? "").trim();
        const ok = value.split(/\s+/).every((part) => /^(0|0px|1px|2px|0\.\d+px|1\.\d+px|!important|inherit|var\(--[\w-]+\))$/.test(part));
        if (!ok) out.push(`${relative(ROOT, file)}: border-radius ${value}`);
      }
      return out;
    });
    expect(hits).toEqual([]);
  });
});

describe("DNCP request bucket", () => {
  test("allows 12 requests per minute, then refills", () => {
    // Far enough ahead that earlier tests' hits have left the window.
    const t0 = Date.now() + 10 * 60_000;
    expect(dncpSlots(t0)).toBe(12);
    for (let i = 0; i < 12; i += 1) expect(takeDncpSlot(t0 + i)).toBe(true);
    expect(takeDncpSlot(t0 + 12)).toBe(false);
    expect(dncpSlots(t0 + 12)).toBe(0);
    expect(dncpSlots(t0 + 60_000 + 12)).toBe(12);
  });

  test("only DNCP data and document paths can be fetched", async () => {
    const result = await dncpFetch("//evil.example/datos/");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
      expect(result.rateLimited).toBe(false);
    }
  });
});
