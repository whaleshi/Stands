import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createPublicClient, decodeEventLog, http, isAddressEqual, keccak256, zeroAddress, type Address, type Hex, type Log } from "viem";
import { deployment as d, factoryAbi, hookAbi, machineAbi, marketAbi, poolAbi, poolKey, rewardsAbi, stateViewAbi, tokenAbi } from "../contracts";
import { emptyLedger, INITIAL_SUPPLY, RPC, spot, type Activity, type Trade } from "../market";
import { decodeSnapshot, emptyMarket, encodeSnapshot, type LiveAccount, type MarketSnapshot } from "../live-market";
import { elysiumChain } from "../wallet";

const file = process.env.ECHOTILL_INDEX_FILE ?? join(process.cwd(), "chain", "cache", `market-${d.token.toLowerCase()}.json`);
const range = 2_000n;
const confirmations = 3n;
const same = isAddressEqual;
const address = (value: Address) => value.toLowerCase() as Address;
const abs = (value: bigint) => value < 0n ? -value : value;
const elysium = createPublicClient({
  chain: elysiumChain,
  batch: { multicall: { wait: 12 } },
  transport: http(RPC, { timeout: 8_000, retryCount: 3, retryDelay: 1000 }),
});

type Index = {
  poolId: Hex;
  cursor: bigint;
  hash?: Hex;
  state: ReturnType<typeof emptyMarket>;
  feeTrades: Record<string, number>;
  tokenApproval: Record<number, boolean>;
  operatorApproval: Record<string, boolean>;
};

async function verifyLaunch() {
  const read = <T extends "manager" | "router" | "hook">(functionName: T) =>
    elysium.readContract({ address: d.factory, abi: factoryAbi, functionName });
  const [id, launch, key, factoryCode, hookCode, router, manager, hook, machineVault, marketMachine, symbol] = await Promise.all([
    elysium.readContract({ address: d.factory, abi: factoryAbi, functionName: "launchIdOfToken", args: [d.token] }),
    elysium.readContract({ address: d.factory, abi: factoryAbi, functionName: "getLaunch", args: [d.launchId] }),
    elysium.readContract({ address: d.factory, abi: factoryAbi, functionName: "poolKey", args: [d.launchId] }),
    elysium.getCode({ address: d.factory }), elysium.getCode({ address: d.hook }),
    read("router"), read("manager"), read("hook"),
    elysium.readContract({ address: d.machine, abi: machineAbi, functionName: "vault" }),
    elysium.readContract({ address: d.market, abi: marketAbi, functionName: "machineNFT" }),
    elysium.readContract({ address: d.token, abi: tokenAbi, functionName: "symbol" }),
  ]);
  if (id !== d.launchId || !same(launch.token, d.token) || !same(launch.treasury, d.rewards) || launch.poolId !== d.poolId
      || launch.supply !== INITIAL_SUPPLY || launch.buyBps !== 400 || launch.sellBps !== 400 || launch.projectBps !== 8000
      || !same(router, d.router) || !same(manager, d.manager) || !same(hook, d.hook)
      || !same(key.currency0, poolKey.currency0) || !same(key.currency1, poolKey.currency1) || !same(key.hooks, poolKey.hooks)
      || key.fee !== poolKey.fee || key.tickSpacing !== poolKey.tickSpacing || !same(machineVault, d.rewards)
      || !same(marketMachine, d.machine) || symbol !== d.tokenSymbol
      || !factoryCode || !hookCode || keccak256(factoryCode) !== d.factoryHash || keccak256(hookCode) !== d.hookHash) {
    throw new Error("Elysium deployment does not match the registered launch");
  }
  return launch;
}

let launch: Promise<Awaited<ReturnType<typeof verifyLaunch>>> | undefined;
const getLaunch = () => launch ??= verifyLaunch().catch((error) => { launch = undefined; throw error; });

let referralMinimum: Promise<bigint> | undefined;
export function readReferralMinimum() {
  return referralMinimum ??= elysium.readContract({
    address: d.rewards, abi: rewardsAbi, functionName: "REFERRAL_MINIMUM",
  }).catch((error) => { referralMinimum = undefined; throw error; });
}

function newIndex(echo: bigint): Index {
  const state = emptyMarket();
  state.pool.echo = echo;
  return { poolId: d.poolId, cursor: d.launchBlock - 1n, state, feeTrades: {}, tokenApproval: {}, operatorApproval: {} };
}

let index: Index | undefined;
let last: { at: number; snapshot: MarketSnapshot } | undefined;
let inflight: Promise<MarketSnapshot> | undefined;

