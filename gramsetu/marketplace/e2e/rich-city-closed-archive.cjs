/* Actual default-closed archive entry; static-only local browser fixture. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(process.env.GS_CLOSED_ARCHIVE_ROOT||'');
const origin='https://gs-closed-review.invalid',prefix='/gramsetu/marketplace/',base=origin+prefix;
const manifest=JSON.parse(fs.readFileSync(path.join(root,'review-manifest.json'),'utf8'));
assert.equal(manifest.mode,'DEFAULT_CLOSED_REVIEW');assert.equal(manifest.production_ready,false);assert.equal(manifest.server_runtime_included,false);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const names=Object.keys(manifest.files).sort();
assert.deepEqual(fs.readdirSync(root).sort(),[...names,'review-manifest.json'].sort());
for(const n of names){assert.match(n,/^[a-zA-Z0-9_.-]+$/);assert.equal(sha(fs.readFileSync(path.join(root,n))),manifest.files[n]);}
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.GS_TEST_CHROMIUM||undefined});
 try{
  for(const width of [320,360,390,768,1024,1440]){
   const c=await b.newContext({viewport:{width,height:900},serviceWorkers:'block'}),p=await c.newPage(),api=[],foreign=[],miss=[],errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await c.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin){foreign.push(u.origin);return r.abort();}
    if(u.pathname.startsWith('/api/')){api.push(u.pathname);return r.abort();}
    if(!u.pathname.startsWith(prefix))return r.abort();
    const n=decodeURIComponent(u.pathname.slice(prefix.length))||'index.html';
    if(!names.includes(n)){miss.push(n);return r.fulfill({status:404,body:''});}
    return r.fulfill({status:200,contentType:mime[path.extname(n)]||'application/octet-stream',body:fs.readFileSync(path.join(root,n))});
   });
   await p.goto(base+'?gs_backend=staging#/');
   await p.locator('[data-home-hero]').waitFor();
   await p.getByText('संदर्भ और वर्तमान उपलब्धता अलग हैं',{exact:true}).waitFor();
   await p.waitForFunction(()=>document.querySelectorAll('.division-card').length===3);
   // Closed archive must work on compact phones, tablets and desktop. A
   // horizontal category strip can scroll internally; the page itself cannot.
   const geometry=await p.evaluate(()=>({doc:document.documentElement.scrollWidth,body:document.body.scrollWidth,search:document.querySelector('input[type=search]')?.getBoundingClientRect().toJSON(),bottom:[...document.querySelectorAll('.mobile-bottom-nav a')].map(x=>({w:Math.round(x.getBoundingClientRect().width),h:Math.round(x.getBoundingClientRect().height)}))}));
   assert.equal(geometry.doc,width);assert.equal(geometry.body,width);
   assert.ok(geometry.search&&geometry.search.left>=0&&geometry.search.right<=width);
   if(width<=390){assert.ok(geometry.search.height>=44);assert.ok(geometry.bottom.every(x=>x.w>=44&&x.h>=44));}
   if(width===390||width===1440){
    // Test-only devtools evaluation of pinned axe; no CSP or runtime changes.
    assert.equal(require('axe-core/package.json').version,'4.10.3');
    await p.evaluate(fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8'));
    const a=await p.evaluate(()=>axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
    assert.deepEqual(a.violations.map(v=>({id:v.id,impact:v.impact,count:v.nodes.length})),[]);
    console.log('PASS closed archive home automated WCAG scope (not field certification)',width);
   }

   assert.equal(new URL(p.url()).search,'');assert.equal(await p.locator('.desktop-task-shortcuts a').count(),4);assert.equal(await p.locator('.mobile-bottom-nav a').count(),4);
   await p.goto(base+'#/search?q='+encodeURIComponent('आगर मालवा संतरा'));await p.locator('.product-card[data-product-id="MP-0001"]').waitFor();
   await p.goto(base+'#/workspaces');await p.getByRole('heading',{name:'GramSetu के कार्य क्षेत्र'}).waitFor();assert.ok(await p.locator('[data-rich-city-panel] a').count()>=47);
   for(const hash of ['#/account','#/commercial-city','#/workspace/customer/cart','#/workspace/seller/orders','#/apply/producer','#/gaon-saathi']){
    await p.goto(base+hash);await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await p.locator('input[type=password]').count(),0);
   }
   assert.deepEqual(api,[]);assert.deepEqual(foreign,[]);assert.deepEqual(errors,[]);
   assert.equal(miss.filter(n=>/\.(m?js|json|css)$/i.test(n)).length,0);
   console.log('PASS exact closed archive rich discovery, 47+ route links, no private/network/API activation',width);
   await c.close();
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1);});
