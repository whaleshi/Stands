import type { Address, Hex } from "viem";
import type { Ledger, MarketState, Wallet } from "./market";

export type LaunchStatus = {
  openedAt: number;
  bound: boolean;
  settlementPending: boolean;
  creator: Address;
  projectWallet: Address;
  buyBps: number;
  sellBps: number;
  projectBps: number;
  referralMinimum: bigint;
  minimumLit: number;
  minimumHolders: number;
  rewardDuration: number;
  rewardStartedAt: number;
  sharedRewards: { lit: number; startupPool: bigint; startupReleased: bigint; asOf: number };
  indexedThrough: number;
  chainHead: number;
};

export type MarketSnapshot = { state: MarketState; status: LaunchStatus; blockHash: Hex };
export type LiveAccount = { address: Address; wallet: Wallet; pending: Ledger; claimed: Ledger };

export function emptyMarket(): MarketState {
  return {
    pool: { sqrt: 0n, hype: 0n, echo: 0n },
    tills: {}, listings: {}, bindings: {}, trades: [], activity: [],
    bootstrap: 0n, sequence: 0, nextTill: 1,
  };
}

export const encodeSnapshot = (value: unknown) => JSON.stringify(value, (_, item) =>
  typeof item === "bigint" ? { bigint: item.toString() } : item);

export function decodeSnapshot<T>(text: string): T {
  return JSON.parse(text, (_, item) =>
    item && typeof item === "object" && Object.keys(item).length === 1 && typeof item.bigint === "string"
      ? BigInt(item.bigint) : item) as T;
}

export async function fetchSnapshot<T>(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Elysium data unavailable");
  return decodeSnapshot<T>(await response.text());
}