async function loadIndex() {
  try {
    const disk = decodeSnapshot<Index>(await readFile(/* turbopackIgnore: true */ file, "utf8"));
    if (disk.poolId === d.poolId && typeof disk.cursor === "bigint" && disk.hash && disk.state && disk.feeTrades && disk.tokenApproval && disk.operatorApproval) return disk;
  } catch { /* Missing or incomplete cache is rebuilt from the launch block. */ }
}

async function scan(current: Index, fromBlock: bigint, toBlock: bigint) {
  const window = { fromBlock, toBlock, strict: true } as const;
  const [swaps, fees, tillLogs] = await Promise.all([
    elysium.getLogs({ ...window, address: d.manager, event: poolAbi[0], args: { id: d.poolId } }),
    elysium.getLogs({ ...window, address: d.hook, event: hookAbi[2], args: { launchId: d.launchId, poolId: d.poolId } }),
    elysium.getLogs({ fromBlock, toBlock, address: [d.machine, d.market, d.rewards] }),
  ]);
  const events = [
    ...swaps.map((log) => ({ kind: "swap" as const, log })),
    ...fees.map((log) => ({ kind: "fee" as const, log })),
    ...tillLogs.map((log) => ({ kind: "till" as const, log })),
  ].sort((a, b) => Number((a.log.blockNumber ?? 0n) - (b.log.blockNumber ?? 0n)) || (a.log.logIndex ?? 0) - (b.log.logIndex ?? 0));

  const blockTimes = new Map<bigint, Promise<number>>();
  function timeOf(log: Log) {
    const chainTime = (log as Log & { blockTimestamp?: bigint }).blockTimestamp;
    if (chainTime) return Promise.resolve(Number(chainTime));
    const blockNumber = log.blockNumber!;
    let time = blockTimes.get(blockNumber);
    if (!time) {
      time = elysium.getBlock({ blockNumber }).then((block) => Number(block.timestamp));
      blockTimes.set(blockNumber, time);
    }
    return time;
  }
  const { state } = current;
  const activity = (event: Omit<Activity, "id">) => state.activity.push({ ...event, id: ++state.sequence });
  const pendingSwap = new Map<Hex, number>();
  for (const event of events) {
    const { log } = event;
    if (log.removed || !log.transactionHash || !log.blockNumber) continue;
    const time = await timeOf(log);
    if (event.kind === "swap") {
      const { amount0, amount1, sqrtPriceX96 } = event.log.args;
      const buy = amount0 < 0n;
      state.pool.sqrt = sqrtPriceX96;
      state.pool.hype -= amount0;
      state.pool.echo -= amount1;
      const trade: Trade = {
        id: ++state.sequence, time, side: buy ? "buy" : "sell", account: zeroAddress,
        hype: abs(amount0), echo: abs(amount1), fee: 0n, commission: 0n, cashback: 0n,
        rewards: 0n, price: spot(state.pool), till: 0, repeat: false,
      };
      pendingSwap.set(log.transactionHash, state.trades.push(trade) - 1);
      continue;
    }
    if (event.kind === "fee") {
      const index = pendingSwap.get(log.transactionHash);
      if (index === undefined) throw new Error("Stands fee has no matching pool swap");
      pendingSwap.delete(log.transactionHash);
      const { sequence, trader, buy, grossHype, fee } = event.log.args;
      const trade = state.trades[index];
      trade.account = address(trader);
      trade.hype = buy ? grossHype : grossHype - fee;
      trade.fee = fee;
      current.feeTrades[sequence.toString()] = index;
      continue;
    }

    const entry = { data: log.data, topics: log.topics, strict: true } as const;
    if (same(log.address, d.machine)) {
      const decoded = decodeKnown(machineAbi, entry);
      if (!decoded) continue;
      if (decoded.eventName === "Transfer") {
        const { from, to, tokenId } = decoded.args;
        const id = Number(tokenId);
        const previous = state.tills[id];
        current.tokenApproval[id] = false;
        if (same(to, zeroAddress)) delete state.tills[id];
        else {
          state.tills[id] = { id, owner: address(to), litAt: previous?.litAt ?? time, version: (previous?.version ?? 0) + 1 };
          state.nextTill = Math.max(state.nextTill, id + 1);
        }
        if (!same(from, zeroAddress)) delete state.listings[id];
      } else if (decoded.eventName === "Approval") {
        current.tokenApproval[Number(decoded.args.tokenId)] = same(decoded.args.approved, d.market);
      } else if (decoded.eventName === "ApprovalForAll" && same(decoded.args.operator, d.market)) {
        current.operatorApproval[address(decoded.args.owner)] = decoded.args.approved;
      } else if (decoded.eventName === "TokenApprovalRevoked" && same(decoded.args.approved, d.market)) {
        delete state.listings[Number(decoded.args.machineId)];
      } else if (decoded.eventName === "OperatorApprovalRevoked" && same(decoded.args.operator, d.market)) {
        const owner = address(decoded.args.owner);
        for (const listing of Object.values(state.listings)) {
          if (listing.seller === owner) delete state.listings[listing.id];
        }
      } else if (decoded.eventName === "MachineLit") {
        activity({ kind: "light", till: Number(decoded.args.machineId), owner: address(decoded.args.minter), time });
      }
    } else if (same(log.address, d.market)) {
      const decoded = decodeKnown(marketAbi, entry);
      if (!decoded) continue;
      if (decoded.eventName === "Listed") {
        const { machineId, seller, price, nonce, expiresAt } = decoded.args;
        const id = Number(machineId);
        const machine = state.tills[id];
        if (!machine) throw new Error("Listing has no matching NFT");
        state.listings[id] = { id, seller: address(seller), price, nonce: Number(nonce), expires: Number(expiresAt), version: machine.version };
        activity({ kind: "list", till: id, owner: address(seller), time, amount: price });
      } else if (decoded.eventName === "Canceled") {
        const { machineId, seller } = decoded.args;
        delete state.listings[Number(machineId)];
        activity({ kind: "cancel", till: Number(machineId), owner: address(seller), time });
      } else if (decoded.eventName === "Purchased") {
        const { machineId, seller, buyer, price } = decoded.args;
        delete state.listings[Number(machineId)];
        activity({ kind: "purchase", till: Number(machineId), owner: address(buyer), time, amount: price });
        activity({ kind: "sale", till: Number(machineId), owner: address(seller), time, amount: price });
      } else if (decoded.eventName === "ProceedsWithdrawn") {
        const { seller, amount } = decoded.args;
        activity({ kind: "claim", owner: address(seller), time, amount, breakdown: { ...emptyLedger, sales: amount } });
      }
    } else if (same(log.address, d.rewards)) {
      const decoded = decodeKnown(rewardsAbi, entry);
      if (!decoded) continue;
      if (decoded.eventName === "ReferralBound") {
        const { buyer, machineId, expiresAt } = decoded.args;
        state.bindings[address(buyer)] = { id: Number(machineId), expires: Number(expiresAt) };
      } else if (decoded.eventName === "SwapSettled") {
        const { sequence, machineId, repeat, rewards } = decoded.args;
        const trade = state.trades[current.feeTrades[sequence.toString()]];
        if (!trade) throw new Error("Settlement has no matching Stands fee");
        Object.assign(trade, { till: Number(machineId), repeat, commission: rewards.commission, cashback: rewards.cashback, rewards: rewards.publicReward });
      } else if (decoded.eventName === "RewardsClaimed") {
        const { account, amounts } = decoded.args;
        activity({ kind: "claim", owner: address(account), time, amount: amounts.commission + amounts.cashback + amounts.publicReward,
          breakdown: { ...emptyLedger, commission: amounts.commission, cashback: amounts.cashback, rewards: amounts.publicReward } });
      }
    }
  }
}

