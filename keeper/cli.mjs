import { KeeperStore, encode } from './store.mjs';
import { KeeperRuntime } from './runtime.mjs';
import { ViemKeeperAdapter } from './viem-adapter.mjs';
import { loadKeeperAccount } from './keystore.mjs';
import { loadConfig } from './config.mjs';

const args=process.argv.slice(2),command=({'--once':'once','--status':'status',loop:'run'})[args[0]]??args[0]??'status';
if(!['status','once','run'].includes(command)){process.stderr.write('Usage: node keeper/cli.mjs status|once|run --config FILE [--execute|--execute-local]\n');process.exit(1);}
const configPath=args[args.indexOf('--config')+1];
if(!args.includes('--config')||!configPath){process.stderr.write('An explicit --config FILE is required.\n');process.exit(1);}
let store;
try {
 const c=loadConfig(configPath);store=new KeeperStore(c.database);
 if(command==='status'){process.stdout.write(encode(store.status())+'\n');store.close();process.exit(0);}
 if(args.includes('--execute-local')&&c.network!=='local')throw Error('--execute-local cannot enable the Elysium profile; use --execute');
 const executeLocal=args.includes('--execute')||args.includes('--execute-local');
 const account=executeLocal?loadKeeperAccount(c.keystoreFile,c.passwordFile):null;
 const adapter=new ViemKeeperAdapter({...c,account});
 await adapter.assertCustomDeployment();
 const runtime=new KeeperRuntime({store,adapter,executeLocal,network:c.network,chainId:c.chainId,confirmations:c.confirmations,startBlock:c.startBlock,activationBlock:c.activationBlock,minGasBalance:c.minGasBalance});
 let stopping=false;process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
 do {
  try{const result=await runtime.runOnce();process.stdout.write(encode(result)+'\n');if(result.state==='halted'&&!result.recoverable)break;}
  catch(e){process.stderr.write(encode({state:'error',error:e.shortMessage??e.message})+'\n');if(command==='once'){process.exitCode=1;break;}}
  if(command!=='run'||stopping)break;
  // This is a service polling interval, not a fixed buy-and-burn schedule.
  const failures=store.get('service')?.consecutiveFailures??0;
  const delay=Math.min(60000,c.pollMs*2**Math.min(failures,5));
  await new Promise(resolve=>{
    const stop=()=>{clearTimeout(timer);process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);resolve();};
    const timer=setTimeout(stop,delay);process.once('SIGINT',stop);process.once('SIGTERM',stop);
  });
 }while(!stopping);
}catch(e){process.stderr.write(encode({state:'error',error:e.message})+'\n');process.exitCode=1;}
finally{store?.close();}
