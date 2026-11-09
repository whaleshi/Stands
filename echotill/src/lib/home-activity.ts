import { UNIT, type Activity, type MarketState, type Side } from "./market";

export type MachineEvent = Activity & { kind: "light" | "purchase"; till: number };
export type TickerEvent = { id: number; kind: Side | "burn"; amount: bigint };

function isMachineEvent(event: Activity): event is MachineEvent {
  return (event.kind === "light" || event.kind === "purchase") && event.till !== undefined;
}

export function homeActivity({ activity, trades }: Pick<MarketState, "activity" | "trades">) {
  const machines = activity.filter(isMachineEvent).reverse();
  const arrivals = machines.slice(0, 6);
  const lit = machines.filter((event) => event.kind === "light").slice(0, 6);
  const orders = (["buy", "sell"] as const).flatMap((side) => trades
    .filter((trade) => trade.side === side).slice(-2)
    .map((trade) => ({ id: trade.id, kind: trade.side, amount: trade.echo })));
  // Lighting consumes one ECHO. Keep the last burns visible even during a run of trades.
  const burns: TickerEvent[] = lit.slice(0, 2).map((event) => ({ id: event.id, kind: "burn", amount: UNIT }));
  const ticker = [...orders, ...burns].sort((a, b) => b.id - a.id);
  return { arrivals, lit, ticker };
}

export function homeTotals({ trades, tills, bootstrap }: Pick<MarketState, "trades" | "tills" | "bootstrap">) {
  let shared = 0n;
  let referrals = 0n;
  let volume = 0n;
  let repeatBuys = 0;
  for (const trade of trades) {
    shared += trade.rewards;
    referrals += trade.commission + trade.cashback;
    volume += trade.hype + (trade.side === "sell" ? trade.fee : 0n);
    if (trade.side === "buy" && trade.repeat) repeatBuys++;
  }
  // Only rewards credited to player ledgers count toward the total.
  const sharedRewards = shared - bootstrap;
  return {
    sharedRewards,
    referralRewards: referrals,
    totalRewards: sharedRewards + referrals,
    volume,
    lit: Object.keys(tills).length,
    repeatBuys,
  };
}
