// Loopback-only browser fixture. Operator actions travel through the scoped
// HTTP route and the parent process executes the real disposable SQL RPCs.
const assert = require('node:assert/strict');
const {createHash, randomUUID} = require('node:crypto');
const {readFile} = require('node:fs/promises');
const https = require('node:https');
const readline = require('node:readline');
const {join} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const input = readline.createInterface({input: process.stdin})[Symbol.asyncIterator]();
const send = frame => process.stdout.write(JSON.stringify(frame) + '\n');
async function exchange(frame) {
  send(frame);
  const next = await input.next();
  assert.equal(next.done, false);
  const result = JSON.parse(next.value);
  if (!result.ok) throw Object.assign(new Error('Synthetic DB operation denied'), {code:result.code});
  return result.value;
}
function reply(res, status, type, payload) {
  res.writeHead(status, {'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(payload);
}
async function requestFrom(req, origin) {
  const prefix = Buffer.alloc(4097);
  let used = 0;
  for await (const chunk of req) {
    if (used + chunk.length > prefix.length) throw Error('body');
    chunk.copy(prefix, used);
    used += chunk.length;
  }
  const url = new URL(req.url, origin);
  if (url.origin !== origin) throw Error('origin');
  return new Request(url, {method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:prefix.subarray(0, used)});
}

async function main() {
  const first = await input.next();
  assert.equal(first.done, false);
  const fixture = JSON.parse(first.value);
  const from = name => pathToFileURL(join(__dirname,name)).href;
  const {createLocalityTestOperations, LOCALITY_PREFIX, LOCALITY_METHODS} = await import(from('locality-test-operations.mjs'));
  const names = Object.values(LOCALITY_METHODS);
  const assets = join(process.cwd(),'gramsetu/marketplace');
  const js = await readFile(join(assets,'rich-catalogue-action-review.mjs'));
  const css = await readFile(join(assets,'experience.css'));
  const tls = {cert:await readFile(process.argv[2]),key:await readFile(process.argv[3])};
  const byCookie = new Map();
  const assignments = new Map([
    [fixture.verifier,{actor:fixture.verifier,role:'verifier',request:fixture.request,supply:fixture.supply}],
    [fixture.ops,{actor:fixture.ops,role:'operations',request:fixture.request,supply:fixture.supply}],
  ]);
  const lookup = request => {
    const entry = (request.headers.get('cookie') ?? '').split(';').map(c=>c.trim()).find(c=>c.startsWith('fixture_session='));
    const actor = byCookie.get(entry?.slice('fixture_session='.length));
    return actor ? {userId:actor} : null;
  };
  let origin, route, sqlCalls=0, proposalCalls=0;
  const server = https.createServer(tls, async (req,res) => {
    try {
      const request = await requestFrom(req,origin), url = new URL(request.url);
      if (req.headers.host !== new URL(origin).host) return reply(res,403,'text/plain','Denied');
      if (url.pathname.startsWith(LOCALITY_PREFIX)) {
        const response = await route(request);
        res.writeHead(response.status,Object.fromEntries(response.headers.entries()));
        return res.end(Buffer.from(await response.arrayBuffer()));
      }
      if (request.method==='GET' && url.pathname==='/') return reply(res,200,'text/html; charset=utf-8',
        '<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/experience.css"><main></main></html>');
      if (request.method==='GET' && url.pathname==='/experience.css') return reply(res,200,'text/css',css);
      if (request.method==='GET' && url.pathname==='/rich-catalogue-action-review.mjs') return reply(res,200,'text/javascript',js);
      if (request.method==='POST' && url.pathname==='/fixture/session') {
        const actor=lookup(request);
        return reply(res,actor?200:401,'application/json',JSON.stringify(actor??{}));
      }
      return reply(res,404,'text/plain','Fixture path unavailable');
    } catch {
      if (!res.headersSent) return reply(res,400,'text/plain','Fixture request denied');
      res.end();
    }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin=`https://127.0.0.1:${server.address().port}`;
  route=createLocalityTestOperations({
    enabled:true,mode:'test',origin,
    verifyProtectedRequest:request=>Boolean(lookup(request)),
    currentSession:lookup,assignmentFor:actor=>assignments.get(actor),
    runScoped:async ({actor,method,args})=>{
      sqlCalls++;
      const value=await exchange({kind:'rpc',actor,method,args});
      if (method===LOCALITY_METHODS.propose && ++proposalCalls===1) {
        // Simulate a lost response after the database accepted the proposal.
        throw Error('Synthetic response interruption');
      }
      return value;
    },
  });
  const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
  try {
    const closed = createLocalityTestOperations();
    assert.equal((await closed(new Request(origin + LOCALITY_PREFIX + LOCALITY_METHODS.read))).status,503);
    const readRequest=()=>new Request(origin+LOCALITY_PREFIX+LOCALITY_METHODS.read,{
      method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-GramSetu-Expected-Actor':fixture.ops},
      body:JSON.stringify({p_request:fixture.request}),
    });
    const localOptions={enabled:true,origin,verifyProtectedRequest:()=>true,currentSession:()=>({userId:fixture.ops}),
      assignmentFor:actor=>assignments.get(actor),
      runScoped:()=>({request_id:fixture.request,unexpected_private_field:'synthetic'})};
    const malformed=createLocalityTestOperations({...localOptions,mode:'test'});
    const invalidResponse=await malformed(readRequest());
    assert.equal(invalidResponse.status,503);
    assert.deepEqual(await invalidResponse.json(),{code:'LOCALITY_STATUS_UNAVAILABLE'});
    assert.equal((await createLocalityTestOperations({...localOptions,mode:'live'})(readRequest())).status,503);
    const build={origin,mode:'test',sourceSha:fixture.sha,routeManifestSha256:'b'.repeat(64)};
    async function session(actor,width) {
      const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width,height:900},serviceWorkers:'block'});
      if(actor){
        const token=randomUUID();
        byCookie.set(token,actor);
        await context.addCookies([{name:'fixture_session',value:token,url:origin,secure:true,httpOnly:true,sameSite:'Strict'}]);
      }
      return context;
    }
    const verifier=await session(fixture.verifier,390), ops=await session(fixture.ops,1440);
    const outsider=await session(fixture.buyer,390), signedOut=await session(null,390);
    const post=(context,method,actor,args,site=origin)=>context.request.post(origin+LOCALITY_PREFIX+method,{
      headers:{Origin:site,'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},data:args,
    });
    assert.equal((await post(signedOut,LOCALITY_METHODS.read,fixture.ops,{p_request:fixture.request})).status(),403);
    assert.equal((await post(outsider,LOCALITY_METHODS.read,fixture.ops,{p_request:fixture.request})).status(),403);
    assert.equal((await post(outsider,LOCALITY_METHODS.read,fixture.buyer,{p_request:fixture.request})).status(),403);
    assert.equal((await post(verifier,LOCALITY_METHODS.approve,fixture.verifier,{p_request:fixture.request,p_confirmed:true})).status(),403);
    assert.equal((await post(ops,LOCALITY_METHODS.read,fixture.ops,{p_request:randomUUID()})).status(),403);
    assert.equal((await post(ops,LOCALITY_METHODS.read,fixture.ops,{p_request:fixture.request},'https://foreign.invalid')).status(),403);
    const proposalArgs={p_request:fixture.request,p_link:randomUUID(),p_jurisdiction:'RURAL',p_authority:'Synthetic',p_evidence_sha256:'c'.repeat(64),p_valid_until:new Date(Date.now()+3600000).toISOString(),p_confirmed:true};
    assert.equal((await post(verifier,LOCALITY_METHODS.propose,fixture.verifier,proposalArgs)).status(),403);
    assert.equal((await post(ops,'list_my_city_commercial_orders',fixture.ops,{})).status(),403);
    assert.equal(sqlCalls,0);
    await exchange({kind:'inspect',stage:'empty'});

    async function mount(context,actor,role) {
      const page=await context.newPage();
      page.setDefaultTimeout(8000);
      await page.route('**/*',request=>new URL(request.request().url()).origin===origin?request.continue():request.abort());
      await page.goto(origin+'/');
      const manifestJson=JSON.stringify({...build,actor,role,supply:fixture.supply,request:fixture.request});
      const approval={version:'GS_RICH_CATALOGUE_LOCALITY_UI_V1',manifestJson,
        manifestSha256:createHash('sha256').update(manifestJson).digest('hex')};
      await page.evaluate(async ({actor,role,build,approval,names,prefix})=>{
        const {mountCatalogueLocalityReview}=await import('/rich-catalogue-action-review.mjs');
        const getSession=async()=>{
          const response=await fetch('/fixture/session',{method:'POST'});
          return response.ok?{user:{id:(await response.json()).userId}}:null;
        };
        const callRpc=async (method,args)=>{
          const response=await fetch(prefix+method,{method:'POST',cache:'no-store',credentials:'same-origin',
            headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(args)});
          if(!response.ok)throw Error('operator request not confirmed');
          return (await response.json()).value;
        };
        await mountCatalogueLocalityReview(document.querySelector('main'),{build,approval,actor,role,
          path:role==='verifier'?'/workspace/verifier/catalogue':'/workspace/ops/catalogue',getSession,isCurrent:()=>true,
          enabledRoute:method=>names.includes(method),callRpc});
      },{actor,role,build,approval,names,prefix:LOCALITY_PREFIX});
      return page;
    }
    const v=await mount(verifier,fixture.verifier,'verifier');
    await v.getByLabel('स्थल का क्षेत्र').selectOption('RURAL');
    await v.getByLabel('अधिकृत साक्ष्य का संदर्भ').fill('कृत्रिम स्थानीय प्राधिकरण');
    await v.getByLabel('साक्ष्य का SHA-256').fill('c'.repeat(64));
    const expiry=await v.evaluate(()=>new Date(Date.now()+3600000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16));
    await v.getByLabel('समीक्षा की अंतिम तारीख और समय (इस डिवाइस का समय)').fill(expiry);
    await v.getByRole('checkbox').check();
    await v.getByRole('button',{name:'प्रस्ताव दर्ज करें'}).click();
    await v.getByText(/नतीजा अभी स्पष्ट नहीं है। पहले स्थिति जाँचें।/).waitFor();
    await exchange({kind:'inspect',stage:'proposed'});
    await v.getByRole('button',{name:'स्थिति जाँचें'}).click();
    await v.getByText('मंज़ूरी बाकी',{exact:true}).waitFor();
    assert.equal(proposalCalls,1);

    const o=await mount(ops,fixture.ops,'operations');
    await o.getByRole('button',{name:'स्थिति जाँचें'}).click();
    await o.getByText('कृत्रिम स्थानीय प्राधिकरण',{exact:true}).waitFor();
    await o.getByRole('checkbox').check();
    await o.getByRole('button',{name:'समीक्षा मंज़ूर करें'}).click();
    await o.getByText('मंज़ूर',{exact:true}).waitFor();
    await exchange({kind:'inspect',stage:'approved'});
    await o.getByRole('checkbox').check();
    await o.getByRole('button',{name:'समीक्षा रद्द करें'}).click();
    await o.getByText('रद्द',{exact:true}).waitFor();
    await exchange({kind:'inspect',stage:'revoked'});
    await Promise.all([verifier,ops,outsider,signedOut].map(context=>context.close()));
    send({kind:'complete'});
  } finally {
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
}
main().catch(err=>{ console.error(err);process.exitCode=1; }).finally(()=>process.stdin.pause());
