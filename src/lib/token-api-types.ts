import type {Token,Store,Ledger} from './domain';
import type {PoolMarket} from './token-market';
export type TokenSummary=Pick<Token,'id'|'address'|'name'|'symbol'|'image'|'art'|'color'|'mode'|'createdAt'|'endorsedAt'|'target'|'creator'|'creatorName'|'buyTax'|'sellTax'|'launchIdeaId'|'hookLaunch'> & {
 platformToken?:boolean;
 ledger:Pick<Ledger,'creator'|'recipient'|'pending'|'expired'>;
 market?:PoolMarket; holderCount?:number; top10?:string;
};
export type TokenList={items:TokenSummary[];revision:number};
export type TokenDetail={token:Token;revision:number};
export type TokenTrades={items:PoolMarket['swaps'];revision:number;pagination:{page:number;pageSize:10;total:number;totalPages:number};anchor:string|null};
export type TokenChart={market:PoolMarket|undefined;createdAt:number;revision:number};
export type Portfolio=Store;
export type PlatformStats={platformTradeRevenue?:number;funding?:import('./platform-funding').PlatformFunding;token:Token|null;revision:number;ready:boolean;native:{self:number;invite:number;expired:number;collected:number;platform:number;spent:number;repurchased:number;burned:number};protocolFees:number};
