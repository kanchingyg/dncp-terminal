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
      return "Import from Brazil";
    case "buy_local":
      return "Buy Local";
    case "bid_to_supply":
      return "Bid to Supply";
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
    "Gap between landed cost and the DNCP reference budget. The bid price stays manual.";

  const brBeatsLocal = br != null && local != null && br <= local * 0.97;
  const brUnderBudget = budget == null || (br != null && br < budget);
  const localBeatsBr = local != null && (br == null || local <= br);
  const localUnderBudget = budget == null || (local != null && local <= budget);

  if (brBeatsLocal && brUnderBudget) {
    call = "import_brazil";
    reason =
      "Brazil landed unit is under the local award median and under the DNCP reference unit budget.";
  } else if (localBeatsBr && localUnderBudget) {
    call = "buy_local";
    reason =
      "Local award median is at or below the Brazil landed unit and within the DNCP reference unit budget.";
  }

  const closed = input.status !== "open";
  if (closed) {
    reason = `Award is closed. Reference call for a comparable buy: ${reason}`;
  }

  return { call, title: titleFor(call), reason, closed };
}
