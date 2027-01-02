import {COLLECTION_PAGE_PATH,validateCollectionPageArgs,validateCollectionPageResult} from './collection-page-contract.mjs';
// Use only after exact same-origin build/guest route is reviewed. No bearer,
// cookie-derived actor, direct Data API fallback or private RPC access.
export function createCollectionPageClient({origin,mode,fetchImpl=globalThis.fetch,locationLike=globalThis.location}={}){
 if(!['test','live'].includes(mode)||typeof fetchImpl!=='function'||new URL(origin).origin!==origin||!origin.startsWith('https://')||locationLike?.origin!==origin)throw Error('COLLECTION_CLIENT_CLOSED');
 const fail=(status)=>{const code=status===400?'INVALID_ARGUMENTS':status===429?'RATE_DENIED':'COLLECTION_UNAVAILABLE';const e=Error(code);e.code=code;e.status=status;throw e;};
 return async args=>{
  const a=validateCollectionPageArgs(args,mode),target=origin+COLLECTION_PAGE_PATH;
  const r=await fetchImpl(target,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),headers:{'Content-Type':'application/json'},body:JSON.stringify(a)});
  if(!r.ok)fail(r.status);if(r.redirected||r.url&&r.url!==target||!r.headers.get('content-type')?.startsWith('application/json'))fail(503);
  const reader=r.body?.getReader();if(!reader)throw Error('COLLECTION_UNAVAILABLE');
  const blocks=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;if((n+=value.byteLength)>65536){await reader.cancel();throw Error('COLLECTION_UNAVAILABLE');}blocks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(n);let offset=0;for(const b of blocks){bytes.set(b,offset);offset+=b.byteLength;}
  const reply=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(!reply||Object.keys(reply).length!==1||!Object.hasOwn(reply,'value'))throw Error('COLLECTION_UNAVAILABLE');
  return validateCollectionPageResult(reply.value,a);
 };
}
