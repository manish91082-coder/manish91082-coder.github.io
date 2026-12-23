/** Controlled mock route composition. Actual SQL and role mutations tested separately. */
const {chromium}=require('playwright'),{readFileSync,existsSync}=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),fallback=process.env.GRAMSETU_COMMERCIAL_BASE||root,origin='https://gs-home-support.invalid',base=origin+'/gramsetu/marketplace/';
const actor='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const config={enabled:true,mode:'test',sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://example.neonauth.neon.tech/qa/auth',dataApiUrl:'https://example.apirest.neon.tech/qa/rest/v1',enrollment:'managed',paymentEnabled:false};
const mime=f=>f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
async function run(b,width,on){const page=await b.newPage({viewport:{width,height:900},serviceWorkers:'block'});let user=actor,calls=[],errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',async r=>{const req=r.request(),u=new URL(req.url());const json=(v,s=200)=>r.fulfill({status:s,contentType:'application/json',headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'},body:JSON.stringify(v)});
 if(u.hostname==='example.apirest.neon.tech'){if(req.method()==='OPTIONS')return json({});assert.equal(req.headers().authorization,'Bearer fixture-only');const name=u.pathname.split('/').pop();calls.push(name);
 if(name==='list_my_city_commercial_home_work'){const p=req.postDataJSON();return json({mode:'test',role:p.p_role,actor_id:user,rows:[]});}
 if(name==='list_my_city_commercial_return_work')return json({mode:'test',operation:'BUYER',actor_id:user,rows:[]});
 if(name==='list_my_city_commercial_home_return_work')return json({mode:'test',role:req.postDataJSON().p_role,actorId:user,rows:[]});
 if(name==='list_my_city_commercial_center_cash_work')return json({test_only:true,role:req.postDataJSON().p_role,actor_id:user,rows:[]});
 if(['read_my_city_commercial_enrollments','list_my_city_commercial_catalogue_work','list_my_city_commercial_evidence_uploads'].includes(name))return json([]);
 if(name==='list_my_city_commercial_pos_test_work')return json({test_only:true,role:req.postDataJSON().p_role,actor_id:user,rows:[]});
 if(name==='list_my_city_commercial_stock_dashboard')return json({mode:'test',actor_id:user,lots:[],dispatches:[],receipts:[]});
 if(name==='list_my_city_commercial_membership_documents')return json([]);
 if(name==='list_my_city_commercial_home_checkout_options')return json({mode:'test',role:'BUYER',actor_id:user,rows:[]});
 if(['list_my_city_commercial_home_address_reviews','list_my_city_commercial_support','list_my_city_commercial_orders'].includes(name))return json([]);
 throw Error('unexpected RPC '+name);}
 if(u.origin!==origin)return r.abort();
 if(u.pathname==='/api/gramsetu/auth/session')return json({userId:user,accessToken:'fixture-only',expiresAtMs:Date.now()+60000});
 const f=u.pathname.split('/').pop()||'city-commercial-index.html';
 if(f==='city-commercial-build.js')return r.fulfill({contentType:'text/javascript',body:'export const CITY_COMMERCIAL_BUILD='+JSON.stringify({...config,homeTestEnabled:on,supportEnabled:on,posTestReviewEnabled:on,membershipDocumentsEnabled:on,homeAftercareTestEnabled:on,centerCashTestEnabled:on,privateEvidenceIntakeEnabled:on})+';'});
 if(f==='neon-browser-sdk-0.10.3.mjs')return r.fulfill({contentType:'text/javascript',body:'export function createClient(){return {rpc:async()=>({data:[],error:null})}}'});
 if(!/^[A-Za-z0-9_.-]+$/.test(f))return r.abort();const file=[path.join(root,f),path.join(fallback,f)].find(existsSync);return file?r.fulfill({contentType:mime(f),body:readFileSync(file)}):r.fulfill({status:404});});
 await page.goto(base+'#/workspaces');await page.getByRole('heading',{name:'अपना कार्यक्षेत्र'}).waitFor();
 if(!on){assert.equal(await page.getByRole('link',{name:'घर डिलीवरी (टेस्ट)'}).count(),0);assert.equal(await page.getByRole('link',{name:'मेरी शिकायतें'}).count(),0);assert.equal(await page.getByRole('link',{name:'मेरे ग्रामसेतु दस्तावेज़'}).count(),0);assert.equal(await page.getByRole('link',{name:'केंद्र टेस्ट नकद'}).count(),0);await page.goto(base+'#/workspace/customer/home');await page.getByText('यह कार्यक्षेत्र अभी स्वीकृत commercial क्षमता में उपलब्ध नहीं है।').waitFor();assert.deepEqual(calls,[]);}
 else{await page.getByRole('link',{name:'घर डिलीवरी (टेस्ट)'}).click();await page.getByText('वर्तमान रिकॉर्ड सर्वर से सत्यापित हैं।').first().waitFor();await page.getByRole('heading',{name:'मेरे घर डिलीवरी ऑर्डर'}).waitFor();
  await page.goto(base+'#/workspace/customer/orders');await page.getByRole('heading',{name:'केंद्र पर नकद · नियंत्रित परीक्षण'}).waitFor();await page.waitForFunction(()=>document.body.textContent.includes('कोई अधिकृत टेस्ट नकद रिकॉर्ड'));
  await page.goto(base+'#/workspace/seller/home');await page.getByRole('heading',{name:'आज का अधिकृत काम'}).waitFor();await page.goto(base+'#/workspace/delivery/deliveries');await page.getByRole('heading',{name:'आज का अधिकृत काम'}).waitFor();
  await page.goto(base+'#/workspace/seller/inventory');await page.getByRole('heading',{name:'दुकान का टेस्ट POS मिलान'}).waitFor();await page.getByText(/अभी कोई|वर्तमान रिकॉर्ड/).last().count();await new Promise(r=>setTimeout(r,300));
  await page.goto(base+'#/membership/documents');await page.getByRole('heading',{name:'मेरे ग्रामसेतु दस्तावेज़'}).waitFor();await page.getByRole('heading',{name:'निजी प्रमाण जमा करें'}).waitFor();await new Promise(r=>setTimeout(r,300));
  await page.goto(base+'#/help');await page.getByRole('heading',{name:'शिकायत और सहायता'}).waitFor();await page.waitForFunction(()=>document.querySelector('[data-city-commercial-support]')?.textContent.includes('शिकायत'));
  user=other;await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await page.getByRole('heading',{name:'शिकायत और सहायता'}).waitFor();assert.ok(calls.includes('list_my_city_commercial_home_checkout_options'));assert.ok(calls.includes('list_my_city_commercial_support'));assert.ok(calls.includes('list_my_city_commercial_pos_test_work'));assert.ok(calls.includes('list_my_city_commercial_membership_documents'));assert.ok(calls.includes('list_my_city_commercial_home_return_work'));assert.ok(calls.includes('list_my_city_commercial_center_cash_work'));assert.ok(calls.includes('list_my_city_commercial_evidence_uploads'));}
 assert.equal(calls.filter(x=>/^(submit|open|act|pack|accept|handover)_/.test(x)).length,0);assert.deepEqual(errors,[]);await page.close();console.log('PASS commercial home/support explicit gate and role routes',width,on);}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const width of [1440,390])for(const on of [false,true])await run(b,width,on);}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
