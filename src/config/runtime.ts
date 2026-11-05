export type RuntimeConfig = {
  mode: 'demo' | 'live'; apiUrl: string; chainId: number; chainName: string;
  rpcUrls: string[]; walletRpcUrl: string; explorerUrl: string; walletConnectProjectId: string;
};
export function readConfig(env: Record<string, string | undefined>): RuntimeConfig {
  const mode = env.VITE_DATA_MODE || 'demo';
  if (mode !== 'demo' && mode !== 'live') throw new Error('VITE_DATA_MODE must be demo or live');
  const chainId = Number(env.VITE_CHAIN_ID || 0);
  const rpcUrls = (env.VITE_RPC_URLS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (mode === 'live' && (!Number.isSafeInteger(chainId) || chainId <= 0 || !rpcUrls.length)) {
    throw new Error('Live mode requires VITE_CHAIN_ID and VITE_RPC_URLS');
  }
  for (const raw of rpcUrls) if (!['http:', 'https:'].includes(new URL(raw).protocol)) throw new Error('Invalid RPC URL');
  const walletRpcUrl = env.VITE_WALLET_RPC_URL || 'https://rpc.eleos.fun';
  if (!['http:', 'https:'].includes(new URL(walletRpcUrl).protocol)) throw new Error('Invalid wallet RPC URL');
  return { mode, walletRpcUrl, apiUrl: env.VITE_API_URL || '/api', chainId,
    chainName: env.VITE_CHAIN_NAME || 'Elysium', rpcUrls, explorerUrl: env.VITE_EXPLORER_URL || '',
    walletConnectProjectId: env.VITE_WALLETCONNECT_PROJECT_ID || '' };
}
export const runtime = readConfig((import.meta as ImportMeta & {env?:Record<string,string|undefined>}).env ?? {});
