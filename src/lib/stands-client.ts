import {MULTICALL3_ADDRESS,MULTICALL_BATCH} from '../config/multicall';
import { bn, BigNumber } from './number';
import { createPublicClient, defineChain, decodeEventLog, fallback, http, keccak256, parseEther, type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { abis, hookLaunch, hookLaunchOpening, stands, type Endorsement } from './contracts';
import type { HookLaunchInfo } from './domain';
import {isIpfsCid} from './ipfs';
import { MAX_SWAP_AMOUNT, permit2Abi, universalRouterAbi, universalSwapInput, v4QuoterAbi } from './uniswap-v4';
export type Launch = { token: Address; dev: Address; vault: Address; poolId: Hex; createdAt: bigint; targetXId: bigint; buyBps: number; sellBps: number; mode: number };
export type PoolKey = { currency0: Address; currency1: Address; fee: number; tickSpacing: number; hooks: Address };
export const createStandsClient = (urls: readonly string[] = ['https://rpc.eleos.fun', 'https://rpc.thekleos.xyz/rpc']) => createPublicClient({chain:defineChain({id:stands.chainId,name:'Elysium',nativeCurrency:{name:'HYPE',symbol:'HYPE',decimals:18},rpcUrls:{default:{http:[...urls]}},contracts:{multicall3:{address:MULTICALL3_ADDRESS}}}),batch:{multicall:MULTICALL_BATCH}, transport: fallback(urls.map(url => http(url, { timeout: 6000, retryCount: 0 }))) });
export const standsClient = createStandsClient();
export async function verifyStandsChain(client: PublicClient) {
  const [id, genesis] = await Promise.all([client.getChainId(), client.getBlock({ blockNumber: 0n })]);
  if (id !== stands.chainId || genesis.hash?.toLowerCase() !== stands.genesisHash.toLowerCase()) throw new Error('chainMismatch');
}
export async function verifyStandsDeployment(client: PublicClient) {
  await verifyStandsChain(client);
  await Promise.all(Object.entries(stands.addresses).map(async ([name, address]) => {
    const code = await client.getBytecode({ address });
    if (!code || keccak256(code).toLowerCase() !== stands.codeHashes[name as keyof typeof stands.codeHashes].toLowerCase()) throw new Error('contractCodeMismatch');
  }));
}
export const readLaunch = (client: PublicClient, id: bigint, blockNumber?: bigint) => client.readContract({ address: stands.addresses.factory, abi: abis.factory, functionName: 'getLaunch', args: [id], blockNumber }) as Promise<Launch>;
export function readPoolKey(client: PublicClient, id: bigint, blockNumber?: bigint, custom: HookLaunchInfo | boolean = false) {
  const release = typeof custom === 'object' && custom.tradingOpenedAt !== undefined ? hookLaunchOpening : hookLaunch;
  if (custom && !release) throw new Error('contractCodeMismatch');
  return client.readContract({
    address: custom ? release!.addresses.factory : stands.addresses.factory,
    abi: custom ? abis.hookLaunchFactory : abis.factory, functionName: 'poolKey', args: [id], blockNumber,
  }) as Promise<PoolKey>;
}
export const shortDeadline = () => BigInt(Math.floor(Date.now() / 1000) + 300);
export function slippageMinimum(output: bigint, bps: number) {
  if (!Number.isInteger(bps) || bps < 0 || bps > 5000) throw new Error('slippage');
  const minimum = BigInt(bn(output).times(bn(10000).minus(bps)).div(10000).integerValue(BigNumber.ROUND_DOWN).toFixed(0));
  if (minimum <= 0n) throw new Error('amount');
  return minimum;
}
export async function quoteStands(client: PublicClient, account: Address, id: bigint, buy: boolean, amount: bigint, deadline = shortDeadline(), custom: HookLaunchInfo | boolean = false) {
  if (amount <= 0n) throw new Error('amount');
  const key = await readPoolKey(client, id, undefined, custom);
  if (stands.uniswapV4) {
    if (amount > MAX_SWAP_AMOUNT) throw new Error('amount');
    const { result: [output] } = await client.simulateContract({
      address: stands.uniswapV4.quoter.address,
      abi: v4QuoterAbi,
      functionName: 'quoteExactInputSingle',
      args: [{ poolKey: key, zeroForOne: buy, exactAmount: amount, hookData: '0x' }],
      account,
    });
    if (output <= 0n) throw new Error('liquidity');
    return { output, input: amount, key, buy, amount, deadline };
  }
  const result = await client.simulateContract({ address: stands.addresses.router, abi: abis.router, functionName: 'quoteExactInput', args: [key, buy, amount, 0n, deadline], account });
  const [output, input, sqrtPriceAfter] = result.result as readonly [bigint, bigint, bigint];
  if (output <= 0n || input <= 0n) throw new Error('liquidity');
  return { output, input, sqrtPriceAfter, key, buy, amount, deadline };
}
export async function executeStands(client: PublicClient, wallet: WalletClient, address: Address, abi: typeof abis.factory, functionName: string, args: readonly unknown[], value = 0n) {
  if (!wallet.account || wallet.chain?.id !== stands.chainId || await wallet.getChainId() !== stands.chainId) throw new Error('chainMismatch');
  const active = await wallet.getAddresses();
  if (active[0]?.toLowerCase() !== wallet.account.address.toLowerCase()) throw new Error('accountChanged');
  await verifyStandsChain(client);
  const simulation = await client.simulateContract({ address, abi, functionName, args, value, account: wallet.account.address });
  const hash = await wallet.writeContract({ ...simulation.request, account: wallet.account, chain: wallet.chain });
  const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 1, pollingInterval: 1000 });
  if (receipt.status !== 'success') throw new Error('transactionFailed');
  return receipt;
}
export async function createStandsToken(client: PublicClient, wallet: WalletClient, params: { name: string; symbol: string; metadataURI:string; targetXId: string; buyPercent: number; sellPercent: number; initialBuy: string; firstBuyMinOut?: bigint; deadline?: bigint }) {
  if(!params.metadataURI?.startsWith('ipfs://')||!isIpfsCid(params.metadataURI.slice(7))||new TextEncoder().encode(params.metadataURI).length>512)throw new Error('invalidMetadataURI');
  if (![params.buyPercent, params.sellPercent].every(v => Number.isInteger(v) && v >= 1 && v <= 10) || !/^\d+$/.test(params.targetXId)) throw new Error('fields');
  if (!params.name.trim() || new TextEncoder().encode(params.name).length > 96 || !params.symbol.trim() || new TextEncoder().encode(params.symbol).length > 24) throw new Error('fields');
  const value = parseEther(params.initialBuy);
  // The factory requires a nonzero bound whenever an initial buy is funded.
  const firstBuyMinOut=params.firstBuyMinOut??(value>0n?1n:0n);
  if (value < 0n || firstBuyMinOut < 0n || (value > 0n && firstBuyMinOut === 0n)) throw new Error('amount');
  const receipt = await executeStands(client, wallet, stands.addresses.factory, abis.factory, 'createToken', [params.name, params.symbol, params.metadataURI, BigInt(params.targetXId), bn(params.buyPercent).times(100).toNumber(), bn(params.sellPercent).times(100).toNumber(), firstBuyMinOut, params.deadline ?? shortDeadline()], value);
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== stands.addresses.factory.toLowerCase()) continue;
    try {
      const event = decodeEventLog({ abi: abis.factory, data: log.data, topics: log.topics });
      if (event.eventName === 'LaunchCreated') {
        const args = event.args as unknown as { launchId: bigint; token: Address };
        return { receipt, launchId: args.launchId, token: args.token };
      }
    } catch { /* Decode only factory launch events. */ }
  }
  throw new Error('launchEventMissing');
}
export async function swapStands(client: PublicClient, wallet: WalletClient, id: bigint, buy: boolean, amount: bigint, minimumOut: bigint, deadline: bigint, custom: HookLaunchInfo | boolean = false, expectedToken?: string) {
  if (!wallet.account || minimumOut <= 0n || amount <= 0n || deadline <= BigInt(Math.floor(Date.now() / 1000))) throw new Error('quoteChanged');
  const key = await readPoolKey(client, id, undefined, custom);
  if (expectedToken && key.currency1.toLowerCase() !== expectedToken.toLowerCase()) throw new Error('contractCodeMismatch');
  if (stands.uniswapV4) {
    const router = stands.uniswapV4.router.address;
    if (router.toLowerCase() !== stands.addresses.router.toLowerCase()) throw new Error('contractCodeMismatch');
    const input = universalSwapInput(key, buy, amount, minimumOut);
    if (!buy) {
      const permit2 = stands.uniswapV4.permit2.address;
      const account = wallet.account.address;
      const [allowance, [permitAllowance, permitExpiration]] = await Promise.all([
        client.readContract({ address: key.currency1, abi: abis.token, functionName: 'allowance', args: [account, permit2] }) as Promise<bigint>,
        client.readContract({ address: permit2, abi: permit2Abi, functionName: 'allowance', args: [account, key.currency1, router] }),
      ]);
      if (allowance < amount) await executeStands(client, wallet, key.currency1, abis.token, 'approve', [permit2, amount]);
      if (permitAllowance < amount || BigInt(permitExpiration) < deadline) {
        await executeStands(client, wallet, permit2, permit2Abi, 'approve', [key.currency1, router, amount, Number(deadline)]);
      }
    }
    return executeStands(client, wallet, router, universalRouterAbi, 'execute', ['0x10', [input], deadline], buy ? amount : 0n);
  }
  if (!buy) {
    const allowance = await client.readContract({ address: key.currency1, abi: abis.token, functionName: 'allowance', args: [wallet.account.address, stands.addresses.router] }) as bigint;
    if (allowance < amount) await executeStands(client, wallet, key.currency1, abis.token, 'approve', [stands.addresses.router, amount]);
  }
  return executeStands(client, wallet, stands.addresses.router, abis.router, 'swap', [key, buy, amount, minimumOut, 0n, deadline], buy ? amount : 0n);
}
export const confirmStandsEndorsement = (client: PublicClient, wallet: WalletClient, payload: Endorsement, signature: Hex) => executeStands(client, wallet, stands.addresses.revenue, abis.revenue, 'confirmEndorsement', [payload, signature]);
export const claimStandsFees = (client: PublicClient, wallet: WalletClient, id: bigint) => executeStands(client, wallet, stands.addresses.revenue, abis.revenue, 'claimFees', [id]);
export const claimableStandsFees = (client: PublicClient, id: bigint, wallet: Address) => client.readContract({ address: stands.addresses.revenue, abi: abis.revenue, functionName: 'claimable', args: [id, wallet] }) as Promise<bigint>;
export function receiptEvent(receipt: { logs: readonly { address: Address; data: Hex; topics: readonly Hex[] }[] }, name: string) {
  return receipt.logs.some(log => { try { return decodeEventLog({ abi: [...abis.factory, ...abis.revenue], data: log.data, topics: log.topics as [Hex, ...Hex[]] }).eventName === name; } catch { return false; } });
}

export type StandsQuote = Awaited<ReturnType<typeof quoteStands>>;
