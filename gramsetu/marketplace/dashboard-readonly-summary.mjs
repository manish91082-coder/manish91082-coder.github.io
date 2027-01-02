// Detached presentation-only composition. No permission/grant creation,
// payment, stock mutation, fallback transport, or direct table access.
// Existing bridge must supply fresh actor/session binding and signed RPC.
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const routes=Object.freeze({
 '/workspace/producer/overview':['PRODUCER','overview'],
 '/workspace/producer/orders':['PRODUCER','supply'],
 '/workspace/producer/verification':['PRODUCER','verification'],
 '/workspace/seller/overview':['SELLER','overview'],
 '/workspace/seller/service-area':['SELLER','coverage'],
 '/workspace/distributor/overview':['DISTRIBUTOR','overview'],
 '/workspace/franchise/overview':['FRANCHISE','overview'],
 '/workspace/franchise/territories':['FRANCHISE','coverage'],
 '/workspace/partner/overview':['DELIVERY','overview'],
 '/workspace/partner/coverage':['DELIVERY','coverage']
});
export const DASHBOARD_ROUTES=Object.freeze(Object.keys(routes));
const unavailable=(code='REVIEW_REQUIRED')=>({status:code,rows:[]});
const arr=(value,cap)=>{if(!Array.isArray(value)||value.length>cap)throw Error('SHAPE');return value;};
const display=v=>typeof v==='string'&&v.length<=300?v:'';
const id=v=>typeof v==='string'&&UUID.test(v);
const qty=v=>Number.isFinite(v)&&v>=0?v:null;
function validCalendarDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+'T00:00:00Z');
 return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value;
}
function stockSummary(row) {
 const viewScope=['OWNER','CUSTODY'].includes(row?.view_scope)?row.view_scope:null;
 const lotStatus=['AVAILABLE','QUARANTINE','RESERVED','RECALLED','EXPIRED','CLOSED'].includes(row?.lot_status)?row.lot_status:null;
 const recorded=qty(row?.recorded_available_quantity);
 const quantity=qty(row?.reviewable_available_quantity);
 const coherent=recorded!==null&&quantity!==null&&quantity<=recorded;
 const expiry=row?.expires_on;
 const expiryConsistent=expiry==null||validCalendarDate(expiry);
 const available=coherent&&expiryConsistent&&(lotStatus==='AVAILABLE'||quantity===0)?quantity:null;
 const saleScopeStatus=viewScope==='CUSTODY'?'CUSTODY_ONLY_NO_SALE_AUTHORITY':
  viewScope==='OWNER'&&lotStatus==='AVAILABLE'&&available>0&&row.sale_scope_status==='CURRENT_OFFER_VERIFIED'
   ?'CURRENT_OFFER_VERIFIED':'OFFER_REVIEW_REQUIRED';
 return {productName:display(row?.product_name),location:display(row?.location_name),viewScope,lotStatus,
  available,held:qty(row?.active_held_quantity),saleScopeStatus};
}
const currentRole=(rows,role)=>arr(rows,40).some(x=>x?.role===role&&x.capability_current===true&&id(x.activation_id));
const pickupCoverage=(rows,role)=>{
 const entries=arr(rows,40).filter(x=>x?.role===role&&x.capability_current===true);
 if(!entries.length)return unavailable('CAPABILITY_REVIEW_REQUIRED');
 const unique=new Map();let bounded=false;
 for(const e of entries){
  const c=e.pickup_coverage;
  if(!c)return unavailable('EXACT_SERVICE_AREA_PROJECTION_NOT_ADMITTED');
  if(c.status!=='CURRENT_SCOPED_PICKUP_REVIEW'||typeof c.limited!=='boolean'||c.exclusive!==false||c.home_delivery_active!==false||c.stock_or_slot_reserved!==false)throw Error('COVERAGE_SHAPE');
  bounded||=c.limited;
  for(const row of arr(c.rows,20)){
   if(!row||!/^([1-9][0-9]{5})$/.test(row.pincode)||typeof row.district!=='string'||!row.district.trim()||row.district.length>100||row.route_status!=='REVIEWED_PICKUP_ROUTE'||!['CURRENT_OFFER_GATE_PASSED','SALE_OR_STOCK_REVIEW_REQUIRED'].includes(row.offer_check))throw Error('COVERAGE_SHAPE');
   const k=row.pincode+'|'+row.district;
   if(unique.size>=40&&!unique.has(k)){bounded=true;continue;}
   if(!unique.has(k)||row.offer_check==='CURRENT_OFFER_GATE_PASSED')unique.set(k,{pincode:row.pincode,district:row.district,routeStatus:row.route_status,offerCheck:row.offer_check});
  }
 }
 return {status:'CURRENT_SCOPED_PICKUP_REVIEW',bounded,rows:[...unique.values()],exclusive:false,homeDeliveryActive:false,stockOrSlotReserved:false};
};

