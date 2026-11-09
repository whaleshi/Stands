import { encodeAbiParameters, encodeFunctionData, encodePacked, isAddressEqual, parseEventLogs, zeroAddress, type Address, type TransactionReceipt } from "viem";
import { actionsAndParameters, currencyAmount, deployment as d, hookAbi, machineAbi, marketAbi, permit2Abi, poolKey, quoterAbi, referralTag, rewardsAbi, routerAbi, swapParameters, tokenAbi, type ChainTransaction } from "./contracts";
import { DAY, MarketError, numeric, QUOTE_TTL, seconds, spot, UNIT, type Listing, type Pool, type Quote, type Side } from "./market";
import type { LaunchStatus } from "./live-market";
import { elysium } from "./wallet";

type Send = (transaction: ChainTransaction, account: Address) => Promise<TransactionReceipt>;
const bps = 10_000n;
const maxAmount = (1n << 127n) - 1n;
const walletAmount = (account: Address, spender: Address) =>
  elysium.readContract({ address: d.token, abi: tokenAbi, functionName: "allowance", args: [account, spender] });

async function authorizeToken(account: Address, spender: Address, amount: bigint, send: Send) {
  if (await walletAmount(account, spender) < amount) {
    await send({ to: d.token, data: encodeFunctionData({ abi: tokenAbi, functionName: "approve", args: [spender, amount] }) }, account);
  }
}

async function deadlineFromChain(seconds: number) {
  return (await elysium.getBlock({ blockTag: "latest" })).timestamp + BigInt(seconds);
}

export async function quoteLive(input: bigint, side: Side, candidate: number, slippage: number, owner: Address | undefined, pool: Pool, status: LaunchStatus): Promise<Quote> {
  if (input <= 0n || input > maxAmount) throw new MarketError("amount");
  const buy = side === "buy";
  const { result: [output] } = await elysium.simulateContract({
    address: d.quoter, abi: quoterAbi, functionName: "quoteExactInputSingle",
    args: [{ poolKey, zeroForOne: buy, exactAmount: input, hookData: "0x" }], account: owner,
  });
  if (output <= 0n || output > maxAmount) throw new MarketError("depth");
  const rate = BigInt(buy ? status.buyBps : status.sellBps);
  const gross = buy ? input : ((output - 1n) * bps) / (bps - rate) + 1n;
  const fee = gross * rate / bps;
  const projectFee = fee - fee * (bps - BigInt(status.projectBps)) / bps;
  const [attribution, caughtUp] = buy && owner && status.bound
    ? await elysium.readContract({ address: d.rewards, abi: rewardsAbi, functionName: "previewAttribution", args: [owner, BigInt(candidate), gross] })
    : [undefined, false] as const;
  const till = caughtUp ? attribution?.machineId ?? 0 : 0;
  const commission = till ? projectFee * 2500n / bps : 0n;
  const cashback = till ? projectFee * 625n / bps : 0n;
  const treasury = projectFee * 3125n / bps;
  const minimum = output * (bps - BigInt(slippage)) / bps;
  if (!minimum) throw new MarketError("amount");
  const echo = buy ? output : input;
  const poolHype = buy ? input - fee : gross;
  return {
    side, input, output, minimum, fee, slippage, sqrt: pool.sqrt, poolHype, echo,
    till, expires: till ? Number(attribution?.expiresAt) : 0, repeat: Boolean(till && attribution?.repeat),
    commission, cashback, treasury, rewards: projectFee - commission - cashback - treasury, at: seconds(),
    impact: Math.abs(numeric(poolHype) / numeric(echo) / spot(pool) - 1) * 100,
  };
}

export async function buyEnoughToLight(balance: bigint, slippage: number, account?: Address) {
  const missing = balance < UNIT ? UNIT - balance : UNIT;
  const keep = bps - BigInt(slippage);
  const amount = (missing * bps + keep - 1n) / keep;
  const { result: [input] } = await elysium.simulateContract({
    address: d.quoter, abi: quoterAbi, functionName: "quoteExactOutputSingle",
    args: [{ poolKey, zeroForOne: true, exactAmount: amount, hookData: "0x" }], account,
  });
  if (input <= 0n) throw new MarketError("depth");
  // Exact-in execution can round one unit differently from the exact-out quote.
  return input + 1n;
}

