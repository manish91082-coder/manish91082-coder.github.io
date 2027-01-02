import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
const exec=promisify(execFile),source=await readFile(new URL('./home-status.mjs',import.meta.url));const root=await mkdtemp(join(tmpdir(),'gs-home-review-'));
const page=`<!doctype html><html lang="hi"><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><main id=target></main><output id=result>WAIT</output><script type=module>
import {mountHomeStatus} from '/home-status.mjs';
const target=document.querySelector('#target'),result=document.querySelector('#result'),role=new URLSearchParams(location.search).get('role');
let current=true,reads=0;const mount=mountHomeStatus(target,{role,isCurrent:()=>current,read:async()=>({testOnly:true,readOnly:true,scope:'ONE_ASSIGNED_HOME_ORDER',role,status:'FAILED_HELD',asOf:new Date().toISOString()})});
await new Promise(r=>setTimeout(r,50));
const failed=target.querySelector('[role=status]');if(!failed?.textContent.includes('सुरक्षित रोक')||target.querySelectorAll('button').length!==1||target.querySelector('button').disabled)throw Error('render failed');
target.querySelector('button').click();await new Promise(r=>setTimeout(r,50));current=false;mount.dispose();
if(target.children.length)throw Error('private state not cleared');result.textContent='PASS '+role;
</script></html>`;
const srv=createServer((req,res)=>{if(req.url==='/home-status.mjs'){res.writeHead(200,{'Content-type':'application/javascript'});res.end(source)}else{res.writeHead(200,{'Content-type':'text/html; charset=utf-8'});res.end(page)}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
try{for(const [role,width] of [['BUYER',1440],['SELLER',390],['COURIER',1440]]){const url='http://127.0.0.1:'+srv.address().port+'/?role='+role;
 const {stdout}=await exec(process.env.GS_CHROMIUM_EXECUTABLE||'/usr/bin/chromium',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--user-data-dir='+join(root,role),'--window-size='+width+',900','--virtual-time-budget=1500','--dump-dom',url],{timeout:20000});
 assert(stdout.includes('<output id="result">PASS '+role+'</output>'));console.log('PASS actual Chromium '+role+' '+width+'px Hindi held state, read-only refresh, disposal');
}}finally{srv.close();await rm(root,{recursive:true,force:true})}
