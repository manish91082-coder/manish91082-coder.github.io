// Exact complaint component with synthetic private photo transport.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const origin = 'https://gs-test-support-photo.invalid';
const id = n => `0000000${n}-1111-4111-8111-111111111111`;
const owner = id(1), outsider = id(2), ticket = id(3), receipt = id(4);

async function run(browser, width) {
  const context = await browser.newContext({ viewport: {width, height: 850}, serviceWorkers: 'block', acceptDownloads: true });
  const page = await context.newPage();
  const errors = [], photoCalls = [], downloads = [];
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  let hold = true;
  page.on('pageerror', error=>errors.push(error.message));
  page.on('download', download=>downloads.push(download.suggestedFilename()));
  await page.route('**/*', route=>{
    const url = new URL(route.request().url());
    assert.equal(url.origin, origin);
    if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:'<main></main>'});
    assert.ok(['/city-commercial-support.js','/local-hindi-speech.js'].includes(url.pathname));
    return route.fulfill({contentType:'text/javascript',path:path.resolve(__dirname,'..'+url.pathname)});
  });
  await page.exposeFunction('caseRpc', (name,args,actor)=>{
    if (name==='list_my_city_commercial_support') {
      assert.deepEqual(args,{p_limit:20});
      return actor===owner?[{
        ticket_id:ticket, ticket_status:'OPEN', category:'PRODUCT', revision:0,
        is_owner:true, mode:'test', created_at:'2026-12-26T00:00:00Z'
      }]:[];
    }
    assert.equal(name,'read_my_city_commercial_support_case');
    assert.equal(actor,owner);
    assert.deepEqual(args,{p_ticket_id:ticket});
    return {
      ticket_id:ticket, revision:0, history:[{
        action:'OPEN', status:'OPEN', revision:0, actor_role:'CUSTOMER',
        created_at:'2026-12-26T00:00:00Z', message:'QA original private complaint'
      }]
    };
  });
  await page.exposeFunction('photoRpc', async(ticketId,op,args,actor)=>{
    assert.equal(actor,owner);
    assert.equal(ticketId,ticket);
    photoCalls.push(op);
    if(op==='list'){
      assert.deepEqual(args,{});
      return [{receiptId:receipt,status:'PENDING_REVIEW'}];
    }
    assert.equal(op,'read');
    assert.deepEqual(args,{receiptId:receipt});
    if(hold){
      entered.resolve();
      await release.promise;
    }
    return [1,2,3];
  });

  await page.goto(origin);
  await page.evaluate(actor=>{
    window.actor=actor;
  },owner);
  await page.evaluate(async()=>{
    const {configureCityCommercialSupport,mountCityCommercialSupport}=await import('/city-commercial-support.js');
    configureCityCommercialSupport({
      enabled:true, mode:'test', richAftercareRole:'OWNER', richAftercareWrite:false,
      getSession:async()=>({user:{id:window.actor}}),
      callRpc:(name,args)=>window.caseRpc(name,args,window.actor),
      complaintPhoto:{enabled:true,request:async(ticketId,op,args)=>{
        const data=await window.photoRpc(ticketId,op,args,window.actor);
        return op==='read'?new Blob([Uint8Array.from(data)],{type:'image/png'}):data;
      }}
    });
    mountCityCommercialSupport('/workspace/customer/support',document.querySelector('main'));
  });
  const list=page.getByRole('button',{name:'निजी फोटो की स्थिति जाँचें'});
  const download=page.getByRole('button',{name:'निजी फोटो डाउनलोड'});
  const switchTo=actor=>page.evaluate(next=>{
    window.actor=next;
    window.dispatchEvent(new Event('gramsetu:staging-session-changed'));
  },actor);
  await page.getByText('QA original private complaint',{exact:true}).waitFor();
  await list.click();
  await download.click();
  await entered.promise;
  await switchTo(outsider);
  await page.getByText('सर्वर से वर्तमान शिकायतें जाँची गईं।',{exact:true}).waitFor();
  release.resolve();
  await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,0)));
  assert.equal(await page.locator('article').count(),0);
  assert.equal(await download.count(),0);
  assert.deepEqual(downloads,[]);

  hold=false;
  await switchTo(owner);
  await page.getByText('QA original private complaint',{exact:true}).waitFor();
  await list.click();
  const [file]=await Promise.all([page.waitForEvent('download'),download.click()]);
  assert.equal(file.suggestedFilename(),'complaint-photo.png');
  assert.deepEqual(downloads,['complaint-photo.png']);
  assert.deepEqual(photoCalls,['list','read','list','read']);
  assert.deepEqual(errors,[]);
  assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
  await context.close();
  console.log('PASS held private download suppressed on actor switch, fresh owner authorizes one download, no writes',width);
}

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
  try{for(const width of [1440,390])await run(browser,width);}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
