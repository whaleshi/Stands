type Header={number:bigint|number|null;hash:string|null;parentHash:string;timestamp?:bigint|number};
type Log={blockNumber:bigint|number|null;blockHash:string|null;removed?:boolean};
export function scanCanonicalRange<B extends Header,L extends Log>(options:{from:bigint|number;to:bigint|number;previous?:{hash:string}|null;readBlock:(number:bigint)=>Promise<B|null>;readLogs:()=>Promise<L[]>;concurrency?:number}):Promise<{blocks:B[];logs:L[];endBlock:B}>;
