import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Pool} from 'pg';
import type {Deployment} from '../../server/config';
import {createDatabaseProjection} from '../../server/database-projection';
test('receipt refresh waits for indexed database state without falling back to RPC',async()=>{
 let indexed=300000n;
 const db={query:async(sql:string)=>({rows:sql.includes('stands_read_model_state')?[{block_number:indexed.toString(),block_timestamp:'1700000000'}]:[]}),release:()=>{}};
 const pool={connect:async()=>db} as unknown as Pool;
 const input={pool,deployment:{deploymentId:'test',chainId:99901} as Deployment,minimumBlock:300002n};
 const projection=createDatabaseProjection();
 await assert.rejects(projection.snapshot(input),{code:'indexerCatchingUp'});
 indexed=300002n;
 assert.equal((await projection.snapshot(input)).revision,300002);
});
