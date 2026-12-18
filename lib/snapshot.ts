import consultoria from "@/data/fixtures/ocds-consultoria.json";
import vehiculos from "@/data/fixtures/ocds-vehiculos.json";
import { parseRecordPackage } from "@/lib/parse-ocds";
import type { TenderInsert } from "@/lib/types";

export function snapshotRows(): TenderInsert[] {
  return [
    ...parseRecordPackage(consultoria, "snapshot"),
    ...parseRecordPackage(vehiculos, "snapshot"),
  ];
}
