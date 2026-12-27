// Actual disposable PostgreSQL, with two deliberately replayed list responses.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=JSON.parse(process.env.GS_E08_STALE_FIXTURE);
const command='जाँचा स्वतंत्र गिनती रिकॉर्ड स्वीकार करें';
const recorded='यह कार्रवाई सर्वर पर दर्ज है। दोबारा रिकॉर्ड करने की ज़रूरत नहीं है।';

async function open(browser, actor, route=['franchise','cash-count']) {
  const page=await browser.newPage({viewport:{width:fixture.width,height:900},serviceWorkers:'block'});
  page.setDefaultTimeout(8000);
  await page.route('**/*',route=>new URL(route.request().url()).origin===fixture.origin?route.continue():route.abort());
  await page.goto(fixture.origin);
  await page.evaluate(async ({actor, route})=>{
    const {mountCityCommercialCenterCash}=await import('/city-commercial-center-cash-reviewed.js');
    mountCityCommercialCenterCash(document.querySelector('main'),...route,{
      enabled:true,mode:'test',centerCashTestEnabled:true,centerCashBinding:'b'.repeat(64),
      getSession:async()=>({user:{id:actor}}),
      callRpc:async(name,args)=>{
        const response=await fetch('/rpc/'+name,{method:'POST',headers:{
          'Content-Type':'application/json','X-Test-Actor':actor,
        },body:JSON.stringify(args)});
        if(!response.ok)throw Error('Fixture request did not succeed');
        return response.json();
      },
    });
  },{actor, route});
  return page;
}

(async()=>{
  assert.match(fixture.origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
  try {
    const outsider=await open(browser,fixture.other,fixture.matched?['customer','orders']:undefined);
    await outsider.getByText('कोई अधिकृत टेस्ट नकद रिकॉर्ड नहीं।',{exact:true}).waitFor();
    assert.equal(await outsider.locator('article').count(),0);
    await outsider.close();
    if(fixture.matched){
      const {buyer,finance,receipt}=fixture.matched;
      const financeView=await open(browser,finance,['finance','cash-review']);
      await financeView.getByText('टेस्ट नकद का मिलान दर्ज है। विक्रेता भुगतान की पुष्टि अलग रिकॉर्ड में होगी।',{exact:true}).waitFor();
      assert.equal(await financeView.locator('form').count(),0);
      assert.equal(await financeView.getByRole('button',{name:'टेस्ट नकद पावती देखें',exact:true}).count(),0);
      await financeView.close();
      const repeats=receipt?2:1;
      for(let i=0;i<repeats;i++){
        const buyerView=await open(browser,buyer,['customer','orders']);
        await buyerView.getByRole('button',{name:'टेस्ट नकद पावती देखें',exact:true}).click();
        if(receipt){
          const receiptText=buyerView.getByText(new RegExp(receipt));
          await receiptText.waitFor();
          assert.match(await receiptText.innerText(),/₹\s*30\.00/);
          await buyerView.getByText(/इस पावती से विक्रेता भुगतान जारी नहीं हुआ/).waitFor();
        }else await buyerView.getByText('पावती की स्वतंत्र समीक्षा बाकी है।',{exact:true}).waitFor();
        assert.equal(await buyerView.locator('form').count(),0);
        await buyerView.close();
      }
      return;
    }
    const receiver=await open(browser,fixture.receiver);
    const submit=receiver.getByRole('button',{name:command,exact:true});
    const refresh=receiver.getByRole('button',{name:'टेस्ट नकद रिकॉर्ड फिर देखें',exact:true});
    const check=receiver.getByRole('checkbox');
    const ack=receiver.getByText(recorded,{exact:true});
    await submit.waitFor();
    await check.check();
    await submit.click();
    await ack.waitFor();
    assert.equal(await submit.count(),0);
    assert.equal(await check.count(),0);
    await receiver.getByText(/ताज़ा पुष्टि मिलने तक माल जारी न करें/).waitFor();
    await refresh.click();
    await receiver.getByText('स्वतंत्र मिलान बाकी',{exact:true}).waitFor();
    await refresh.click();
    await ack.waitFor();
    assert.equal(await submit.count(),0);
    assert.equal(await check.count(),0);
    await receiver.close();
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
