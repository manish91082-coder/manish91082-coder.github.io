const {test,expect}=require("@playwright/test");
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const U=id(1),OTHER=id(2),SCOPE=id(3),TICKET=id(4);
async function boot(page,opts={}){
 await page.goto("/gramsetu/marketplace/");
 await page.evaluate(async({U,OTHER,SCOPE,TICKET,opts})=>{
 const m=await import("/gramsetu/marketplace/city-commercial-public-disclosure.js"),t=document.createElement("main");t.id="disclosure-qa";document.body.append(t);
 const q=window.qa={user:U,writes:[]};
 const entity={};for(const k of "legal_name headquarters branches website customer_care_email customer_care_landline customer_care_mobile grievance_name grievance_designation grievance_email grievance_landline grievance_mobile ranking_explanation".split(" "))entity[k]="QA "+k;
 const offer={offer_scope_id:SCOPE,revision:1,currency:"INR",sale_model:"INDEPENDENT_SELLER_ONLINE",seller_registered:true,unit_price_minor:2500,tax_per_unit_minor:100,pickup_fee_minor:500,product_name:"QA art",pack_quantity:1,pack_unit:"piece"};
 for(const k of "seller_legal_name seller_geographic_address seller_branches seller_website seller_email seller_customer_care seller_grievance_name seller_grievance_designation seller_grievance_contact public_business_registration_review country_of_origin return_refund_exchange warranty_guarantee delivery_shipment return_shipping_cost payment_methods_security_fees cancellation_chargeback payment_provider_contact best_before_or_use_before other_mandatory_notices".split(" "))offer[k]="QA "+k;
 m.configureCityCommercialPublicDisclosure({enabled:opts.enabled!==false,getSession:async()=>({user:{id:q.user}}),callRpc:async(name,args)=>{
 if(name==="read_city_commercial_public_entity")return opts.unavailable?null:entity;
 if(name==="read_city_commercial_public_offer_disclosure")return opts.unavailable?null:{...offer,revision:opts.mismatch?2:1};
 if(name==="list_my_city_commercial_support")return q.user===U?[{ticket_id:TICKET,is_owner:!opts.staff,is_assigned_support:!!opts.staff}]:[];
 if(name==="read_my_city_commercial_complaint_copy")return q.user===U?{ticket_id:TICKET,receipt_kind:"SYSTEM_RECORDED_COMPLAINT",complaint:"QA private complaint",status:"OPEN",recorded_at:"2026-12-24T12:00:00Z",acknowledge_due_at:"2026-12-26T12:00:00Z",resolution_due_at:"2027-01-24T12:00:00Z",officer_acknowledged_at:null}:null;
 if(name==="acknowledge_city_commercial_grievance"){q.writes.push(args);if(opts.denied)throw Error("denied");return TICKET;}throw Error("denied");
 }});
 await m.mountCityCommercialPublicEntity(t);q.offerReady=await m.mountCityCommercialPublicOfferDisclosure(offer,t);await m.mountCityCommercialComplaintCopy("/workspace/customer/support",t);
 },{U,OTHER,SCOPE,TICKET,opts});
 return page.locator("#disclosure-qa");
}
test("public business and exact offer fields, owner complaint private copy and no fake ack",async({page})=>{
 const p=await boot(page);await expect(p.getByText("QA legal_name",{exact:true})).toBeVisible();await expect(p.getByText("QA seller_legal_name",{exact:true})).toBeVisible();await expect(p.getByText(/एक पैक कुल ₹31.00/)).toBeVisible();expect(await page.evaluate(()=>qa.offerReady)).toBe(true);
 await expect(p.getByText(/अधिकारी की पुष्टि अभी दर्ज नहीं/)).toBeVisible();const dl=page.waitForEvent("download");await p.getByRole("button",{name:"दर्ज शिकायत की निजी प्रति डाउनलोड करें"}).click();expect((await dl).suggestedFilename()).toBe("gramsetu-complaint.txt");
 await page.evaluate(OTHER=>{qa.user=OTHER;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));},OTHER);await expect(p.getByText(/QA private complaint/)).toHaveCount(0);
});
test("default off and missing/mismatched current approval fail closed",async({page})=>{let p=await boot(page,{enabled:false});await expect(p.locator("section")).toHaveCount(0);p=await boot(page,{mismatch:true});expect(await page.evaluate(()=>qa.offerReady)).toBe(false);await expect(p.getByText(/अभी खरीद उपलब्ध नहीं/)).toBeVisible();});
test("officer acknowledgment requires explicit confirmation, denial not success",async({page})=>{const p=await boot(page,{staff:true,denied:true});await p.getByRole("button",{name:"अधिकारी पुष्टि दर्ज करें"}).click();expect(await page.evaluate(()=>qa.writes.length)).toBe(0);await p.locator("input[type=checkbox]").check();await p.getByRole("button",{name:"अधिकारी पुष्टि दर्ज करें"}).click();await expect(p.getByText(/अधिकारी प्राधिकरण या पुष्टि उपलब्ध नहीं/)).toBeVisible();});
