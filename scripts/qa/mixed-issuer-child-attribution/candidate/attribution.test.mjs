// Benign fabricated worker faults only. Actual local process, no SQLite/provider/session.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {makeDiagnosticParser,reportPhase} from './qa-diagnostic.mjs';
const base=readFileSync(new URL('../base/worker.mjs',import.meta.url),'utf8');
const candidate=readFileSync(new URL('./worker.mjs',import.meta.url),'utf8');
const anchor="import{createMixedIssuerFence}from'./fence.mjs';";
const mock=`function createMixedIssuerFence(opts){
 const error=(kind,code)=>{const e=kind==='type'?new TypeError('FICTIONAL_PRIVATE_SENTINEL'):new Error('FICTIONAL_PRIVATE_SENTINEL\\nGS_MIXED_QA_ERROR CLOSE ERROR ENOENT'); if(code)e.code=code;return e};
 const scenario=opts.fixtureCase;
 if(scenario==='startup')throw error('plain','ENOENT');
 if(scenario==='sqlite')throw Object.assign(error('plain','ERR_SQLITE_ERROR'),{errcode:5});
 if(scenario==='unknown')throw error('plain','FICTIONAL_UNKNOWN_CODE');
 return {async claim(){if(scenario==='claim'||scenario==='both')throw error('type');return {status:'STATUS_ONLY',dispatchAllowed:false,retryAllowed:false}},close(){process.stdout.write('FIXTURE_CLOSE');if(scenario==='close'||scenario==='both')throw error('plain','EACCES')}}
}`;
function run(source,fixtureCase){
 assert.equal(source.split(anchor).length,2);const src=source.replace(anchor,mock);
 assert.equal(src.replace(mock,anchor),source);
 const result=spawnSync(process.execPath,['--input-type=module','--eval',src],{input:JSON.stringify({opts:{fixtureCase},call:{fiction:'only'}}),encoding:'utf8',stdio:['pipe','pipe','pipe','pipe']});
 assert.equal(result.error,undefined);const parser=makeDiagnosticParser();for(const c of result.output[3]||'')parser.consume(c); // byte splits as ASCII markers
 return {status:result.status,stdout:result.stdout,summary:parser.summary(),stderrEvidence:result.stderr.includes('FICTIONAL_PRIVATE_SENTINEL')};
}
const cases=[
 ['success',0,'GS_MIXED_QA_ERROR UNKNOWN UNKNOWN UNKNOWN'],
 ['startup',1,'GS_MIXED_QA_ERROR STARTUP ERROR ENOENT'],
 ['sqlite',1,'GS_MIXED_QA_ERROR STARTUP ERROR SQLITE_BUSY'],
 ['unknown',1,'GS_MIXED_QA_ERROR STARTUP ERROR UNKNOWN'],
 ['claim',1,'GS_MIXED_QA_ERROR CLAIM TYPE_ERROR UNKNOWN'],
 ['close',1,'GS_MIXED_QA_ERROR CLOSE ERROR EACCES'],
 ['both',1,'GS_MIXED_QA_ERROR CLAIM TYPE_ERROR UNKNOWN | GS_MIXED_QA_ERROR CLOSE ERROR EACCES']
];
for(const [name,status,summary] of cases){const a=run(base,name),b=run(candidate,name);assert.equal(a.status,status);assert.equal(b.status,status);assert.equal(a.stdout,b.stdout);assert.equal(b.summary,summary);assert.equal(a.stderrEvidence,b.stderrEvidence);assert.doesNotMatch(b.summary,/FICTIONAL_PRIVATE_SENTINEL|FICTIONAL_UNKNOWN_CODE/);console.log('PASS paired exact worker process '+name+' preserves exit/stdout/cleanup, fixed attribution');}
// Startup parse errors precede fixture creation; exact original worker parse retained.
const invalid=spawnSync(process.execPath,['--input-type=module','--eval',candidate.replace(anchor,mock)],{input:'{',encoding:'utf8',stdio:['pipe','pipe','pipe','pipe']});assert.equal(invalid.status,1);const p=makeDiagnosticParser();p.consume(invalid.output[3]);assert.equal(p.summary(),'GS_MIXED_QA_ERROR STARTUP SYNTAX_ERROR UNKNOWN');console.log('PASS actual fictional malformed startup classification');
// Failing sink, maliciously-shaped fictional input and split/overlong marker fragments remain bounded/nonthrowing.
let got=[];const sink=x=>got.push(x);const failure=Error('FICTIONAL_PRIVATE_SENTINEL');Object.defineProperty(failure,'code',{get(){throw Error('unexpected lookup')}});reportPhase('CLAIM',failure,sink);assert.deepEqual(got,['GS_MIXED_QA_ERROR CLAIM ERROR UNKNOWN\n']);assert.doesNotThrow(()=>reportPhase('CLAIM',failure,()=>{throw Error('fictional sink')}));reportPhase('FICTIONAL_PHASE',failure,sink);assert.equal(got.length,1);
const parser=makeDiagnosticParser();parser.consume('F'.repeat(1000)+'\nGS_MIXED_QA_ERROR CLAIM ERROR FICTIONAL_UNKNOWN\n');parser.consume('GS_MIXED_QA_ERROR CLAIM TYPE_');parser.consume('ERROR UNKNOWN\n');parser.consume('GS_MIXED_QA_ERROR CLAIM TYPE_ERROR UNKNOWN\n');assert.equal(parser.summary(),'GS_MIXED_QA_ERROR CLAIM TYPE_ERROR UNKNOWN');console.log('PASS fixed allowlist, sink isolation, no getter invocation, bounded fragmented parser and raw exclusion');
console.log('PASS 9 bounded focused attribution controls, separate fixture only; no real provider, credentials or records');
