import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {createCommercialPublicMediaHandler as make} from './public-media.mjs';
const id='e121fc17-c161-453a-8f64-dccbe10d94a8',origin='https://pilot.invalid';
const bytes=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(30)]);const hash=createHash('sha256').update(bytes).digest('hex');
const data={assetId:id,sha256:hash,mimeType:'image/png',byteCount:bytes.length,width:800,height:600,logicalKey:'commercial-public/'+id+'/'+hash+'.png'};
function setup({second=data,first=data,raw=bytes,allowed=true}={}){let reads=0,auth=0;const runCommitted=async(sql,args)=>{assert.equal(sql,'SELECT gramsetu_public_media_runtime.authorize_asset($1::uuid,$2::text) AS value');assert.deepEqual(args,[id,'test']);return{rows:[{value:++auth===1?first:second}]}};const handler=make({enabled:true,origin,mode:'test',runCommitted,storage:{getBytes:async(key,n)=>{reads++;assert.equal(key,data.logicalKey);assert.equal(n,bytes.length);return raw}},limitRequest:async x=>{assert.deepEqual(x,{scope:'public_media_global',subject:'shared'});return{allowed}}});return{handler,counts:()=>[reads,auth]}}
const request=(url=origin+'/api/gramsetu/media/'+id,method='GET')=>new Request(url,{method});
test('exact reviewed image; no caching',async()=>{const{handler,counts}=setup();const r=await handler(request());assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes);assert.deepEqual(counts(),[1,2]);});
test('fails closed for revocation and hash mismatch',async()=>{for(const v of [{second:null},{raw:Buffer.alloc(bytes.length)},{first:{...data,logicalKey:'private/path'}}]){const{handler}=setup(v);assert.equal((await handler(request())).status,404)}});
test('origin, path, method, rate and disabled denied',async()=>{for(const r of [request('https://other.invalid/api/gramsetu/media/'+id),request(origin+'/api/gramsetu/media/'+id+'?raw=1'),request(undefined,'POST')]){const{handler,counts}=setup();assert.equal((await handler(r)).status,404);assert.deepEqual(counts(),[0,0]);}const{handler}=setup({allowed:false});assert.equal((await handler(request())).status,503);assert.equal((await make()(request())).status,503)});

test('rights withdrawn during an in-flight read withholds bytes and metadata', async () => {
    for (const method of ['GET', 'HEAD']) {
        let authorizationCount = 0;
        let stillApproved = true;
        let storageStarted;
        let releaseStorage;
        const started = new Promise(resolve => { storageStarted = resolve; });
        const pendingBytes = new Promise(resolve => { releaseStorage = resolve; });
        const handler = make({
            enabled: true,
            origin,
            mode: 'test',
            limitRequest: async () => ({ allowed: true }),
            runCommitted: async () => {
                authorizationCount += 1;
                return { rows: [{ value: stillApproved ? data : null }] };
            },
            storage: {
                getBytes: async () => {
                    storageStarted();
                    return pendingBytes;
                },
            },
        });
        const pendingResponse = handler(request(undefined, method));
        await started;
        assert.equal(authorizationCount, 1);
        stillApproved = false;
        releaseStorage(bytes);
        const response = await pendingResponse;
        assert.equal(authorizationCount, 2);
        assert.equal(response.status, 404);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('content-type'), null);
        assert.equal(response.headers.get('content-length'), null);
        assert.equal((await response.arrayBuffer()).byteLength, 0);
    }
});
