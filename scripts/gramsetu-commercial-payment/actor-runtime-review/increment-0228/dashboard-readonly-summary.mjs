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
const currentRole=(rows,role)=>arr(rows,40).some(x=>x?.role===role&&x.capability_current===true&&id(x.activation_id));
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
  const scoped=async fn=>{try{return await fn();}catch(e){if(e.message==='STALE_SESSION')throw e;return unavailable();}};
  try{
   const panels={};
   if(role==='DELIVERY'){
    panels.coverage=await scoped(async()=>{
     const entries=arr(await call('read_my_city_commercial_delivery_status',{}),40);
     const rows=[];for(const e of entries){if(e?.admission_current!==true)continue;
      for(const c of arr(e.coverage,100)){if(c?.status!=='REVIEWED_PENDING_ROUTE'||!/^\d{6}$/.test(c.pincode))continue;
       rows.push({district:display(c.district),pincode:c.pincode,dailyCapacity:qty(c.daily_capacity),status:'REVIEWED_PENDING_ROUTE',homeDeliveryActive:false});}}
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
     for(const row of work){if(!id(row?.draft_id))throw Error('SHAPE');
      const p=await scoped(async()=>await call('read_my_city_commercial_catalogue_permissions',{p_draft:row.draft_id}));
      if(p?.draft_id!==row.draft_id||p.can_producer_confirm!==true)continue;
      out.push({productName:display(row.product_name),variant:display(row.variant_name),supplyConsent:row.producer_confirmed===true?'CONFIRMED':'AWAITING_PRODUCER',published:id(row.sku_id)&&id(row.listing_id),saleReady:false});}
     return {...status(out,30),bounded:work.length===30};
    });
   }
   if(['SELLER','FRANCHISE','DISTRIBUTOR'].includes(role)&&view==='overview'){
    panels.stock=await scoped(async()=>{
     const v=await call('list_my_city_commercial_stock_dashboard',{p_limit:20});
     if(v?.actor_id!==initial.actor||v.mode!=='test')throw Error('ACTOR');
     const lots=arr(v.lots,20),dispatch=arr(v.dispatch,20),receive=arr(v.receive,20);
     return {status:'CURRENT_SCOPED_READ',bounded:[lots,dispatch,receive].some(a=>a.length===20),rows:lots.map(x=>({productName:display(x.product_name),location:display(x.location_name),viewScope:x.view_scope==='OWNER'?'OWNER':'CUSTODY',available:qty(x.reviewable_available_quantity),held:qty(x.active_held_quantity),saleScopeStatus:display(x.sale_scope_status)})),dispatchCount:dispatch.length,receiveCount:receive.length};
    });
    if(role!=='DISTRIBUTOR')panels.orders=await scoped(async()=>{
     const operation=role==='SELLER'?'ACCEPT':'HANDOVER',v=await call('list_my_city_commercial_operations_work',{p_operation:operation,p_limit:20});
     if(v?.actor_id!==initial.actor||v.mode!=='test'||v.operation!==operation)throw Error('ACTOR');
     return status(arr(v.rows,20).map(x=>({productName:display(x.product_name_snapshot),quantity:qty(x.quantity),orderStatus:display(x.order_status),verificationStatus:display(x.verification_status)})),20);
    });
   }
   if(view==='coverage')panels.coverage=unavailable('EXACT_SERVICE_AREA_PROJECTION_NOT_ADMITTED');
   // Fresh actor+role recheck after any read, including multi-call queue. The
   // UI never renders previously received current data after revocation.
   if(!currentRole(await readActivation(),role))return {role,view,status:'CAPABILITY_REVIEW_REQUIRED',panels:{}};
   fresh();return {role,view,status:'REVIEWED_READ_ONLY',panels};
  }catch(e){return {role,view,status:e.message==='STALE_SESSION'?'SESSION_CHANGED':'REVIEW_REQUIRED',panels:{}};}
 };
}
