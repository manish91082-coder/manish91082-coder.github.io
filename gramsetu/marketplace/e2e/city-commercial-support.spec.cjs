const {test,expect}=require("@playwright/test");
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const U=id(1),OTHER=id(2),ORDER=id(3),CASE=id(4),OPS=id(5),STAFF=id(6);
async function mount(page,options={}){
 await page.goto("/gramsetu/marketplace/");
 await page.evaluate(async ({U,OTHER,ORDER,CASE,OPS,STAFF,options})=>{
  const mod=await import("/gramsetu/marketplace/city-commercial-support.js");const target=document.createElement("main");target.id="support-qa";document.body.append(target);
  const state=window.qa={user:options.user||U,calls:[],rows:options.rows||[],history:options.history||[],unknown:options.unknown,mod,target};
  mod.configureCityCommercialSupport({enabled:options.enabled!==false,mode:"test",richAftercareRole:options.richAftercareRole,richAftercareWrite:options.richAftercareWrite,complaintPhoto:options.photoFixture?{enabled:true,request:async(ticket,op,args)=>{if(state.user!==U||ticket!==CASE)throw Error("denied");state.photoCalls??=[];state.photoCalls.push({op,args});if(op==="intent")return{intentId:ORDER,status:state.photoCommitted?"PENDING_REVIEW":"AWAITING_PRIVATE_UPLOAD"};if(op==="upload"){if(!state.photoCommitted){state.photoCommitted=true;throw Error("synthetic lost response");}return{intentId:ORDER,receiptId:STAFF,status:"PENDING_REVIEW"};}if(op==="list")return state.photoCommitted?[{receiptId:STAFF,status:"PENDING_REVIEW"}]:[];throw Error("denied");}}:undefined,getSession:async()=>({user:{id:state.user}}),callRpc:async(name,args={})=>{
    state.calls.push({name,args:JSON.parse(JSON.stringify(args))});
    if(name==="list_my_city_commercial_orders")return state.user===U?[{order_id:ORDER,order_number:"QA order",mode:"test",product_name:"QA art"}]:[];
    if(name==="list_my_city_commercial_support")return state.user===OTHER?[]:state.rows;
    if(name==="read_my_city_commercial_support_case"){const r=state.rows[0];return {ticket_id:CASE,revision:r.revision,ticket_status:r.ticket_status,history:state.history};}
    if(name==="list_city_commercial_support_assignees")return [{assignee_id:STAFF}];
    if(name==="open_my_city_commercial_support"){
      if(state.unknown){state.unknown=false;throw Error("unknown");}
      state.rows=[{ticket_id:CASE,category:args.p_category,mode:"test",ticket_status:"OPEN",revision:0,is_owner:true,created_at:"2026-12-24T12:00:00Z"}];
      state.history=[{revision:0,action:"OPEN",status:"OPEN",actor_role:"CUSTOMER",message:args.p_message,created_at:"2026-12-24T12:00:00Z"}];return CASE;
    }
    if(name==="act_my_city_commercial_support"){
      const r=state.rows[0],status={ASSIGN:"ASSIGNED",START:"IN_PROGRESS",WAIT_CUSTOMER:"WAITING_CUSTOMER",RESOLVE:"RESOLVED",CUSTOMER_REPLY:"IN_PROGRESS",ESCALATE:"OPEN",REOPEN:"OPEN",CLOSE:"CLOSED"}[args.p_action];
      state.rows=[{...r,ticket_status:status,revision:r.revision+1}];state.history.push({revision:r.revision+1,action:args.p_action,status,actor_role:"SUPPORT",message:args.p_message,created_at:"2026-12-24T12:00:00Z"});
      return {ticket_id:CASE,revision:r.revision+1,status};
    }
    throw Error("denied");
  }});mod.mountCityCommercialSupport(options.path||"/workspace/customer/support",target);
 },{U,OTHER,ORDER,CASE,OPS,STAFF,options});return page.locator("#support-qa");
}
async function fill(p){
 await p.locator("[name=order]").selectOption(ORDER);await p.locator("[name=category]").selectOption("PRODUCT");await p.locator("[name=message]").fill("QA synthetic concern");await p.locator("[name=confirm]").check();
}
test("default-off and owner complaint with local-only image, history, account switch",async({page})=>{
 let p=await mount(page,{enabled:false});await expect(p.locator("[data-city-commercial-support]")).toHaveCount(0);
 p=await mount(page);await fill(p);
 await p.locator("[name=photo]").setInputFiles({name:"qa.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGMUS0lhYGBgYmBgYGBgAAAKRADiZOxTEQAAAABJRU5ErkJggg==","base64")});
 await expect(p.getByText("फोटो सर्वर को नहीं भेजी जाएगी।")).toBeVisible();
 // A local preview changes the form context. Explicitly review the local-only
 // warning and re-confirm; choosing a photo must not submit the old consent.
 await expect(p.locator("[name=confirm]")).not.toBeChecked();
 await p.getByRole("button",{name:"शिकायत भेजें"}).click();
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name==="open_my_city_commercial_support"))).toHaveLength(0);
 await expect(p.getByText("QA synthetic concern",{exact:true})).toHaveCount(0);
 await expect(p.locator("[name=message]")).toHaveValue("QA synthetic concern");
 await expect(p.getByText("फोटो सर्वर को नहीं भेजी जाएगी।")).toBeVisible();
 await p.locator("[name=confirm]").check();
 await p.getByRole("button",{name:"शिकायत भेजें"}).click();
 await expect(p.getByText("QA synthetic concern",{exact:true})).toBeVisible();
 const writes=await page.evaluate(()=>qa.calls.filter(x=>x.name==="open_my_city_commercial_support"));expect(writes).toHaveLength(1);const args=writes[0].args;expect(args.p_order_id).toBe(ORDER);expect(args.p_message).toBe("QA synthetic concern");expect(Object.keys(args).sort()).toEqual(["p_category","p_confirmed","p_message","p_order_id","p_request_id"]);
 await page.evaluate(({OTHER})=>{qa.user=OTHER;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));},{OTHER});
 await expect(p.getByText("QA synthetic concern",{exact:true})).toHaveCount(0);
});
test("unknown response no automatic retry, explicit fresh list and identical replay",async({page})=>{
 const p=await mount(page,{unknown:true});await fill(p);await p.getByRole("button",{name:"शिकायत भेजें"}).click();
 await expect(p.getByRole("button",{name:"स्थिति फिर जाँचें"})).toBeVisible();expect(await page.evaluate(()=>qa.calls.filter(x=>x.name==="open_my_city_commercial_support").length)).toBe(1);
 await p.getByRole("button",{name:"स्थिति फिर जाँचें"}).click();await p.getByRole("button",{name:"वही अनुरोध फिर भेजें"}).click();
 await expect(p.getByText("QA synthetic concern",{exact:true})).toBeVisible();
 const writes=await page.evaluate(()=>qa.calls.filter(x=>x.name==="open_my_city_commercial_support"));expect(writes).toHaveLength(2);expect(writes[0].args).toEqual(writes[1].args);
});
test("Ops metadata only authorized staff and assigned support response",async({page})=>{
 const row={ticket_id:CASE,category:"PAYMENT",mode:"test",ticket_status:"OPEN",revision:0,can_assign:true,is_owner:false,is_assigned_support:false,created_at:"2026-12-24T12:00:00Z"};
 let p=await mount(page,{path:"/workspace/operations/support",user:OPS,rows:[row]});
 await expect(p.locator("[data-support-intake]")).toHaveCount(0);
 expect(await page.evaluate(()=>qa.calls.some(x=>x.name==="read_my_city_commercial_support_case"))).toBe(false);
 await p.locator("select").selectOption(STAFF);await p.locator("input[type=checkbox]").check();await p.getByRole("button",{name:"अधिकारी तय करें"}).click();
 await expect(p.getByText(/अधिकारी को सौंपा/)).toBeVisible();
 p=await mount(page,{path:"/workspace/support",user:STAFF,rows:[{...row,ticket_status:"IN_PROGRESS",revision:2,can_assign:false,is_assigned_support:true}],history:[{revision:0,action:"OPEN",status:"OPEN", actor_role:"CUSTOMER",message:"QA private complaint",created_at:"2026-12-24T12:00:00Z"}]});
 await expect(p.getByText("QA private complaint",{exact:true})).toBeVisible();
 const resolve=p.locator("form").filter({has:page.getByRole("button",{name:"समाधान दर्ज",exact:true})});
 // button label is exact action term, not payment.
 await resolve.locator("textarea").fill("QA solution");await resolve.locator("input[type=checkbox]").check();await resolve.getByRole("button",{name:"समाधान दर्ज"}).click();
 await expect(p.getByText("QA solution",{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>qa.calls.every(x=>!x.name.includes("refund")&&!x.name.includes("payment")))).toBe(true);
});

test("protected owner explicit on-device Hindi complaint dictation, consent and stale actor",async({page})=>{
 await page.addInitScript(()=>{
  window.qaVoice={checks:[],instances:[]};
  class LocalSpeech{static async available(opts){window.qaVoice.checks.push(opts);return "available";}constructor(){this.started=0;this.aborted=0;window.qaVoice.instances.push(this);}get processLocally(){return this.local;}set processLocally(v){this.local=v;}start(){this.started++;}abort(){this.aborted++;this.onend?.();}}
  Object.defineProperty(window,"SpeechRecognition",{value:LocalSpeech,configurable:true});
 });
 const p=await mount(page,{richAftercareRole:"OWNER",richAftercareWrite:true});await fill(p);
 const voice=p.locator("[data-complaint-voice]"),btn=voice.getByRole("button",{name:"हिंदी में बोलकर लिखें"});
 expect(await page.evaluate(()=>qaVoice.instances.length)).toBe(0);await btn.click();await expect.poll(()=>page.evaluate(()=>qaVoice.instances[0]?.started)).toBe(1);
 expect(await page.evaluate(()=>({checks:qaVoice.checks,local:qaVoice.instances[0].processLocally,lang:qaVoice.instances[0].lang,interim:qaVoice.instances[0].interimResults}))).toEqual({checks:[{langs:["hi-IN"],processLocally:true}],local:true,lang:"hi-IN",interim:false});
 await page.evaluate(async()=>{const r=qaVoice.instances[0];await r.onresult({resultIndex:0,results:[Object.assign([{transcript:"सामान खराब है"}],{isFinal:true})]});});
 await expect(p.locator("[name=message]")).toHaveValue("QA synthetic concern सामान खराब है");await expect(p.locator("[name=confirm]")).not.toBeChecked();
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name==="open_my_city_commercial_support").length)).toBe(0);
 await p.locator("[name=confirm]").check();await p.getByRole("button",{name:"शिकायत भेजें"}).click();await expect(p.getByText("QA synthetic concern सामान खराब है",{exact:true})).toBeVisible();
 const write=await page.evaluate(()=>qa.calls.filter(x=>x.name==="open_my_city_commercial_support"));expect(write).toHaveLength(1);expect(write[0].args.p_message).toBe("QA synthetic concern सामान खराब है");expect(Object.keys(write[0].args).sort()).toEqual(["p_category","p_confirmed","p_message","p_order_id","p_request_id"]);
 await btn.click();await expect.poll(()=>page.evaluate(()=>qaVoice.instances[1]?.started)).toBe(1);
 await page.evaluate(async({OTHER})=>{qa.user=OTHER;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));await qaVoice.instances[1].onresult({resultIndex:0,results:[Object.assign([{transcript:"पुराना निजी विवरण"}],{isFinal:true})]});},{OTHER});
 await expect(p.getByText("QA synthetic concern सामान खराब है",{exact:true})).toHaveCount(0);expect(await page.evaluate(()=>qaVoice.instances[1].aborted)).toBe(1);expect(await page.evaluate(()=>qa.calls.filter(x=>x.name==="open_my_city_commercial_support").length)).toBe(1);await expect(p.getByText("पुराना निजी विवरण",{exact:true})).toHaveCount(0);
});

