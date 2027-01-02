const {chromium}=require('playwright'),{readFileSync}=require('node:fs'),{createServer}=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const modulePath=path.join(__dirname,'../city-commercial-buyer.js');
const server=createServer((q,r)=>{const assets={'/buyer.js':modulePath,'/city-commercial-public-disclosure.js':path.join(__dirname,'../city-commercial-public-disclosure.js')};if(Object.hasOwn(assets,q.url)){r.setHeader('Content-Type','text/javascript');r.end(readFileSync(assets[q.url]));}else if(q.url==='/'){r.setHeader('Content-Type','text/html');r.end('<main id="target"></main>');}else{r.writeHead(404);r.end();}});
const user='11111111-1111-4111-8111-111111111111',order='22222222-2222-4222-8222-222222222222';
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const width of [1440,390]){
 const p=await b.newPage({viewport:{width,height:850}});await p.goto('http://127.0.0.1:'+server.address().port);
 const mount=(initialStatus='PAYMENT_PENDING')=>p.evaluate(async({user,order,initialStatus})=>{const m=await import('/buyer.js'),state=window.qa={user,status:initialStatus,calls:[],lose:true};m.configureCityCommercialBuyer({enabled:true,mode:'test',getSession:async()=>{
  if(state.holdSession){
   state.holdSession=false;
   await new Promise(resolve=>{state.releaseSession=resolve;});
  }
  return {user:{id:state.user}};
 },callRpc:async(n,a)=>{state.calls.push({n,a});if(n==='list_my_city_commercial_orders')return state.user===user?[{order_id:order,order_number:'QA',order_status:state.status,payment_status:state.status==='PACKED'?'CAPTURED':'AUTHORIZED',amount_minor:3000,currency:'INR',quantity:1,product_name:'कपड़ा',seller_name:'कारीगर',pickup_site_name:'केंद्र',mode:'test'}]:[];if(n==='request_my_city_commercial_cancel'){if(state.holdCancellation)await new Promise(resolve=>{state.releaseCancellation=resolve;});if(state.packRace){state.status='PACKED';throw Error('order already packed');}if(state.lose){state.lose=false;throw Error('ambiguous transport');}if(!state.staleAfterAcknowledgement)state.status='CANCEL_REQUESTED';return 'CANCEL_REQUESTED';}if(n==='read_my_city_commercial_cancel'){if(state.failDetail)throw Error('offline');return{orderId:order,status:state.status,paymentDisposition:state.disposition??(state.status==='CANCELLED'?'FULL_REFUND_VERIFIED':'REVIEW_REQUIRED')};}throw Error('unexpected RPC');}});m.mountCityCommercialBuyer('/workspace/customer/orders',document.querySelector('#target'));},{user,order,initialStatus});
 await mount();
 await p.getByText('पैकिंग से पहले यह ऑर्डर रद्द करने का अनुरोध भेजें।',{exact:true}).waitFor();
 await p.getByRole('button',{name:'रद्द करने का अनुरोध भेजें'}).click();assert.equal(await p.evaluate(()=>qa.calls.filter(x=>x.n==='request_my_city_commercial_cancel').length),0);
 const action=p.getByRole('button',{name:'रद्द करने का अनुरोध भेजें'});
 const operationStatus=p.locator('[data-city-commercial-buyer] > [role=status]');
 await p.evaluate(()=>{qa.holdCancellation=true;});
 await p.getByRole('checkbox').check();
 await action.focus();
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>typeof qa.releaseCancellation==='function');
 const during=await operationStatus.textContent();
 const pendingDisabled=await action.getAttribute('aria-disabled');
 await p.keyboard.press('Enter');
 assert.equal(await p.evaluate(()=>qa.calls.filter(x=>x.n==='request_my_city_commercial_cancel').length),1);
 await p.evaluate(()=>{qa.holdCancellation=false;qa.releaseCancellation();});
 assert.equal(during,'रद्द करने का अनुरोध सर्वर से जाँच रहे हैं…');
 assert.equal(pendingDisabled,'true');
 const retry=p.getByRole('button',{name:'इसी रद्द अनुरोध की स्थिति जाँचें'});
 await retry.waitFor();
 const uncertain='रद्द करने की स्थिति अभी स्पष्ट नहीं है। पहले सर्वर की स्थिति जाँचें; दोबारा भुगतान न करें।';
 assert.equal(await operationStatus.textContent(),uncertain);
 assert.equal(await operationStatus.evaluate(node=>document.activeElement===node),true);
 await p.getByRole('checkbox').check();
 await p.evaluate(()=>{qa.holdCancellation=true;qa.releaseCancellation=null;});
 await retry.focus();
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>typeof qa.releaseCancellation==='function');
 const refresh=p.getByRole('button',{name:'स्थिति फिर जाँचें'});
 await refresh.focus();
 await p.evaluate(()=>{qa.holdCancellation=false;qa.releaseCancellation();});
 const pending='रद्द करने का अनुरोध दर्ज है। पुष्टि बाकी है। अभी धनवापसी की पुष्टि नहीं हुई है।';
 await p.getByText(pending,{exact:true}).waitFor();
 assert.equal(await refresh.evaluate(node=>document.activeElement===node),true);
 const calls=await p.evaluate(()=>qa.calls.filter(x=>x.n==='request_my_city_commercial_cancel'));assert.equal(calls.length,2);assert.deepEqual(calls[0].a,calls[1].a);assert.equal(calls[0].a.p_confirmed,true);assert.equal(await p.getByRole('button',{name:'सुरक्षित भुगतान खोलें'}).count(),0);
 await p.evaluate(()=>{qa.status='CANCELLED';qa.failDetail=true;});
 await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();
 const unavailable='धनवापसी की पुष्टि अभी उपलब्ध नहीं है। स्थिति फिर जाँचें।';
 await p.locator('[data-commercial-order]').getByText(unavailable).waitFor({timeout:3000});
 assert.equal(await p.getByText('पूरी धनवापसी सर्वर पर सत्यापित है।').count(),0);
 assert.equal(await p.getByRole('button',{name:'रद्द करने का अनुरोध भेजें'}).count(),0);
 assert.equal(await p.evaluate(()=>qa.calls.filter(x=>x.n==='request_my_city_commercial_cancel').length),2);
 await p.evaluate(()=>{qa.failDetail=false;});
 await p.evaluate(()=>qa.status='CANCELLED');await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByText('पूरी धनवापसी सर्वर पर सत्यापित है।').waitFor();
 await p.evaluate(()=>{qa.user='33333333-3333-4333-8333-333333333333';window.dispatchEvent(new Event('gramsetu:staging-session-changed'));});await p.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();assert.equal(await p.locator('[data-commercial-order]').count(),0);
 await p.evaluate(user=>{
  qa.user=user;
  qa.status='PAYMENT_PENDING';
  qa.packRace=true;
  qa.calls=[];
  window.dispatchEvent(new Event('gramsetu:staging-session-changed'));
 },user);
 await p.getByRole('checkbox').check();
 await p.getByRole('button',{name:'रद्द करने का अनुरोध भेजें'}).click();
 const packedNotice = 'ऑर्डर का पैक तैयार हो चुका है। रद्द करने का अनुरोध दर्ज नहीं हुआ।';
 const status = p.getByRole('status').filter({hasText:packedNotice});
 await status.waitFor({timeout:5000});
 assert.equal(await status.textContent(),packedNotice);
 assert.equal(await p.locator('[data-commercial-cancel]').count(),0);
 assert.equal(await p.evaluate(()=>qa.calls.filter(x=>x.n==='request_my_city_commercial_cancel').length),1);
 assert.equal(await p.evaluate(()=>qa.calls.filter(x=>x.n==='read_my_city_commercial_cancel').length),0);
 await p.reload();
 await mount();
 await p.evaluate(()=>{qa.lose=false;qa.staleAfterAcknowledgement=true;});
 await p.getByRole('checkbox').check();
 await p.getByRole('button',{name:'रद्द करने का अनुरोध भेजें'}).click();
 const reconciling='रद्द करने के अनुरोध की पुष्टि मिली। ऑर्डर की नई स्थिति मिलने तक भुगतान न करें और केंद्र न जाएँ।';
 await p.getByText(reconciling,{exact:true}).waitFor({timeout:3000});
 assert.equal(await p.locator('[data-commercial-cancel]').count(),0);
 assert.equal(await p.getByRole('button',{name:'सुरक्षित भुगतान खोलें'}).count(),0);
 await p.evaluate(()=>{qa.status='PACKED';});
 await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();
 await p.getByText(reconciling,{exact:true}).waitFor();
 assert.equal(await p.locator('[data-commercial-pickup-next]').count(),0);
 assert.equal(await p.evaluate(()=>qa.calls.filter(x=>x.n==='request_my_city_commercial_cancel').length),1);
 await p.evaluate(()=>{qa.status='CANCEL_REQUESTED';});
 await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();
 await p.getByText(pending,{exact:true}).waitFor();
 assert.equal(await p.getByText(reconciling,{exact:true}).count(),0);
 assert.equal(await p.evaluate(()=>qa.calls.filter(x=>x.n==='request_my_city_commercial_cancel').length),1);

 await p.reload();
 await mount('CANCEL_REQUESTED');
 await p.getByText(pending,{exact:true}).waitFor();
 for(const disposition of ['FULL_REFUND_VERIFIED','NO_PROVIDER_INTENT']){
  await p.evaluate(disposition=>{qa.disposition=disposition;},disposition);
  await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();
  await p.getByText(pending,{exact:true}).waitFor();
  assert.equal(await p.getByText(/पूरी धनवापसी सर्वर पर सत्यापित है|रद्द करने की पुष्टि हो गई/).count(),0);
 }
 assert.equal(await p.evaluate(()=>qa.calls.filter(x=>x.n==='request_my_city_commercial_cancel').length),0);


 await p.reload();
 await mount();
 const cancellation=p.locator('[data-commercial-cancel]');
 const consent=cancellation.getByRole('checkbox');
 const reason=cancellation.getByRole('combobox');
 const send=cancellation.getByRole('button',{name:'रद्द करने का अनुरोध भेजें'});
 await consent.check();
 await p.evaluate(()=>{qa.holdSession=true;});
 await send.press('Enter');
 await p.waitForFunction(()=>typeof qa.releaseSession==='function');
 await reason.selectOption('OTHER');
 await p.evaluate(()=>qa.releaseSession());
 await p.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(
  node=>node.textContent==='स्थिति फिर जाँचें'
 )?.hasAttribute('aria-disabled'));
 assert.equal(await p.evaluate(()=>qa.calls.filter(x=>x.n==='request_my_city_commercial_cancel').length),0,
  'a changed cancellation reason must not be written without fresh confirmation');
 assert.equal(await consent.isChecked(),false);
 await operationStatus.filter({hasText:'रद्द करने का कारण या पुष्टि बदल गई है। फिर पुष्टि करें।'}).waitFor();
 await consent.check();
 await send.press('Enter');
 await p.getByRole('button',{name:'इसी रद्द अनुरोध की स्थिति जाँचें'}).waitFor();
 const confirmed=await p.evaluate(()=>qa.calls.filter(x=>x.n==='request_my_city_commercial_cancel'));
 assert.equal(confirmed.length,1);
 assert.equal(confirmed[0].a.p_reason,'OTHER');
 assert.equal(confirmed[0].a.p_confirmed,true);
 console.log('PASS commercial cancellation explicit confirm, exact ambiguous retry, ledger-only refund, account denial, packing race and changed reason',width);await p.close();
 }}finally{await b.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exit(1)});
