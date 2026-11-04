import '../server/config';
import {getAddress} from 'viem';
import {getServerRpc} from '../server/rpc';
import {inspectBoxaPool} from '../src/lib/boxa';
const token=getAddress(process.argv[2]||'0x991b79dfe66a57d19e90755f1850a07b50e614f5');
const result=await inspectBoxaPool(getServerRpc(),token);
console.log(JSON.stringify({readOnly:true,...result,tradable:result.enabled&&result.authorized&&result.ready},null,2));
