export const ELYSIUM_CHAIN_ID = 99901;
export const ELYSIUM_GENESIS = '0x14cd46a8e7cfd201c7a79d307c320213f984e7a2b3297cd4e2c4b514538db600';

export function networkPolicy({network = 'local', chainId} = {}) {
  if (network === 'local') {
    if (chainId != null && Number(chainId) !== 31337) throw new Error('Local execution only supports chain 31337');
    return {network, chainId: 31337, genesisHash: null};
  }
  if (network === 'elysium') {
    if (Number(chainId) !== ELYSIUM_CHAIN_ID) throw new Error('Elysium profile requires chain 99901');
    return {network, chainId: ELYSIUM_CHAIN_ID, genesisHash: ELYSIUM_GENESIS};
  }
  throw new Error('Unknown network profile');
}

export function assertRpcUrl(value, network = 'local') {
  let url; try {url = new URL(value);} catch {throw new Error('A valid RPC URL is required');}
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || !['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid RPC URL');
  if (network === 'local' && !loopback) throw new Error('Only a loopback RPC URL is allowed for the local profile');
  if (network === 'elysium' && !loopback && url.protocol !== 'https:') throw new Error('Public Elysium RPC requires HTTPS');
  if (!['local', 'elysium'].includes(network)) throw new Error('Unknown network profile');
}
