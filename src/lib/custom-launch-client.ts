import {
  getAddress, isAddressEqual, keccak256, parseAbi, parseEventLogs, type Address,
  type Hash, type PublicClient, type WalletClient,
} from 'viem';
import existingDeployment from '../../contracts/elysium.json';
import { runtime } from '../config/runtime';
import { hookLaunch, hookLaunchOpening } from './contracts';
import { isIpfsCid } from './ipfs';
import { createStandsClient, verifyStandsChain } from './stands-client';

export const hookLaunchRpc = 'https://rpc.elysium.kinetiq.xyz';
const secondaryRpc = 'https://rpc.thekleos.xyz/rpc';
export const hookLaunchClient = createStandsClient([...new Set([hookLaunchRpc, secondaryRpc, ...runtime.rpcUrls, existingDeployment.rpcUrl])]);
const launchRpcClients = [hookLaunchRpc, secondaryRpc].map(url => createStandsClient([url]));
const deployment = hookLaunchOpening ?? hookLaunch;
const factory = getAddress(deployment.addresses.factory);
const abi = parseAbi([
  'struct LaunchConfig { string name; string symbol; string metadataURI; uint256 wholeSupply; address treasury; uint16 buyBps; uint16 sellBps; uint16 projectBps; }',
  'function canCreate(address creator) view returns (bool)',
  'function create(LaunchConfig config, uint128 minimumOut, uint256 deadline) payable returns (uint256 id, address token)',
  'function createPending(LaunchConfig config, uint256 deadline) returns (uint256 id, address token)',
  'function tradingOpenedAt(uint256 id) view returns (uint64)',
  'function launchIdOfToken(address token) view returns (uint256)',
  'function openTrading(uint256 id, uint128 minimumOut, uint256 deadline) payable',
  'event LaunchCreated(uint256 indexed launchId, address indexed token, address indexed creator, address vault, address treasury, bytes32 poolId, uint256 supply, uint16 buyBps, uint16 sellBps, uint16 projectBps, int24 upperTick, string metadataURI)',
  'error Unauthorized()',
  'error InvalidLaunch()',
]);

export type PendingHookLaunch = { hash: Hash; creator: Address; factory?: Address };

async function launchDeadline(client: PublicClient, validFor: bigint) {
  const candidates = client === hookLaunchClient ? launchRpcClients : [client];
  return Promise.any(candidates.map(async rpc => {
    const { timestamp } = await rpc.getBlock({ blockTag: 'latest' });
    if (BigInt(Math.floor(Date.now() / 1000)) - timestamp > 90n) throw new Error('launchNetworkDelayed');
    return timestamp + validFor;
  })).catch(() => { throw new Error('launchNetworkDelayed'); });
}

export function canCreateHookLaunch(client: PublicClient, creator: Address) {
  return client.readContract({ address: factory, abi, functionName: 'canCreate', args: [creator] });
}

export async function assertHookLaunchDeployment(client: PublicClient) {
  if (deployment.chainId !== existingDeployment.chainId || deployment.genesisHash !== existingDeployment.genesisHash) {
    throw new Error('chainMismatch');
  }
  await verifyStandsChain(client);
  const roles = ['factory', 'hook', 'buyback'] as const;
  await Promise.all(roles.map(async role => {
    const code = await client.getBytecode({ address: getAddress(deployment.addresses[role]) });
    if (!code || keccak256(code) !== deployment.codeHashes[role]) throw new Error('contractCodeMismatch');
  }));
}

export async function assertHookLaunchWallet(wallet: WalletClient, creator: Address) {
  if (!wallet.account || !isAddressEqual(wallet.account.address, creator)) throw new Error('accountChanged');
  if (wallet.chain?.id !== deployment.chainId || await wallet.getChainId() !== deployment.chainId) {
    throw new Error('chainMismatch');
  }
  const [active] = await wallet.getAddresses();
  if (!active || !isAddressEqual(active, creator)) throw new Error('accountChanged');
}

export async function prepareHookLaunch(client: PublicClient, creator: Address, {
  config, value, minimumOut, manual,
}: {
  config: {
    name: string;
    symbol: string;
    metadataURI: string;
    wholeSupply: bigint;
    treasury: Address;
    buyBps: number;
    sellBps: number;
    projectBps: number;
  };
  value: bigint;
  minimumOut: bigint;
  manual: boolean;
}) {
  if (!config.metadataURI.startsWith('ipfs://') || !isIpfsCid(config.metadataURI.slice(7))) {
    throw new Error('invalidMetadataURI');
  }
  const deadline = await launchDeadline(client, 900n);
  if (manual) {
    if (!hookLaunchOpening) throw new Error('manualOpeningUnavailable');
    return client.simulateContract({
      address: factory, abi, functionName: 'createPending', args: [config, deadline], account: creator,
    });
  }
  return client.simulateContract({
    address: factory, abi, functionName: 'create', args: [config, minimumOut, deadline], value, account: creator,
  });
}

export function readHookTradingOpenedAt(client: PublicClient, id: bigint) {
  if (!hookLaunchOpening) throw new Error('manualOpeningUnavailable');
  return client.readContract({ address: hookLaunchOpening.addresses.factory, abi, functionName: 'tradingOpenedAt', args: [id] });
}

export async function prepareHookOpening(client: PublicClient, creator: Address, token: Address, id: bigint, value: bigint, minimumOut: bigint) {
  if (!hookLaunchOpening) throw new Error('manualOpeningUnavailable');
  const address = hookLaunchOpening.addresses.factory;
  const [deadline, registeredId] = await Promise.all([
    launchDeadline(client, 300n),
    client.readContract({ address, abi, functionName: 'launchIdOfToken', args: [token] }),
  ]);
  if (id === 0n || id !== registeredId) throw new Error('contractCodeMismatch');
  return client.simulateContract({
    address, abi, functionName: 'openTrading',
    args: [id, minimumOut, deadline], value, account: creator,
  });
}

export async function confirmHookLaunch(pending: PendingHookLaunch, clients: readonly Pick<PublicClient, 'waitForTransactionReceipt'>[] = launchRpcClients) {
  const receipt = await Promise.any(clients.map(client => client.waitForTransactionReceipt({
    hash: pending.hash, confirmations: 2, pollingInterval: 2000, timeout: 20_000,
  })));
  const hash = receipt.transactionHash;
  if (receipt.status !== 'success') return { state: 'failed', hash } as const;
  const [event] = parseEventLogs({
    abi, eventName: 'LaunchCreated',
    logs: receipt.logs.filter(log => isAddressEqual(log.address, pending.factory ?? hookLaunch.addresses.factory)),
  }).filter(log => isAddressEqual(log.args.creator, pending.creator));
  if (!event) return { state: 'missing', hash } as const;
  return { state: 'confirmed', hash, token: event.args.token, poolId: event.args.poolId } as const;
}
