import {useQuery} from '@tanstack/react-query';
import {fetchHypePrice,HYPE_PRICE_INTERVAL} from '../lib/hype-price';
export function useHypePrice(poll=false){
 const query=useQuery({queryKey:['hype-usd'],queryFn:()=>fetchHypePrice(),staleTime:HYPE_PRICE_INTERVAL,refetchInterval:poll?HYPE_PRICE_INTERVAL:false,refetchOnMount:false,refetchOnWindowFocus:false,refetchOnReconnect:false,retry:false});
 return {price:query.data??null,hypeUsd:query.data??'NaN',updatedAt:query.dataUpdatedAt||null,stale:query.isError};
}
