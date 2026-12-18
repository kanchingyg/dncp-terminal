import { cookies } from "next/headers";
import { TerminalApp } from "@/components/terminal/TerminalApp";
import { FX_COOKIE, parseManualPyg, readCachedFx, refreshFx, withManualFx } from "@/lib/fx";
import { defaultListQuery } from "@/lib/list-query";
import { getMeta, listTenders } from "@/lib/queries";
import type { FxQuote } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function Page() {
  const manual = parseManualPyg((await cookies()).get(FX_COOKIE)?.value);
  const base = await Promise.race([
    refreshFx(false),
    new Promise<FxQuote>((resolve) => {
      setTimeout(() => resolve(readCachedFx()), 1800);
    }),
  ]);
  const fx = withManualFx(base, manual);
  const query = defaultListQuery();
  return <TerminalApp initial={listTenders(query, fx)} initialMeta={getMeta(fx)} initialQuery={query} />;
}
