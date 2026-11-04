import '../server/config';
import {createPool} from '../server/db';
import {loadDeployment} from '../server/config';
import {createRpc} from './engine';
import {rebuildReadModel} from './processor';
const pool=createPool(),db=await pool.connect(),d=loadDeployment(),rpc=createRpc(d);
let locked=false;
try{
 // Existing raw logs are retained; this only reconstructs their derived tables.
 for(let attempt=0;attempt<30;attempt++){
  locked=(await db.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked',['stands:'+d.deploymentId])).rows[0].locked;
  if(locked)break;
  await new Promise(resolve=>setTimeout(resolve,500));
 }
 if(!locked)throw new Error('Indexer is busy; retry after stopping it');
 const cursor=(await db.query('SELECT block_number,block_hash FROM stands_cursors WHERE deployment_id=$1',[d.deploymentId])).rows[0];
 if(!cursor)throw new Error('Index raw events before rebuilding');
 const block=await rpc.getBlock({blockNumber:BigInt(cursor.block_number)});
 if(block.hash!==cursor.block_hash)throw new Error('Resolve chain reorg before rebuilding');
 await db.query('BEGIN');
 try{await rebuildReadModel(db,d,BigInt(cursor.block_number),rpc);await db.query('COMMIT');}
 catch(error){await db.query('ROLLBACK');throw error;}
 console.log('Stands derived tables rebuilt from canonical stored events');
}finally{if(locked)await db.query('SELECT pg_advisory_unlock(hashtext($1))',['stands:'+d.deploymentId]);db.release();await pool.end();}
