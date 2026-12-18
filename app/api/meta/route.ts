import { readCachedFx } from "@/lib/fx";
import { json } from "@/lib/http";
import { getMeta } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  return json(getMeta(readCachedFx()));
}