const status=(rows,cap)=>({status:'CURRENT_SCOPED_READ',bounded:rows.length===cap,rows});
const key=(x)=>x&&id(x.actor)&&typeof x.sessionEpoch==='string'&&x.sessionEpoch.length>0?x.actor+'|'+x.sessionEpoch:null;
export function createDashboardSummary({rpc,getCurrent,enabledRoute}={}){
 if(![rpc,getCurrent,enabledRoute].every(v=>typeof v==='function'))throw Error('DASHBOARD_BINDING_REQUIRED');
 return async path=>{
  const route=routes[path];if(!route)throw Error('DASHBOARD_ROUTE_DENIED');
  const [role,view]=route,initial=getCurrent(),session=key(initial);
  if(!session)return {role,view,status:'SIGNIN_REQUIRED',panels:{}};
  const fresh=()=>{if(key(getCurrent())!==session)throw Error('STALE_SESSION');};
  const call=async (name,args)=>{fresh();if(enabledRoute(name)!==true)throw Error('ROUTE_CLOSED');const v=await rpc(name,args,initial);fresh();return v;};
  const scoped=async fn=>{try{return await fn();}catch(e){fresh();if(e.message==='STALE_SESSION')throw e;return unavailable();}};
  try{
   const panels={};
   if(role==='DELIVERY'){
    panels.coverage=await scoped(async()=>{
     const entries=arr(await call('read_my_city_commercial_delivery_status',{}),40);
     const rows=[],enrollments=new Set(),admissions=new Set();
     const check=ok=>{if(!ok)throw Error('DELIVERY_COVERAGE_INVALID');};
     const unique=(set,value)=>{
      check(typeof value==='string'&&UUID.test(value)&&!set.has(value.toLowerCase()));
      set.add(value.toLowerCase());
     };
     const capacity=n=>Number.isInteger(n)&&n>=1&&n<=500;
     for(const e of entries){
      check(typeof e?.admission_current==='boolean'&&e.home_delivery_active===false);
      unique(enrollments,e.enrollment_id);
      if(e.admission_id!==null)unique(admissions,e.admission_id);
      if(!e.admission_current)continue;
      check(e.admission_id!==null&&e.intake_status==='APPROVED_IN_PRINCIPLE'&&capacity(e.max_daily_deliveries));
      check(['WALK','BICYCLE','MOTOR_TWO_WHEELER','MOTOR_FOUR_WHEELER'].includes(e.transport_mode));
      check(Number.isInteger(e.max_load_grams)&&e.max_load_grams>=1&&e.max_load_grams<=1000000);
      const pins=new Set();
      let district,total=0;
      for(const c of arr(e.coverage,100)){
       // Historical approvals can share a PIN with the current review (0165).
       if(c?.status==='REVIEW_REQUIRED')continue;
       check(c?.status==='REVIEWED_PENDING_ROUTE'&&typeof c.pincode==='string'&&/^[1-9][0-9]{5}$/.test(c.pincode));
       check(!pins.has(c.pincode)&&capacity(c.daily_capacity));
       pins.add(c.pincode);
       check(typeof c.district==='string'&&(district===undefined||district===c.district));
       district=c.district;
       const length=Array.from(district.trim()).length;
       check(length>=2&&length<=100);
       total+=c.daily_capacity;
       check(total<=e.max_daily_deliveries);
       rows.push({district,pincode:c.pincode,dailyCapacity:c.daily_capacity,status:'REVIEWED_PENDING_ROUTE',homeDeliveryActive:false});
      }
     }
     return {status:entries.some(e=>e?.admission_current===true)?'CURRENT_SCOPED_READ':'ADMISSION_REVIEW_REQUIRED',rows:rows.slice(0,100),bounded:rows.length>=100};
    });
    return {role,view,status:'REVIEWED_READ_ONLY',panels};
   }
   const readActivation=()=>call('read_my_city_commercial_actor_activations',{});
   const activations=await readActivation();
   const active=currentRole(activations,role);
   panels.verification=await scoped(async()=>{
    const en=arr(await call('read_my_city_commercial_enrollments',{}),40).filter(x=>x?.role===role);
    return status(en.map(x=>({intakeStatus:display(x.intake_status),policyCurrent:x.policy_current===true,reviewAttested:x.review_attested===true,evidenceCurrent:x.private_evidence_current===true,membershipStatus:display(x.membership_status),capabilityCurrent:active})),40);
   });
   if(!active){fresh();return {role,view,status:'CAPABILITY_REVIEW_REQUIRED',panels};}
   if(role==='PRODUCER'&&(view==='overview'||view==='supply')){
    panels.supply=await scoped(async()=>{
     const work=arr(await call('list_my_city_commercial_catalogue_work',{p_limit:30}),30),out=[];
     const draftIds=new Set();
     for(const row of work){
      if(!id(row?.draft_id)||typeof row.producer_confirmed!=='boolean')throw Error('SHAPE');
      const key=row.draft_id.toLowerCase();
      if(draftIds.has(key))throw Error('SHAPE');
      draftIds.add(key);
     }
     for(const row of work){
      const permission=await call('read_my_city_commercial_catalogue_permissions',{p_draft:row.draft_id});
      if(permission===null)continue;
      if(permission?.draft_id!==row.draft_id||typeof permission.can_producer_confirm!=='boolean')throw Error('PERMISSION_SHAPE');
      if(!permission.can_producer_confirm)continue;
      out.push({productName:display(row.product_name),variant:display(row.variant_name),supplyConsent:row.producer_confirmed===true?'CONFIRMED':'AWAITING_PRODUCER',published:id(row.sku_id)&&id(row.listing_id),saleReady:false});}
     return {...status(out,30),bounded:work.length===30};
    });
   }
   if(['SELLER','FRANCHISE','DISTRIBUTOR'].includes(role)&&view==='overview'){
    panels.stock=await scoped(async()=>{
     const v=await call('list_my_city_commercial_stock_dashboard',{p_limit:20});
     if(v?.actor_id!==initial.actor||v.mode!=='test')throw Error('ACTOR');
     const lots=arr(v.lots,20),dispatch=arr(v.dispatch,20),receive=arr(v.receive,20);
     return {status:'CURRENT_SCOPED_READ',bounded:[lots,dispatch,receive].some(a=>a.length===20),rows:lots.map(stockSummary),dispatchCount:dispatch.length,receiveCount:receive.length};
    });
    if(role!=='DISTRIBUTOR')panels.orders=await scoped(async()=>{
     const operation=role==='SELLER'?'ACCEPT':'HANDOVER',v=await call('list_my_city_commercial_operations_work',{p_operation:operation,p_limit:20});
     if(v?.actor_id!==initial.actor||v.mode!=='test'||v.operation!==operation)throw Error('ACTOR');
     return status(arr(v.rows,20).map(x=>({productName:display(x.product_name_snapshot),quantity:qty(x.quantity),orderStatus:display(x.order_status),verificationStatus:display(x.verification_status)})),20);
    });
   }
   const expiryRoute='list_my_city_seller_compliance_expiries';
   if(role==='SELLER'&&view==='overview'&&enabledRoute(expiryRoute)===true){
    panels.compliance=await scoped(async()=>{
     const rows=arr(await call(expiryRoute,{p_limit:20}),20).map(row=>{
      const productName=display(row?.product_name),sellerName=display(row?.seller_name);
      const skuCode=display(row?.sku_code),documentType=display(row?.compliance_type),validUntil=row?.valid_until;
      if(!productName.trim()||!sellerName.trim()||!skuCode.trim()||!documentType.trim()||!validCalendarDate(validUntil))throw Error('EXPIRY_SHAPE');
      return {productName,sellerName,skuCode,documentType,validUntil};
     });
     return status(rows,20);
    });
   }
   // Fresh actor+role recheck after any read, including multi-call queue.
   // Coverage uses only this final read, never earlier data from a stale role.
   const lastActivations=await readActivation();
   if(!currentRole(lastActivations,role))return {role,view,status:'CAPABILITY_REVIEW_REQUIRED',panels:{}};
   if(view==='coverage'&&['SELLER','FRANCHISE'].includes(role))panels.coverage=pickupCoverage(lastActivations,role);
   fresh();return {role,view,status:'REVIEWED_READ_ONLY',panels};
  }catch(e){return {role,view,status:e.message==='STALE_SESSION'?'SESSION_CHANGED':'REVIEW_REQUIRED',panels:{}};}
 };
}
