import{createMixedIssuerFence}from'./fence.mjs';
import{reportPhase}from'./qa-diagnostic.mjs';
let t='',x,f;
try{
 for await(const b of process.stdin)t+=b;x=JSON.parse(t);
 f=createMixedIssuerFence({...x.opts,verifyCurrent:async()=>true,verifyTerminal:async()=>false});
}catch(error){reportPhase('STARTUP',error);throw error;}
try{
 try{const v=await f.claim(x.call);process.stdout.write(JSON.stringify(v))}catch(error){reportPhase('CLAIM',error);throw error;}
}finally{
 try{f.close()}catch(error){reportPhase('CLOSE',error);throw error;}
}
