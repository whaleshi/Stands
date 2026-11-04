import { BaseError, ContractFunctionRevertedError } from 'viem';
function relayRestricted(cause: unknown, seen = new Set<object>(), pattern = /Kleos relay|only Kleos,? ElysPump and BOXA|trades are relayed|relays .+ transactions only|For other apps use their own RPC/i): boolean {
  if (typeof cause === 'string') return pattern.test(cause);
  if (!cause || typeof cause !== 'object' || seen.has(cause) || seen.size >= 12) return false;
  seen.add(cause);
  const error = cause as Record<string, unknown>;
  return ['message','shortMessage','details','cause','error'].some(key => relayRestricted(error[key],seen,pattern));
}
export function contractError(cause: unknown) {
  if (relayRestricted(cause)) return 'rpcRelayRestricted';
  if (relayRestricted(cause,new Set<object>(),/All RPC endpoints are cooling down|Too many requests|rate limited|Request exceeds defined limit|RPC network failure|server busy/i)) return 'rpcUnavailable';
  if (cause instanceof BaseError) {
    const reverted=cause.walk(e=>e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError|undefined;
    const name=reverted?.data?.errorName;
    if(name==='InvalidSignature'||name==='InvalidSigner'||name==='SigningDisabled')return 'endorsementSignerMismatch';
    if(name?.includes('Slippage')||name?.includes('Minimum')||name?.includes('Deadline'))return 'quoteChanged';
    if(name?.includes('Opening')||name?.includes('Cap'))return 'openingCap';
    if(name?.includes('AlreadyEndorsed'))return 'alreadyEndorsed';
    if(name?.includes('Claim')||name?.includes('Income'))return 'nothing';
  }
  const message=cause instanceof Error?cause.message:'';
  if(/rejected|denied|4001/i.test(message))return 'canceled';
  return /^[a-zA-Z]+$/.test(message)?message:'contractTransactionFailed';
}
