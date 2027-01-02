import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPosIssuerFence} from './pos-fence.mjs';
const v=JSON.parse(readFileSync(0,'utf8'));
const fence=createPosIssuerFence({enabled:true,localTest:true,...v.config,verifyCurrent:async()=>{throw Error('must never perform another native verification for recorded attempt')}});
try{assert.equal(fence.attempted(v.session),true);assert.deepEqual(await fence.claim(v.session,v.args),{dispatchAllowed:false,retryAllowed:false,status:'STATUS_ONLY'});console.log('PASS independent process reopen status-only')}finally{fence.close()}
