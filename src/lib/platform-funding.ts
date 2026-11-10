export type FundingSource='self'|'invite'|'expired'|'external'|'platform'|'hook';
export type PlatformFunding={
 updatedAt:number;collectedWei:string;releasedWei:string;pendingWei:string;spentWei:string;burnedWei:string;
 externalFeeWei:string;externalPlatformWei:string;
 collections:{id:string;source:FundingSource;amountWei:string;at:number;txHash:string}[];
 buybacks:{id:string;spentWei:string;burnedWei:string;at:number;txHash:string}[];
 protocolFees:{amountWei:string;at:number}[];
};

export function mergePlatformFunding(core:PlatformFunding,additional:PlatformFunding[]):PlatformFunding{
 if(!additional.length)return core;
 const vaults=[core,...additional];
 const sum=(key:'collectedWei'|'releasedWei'|'pendingWei'|'spentWei'|'burnedWei'|'externalFeeWei'|'externalPlatformWei')=>
  String(vaults.reduce((total,vault)=>total+BigInt(vault[key]),0n));
 return {
  updatedAt:Math.max(...vaults.map(vault=>vault.updatedAt)),
  collectedWei:sum('collectedWei'),releasedWei:sum('releasedWei'),pendingWei:sum('pendingWei'),
  spentWei:sum('spentWei'),burnedWei:sum('burnedWei'),
  externalFeeWei:sum('externalFeeWei'),externalPlatformWei:sum('externalPlatformWei'),
  collections:vaults.flatMap(vault=>vault.collections).sort((a,b)=>a.at-b.at),
  buybacks:vaults.flatMap(vault=>vault.buybacks).sort((a,b)=>a.at-b.at),
  protocolFees:vaults.flatMap(vault=>vault.protocolFees),
 };
}
