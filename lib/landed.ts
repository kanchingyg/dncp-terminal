export type LandedInput = {
  unitFobUsd: number;
  quantity: number;
  freightUsd: number;
  insuranceRate: number;
  despachoRate: number;
  ivaRate: number;
  pygPerUsd: number;
};

export type LandedResult = {
  fobUsd: number;
  insuranceUsd: number;
  cifUsd: number;
  dutyUsd: number;
  ivaUsd: number;
  landedUsd: number;
  landedPyg: number;
  unitLandedPyg: number;
};

function finite(value: number): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

export function landedCost(input: LandedInput): LandedResult | null {
  if (!finite(input.pygPerUsd) || input.pygPerUsd <= 0) return null;
  if (!finite(input.quantity) || input.quantity <= 0) return null;
  if (!finite(input.unitFobUsd) || input.unitFobUsd < 0) return null;
  if (!finite(input.freightUsd) || input.freightUsd < 0) return null;
  if (!finite(input.insuranceRate) || input.insuranceRate < 0) return null;
  if (!finite(input.despachoRate) || input.despachoRate < 0) return null;
  if (!finite(input.ivaRate) || input.ivaRate < 0) return null;
  const fobUsd = input.unitFobUsd * input.quantity;
  const insuranceUsd = fobUsd * input.insuranceRate;
  const cifUsd = fobUsd + input.freightUsd + insuranceUsd;
  const dutyUsd = cifUsd * input.despachoRate;
  const taxable = cifUsd + dutyUsd;
  const ivaUsd = taxable * input.ivaRate;
  const landedUsd = taxable + ivaUsd;
  const landedPyg = landedUsd * input.pygPerUsd;
  const unitLandedPyg = landedPyg / input.quantity;
  if (![fobUsd, insuranceUsd, cifUsd, dutyUsd, ivaUsd, landedUsd, landedPyg, unitLandedPyg].every(finite)) {
    return null;
  }
  return {
    fobUsd,
    insuranceUsd,
    cifUsd,
    dutyUsd,
    ivaUsd,
    landedUsd,
    landedPyg,
    unitLandedPyg,
  };
}
