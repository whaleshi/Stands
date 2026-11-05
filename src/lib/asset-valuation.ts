import {bn} from './number';
type AssetValuation={valuationUsd?:number;priceUsd:number;valuation:'MC'|'FDV';circulatingSupply?:number;totalSupply:number};
export const assetValuation=(asset:AssetValuation)=>asset.valuationUsd??bn(asset.priceUsd).times(asset.valuation==='MC'?asset.circulatingSupply!:asset.totalSupply).toNumber();
