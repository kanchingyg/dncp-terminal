import { TerminalApp } from "@/components/terminal/TerminalApp";
import { readCachedFx, refreshFx } from "@/lib/fx";
import { defaultListQuery } from "@/lib/list-query";
import { getMeta, listTenders } from "@/lib/queries";
import type { FxQuote } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function Page() {
  const fx = await Promise.race([
    refreshFx(false),
    new Promise<FxQuote>((resolve) => {
      setTimeout(() => resolve(readCachedFx()), 1800);
    }),
  ]);
  const query = defaultListQuery();
  return <TerminalApp initial={listTenders(query, fx)} initialMeta={getMeta(fx)} initialQuery={query} />;
}