export async function executeSwap(account: Address, quote: Quote, candidate: number, send: Send) {
  const buy = quote.side === "buy";
  if (seconds() - quote.at >= QUOTE_TTL) throw new MarketError("expired");
  if (!buy) {
    await authorizeToken(account, d.permit2, quote.input, send);
    const [allowance, expiration] = await elysium.readContract({
      address: d.permit2, abi: permit2Abi, functionName: "allowance", args: [account, d.token, d.router],
    });
    const expiry = await deadlineFromChain(3600);
    if (allowance < quote.input || BigInt(expiration) < expiry - 3300n) {
      await send({ to: d.permit2, data: encodeFunctionData({ abi: permit2Abi, functionName: "approve",
        args: [d.token, d.router, quote.input, Number(expiry)] }) }, account);
    }
  }
  if (seconds() - quote.at >= QUOTE_TTL) throw new MarketError("expired");
  const hookData = buy && candidate ? encodePacked(["bytes4", "uint256"], [referralTag, BigInt(candidate)]) : "0x";
  const input = encodeAbiParameters(actionsAndParameters, ["0x060c0f", [
    encodeAbiParameters(swapParameters, [{
      poolKey, zeroForOne: buy, amountIn: quote.input, amountOutMinimum: quote.minimum, minHopPriceX36: 0n, hookData,
    }]),
    encodeAbiParameters(currencyAmount, [buy ? zeroAddress : d.token, quote.input]),
    encodeAbiParameters(currencyAmount, [buy ? d.token : zeroAddress, quote.minimum]),
  ]]);
  const deadline = await deadlineFromChain(QUOTE_TTL);
  return send({ to: d.router, value: buy ? quote.input : 0n,
    data: encodeFunctionData({ abi: routerAbi, functionName: "execute", args: ["0x10", [input], deadline] }) }, account);
}

export async function lightMachine(account: Address, send: Send) {
  await authorizeToken(account, d.machine, UNIT, send);
  const receipt = await send({ to: d.machine, data: encodeFunctionData({ abi: machineAbi, functionName: "light" }) }, account);
  const [event] = parseEventLogs({ abi: machineAbi, eventName: "MachineLit", logs: receipt.logs.filter((log) => isAddressEqual(log.address, d.machine)) });
  if (!event) throw new Error("Machine mint receipt is missing");
  return Number(event.args.machineId);
}

export async function listMachine(account: Address, id: number, price: bigint, days: number, send: Send) {
  if (price <= 0n || days < 1 || days > 30) throw new MarketError("amount");
  const tokenId = BigInt(id);
  const [approved, operator] = await Promise.all([
    elysium.readContract({ address: d.machine, abi: machineAbi, functionName: "getApproved", args: [tokenId] }),
    elysium.readContract({ address: d.machine, abi: machineAbi, functionName: "isApprovedForAll", args: [account, d.market] }),
  ]);
  if (!operator && !isAddressEqual(approved, d.market)) {
    // Legacy marketplaces can reactivate a revoked order as soon as approval is restored.
    const [[seller, expiresAt], now] = await Promise.all([
      elysium.readContract({ address: d.market, abi: marketAbi, functionName: "listings", args: [tokenId] }),
      deadlineFromChain(0),
    ]);
    if (isAddressEqual(seller, account) && expiresAt > now) await cancelMachine(account, id, send);
    await send({ to: d.machine, data: encodeFunctionData({ abi: machineAbi, functionName: "approve", args: [d.market, tokenId] }) }, account);
  }
  const expires = await deadlineFromChain(days * DAY);
  return send({ to: d.market, data: encodeFunctionData({ abi: marketAbi, functionName: "list", args: [tokenId, price, expires] }) }, account);
}

export const cancelMachine = (account: Address, id: number, send: Send) =>
  send({ to: d.market, data: encodeFunctionData({ abi: marketAbi, functionName: "cancel", args: [BigInt(id)] }) }, account);
export const buyMachine = (account: Address, listing: Listing, send: Send) =>
  send({ to: d.market, data: encodeFunctionData({ abi: marketAbi, functionName: "buy",
    args: [BigInt(listing.id), BigInt(listing.nonce), listing.price] }), value: listing.price }, account);
export const claimRewards = (account: Address, send: Send) =>
  send({ to: d.rewards, data: encodeFunctionData({ abi: rewardsAbi, functionName: "claimRewards", args: [account] }) }, account);
export const claimProceeds = (account: Address, send: Send) =>
  send({ to: d.market, data: encodeFunctionData({ abi: marketAbi, functionName: "withdrawProceeds", args: [account] }) }, account);

export async function syncRewards(account: Address, send: Send) {
  const [fees, funded] = await Promise.all([
    elysium.readContract({ address: d.hook, abi: hookAbi, functionName: "feeCount", args: [d.launchId] }),
    elysium.readContract({ address: d.rewards, abi: rewardsAbi, functionName: "fundedThrough" }),
  ]);
  if (fees > funded) {
    await send({ to: d.rewards, data: encodeFunctionData({ abi: rewardsAbi, functionName: "collectFees" }) }, account);
  }
  return send({ to: d.rewards, data: encodeFunctionData({ abi: rewardsAbi, functionName: "sync", args: [32n] }) }, account);
}
