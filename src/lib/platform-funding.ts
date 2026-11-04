export type FundingSource='self'|'invite'|'expired'|'external'|'platform';
export type PlatformFunding={
 updatedAt:number;collectedWei:string;releasedWei:string;pendingWei:string;spentWei:string;burnedWei:string;
 externalFeeWei:string;externalPlatformWei:string;
 collections:{id:string;source:FundingSource;amountWei:string;at:number;txHash:string}[];
 buybacks:{id:string;spentWei:string;burnedWei:string;at:number;txHash:string}[];
 protocolFees:{amountWei:string;at:number}[];
};