function decodeKnown<const T extends readonly unknown[]>(abi: T, entry: { data: Hex; topics: Log["topics"]; strict: true }) {
  try { return decodeEventLog({ ...entry, abi }); } catch { return undefined; }
}

async function synchronize(): Promise<MarketSnapshot> {
  const [registered, head, firstBuyMinimum] = await Promise.all([
    getLaunch(), elysium.getBlockNumber({ cacheTime: 0 }), readReferralMinimum(),
  ]);
  const confirmed = head - confirmations;
  if (confirmed < d.launchBlock) throw new Error("Waiting for the launch block");
  const stored = index ?? await loadIndex();
  const canonical = stored && stored.cursor <= confirmed
    ? await elysium.getBlock({ blockNumber: stored.cursor }) : undefined;
  let next: Index;
  if (stored && canonical?.hash === stored.hash) next = structuredClone(stored);
  else {
    const dust = await elysium.readContract({ address: d.token, abi: tokenAbi, functionName: "balanceOf", args: [registered.vault], blockNumber: d.launchBlock });
    next = newIndex(registered.supply - dust);
  }
  for (let batch = 0; batch < 5 && next.cursor < confirmed; batch++) {
    const end = next.cursor + range < confirmed ? next.cursor + range : confirmed;
    await scan(next, next.cursor + 1n, end);
    next.cursor = end;
  }
  const blockNumber = next.cursor;
  const readVault = <T extends "launchId" | "echo" | "poolId" | "factory" | "machineNFT" | "projectWallet" | "minimumLit" | "minimumHolders" | "publicRewardStatus" | "processedSequence" | "queuedChanges" | "processedChanges">(functionName: T) =>
    elysium.readContract({ address: d.rewards, abi: rewardsAbi, functionName, blockNumber });
  const [block, openedAt, slot, vaultLaunch, token, boundPool, factory, machine, projectWallet, minimumLit, minimumHolders, reward, feeCount, processed, queued, processedChanges] = await Promise.all([
    elysium.getBlock({ blockNumber }),
    elysium.readContract({ address: d.factory, abi: factoryAbi, functionName: "tradingOpenedAt", args: [d.launchId], blockNumber }),
    elysium.readContract({ address: d.stateView, abi: stateViewAbi, functionName: "getSlot0", args: [d.poolId], blockNumber }),
    readVault("launchId"), readVault("echo"), readVault("poolId"), readVault("factory"), readVault("machineNFT"),
    readVault("projectWallet"), readVault("minimumLit"), readVault("minimumHolders"), readVault("publicRewardStatus"),
    elysium.readContract({ address: d.hook, abi: hookAbi, functionName: "feeCount", args: [d.launchId], blockNumber }),
    readVault("processedSequence"), readVault("queuedChanges"), readVault("processedChanges"),
  ]);
  if (!block.hash) throw new Error("Elysium checkpoint has no hash");
  next.hash = block.hash;
  next.state.pool.sqrt = slot[0];
  next.state.bootstrap = reward[4] - reward[5];
  const bound = vaultLaunch === d.launchId && same(token, d.token) && boundPool === d.poolId && same(factory, d.factory) && same(machine, d.machine);
  const listings = Object.fromEntries(Object.entries(next.state.listings)
    .filter(([id, listing]) => currentApproval(next, Number(id), listing.seller)));
  const snapshot: MarketSnapshot = {
    state: { ...next.state, listings },
    status: {
      openedAt: Number(openedAt), bound, settlementPending: bound && (feeCount > processed || queued > processedChanges),
      creator: registered.creator, projectWallet, buyBps: registered.buyBps, sellBps: registered.sellBps, projectBps: registered.projectBps,
      referralMinimum: firstBuyMinimum,
      minimumLit, minimumHolders, rewardDuration: reward[3], rewardStartedAt: Number(reward[2]),
      sharedRewards: { lit: Number(reward[0]), startupPool: reward[4], startupReleased: reward[5], asOf: Number(block.timestamp) },
      indexedThrough: Number(blockNumber), chainHead: Number(head),
    },
    blockHash: block.hash,
  };
  if (next.cursor !== stored?.cursor || next.hash !== stored.hash) {
    await mkdir(dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    await writeFile(temporary, encodeSnapshot(next));
    await rename(temporary, file);
  }
  index = next;
  return snapshot;
}

function currentApproval(index: Index, id: number, seller: string) {
  return index.tokenApproval[id] || index.operatorApproval[seller];
}

export function readMarket() {
  if (last && Date.now() - last.at < 3500) return Promise.resolve(last.snapshot);
  return inflight ??= synchronize().then((snapshot) => {
    last = { at: Date.now(), snapshot };
    return snapshot;
  }).finally(() => { inflight = undefined; });
}

export async function readAccount(wallet: Address): Promise<LiveAccount> {
  const [hype, echo, pending, claimed, sales, claimedSales] = await Promise.all([
    elysium.getBalance({ address: wallet }),
    elysium.readContract({ address: d.token, abi: tokenAbi, functionName: "balanceOf", args: [wallet] }),
    elysium.readContract({ address: d.rewards, abi: rewardsAbi, functionName: "pendingOf", args: [wallet] }),
    elysium.readContract({ address: d.rewards, abi: rewardsAbi, functionName: "claimedOf", args: [wallet] }),
    elysium.readContract({ address: d.market, abi: marketAbi, functionName: "proceedsOf", args: [wallet] }),
    elysium.readContract({ address: d.market, abi: marketAbi, functionName: "claimedProceedsOf", args: [wallet] }),
  ]);
  return {
    address: address(wallet), wallet: { hype, echo },
    pending: { commission: pending.commission, cashback: pending.cashback, rewards: pending.publicReward, sales },
    claimed: { commission: claimed.commission, cashback: claimed.cashback, rewards: claimed.publicReward, sales: claimedSales },
  };
}
