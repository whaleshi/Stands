import { SUPPLY, type Store } from './domain';
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const nonnegative = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const address = (v: unknown) => typeof v === 'string' && /^0x[0-9a-fA-F]{40}$/.test(v);
// A live response must be complete. Never fill absent financial fields with fixtures.
export function validLiveSnapshot(raw: unknown): raw is Store {
  if (!object(raw) || raw.version !== 2 || !Number.isSafeInteger(raw.revision) || !nonnegative(raw.balance) ||
    !Array.isArray(raw.tokens) || !object(raw.holdings) || !Object.values(raw.holdings).every(nonnegative) ||
    !Array.isArray(raw.withdrawals) || !Array.isArray(raw.events)) return false;
  const ids = new Set<string>();
  return raw.tokens.every(t => {
    if (!object(t) || typeof t.id !== 'string' || !t.id || ids.has(t.id)) return false;
    ids.add(t.id);
    if(t.onchain!==undefined&&(!object(t.onchain)||typeof t.onchain.launchId!=='string'||!/^\d+$/.test(t.onchain.launchId)||(t.onchain.claimable!==undefined&&(typeof t.onchain.claimable!=='string'||!/^\d+$/.test(t.onchain.claimable)))||typeof t.onchain.blockNumber!=='string'||!/^\d+$/.test(t.onchain.blockNumber)||typeof t.onchain.metadataReady!=='boolean'))return false;

    if(object(t.onchain)&&t.onchain.market!==undefined){
      const market=t.onchain.market;
      const sqrt=(v:unknown)=>typeof v==='string'&&/^[1-9]\d{0,48}$/.test(v);
      if(object(market)&&market.position!==undefined&&(!object(market.position)||typeof market.position.liquidity!=='string'||!/^\d+$/.test(market.position.liquidity)||!Number.isInteger(market.position.lowerTick)||Number(market.position.lowerTick)<-887272||Number(market.position.lowerTick)>887272))return false;
      if(!object(market)||!sqrt(market.sqrtPriceX96)||!sqrt(market.initialSqrtPriceX96)||!nonnegative(market.asOf)||!Array.isArray(market.swaps)||!market.swaps.every(swap=>object(swap)&&typeof swap.amount0==='string'&&/^-?\d{1,40}$/.test(swap.amount0)&&sqrt(swap.sqrtPriceX96)&&nonnegative(swap.at)))return false;
    }
    return typeof t.name === 'string' && typeof t.symbol === 'string' && typeof t.description === 'string' &&
      typeof t.art === 'string' && typeof t.color === 'string' && typeof t.creatorName === 'string' && address(t.address) && address(t.creator) &&
      ['self', 'invite'].includes(String(t.mode)) && (t.mode !== 'invite' || (object(t.target) && ['id', 'handle', 'name', 'art', 'color'].every(k => typeof t.target === 'object' && t.target !== null && typeof (t.target as Record<string, unknown>)[k] === 'string'))) &&
      ['sold', 'volume', 'totalVolume', 'creatorHolding', 'createdAt'].every(k => nonnegative(t[k])) && Number(t.sold) < SUPPLY &&
      typeof t.change === 'number' && Number.isFinite(t.change) &&
      [t.buyTax, t.sellTax].every(v => Number.isInteger(v) && Number(v) >= 1 && Number(v) <= 10) &&
      object(t.firstBuy) && nonnegative(t.firstBuy.hype) && nonnegative(t.firstBuy.quantity) && object(t.openingBought) && Object.values(t.openingBought).every(nonnegative) &&
      object(t.ledger) && ['creator', 'recipient', 'pending', 'platform', 'buyback', 'expired', 'creatorWithdrawn', 'recipientWithdrawn'].every(k => object(t.ledger) && nonnegative(t.ledger[k])) &&
      Array.isArray(t.trades) && t.trades.every(row => object(row) && typeof row.id === 'string' && address(row.wallet) && ['buy', 'sell'].includes(String(row.side)) && ['hype', 'quantity', 'fee', 'at'].every(k => nonnegative(row[k])));
  }) && raw.withdrawals.every(row => object(row) && typeof row.id === 'string' && typeof row.tokenId === 'string' && ['creator', 'recipient'].includes(String(row.role)) && address(row.wallet) && nonnegative(row.amount) && nonnegative(row.at)) &&
    raw.events.every(row => object(row) && typeof row.id === 'string' && typeof row.name === 'string' && nonnegative(row.at));
}
