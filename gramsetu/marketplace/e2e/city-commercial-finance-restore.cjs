const {chromium}=require('playwright'),{readFileSync}=require('node:fs'),{createServer}=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const file=path.join(__dirname,'../city-commercial-finance.js');
const server=createServer((q,r)=>{r.setHeader('Content-Type',q.url==='/finance.js'?'text/javascript':'text/html');r.end(q.url==='/finance.js'?readFileSync(file):'<main id="target"></main>')});
const U='11111111-1111-4111-8111-111111111111',OPS='22222222-2222-4222-8222-222222222222',OTHER='33333333-3333-4333-8333-333333333333',ID='44444444-4444-4444-8444-444444444444',B='55555555-5555-4555-8555-555555555555';
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const width of [1440,390]){
 const page=await b.newPage({viewport:{width,height:850}});await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async({U,OPS,OTHER,ID,B})=>{
 const m=await import('/finance.js'),target=document.querySelector('#target'),state=window.qa={actor:U,phase:'ready',calls:[],m,target};
 const date='2026-12-23T10:10:00Z',later='2026-12-23T11:10:00Z';
 const base={packetId:ID,role:'FINANCE',state:'READY_FOR_FINANCE',batchId:null,statementReference:'setl_QA',orderCount:1,netMinor:900,bankCreditMinor:900,currency:'INR',periodClosedAt:date,bankCreditAt:date,evidenceReviewedAt:date,validUntil:later,payoutStatus:'NOT_PAID_BY_THIS_SYSTEM',batch:null};
 const batch={batchId:B,providerSettlementRef:'setl_QA',currency:'INR',payoutStatus:'NOT_PAID_BY_THIS_SYSTEM',providerNetMinor:900,bankCreditMinor:900,grossAfterRefundsMinor:1000,providerFeeMinor:80,providerFeeTaxMinor:20,status:'AWAITING_OPS_CONFIRMATION',lines:[{orderId:ID,capturedMinor:1200,refundedMinor:200,sellerPayableMinor:600,commissionPayableMinor:100,merchantServicePayableMinor:40,taxLiabilityMinor:60,counterPayableMinor:100,providerFeeMinor:80,providerFeeTaxMinor:20}]};
 const config={enabled:true,mode:'test',getSession:async()=>({user:{id:state.actor}}),callRpc:async(n,a)=>{state.calls.push({n,a});if(n==='list_my_city_commercial_settlement_packets'){if(state.holdRead)await state.holdRead;let rows=[];if(state.actor===U)rows=[state.phase==='ready'?base:{...base,state:state.phase==='closed'?'REVIEWED_STATEMENT_MATCH':'AWAITING_INDEPENDENT_REVIEW',batchId:B,batch:{...batch,status:state.phase==='closed'?'REVIEWED_STATEMENT_MATCH':'AWAITING_OPS_CONFIRMATION'}}];if(state.actor===OPS&&state.phase!=='ready')rows=[{...base,role:'OPERATIONS_ADMIN',state:state.phase==='closed'?'REVIEWED_STATEMENT_MATCH':'READY_FOR_OPS',batchId:B,batch:{...batch,status:state.phase==='closed'?'REVIEWED_STATEMENT_MATCH':'AWAITING_OPS_CONFIRMATION'}}];return{mode:'test',actorId:state.actor,rows};}if(n==='prepare_my_city_commercial_settlement_packet'&&state.actor===U){state.phase='awaiting';return B;}if(n==='confirm_my_city_commercial_settlement_packet'&&state.actor===OPS){state.phase='closed';return B;}throw Error('denied');}};
 state.config=config;state.panel=m.mountCityCommercialFinance(target,'finance','settlements',config);
 },{U,OPS,OTHER,ID,B});
 await page.getByRole('button',{name:'लेखा समीक्षा दर्ज करें'}).waitFor();assert.equal(await page.locator('input:not([type=checkbox])').count(),0);await page.getByRole('button',{name:'लेखा समीक्षा दर्ज करें'}).click();
 assert.equal(await page.evaluate(()=>qa.calls.filter(x=>x.n.startsWith('prepare_')).length),0);await page.getByRole('checkbox').check();await page.getByRole('button',{name:'लेखा समीक्षा दर्ज करें'}).click();await page.getByText(/स्वतंत्र संचालन समीक्षा बाकी/).waitFor();
 assert.equal(await page.getByRole('button',{name:'स्वतंत्र लेखा पुष्टि करें'}).count(),0);
 const refresh=page.getByRole('button',{name:'लेखा काम फिर देखें'});
 const reads=await page.evaluate(()=>qa.calls.filter(call=>call.n.startsWith('list_')).length);
 await page.evaluate(()=>{qa.holdRead=new Promise(resolve=>{qa.releaseRead=resolve;});});
 try{
  await refresh.press('Enter');
  await page.getByText('सर्वर से लेखा कार्य खुल रहा है…',{exact:true}).waitFor();
  assert.equal(await refresh.getAttribute('aria-disabled'),'true');
  assert(await refresh.evaluate(button=>button===document.activeElement));
  await page.keyboard.press('Enter');
 }finally{
  await page.evaluate(()=>{qa.releaseRead();qa.holdRead=null;});
 }
 await page.getByText(/स्वतंत्र संचालन समीक्षा बाकी/).waitFor();
 assert(await refresh.evaluate(button=>button===document.activeElement));
 assert.equal(await page.evaluate(()=>qa.calls.filter(call=>call.n.startsWith('list_')).length),reads+1);
 assert.equal(await page.getByRole('button',{name:'स्वतंत्र लेखा पुष्टि करें'}).count(),0);
 await page.evaluate(({OPS})=>{qa.panel.dispose();qa.actor=OPS;qa.panel=qa.m.mountCityCommercialFinance(qa.target,'operations','settlements',qa.config);},{OPS});
 await page.getByRole('button',{name:'स्वतंत्र लेखा पुष्टि करें'}).waitFor();await page.getByRole('checkbox').check();await page.getByRole('button',{name:'स्वतंत्र लेखा पुष्टि करें'}).click();
 await page.getByText('दोनों समीक्षा पूरी — लेखा मिलान दर्ज').waitFor();await page.getByText('बैंक/विक्रेता को भुगतान: इस प्रणाली ने जारी नहीं किया।').waitFor();
 await page.evaluate(({OTHER})=>{qa.panel.dispose();qa.actor=OTHER;qa.panel=qa.m.mountCityCommercialFinance(qa.target,'finance','settlements',qa.config);},{OTHER});
 await page.getByText(/सर्वर के वर्तमान वित्त रिकॉर्ड/).waitFor();assert.equal(await page.locator('[data-settlement-packet]').count(),0);
 assert.equal(await page.evaluate(()=>qa.calls.filter(x=>x.n.startsWith('prepare_')||x.n.startsWith('confirm_')).length),2);await page.close();console.log('PASS Finance independent review/no typed evidence/no payout and role isolation',width);
 }}finally{await b.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exit(1)});
