// Current return component with intercepted synthetic counter and buyer RPCs.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const origin = 'https://return-session.invalid';
const id = n => `0000000${n}-1111-4111-8111-111111111111`;
const counter = id(1), other = id(2), buyer = id(3), order = id(4), returned = id(5);
const reviewMessage = 'गिनती, हालत या प्रमाण बदला है। सामान अलग रखें और फिर पुष्टि करें।';

async function run(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const writes = [], requests = [];
  const errors = [];
  const holdAck = Promise.withResolvers();
  const entered = Promise.withResolvers();
  const now = Date.now();
  let buyerProjection = null;
  let received = false, staleReceive = false, heldQueue = null, queueReads = 0;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    assert.equal(url.origin, origin);
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<main></main>' });
    assert.equal(url.pathname, '/city-commercial-aftercare.js');
    return route.fulfill({ contentType: 'text/javascript', path: path.resolve(__dirname, '../city-commercial-aftercare.js') });
  });
  await page.exposeFunction('returnRpc', async (method, args, actor) => {
    const info = { order_id: order, order_number: 'QA-RETURN-ORDER', product_name_snapshot: 'QA return pack', location_name: 'QA counter' };
    if (method === 'list_my_city_commercial_return_work') {
      assert.equal(args.p_limit, 20);
      queueReads++;
      if (heldQueue) {
        const gate = heldQueue;
        heldQueue = null;
        gate.started.resolve();
        await gate.release.promise;
      }
      let rows = [];
      if (args.p_operation === 'RECEIVE' && actor === counter && (!received || staleReceive)) {
        rows = [{ ...info, return_id: returned, status: 'APPROVED', reason_code: 'WRONG_ITEM', requested_quantity: 1 }];
      }
      if (args.p_operation === 'BUYER' && actor === buyer && received) {
        const date = shift => new Date(now + shift * 86400000).toISOString();
        rows = [{
          ...info, delivered_quantity: 1, remaining_quantity: 0, delivered_at: date(-1),
          general_until: date(1), wrong_damaged_until: date(3), can_request_general: false, can_request_wrong_damaged: false,
          returns: [{ return_id: returned, status: 'RECEIVED', reason_code: 'WRONG_ITEM', requested_quantity: 1,
            approved_quantity: 1, received_quantity: 1, refund_state: 'SEPARATE_FINANCE_REVIEW_REQUIRED' }]
        }];
      }
      if (buyerProjection && actor === buyer) rows = buyerProjection(rows[0]);
      return { operation: args.p_operation, mode: 'test', actor_id: actor, rows };
    }
    if (method === 'request_my_city_commercial_return') {
      requests.push(args);
      if (requests.length === 1) throw Error("Synthetic lost acknowledgement");
      return args.p_return_id;
    }
    assert.equal(method, 'receive_city_commercial_return');
    assert.equal(actor, counter);
    assert.equal(args.p_order_id, order);
    assert.equal(args.p_return_id, returned);
    assert.equal(args.p_quantity, 1);
    assert.equal(args.p_condition, 'WRONG_ITEM');
    assert.equal(args.p_confirmed, true);
    assert.equal(received, false);
    writes.push(args);
    received = true;
    entered.resolve();
    await holdAck.promise;
    return returned;
  });

  await page.goto(origin);
  const open = (actor, role, tab) => page.evaluate(async ({ actor, role, tab }) => {
    window.actor = actor;
    window.returnView?.dispose();
    const { mountCityCommercialAftercare } = await import('/city-commercial-aftercare.js');
    window.returnView = mountCityCommercialAftercare(document.querySelector('main'), role, tab, {
      enabled: true, mode: 'test', richAftercareUi: true, reviewedTestStaffEvidence: true,
      getSession: async () => {
        if (window.pauseSession) {
          window.pauseSession = false;
          await new Promise(resolve => { window.releaseSession = resolve; });
        }
        return { user: { id: window.actor } };
      },
      callRpc: (name, args) => window.returnRpc(name, args, window.actor)
    });
  }, { actor, role, tab });

  await open(counter, 'franchise', 'operations');
  const form = page.locator('form');
  const check = form.getByRole('checkbox');
  const condition = form.getByRole('combobox');
  const send = form.getByRole('button', { name: 'वापस मिला सामान अलग दर्ज करें' });
  const refresh = page.getByRole('button', { name: 'वापसी के रिकॉर्ड फिर देखें' });
  await form.waitFor();
  const beforeRefresh = queueReads;
  const gate = {started:Promise.withResolvers(),release:Promise.withResolvers()};
  heldQueue = gate;
  try {
    await refresh.press('Enter');
    await gate.started.promise;
    assert.equal(await refresh.evaluate(el => document.activeElement === el),true,'return work refresh keeps keyboard focus while loading');
    assert.equal(await refresh.getAttribute('aria-disabled'),'true');
    await page.keyboard.press('Space');
    assert.equal(queueReads,beforeRefresh+1);
  } finally {
    gate.release.resolve();
  }
  await form.waitFor();
  assert.equal(await refresh.evaluate(el => document.activeElement === el),true);
  assert.equal(await refresh.getAttribute('aria-disabled'),null);
  await form.getByRole('spinbutton').fill('1');
  await condition.selectOption('INTACT');
  await check.check();
  await condition.evaluate(el => { el.value = 'WRONG_ITEM'; });
  await send.click();
  await form.getByText(reviewMessage, { exact: true }).waitFor();
  assert.equal(writes.length, 0);
  assert.equal(await check.isChecked(), false);

  await check.check();
  await page.evaluate(() => { window.pauseSession = true; window.releaseSession = null; });
  await send.press('Enter');
  await page.waitForFunction(() => !!window.releaseSession, null, {timeout: 3000});
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pageshow'));
    window.releaseSession();
  });
  await page.waitForFunction(() => !document.querySelector('[data-aftercare-refresh]').hasAttribute('aria-disabled'));
  assert.equal(writes.length, 0);
  assert.equal(await form.count(), 0);
  await refresh.press('Enter');await form.waitFor();
  await form.getByRole('spinbutton').fill('1');await condition.selectOption('WRONG_ITEM');
  assert.equal(await check.isChecked(), false);
  await check.check();
  await send.press('Enter');
  await entered.promise;
  assert.equal(await refresh.evaluate(el => document.activeElement === el),true);
  assert.equal(await refresh.getAttribute('aria-disabled'),'true');
  await page.keyboard.press('Enter');
  assert.equal(writes.length,1);
  await page.evaluate(actor => {
    window.actor = actor;
    window.dispatchEvent(new Event('gramsetu:staging-session-changed'));
  }, other);
  await page.getByText(/खाता या सत्र बदल गया/).waitFor();
  assert.equal(await page.locator('article').count(), 0);
  holdAck.resolve();
  await page.waitForFunction(() => !document.querySelector('[data-aftercare-refresh]')?.hasAttribute('aria-disabled'));
  assert.equal(await page.getByText(/काम सर्वर पर दर्ज हुआ/).count(), 0);
  await refresh.click();
  await page.getByText('अभी आपके लिए कोई अधिकृत वापसी का काम नहीं।').waitFor();

  await open(counter, 'franchise', 'operations');
  await page.getByText('अभी आपके लिए कोई अधिकृत वापसी का काम नहीं।').waitFor();
  assert.equal(await page.locator('form').count(), 0);
  await open(buyer, 'customer', 'orders');
  await page.getByText('सामान अलग रखा गया; बिक्री के लिए नहीं').waitFor();
  await page.getByText('धनवापसी की अलग जाँच होगी').waitFor();
  assert.equal(await page.locator('form').count(), 0);
  assert.equal(writes.length, 1);

  const buyerQueue = async project => {
    buyerProjection = project;
    await open(buyer, 'customer', 'orders');
    await page.waitForFunction(() => !document.querySelector('[data-aftercare-refresh]').hasAttribute('aria-disabled'));
  };
  const returnedCase = (row, patch) => ({ ...row.returns[0], ...patch });
  const requested = { status: 'REQUESTED', approved_quantity: null, received_quantity: null };
  const verified = { status: 'CLOSED', refund_state: 'REFUNDED_VERIFIED' };
  const eligible = { delivered_quantity: 2, remaining_quantity: 1, can_request_general: true };
  for (const [label, project] of [
    ['invalid deadline', r => [{ ...r, general_until: '2099-02-30T00:00:00Z' }]],
    ['ambiguous deadline', r => [{ ...r, general_until: '2099-12-12T00:00:00' }]],
    ['array order', r => [{ ...r, order_id: [order] }]],
    ['array return', r => [{ ...r, returns: [returnedCase(r, { return_id: [returned] })] }]],
    ['missing receipt', r => [{ ...r, returns: [returnedCase(r, { received_quantity: null })] }]],
    ['premature receipt', r => [{ ...r, returns: [returnedCase(r, { status: 'APPROVED' })] }]],
    ['array refund', r => [{ ...r, returns: [returnedCase(r, { refund_state: ['REFUNDED_VERIFIED'] })] }]],
    ['array status', r => [{ ...r, returns: [returnedCase(r, { status: ['RECEIVED'] })] }]],
    ['array reason', r => [{ ...r, returns: [returnedCase(r, { reason_code: ['DAMAGED'] })] }]],
    ['partial verified', r => [{ ...r, delivered_quantity: 2, returns: [returnedCase(r, { ...verified, requested_quantity: 2 })] }]],
    ['overdrawn', r => [{ ...r, returns: [...r.returns, returnedCase(r, { return_id: id(6) })] }]],
    ['excess remaining', r => [{ ...r, remaining_quantity: 1, can_request_general: true }]],
    ['open case', r => [{ ...r, ...eligible, returns: [returnedCase(r, requested)] }]],
    ['cross-order case', r => [r, { ...r, order_id: id(7) }]],
    ['duplicate order', r => [r, { ...r, return_id: id(7), returns: [returnedCase(r, { return_id: id(6) })] }]]
  ]) {
    await buyerQueue(project);
    assert.equal(await page.locator('[data-aftercare-order],form').count(), 0, label);
    assert.equal(await page.getByText('सर्वर पर धनवापसी सत्यापित').count(), 0, label);
  }
  await buyerQueue(r => [{ ...r, ...eligible, returns: [returnedCase(r, verified),
    returnedCase(r, { ...requested, status: 'REJECTED', return_id: id(6) })] }]);
  assert.equal(await page.getByText('सर्वर पर धनवापसी सत्यापित').count(), 1);
  assert.equal(await page.getByRole('spinbutton').getAttribute('max'), '1');
  assert.equal(writes.length, 1);
  const request = form.getByRole('button', { name: 'वापसी का अनुरोध भेजें' });
  await form.getByRole('spinbutton').fill('1');
  await form.getByRole('combobox').selectOption('CHANGE_OF_MIND');
  for (const change of ['note', 'withdraw', 'pagehide', 'visibilitychange']) {
    await check.check();
    await page.evaluate(() => { window.pauseSession = true; window.releaseSession = null; });
    await request.press('Enter');
    await page.waitForFunction(() => !!window.releaseSession, null, {timeout: 3000});
    await page.evaluate(change => {
      if (change === 'note') document.querySelector('textarea').value = 'revised';
      if (change === 'withdraw') document.querySelector('[name=confirmed]').checked = false;
      if (change === 'pagehide') {
        window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pageshow'));
      }
      if (change === 'visibilitychange') {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event(change));delete document.hidden;document.dispatchEvent(new Event(change));
      }
      window.releaseSession();
    }, change);
    await page.waitForFunction(() => !document.querySelector('[data-aftercare-refresh]').hasAttribute('aria-disabled'));
    assert.equal(requests.length, 0, change);
    if (!await request.count()) {
      await refresh.press('Enter');await form.waitFor();
      await form.getByRole('spinbutton').fill('1');
      await form.getByRole('combobox').selectOption('CHANGE_OF_MIND');
    }
    assert.equal(await check.isChecked(), false);
  }
  const original = buyerProjection;
  const idle = () => page.waitForFunction(() => !document.querySelector('[data-aftercare-refresh]').hasAttribute('aria-disabled'));
  const prepare = async () => {
    await form.getByRole('spinbutton').fill('1');
    await form.getByRole('combobox').selectOption('CHANGE_OF_MIND');
    await check.check();
  };
  for (const patch of [{can_request_general:false}, {remaining_quantity:0,can_request_general:false},
    {general_until:new Date(now + 60000).toISOString()}, {location_name:'Moved'}, {delivered_quantity:3},
    'missing','case','failed']) {
    await prepare();
    buyerProjection = row => {
      const [entry] = original(row);
      if (patch === 'missing') return [];
      if (patch === 'failed') throw Error('Synthetic unavailable');
      if (patch === 'case') entry.returns[0].return_id = id(9);
      else Object.assign(entry,patch);
      return [entry];
    };
    await request.press('Enter');await idle();
    assert.equal(requests.length,0,JSON.stringify(patch));
    assert.equal(await request.count(),0);
    assert(await refresh.evaluate(el=>document.activeElement===el));
    buyerProjection = original;await refresh.press('Enter');await idle();
  }
  for (const event of ['pagehide','visibilitychange','offline']) {
    await prepare();
    const delayed = {started:Promise.withResolvers(),release:Promise.withResolvers()};
    heldQueue = delayed;
    await request.press('Enter');await delayed.started.promise;
    await page.evaluate(event=>{
      if(event==='visibilitychange'){
        Object.defineProperty(document,'hidden',{configurable:true,value:true});
        document.dispatchEvent(new Event(event));delete document.hidden;document.dispatchEvent(new Event(event));
      }else{
        window.dispatchEvent(new Event(event));window.dispatchEvent(new Event(event==='offline'?'online':'pageshow'));
      }
    },event);
    delayed.release.resolve();await idle();
    assert.equal(requests.length,0,event);
    assert(await refresh.evaluate(el=>document.activeElement===el));
    await refresh.press('Enter');await idle();
  }
  await buyerQueue(row=>[{...original(row)[0],general_until:new Date(now-60000).toISOString()}]);
  assert.equal(await request.count(),0);
  assert.equal(requests.length,0,'expired even though server flag true');
  await buyerQueue(row=>[{...original(row)[0],can_request_wrong_damaged:true,
    general_until:new Date(now-60000).toISOString()}]);
  assert.equal(await form.locator('option[value=CHANGE_OF_MIND]').count(),0);
  await form.getByRole('spinbutton').fill('1');
  await form.getByRole('combobox').selectOption('DAMAGED');
  await check.check();
  await page.evaluate(timestamp=>{window.originalNow=Date.now;Date.now=()=>timestamp;},now+4*86400000);
  try { await request.press('Enter');await idle(); }
  finally { await page.evaluate(()=>{Date.now=window.originalNow;}); }
  assert.equal(requests.length,0,'selected deadline elapsed after display');
  await buyerQueue(original);
  await form.locator('textarea').fill('revised');
  await prepare();
  const beforeStart=queueReads;
  await check.check();await request.press('Enter');
  await page.waitForFunction(() => !document.querySelector('[data-aftercare-refresh]').hasAttribute('aria-disabled'));
  assert.equal(requests.length, 1);
  assert.equal(queueReads,beforeStart+1,'one fresh owner read before dispatch');
  assert.equal(await form.getByRole('spinbutton').isDisabled(),true);
  await check.check();
  await form.getByRole('button',{name:/इसी वापसी अनुरोध/}).press('Enter');
  await idle();
  assert.equal(requests.length,2);
  assert.deepEqual(requests[1],requests[0]);
  assert.equal(queueReads,beforeStart+2,'explicit exact retry followed by readback');
  assert.equal(requests[0].p_note, 'revised');
  console.log('PASS delayed session rejects changed or withdrawn return consent and background submission', width);
  buyerProjection = null;
  console.log('PASS buyer return balance, unique cases, active block and verified refund recovery', width);

  // Independent synthetic case: a confirmed receipt remains in the operator queue.
  received = false;
  staleReceive = true;
  await open(counter, 'franchise', 'operations');
  await form.getByRole('spinbutton').fill('1');
  await condition.selectOption('WRONG_ITEM');
  await check.check();
  await send.click();
  const acknowledged = page.getByText('प्राप्ति सर्वर पर दर्ज हुई। कार्यसूची का मिलान बाकी है। फिर देखें।',{exact:true});
  await acknowledged.waitFor();
  await page.getByText('प्राप्ति फिर दर्ज न करें। सामान अलग रखें। धनवापसी की अलग जाँच होगी।',{exact:true}).waitFor();
  assert.equal(await form.count(), 0);
  const oldCard = await page.locator('[data-aftercare-return]').elementHandle();
  await refresh.click();
  await oldCard.waitForElementState('hidden');
  await acknowledged.waitFor();
  assert.equal(await form.count(), 0);
  assert.equal(writes.length, 2);
  staleReceive = false;
  await refresh.click();
  await page.getByText('अभी आपके लिए कोई अधिकृत वापसी का काम नहीं।').waitFor();
  staleReceive = true;
  await refresh.click();
  await acknowledged.waitFor();
  assert.equal(await form.count(), 0);
  assert.equal(writes.length, 2);
  console.log('PASS acknowledged return receipt cannot be repeated when its queue row remains or reappears', width);
  // First decisions must still match the assigned seller or counter queue.
  for (const op of ['REVIEW','RECEIVE']) {
    const review=op==='REVIEW';
    await page.evaluate(async ({op,who,order,returned})=>{
      window.returnView.dispose();
      const {mountCityCommercialAftercare}=await import('/city-commercial-aftercare.js');
      const entry={order_id:order,return_id:returned,order_number:'QA staff',product_name_snapshot:'QA pack',
        location_name:'QA centre',status:op==='REVIEW'?'REQUESTED':'APPROVED',requested_quantity:1,reason_code:'DAMAGED'};
      const q=window.staffQA={entry,rows:[entry],calls:[],who};
      window.returnView=mountCityCommercialAftercare(document.querySelector('main'),op==='REVIEW'?'seller':'franchise',
        op==='REVIEW'?'orders':'operations',{enabled:true,mode:'test',richAftercareUi:true,reviewedTestStaffEvidence:true,
        getSession:async()=>({user:{id:who}}),
        callRpc:async(name,args)=>{
          if(name==='list_my_city_commercial_return_work'){
            if(q.fail)throw Error('unavailable');
            if(q.pause){q.pause=false;await new Promise(resolve=>{q.release=resolve;});}
            return {mode:'test',operation:op,actor_id:q.who,rows:q.rows};
          }
          q.calls.push({name,args});
          if(q.calls.length===1)throw Error('lost response');
          return returned;
        }});
    },{op,who:review?other:counter,order,returned});
    const submit=form.getByRole('button');
    const confirmStaff=async()=>{
      if(!review){await form.getByRole('spinbutton').fill('1');await condition.selectOption('DAMAGED');}
      await check.check();await submit.press('Enter');
    };
    for(const patch of [{requested_quantity:2},{reason_code:'WRONG_ITEM'},{location_name:'Other'},
      {order_id:id(8)},{return_id:id(9)},{product_name_snapshot:'Other'},'missing','failed','foreign','pagehide','visibilitychange','offline']){
      await form.waitFor({timeout:4000});
      await page.evaluate(patch=>{
        const q=staffQA;q.fail=patch==='failed';q.pause=['pagehide','visibilitychange','offline'].includes(patch);q.release=null;
        if(patch==='foreign')q.who=q.entry.order_id;
        q.rows=patch==='missing'?[]:[{...q.entry,...(typeof patch==='object'?patch:{})}];
      },patch);
      await confirmStaff();
      if(['pagehide','visibilitychange','offline'].includes(patch)){
        await page.waitForFunction(()=>!!staffQA.release,null,{timeout:3000});
        await page.evaluate(event=>{
          if(event==='visibilitychange'){
            Object.defineProperty(document,'hidden',{configurable:true,value:true});
            document.dispatchEvent(new Event(event));delete document.hidden;document.dispatchEvent(new Event(event));
          }else{
            window.dispatchEvent(new Event(event));window.dispatchEvent(new Event(event==='offline'?'online':'pageshow'));
          }
          staffQA.release();
        },patch);
      }
      await idle();
      assert.equal(await page.evaluate(()=>staffQA.calls.length),0,JSON.stringify(patch));
      assert.equal(await form.count(),0);
      assert(await refresh.evaluate(el=>document.activeElement===el));
      await page.evaluate(who=>{staffQA.who=who;staffQA.fail=false;staffQA.rows=[staffQA.entry];},review?other:counter);
      await refresh.press('Enter');await idle();
    }
    await confirmStaff();await idle();
    assert.equal(await page.evaluate(()=>staffQA.calls.length),1);
    await page.evaluate(()=>{staffQA.rows=[];});
    await refresh.press('Enter');await idle();
    assert.equal(await form.count(),0);
    assert.equal(await page.getByText(/सूची में न दिखना सफलता/).count(),1);
    await page.evaluate(()=>{staffQA.rows=[{...staffQA.entry,requested_quantity:2}];});
    await refresh.press('Enter');await idle();
    assert.equal(await form.count(),0);
    assert.equal(await page.evaluate(()=>staffQA.calls.length),1);
    await page.evaluate(()=>{staffQA.rows=[staffQA.entry];});
    await refresh.press('Enter');await idle();
    await check.check();await submit.press('Enter');await idle();
    const attempts=await page.evaluate(()=>staffQA.calls);
    assert.equal(attempts.length,2);
    assert.deepEqual(attempts[0],attempts[1]);
    assert.equal(await form.count(),0);
    console.log('PASS staff scoped return queue, exact retry after refresh and stale acknowledgement',op,width);
  }
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
  assert.deepEqual(errors, []);
  await context.close();
  console.log('PASS counter return changed condition requires consent, late response hidden on actor switch, one receive and buyer sees quarantine with Finance review pending', width);
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1440, 390]) await run(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
