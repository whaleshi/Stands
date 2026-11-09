import type { Abi, Address, Hex } from 'viem';
import deployment from '../../contracts/elysium.json';
import factory from '../../contracts/abi/StandsFactory.json';
import access from '../../contracts/abi/StandsAccess.json';
import revenue from '../../contracts/abi/StandsRevenue.json';
import router from '../../contracts/abi/StandsRouter.json';
import hook from '../../contracts/abi/StandsHook.json';
import token from '../../contracts/abi/StandsToken.json';
import buyback from '../../contracts/abi/StandsBuyback.json';
import vault from '../../contracts/abi/StandsLPVault.json';
import manager from '../../contracts/abi/PoolManager.json';
import boxaAdapter from '../../contracts/abi/StandsBoxaAdapter.json';
import ronspadAdapter from '../../contracts/abi/StandsRonspadAdapter.json';
import kleosAdapter from '../../contracts/abi/StandsKleosAdapter.json';
import ascendAdapter from '../../contracts/abi/StandsAscendAdapter.json';
import hookLaunchDeployment from '../../contracts/elysium-custom-launch.json';
import openingDeployment from '../../contracts/elysium-custom-launch-opening.json';
import hookLaunchFactory from '../../contracts/abi/CustomLaunchFactory.json';
import hookLaunchHook from '../../contracts/abi/CustomLaunchHook.json';
import hookLaunchVault from '../../contracts/abi/CustomLaunchLP.json';
export const hookLaunch = {
  chainId: hookLaunchDeployment.chainId,
  genesisHash: hookLaunchDeployment.genesisHash as Hex,
  activationBlock: hookLaunchDeployment.activationBlock,
  addresses: hookLaunchDeployment.addresses as Record<keyof typeof hookLaunchDeployment.addresses, Address>,
  codeHashes: hookLaunchDeployment.codeHashes,
};
export const hookLaunchOpening = openingDeployment as typeof hookLaunch | null;
export const stands = {
  chainId: deployment.chainId,
  genesisHash: deployment.genesisHash,
  deploymentBlock: BigInt(deployment.deploymentBlock),
  addresses: deployment.addresses as Record<keyof typeof deployment.addresses, Address>,
  codeHashes: deployment.codeHashes,
  boxaHypeAdapter: (deployment as typeof deployment & { boxaHypeAdapter?: { address: Address; codeHash: Hex } }).boxaHypeAdapter,
  ronspadAdapter: (deployment as typeof deployment & { ronspadAdapter?: { address: Address; codeHash: Hex } }).ronspadAdapter,
  kleosAdapter: (deployment as typeof deployment & { kleosAdapter?: { address: Address; codeHash: Hex } }).kleosAdapter,
  ascendAdapter: (deployment as typeof deployment & { ascendAdapter?: { address: Address; codeHash: Hex } }).ascendAdapter,
  uniswapV4: (deployment as typeof deployment & {
    uniswapV4?: {
      router: { address: Address };
      quoter: { address: Address };
      permit2: { address: Address };
    };
  }).uniswapV4,
};
const contractAbis = { factory, access, revenue, router, hook, token, buyback, vault, manager, boxaAdapter, ronspadAdapter, kleosAdapter, ascendAdapter, hookLaunchFactory, hookLaunchHook, hookLaunchVault };
export const abis = contractAbis as Record<keyof typeof contractAbis, Abi>;
export const endorsementTypes = { Endorsement: [
  { name: 'launchId', type: 'uint256' }, { name: 'targetXId', type: 'uint256' },
  { name: 'recipientWallet', type: 'address' }, { name: 'nonce', type: 'uint256' },
  { name: 'deadline', type: 'uint256' }, { name: 'signerEpoch', type: 'uint256' },
] } as const;
export type Endorsement = { launchId: bigint; targetXId: bigint; recipientWallet: Address; nonce: bigint; deadline: bigint; signerEpoch: bigint };
export const endorsementTypedData = (message: Endorsement) => ({
  domain: { name: 'StandsRevenue', version: '1', chainId: stands.chainId, verifyingContract: stands.addresses.revenue },
  primaryType: 'Endorsement' as const, types: endorsementTypes, message,
});
