import{createMixedIssuerFence}from'./fence.mjs';
let t='';for await(const b of process.stdin)t+=b;const x=JSON.parse(t);
const f=createMixedIssuerFence({...x.opts,verifyCurrent:async()=>true,verifyTerminal:async()=>false});
try{const v=await f.claim(x.call);process.stdout.write(JSON.stringify(v))}finally{f.close()}
