const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=process.env.GRAMSETU_COMMERCIAL_BASE||path.join(__dirname,'..'),wave=process.env.GRAMSETU_COMMERCIAL_OVERLAY||base;
const origin='https://gs-layout.invalid',url=origin+'/gramsetu/marketplace/';
const actor='11111111-1111-4111-8111-111111111111';
const cfg={enabled:true,mode:'test',sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://example.neonauth.neon.tech/qa/auth',dataApiUrl:'https://example.apirest.neon.tech/qa/rest/v1',enrollment:'email_verified',passwordResetEnabled:true,supportEnabled:true,privateEvidenceIntakeEnabled:true,membershipDocumentsEnabled:true};
const products=['रतलामी सेव','हाथकरघा दरी','तिल की रेवड़ी','मिट्टी का दीया','गुड़','कोदो चावल'].map((name,i)=>({id:`44444444-4444-4444-8444-44444444444${i}`,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',product_name:name,public_name:'परीक्षण विक्रेता',unit_price_minor:5000+i*2000,tax_per_unit_minor:0,pickup_fee_minor:1000,max_quantity:10,net_quantity:250,quantity_unit:'ग्राम',district:'उज्जैन',village:'परीक्षण ग्राम',location_name:'परीक्षण केंद्र'}));
const mime=f=>/\.m?js$/.test(f)?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
try{
for(const width of [320,390,1440]){
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
 let actorOn=true;
 await page.addInitScript(()=>{
 const records=[];window.testSpeech=records;
 const remote={lang:'hi-IN',localService:false,voiceURI:'remote'};
 const en={lang:'en-US',localService:true,voiceURI:'english'};
 const hi={lang:'hi-IN',localService:true,voiceURI:'local-hindi'};
 window.testVoices=[remote,en];
 Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>window.testVoices,speak:u=>{window.testUtterance=u;records.push(['speak',u.voice.voiceURI,u.text]);},cancel:()=>records.push(['cancel'])}});
 Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class{constructor(text){this.text=text;}}});
 window.testHi=hi;
 });

 const calls=[],errors=[]; page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{
 const req=r.request(),u=new URL(req.url());
 const json=(data,status=200)=>r.fulfill({json:data,status,headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'}});
 if(u.hostname==='example.apirest.neon.tech'){
   if(req.method()==='OPTIONS')return json({});
   const name=u.pathname.split('/').pop();calls.push(name);
   if(name==='list_city_commercial_pickup_offers')return json(products);
   return json([]);
 }
 if(u.origin!==origin)return r.abort();
 if(u.pathname==='/api/gramsetu/auth/session')return actorOn?json({userId:actor,accessToken:'fixture-only',expiresAtMs:Date.now()+60000}):json(null,401);
 const f=u.pathname.split('/').pop()||'city-commercial-index.html';
 if(f==='city-commercial-build.js')return r.fulfill({contentType:'text/javascript',body:'export const CITY_COMMERCIAL_BUILD='+JSON.stringify(cfg)});
 if(!/^[a-z0-9.-]+$/i.test(f))return r.abort();
 const file=[path.join(wave,f),path.join(base,f)].find(fs.existsSync);
 return file?r.fulfill({contentType:mime(f),body:fs.readFileSync(file)}):r.fulfill({status:404});
 });
 await page.goto(url);
 await page.locator('input[name=pin]').fill('456001');
 await page.getByRole('button',{name:'सामान खोजें'}).click();
 await page.locator('[data-offer]').last().waitFor();
 assert.equal(await page.locator('[data-offer]').count(),6);
 const toggle=page.getByRole('button',{name:'आसान हिंदी',exact:true});
 const links=()=>page.locator('a[href]').evaluateAll(xs=>xs.map(a=>[a.href,a.textContent]));
 const productText=await page.locator('[data-offer]').allTextContents(),normalLinks=await links(),normalURL=page.url();
 assert.equal(await toggle.getAttribute('aria-pressed'),'false');
 assert.equal(await page.locator('.gs-easy-guide').isVisible(),false);
 await toggle.focus();await page.keyboard.press('Space');
 assert.equal(await toggle.getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('.gs-easy-guide').isVisible(),true);
 assert.equal(await page.getByRole('region',{name:'आसान हिंदी में मदद'}).count(),1);
 assert.equal(page.url(),normalURL);
 assert.deepEqual(await links(),normalLinks);
 assert.deepEqual(await page.locator('[data-offer]').allTextContents(),productText);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 assert.deepEqual(await page.evaluate(()=>window.testSpeech),[]);
 const speak=page.getByRole('button',{name:'मदद सुनें (ऑफ़लाइन हिंदी)'});
 await speak.focus();
 await page.keyboard.press('Enter');
 assert.equal(await speak.evaluate(el=>document.activeElement===el),true);
 await page.getByText(/ऑनलाइन आवाज़ नहीं चलाई जाएगी/).waitFor();
 assert.ok(!(await page.evaluate(()=>window.testSpeech)).some(x=>x[0]==='speak'));
 await page.evaluate(()=>window.testVoices.push(window.testHi));
 // Rendering arbitrary private text must never include it in the utterance.
 await page.evaluate(()=>{const p=document.createElement('p');p.textContent='PRIVATE-ORDER-987654';document.querySelector('#app-main').append(p);});
 await speak.focus();await page.keyboard.press('Enter');
 const rec=await page.evaluate(()=>window.testSpeech.filter(x=>x[0]==='speak'));
 assert.equal(rec.length,1);assert.equal(rec[0][1],'local-hindi');
 assert.ok(rec[0][2].includes('यह नियंत्रित परीक्षण है'));
 assert.ok(!rec[0][2].includes('PRIVATE-ORDER')&&!rec[0][2].includes('रतलामी सेव'));
 const stop=page.getByRole('button',{name:'आवाज़ रोकें'});
 assert.equal(await stop.evaluate(el=>document.activeElement===el),true);
 await page.keyboard.press('Space');
 assert.equal(await stop.isEnabled(),false);
 assert.equal(await speak.evaluate(el=>document.activeElement===el),true);
 await page.getByRole('status').filter({hasText:'आवाज़ रोक दी गई।'}).waitFor();

 await page.keyboard.press('Enter');
 await page.evaluate(()=>window.testUtterance.onerror({type:'error'}));
 await page.getByRole('status').filter({hasText:'स्थानीय हिंदी आवाज़ अभी उपलब्ध नहीं है। ऊपर की मदद पढ़ें।'}).waitFor();
 assert.equal(await speak.evaluate(el=>document.activeElement===el),true);

 await page.keyboard.press('Enter');
 await page.locator('.gs-easy-guide summary').focus();
 await page.evaluate(()=>window.testUtterance.onend({type:'end'}));
 await page.getByRole('status').filter({hasText:'आवाज़ पूरी हुई।'}).waitFor();
 assert.equal(await page.locator('.gs-easy-guide summary').evaluate(el=>document.activeElement===el),true);

 await speak.click();
 await page.goto(url+'#/account');await page.getByRole('heading',{name:'मेरा खाता',exact:true}).waitFor();
 assert.equal(await toggle.getAttribute('aria-pressed'),'true');
 assert.ok((await page.evaluate(()=>window.testSpeech)).at(-1)[0]==='cancel');
 await toggle.click();
 assert.equal(await toggle.getAttribute('aria-pressed'),'false');
 assert.equal(await page.locator('.gs-easy-guide').isVisible(),false);
 assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
 console.log('PASS',width,'toggle/read/keyboard focus/stop/playback fallback/privacy/reflow/aria/navigation/no preference');
 assert.deepEqual(errors,[]);
 assert.deepEqual(calls,['list_city_commercial_pickup_offers']);
 await page.close();
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
