// Pure boundary test, not actual partner status: typed cap & legacy cap.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
 const page=await browser.newPage(),origin='https://staff-limit.fixture.invalid',source=fs.readFileSync(path.join(__dirname,'../city-commercial-enrollment-review.js'));
 await page.route('**/*',r=>r.request().url()===origin+'/module.js'?r.fulfill({contentType:'text/javascript',body:source}):r.request().url()===origin+'/'?r.fulfill({contentType:'text/html',body:'<main id="target"></main>'}):r.abort());
 try{
  await page.goto(origin+'/');
  for(const [typed,n,expected] of [[true,30,30],[true,31,30],[false,50,50]]){
   const r=await page.evaluate(async({typed,n,expected})=>{
    const m=await import('/module.js'),actor='00000000-0000-0000-0000-000000000001',target=document.querySelector('#target');let call=null;
    m.configureCityCommercialEnrollmentReview({enabled:true,typedOperational:typed,getSession:async()=>({user:{id:actor}}),callRpc:async(name,args)=>{call=args.p_limit;return Array.from({length:n},(_,i)=>({assignment_id:'00000000-0000-0000-0000-'+String(i+10).padStart(12,'0'),enrollment_id:'00000000-0000-0000-0001-'+String(i+20).padStart(12,'0'),role:'SELLER',organisation_display_name:'Only fake staff bound '+i,is_reviewer:true,is_operations:false,application_status:'PENDING'}))}});
    const panel=await m.mountCityCommercialEnrollmentReview('/workspace/verifier/enrollment',target),result={call,count:target.querySelectorAll('article').length,text:target.innerText};panel?.dispose();target.replaceChildren();return result;
   },{typed,n,expected});
   assert.equal(r.call,expected);assert.equal(r.count,n>expected?0:n);assert.equal(r.text.includes('सर्वर ने अधिकतम 30 आवंटित रिकॉर्ड लौटाए हैं। इसे पूरी सूची की पुष्टि न मानें।'),typed&&n===30);
  }
  console.log('PASS actual Chromium staff UI typed cap30, explicit partial-list caveat, excess rows closed, legacy cap50 preserved');
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exit(1)});
