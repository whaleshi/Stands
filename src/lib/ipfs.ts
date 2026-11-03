export const pinataGatewayUrl = 'https://stands.mypinata.cloud';
export const isIpfsCid = (value: unknown): value is string => typeof value === 'string' && /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,120})$/.test(value);
export function ipfsImageUri(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cid = value.startsWith('ipfs://') ? value.slice(7) : value.startsWith(pinataGatewayUrl + '/ipfs/') ? value.slice((pinataGatewayUrl + '/ipfs/').length) : '';
  return isIpfsCid(cid) ? 'ipfs://' + cid : undefined;
}
export function resolveIpfsUri(value: string | undefined): string | undefined {
  if (!value?.startsWith('ipfs://')) return value;
  const uri = ipfsImageUri(value);
  return uri ? pinataGatewayUrl + '/ipfs/' + uri.slice(7) : undefined;
}
