// Detached test-only candidate. Never attach to a real account or network.
export function observeNewRequests(page, matches, {timeoutMs=5000, read=(response)=>response.text().then(JSON.parse)}={}) {
  const pending = new Map(Object.entries(matches).map(([name,predicate]) => {
    if (typeof predicate !== 'function') throw Error('invalid matcher');
    let resolve, reject;
    const result = new Promise((res,rej)=>{resolve=res;reject=rej});
    result.catch(()=>{});
    return [name,{predicate,resolve,reject,result,request:null,selected:false,settled:false,successful:false}];
  }));
  let closed=false, ambiguity=null;
  const fail = (x,error) => { if(!x.settled){x.settled=true;x.reject(error)} };
  const succeed=(x,value)=>{if(!x.settled){x.settled=true;x.successful=true;x.resolve(value)}};
  const request = req => {
    for (const x of pending.values()) {
      try {
        if(!x.predicate(req))continue;
        if(x.request!==null){ambiguity=Error('duplicate matched request');fail(x,ambiguity);continue}
        x.request=req;
      }catch(e){ambiguity=e;fail(x,e)}
    }
  };
  const response = res => {
    const req=res.request();
    for (const [name,x] of pending) {
      if(x.settled || x.request!==req || x.selected) continue;
      x.selected=true;
      if(!res.ok()){fail(x,Error('matched HTTP response failed'));continue}
      Promise.resolve().then(()=>read(res,name)).then(v=>succeed(x,v),e=>fail(x,e));
    }
  };
  const failed = req => {
    for(const x of pending.values()) if(x.request===req) fail(x,Error('matched request failed'));
  };
  page.on('request',request);page.on('response',response);page.on('requestfailed',failed);
  const close=() => {
    if(closed)return;closed=true;clearTimeout(timer);
    page.off('request',request);page.off('response',response);page.off('requestfailed',failed);
    for(const x of pending.values()) fail(x,Error('observation closed'));
  };
  const timer=setTimeout(()=>{for(const x of pending.values())fail(x,Error('matched response timeout'))},timeoutMs);
  const assertClean=()=>{if(ambiguity)throw ambiguity;if([...pending.values()].some(x=>!x.successful||!x.selected))throw Error('incomplete observation')};
  return { results: Object.fromEntries([...pending].map(([name,x])=>[name,x.result])),assertClean,close };
}
