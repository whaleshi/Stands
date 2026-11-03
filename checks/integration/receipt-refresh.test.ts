import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectionBlock} from '../../server/projection';

test('receipt refresh reads its included block while keeping indexed accounting unknown until caught up',()=>{
 assert.deepEqual(projectionBlock(300002n,2,300000n),{safe:300000n,indexedReady:true,historyReady:true});
 assert.deepEqual(projectionBlock(300002n,2,300000n,300002n),{safe:300002n,indexedReady:true,historyReady:false});
 assert.equal(projectionBlock(300004n,2,300002n,300002n).historyReady,true);
 assert.equal(projectionBlock(300010n,2,300000n,300002n).historyReady,false);
 assert.equal(projectionBlock(300010n,2,300009n,300002n).safe,300008n);
 assert.equal(projectionBlock(300010n,2,0n,300010n).historyReady,false);
 assert.throws(()=>projectionBlock(300010n,2,300008n,300011n),/not yet available/);
});
