import type { SourcingCall, TenderStatus } from "@/lib/types";

export type SourcingInput = {
  status: TenderStatus;
  brUnitLandedPyg: number | null;
  localMedianPyg: number | null;
  budgetUnitPyg: number | null;
};

export type SourcingDecision = {
  call: SourcingCall;
  title: string;
  reason: string;
  closed: boolean;
};

function titleFor(call: SourcingCall): string {
  switch (call) {
    case "import_brazil":
      return "Importar de Brasil";
    case "buy_local":
      return "Comprar local";
    case "bid_to_supply":
      return "Ofertar";
    default: {
      const exhaustive: never = call;
      return exhaustive;
    }
  }
}

export function sourcingCall(input: SourcingInput): SourcingDecision {
  const br = input.brUnitLandedPyg;
  const local = input.localMedianPyg;
  const budget = input.budgetUnitPyg;
  let call: SourcingCall = "bid_to_supply";
  let reason =
    "Ni Brasil ni la mediana local quedan claramente por debajo del presupuesto de referencia. El precio de la oferta lo cargás vos.";

  const brBeatsLocal = br != null && local != null && br <= local * 0.97;
  const brUnderBudget = budget == null || (br != null && br < budget);
  const localBeatsBr = local != null && (br == null || local <= br);
  const localUnderBudget = budget == null || (local != null && local <= budget);

  if (brBeatsLocal && brUnderBudget) {
    call = "import_brazil";
    reason =
      "El costo puesto desde Brasil está por debajo de la mediana local y del presupuesto unitario de referencia de la DNCP.";
  } else if (localBeatsBr && localUnderBudget) {
    call = "buy_local";
    reason =
      "La mediana local es igual o menor al costo puesto desde Brasil y entra en el presupuesto unitario de referencia de la DNCP.";
  }

  const closed = input.status !== "open";
  if (closed) {
    reason = `Este llamado ya cerró. Sirve como referencia para una compra similar. ${reason}`;
  }

  return { call, title: titleFor(call), reason, closed };
}
