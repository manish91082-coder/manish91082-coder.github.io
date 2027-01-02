/* Current immutable V5 closed archive only. No signed/hosted acceptance claim. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(process.env.GS_CLOSED_ARCHIVE_ROOT||''), origin='https://gs-closed-v5.invalid',prefix='/gramsetu/marketplace/';
const expected=process.env.GS_EXPECTED_SOURCE_SHA;
const manifest=JSON.parse(fs.readFileSync(path.join(root,'review-manifest.json'),'utf8'));
assert.match(expected,/^[a-f0-9]{40}$/);assert.equal(manifest.source_sha,expected);assert.equal(manifest.version,'GS_RICH_CLOSED_REVIEW_V5_3');
assert.equal(manifest.production_ready,false);assert.equal(manifest.deployable,false);assert.equal(manifest.server_runtime_included,false);
const names=Object.keys(manifest.files).sort();assert.equal(names.length,141);assert.deepEqual(fs.readdirSync(root).sort(),[...names,'review-manifest.json'].sort());
for(const n of names)assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,n))).digest('hex'),manifest.files[n]);
const build=fs.readFileSync(path.join(root,'rich-city-build.js'),'utf8'),flags=[...build.matchAll(/^export const (RICH_CITY_[A-Z_]+)\s*=\s*null;$/gm)].map(x=>x[1]);
assert.equal(flags.length,31);assert.equal(new Set(flags).size,31);
for(const n of ['RICH_CITY_FINANCE_SETTLEMENT_UI_BUILD','RICH_CITY_HOME_READ_UI_BUILD','RICH_CITY_CENTER_CASH_UI_BUILD','RICH_CITY_CENTER_CASH_RECOVERY_UI_BUILD','RICH_CITY_FRANCHISE_TITLE_UI_BUILD','RICH_CITY_HOME_BUYER_WRITE_UI_BUILD','RICH_CITY_HOME_STAFF_WRITE_UI_BUILD','RICH_CITY_HOME_COD_TEST_UI_BUILD'])assert.ok(flags.includes(n),n);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const routes=['/workspace/customer/orders','/workspace/ops/franchise-title-finance','/workspace/ops/franchise-title-ops','/workspace/finance/settlements','/workspace/franchise/operations','/workspace/ops/finance','/workspace/customer/home','/workspace/seller/home','/workspace/seller/orders','/workspace/delivery/deliveries','/workspace/customer/center-cash','/workspace/franchise/cash-collection','/workspace/partner/cash-collection','/workspace/franchise/cash-count','/workspace/partner/cash-count','/workspace/finance/cash-review','/workspace/cash-recovery'];
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GS_TEST_CHROMIUM||undefined});try{
 for(const width of [390,1440]){const c=await b.newContext({viewport:{width,height:900},serviceWorkers:'block'});const p=await c.newPage(),api=[],foreign=[],errors=[],miss=[];
 p.on('pageerror',e=>errors.push(e.message));await c.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin){foreign.push(u.origin);return r.abort();}if(u.pathname.startsWith('/api/')){api.push(u.pathname);return r.abort();}if(!u.pathname.startsWith(prefix))return r.abort();const n=decodeURIComponent(u.pathname.slice(prefix.length))||'index.html';if(!names.includes(n)){miss.push(n);return r.fulfill({status:404,body:''});}return r.fulfill({status:200,contentType:mime[path.extname(n)]||'application/octet-stream',body:fs.readFileSync(path.join(root,n))});});
 await p.goto(origin+prefix+'#/workspaces');await p.getByRole('heading',{name:'GramSetu के कार्य क्षेत्र'}).waitFor();assert.equal(await p.locator('a[href="#/workspace/ops/franchise-title-finance"],a[href="#/workspace/ops/franchise-title-ops"]').count(),0);
 for(const route of routes){await p.goto(origin+prefix+'#'+route);await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await p.locator('[data-rich-finance-settlement],[data-rich-e08-cash],[data-rich-home-pane],[data-rich-home-buyer-write-test],[data-rich-home-staff-write-test],[data-rich-home-cod-test],input[type=password]').count(),0,route);}
 assert.deepEqual(api,[]);assert.deepEqual(foreign,[]);assert.deepEqual(errors,[]);assert.equal(miss.filter(n=>/\.(m?js|json|css)$/i.test(n)).length,0);
 console.log('PASS exact V5.3 archived HOME COD+buyer+staff-write/Title/Finance/HOME/E08 private routes all blocked; no API/foreign requests',expected,width);await c.close();}
 }finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