test("current voice-enabled support preserves prior Q12 photo identity after refresh and lost upload response",async({page})=>{
 const row={ticket_id:CASE,category:"OTHER",mode:"test",ticket_status:"OPEN",revision:0,is_owner:true,created_at:"2026-12-24T12:00:00Z"};
 const p=await mount(page,{richAftercareRole:"OWNER",richAftercareWrite:true,photoFixture:true,rows:[row]});const photo=p.locator("[data-private-complaint-photo]");
 const select=async n=>{await photo.locator("input[type=file]").setInputFiles({name:"synthetic.png",mimeType:"image/png",buffer:Buffer.from([n])});await photo.locator("input[type=checkbox]").check();await photo.getByRole("status").evaluate(x=>x.textContent="QA wait for new result");await photo.getByRole("button",{name:"निजी फोटो भेजें"}).click();};
 await select(1);await expect(photo.getByRole("status")).toHaveText(/पिछली फोटो का परिणाम स्पष्ट नहीं/);
 await p.getByRole("button",{name:"स्थिति फिर जाँचें",exact:true}).click();await expect(photo).toBeVisible();await select(2);await expect(photo.getByRole("status")).toHaveText(/पिछली फोटो का परिणाम स्पष्ट नहीं/);
 const before=await page.evaluate(()=>({intents:qa.photoCalls.filter(x=>x.op==="intent"),uploads:qa.photoCalls.filter(x=>x.op==="upload").length}));expect(before.intents).toHaveLength(1);expect(before.uploads).toBe(1);
 await select(1);await expect(photo.getByRole("status")).toHaveText("निजी फोटो: 1");const after=await page.evaluate(()=>({intents:qa.photoCalls.filter(x=>x.op==="intent"),uploads:qa.photoCalls.filter(x=>x.op==="upload").length}));expect(after.intents).toHaveLength(2);expect(after.intents[0]).toEqual(after.intents[1]);expect(after.uploads).toBe(1);
});
