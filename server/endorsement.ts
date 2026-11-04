import {getServerRpc} from './rpc';
import { randomBytes } from 'node:crypto';
import { getAddress, type Address, type Hex, type PublicClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { abis, endorsementTypedData, stands } from '../src/lib/contracts';
import { readLaunch, verifyStandsChain } from '../src/lib/stands-client';
export class EndorsementError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
export async function issueEndorsement(input: { launchId: string; wallet: Address; verifiedXId: string }, options: { client?: PublicClient; key?: string } = {}) {
  if (!/^[1-9]\d{0,76}$/.test(input.launchId) || !/^[1-9]\d{0,76}$/.test(input.verifiedXId)) throw new EndorsementError(400, 'invalidRequest');
  const key = options.key ?? process.env.STANDS_IDENTITY_SIGNER_KEY ?? '';
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new EndorsementError(503, 'endorsementSignerNotConfigured');
  const signer = privateKeyToAccount(key as Hex), client = options.client ?? getServerRpc();
  await verifyStandsChain(client);
  const block = await client.getBlock({ blockTag: 'latest' });
  const read = (functionName: string) => client.readContract({ address: stands.addresses.access, abi: abis.access, functionName, blockNumber: block.number! });
  const [launch, activeSigner, enabled, epoch, state] = await Promise.all([
    readLaunch(client, BigInt(input.launchId), block.number!), read('identitySigner'), read('identitySigningEnabled'), read('signerEpoch'),
    client.readContract({ address: stands.addresses.revenue, abi: abis.revenue, functionName: 'launchState', args: [BigInt(input.launchId)], blockNumber: block.number! }) as Promise<readonly [Address,bigint,Address,bigint,bigint,bigint,boolean]>,
  ]);
  if (enabled !== true || typeof activeSigner !== 'string' || activeSigner.toLowerCase() !== signer.address.toLowerCase()) throw new EndorsementError(503, 'endorsementSignerMismatch');
  if (launch.mode !== 1 || launch.targetXId.toString() !== input.verifiedXId) throw new EndorsementError(403, 'identity');
  if (state[4] !== 0n) throw new EndorsementError(409, 'alreadyEndorsed');
  const payload = { launchId: BigInt(input.launchId), targetXId: launch.targetXId, recipientWallet: getAddress(input.wallet), nonce: BigInt('0x' + randomBytes(32).toString('hex')), deadline: block.timestamp + 300n, signerEpoch: epoch as bigint };
  const signature = await signer.signTypedData(endorsementTypedData(payload));
  return { payload: Object.fromEntries(Object.entries(payload).map(([k,v]) => [k, typeof v === 'bigint' ? v.toString() : v])), signature };
}
