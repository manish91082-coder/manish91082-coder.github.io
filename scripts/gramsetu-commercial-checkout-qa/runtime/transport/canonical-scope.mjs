// REVIEW-ONLY static canonical RPC policy. No host calls or repository changes.
import {createHash} from 'node:crypto';
import {SIGNATURES} from './canonical-signatures.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{64}$/;
const GUEST=new Set(['list_city_commercial_pickup_offers','list_city_commercial_pickup_collection_offers']);
// Checkout guest role has only this independently reviewed scope-wrapper EXECUTE.
export const GUEST_COLLECTION_SQL='SELECT gs_qa_guest.list_test_collection($1::text,$2::text,$3::text,$4::integer) AS value';
const PRIVATE=new Set(['current_auth_user_id','read_my_city_commercial_enrollments','list_my_city_commercial_orders','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','read_my_city_commercial_cancel','request_my_city_commercial_cancel','list_my_city_commercial_operations_work','accept_city_commercial_pickup_order']);
const PROVISION=new Set(['current_auth_user_id','read_my_city_commercial_enrollments','submit_city_commercial_enrollment','activate_my_city_commercial_buyer','review_registration','attest_city_commercial_business_role','bind_city_commercial_pending_role','activate_city_commercial_business_role','dispatch_city_inventory_custody','receive_city_inventory_custody']);
const MUTATIONS=new Set(['submit_my_city_commercial_pickup','request_my_city_commercial_cancel','accept_city_commercial_pickup_order','submit_city_commercial_enrollment','activate_my_city_commercial_buyer','review_registration','attest_city_commercial_business_role','bind_city_commercial_pending_role','activate_city_commercial_business_role','dispatch_city_inventory_custody','receive_city_inventory_custody']);
const COLLECTIONS=new Set(['ALL','VILLAGE_ORIGIN','MP_LOCAL_FOOD','MP_ART_HANDLOOM']);
const isObject=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const uuid=x=>typeof x==='string'&&UUID.test(x);
const sameKeys=(x,k)=>isObject(x)&&Object.keys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p));
const assert=x=>{if(!x)throw Object.assign(Error('QA_SCOPE_DENIED'),{code:'42501'});};
const bounded=(v,max)=>Buffer.byteLength(JSON.stringify(v))<=max;
function jsonValue(v,d=0){
 if(d>8)return false;
 if(v===null||typeof v==='boolean')return true;
 if(typeof v==='number')return Number.isFinite(v)&&Math.abs(v)<=1e12;
 if(typeof v==='string')return v.length<=2048&&!v.includes('\0');
 if(Array.isArray(v))return v.length<=100&&v.every(x=>jsonValue(x,d+1));
 return isObject(v)&&Object.keys(v).length<=80&&Object.keys(v).every(k=>k.length<=100&&!['__proto__','constructor','prototype'].includes(k)&&jsonValue(v[k],d+1));
}
function normalized(v){
 if(Array.isArray(v))return v.map(normalized);
 if(isObject(v))return Object.fromEntries(Object.keys(v).sort().map(k=>[k,normalized(v[k])]));
 return v;
}
export function scopePlanHash(plan){assert(isObject(plan)&&jsonValue(plan)&&bounded(plan,65536));return createHash('sha256').update(JSON.stringify(normalized(plan))).digest('hex');}
function checkedArgs(name,args){
 const r=SIGNATURES[name];assert(r&&sameKeys(args,r.keys)&&bounded(args,16384)&&jsonValue(args));
 return r.keys.map((k,i)=>{
  const v=args[k],t=r.types[i];
  if(t==='uuid')assert(uuid(v));
  else if(t==='boolean')assert(typeof v==='boolean');
  else if(t==='text')assert(typeof v==='string'&&v.length<=256);
  else if(t==='integer'||t==='numeric')assert(Number.isSafeInteger(v)&&v>=1&&v<=100);
  else if(t==='uuid[]')assert(Array.isArray(v)&&v.length<=20&&v.every(uuid));
  else if(t==='jsonb'){assert(isObject(v));return JSON.stringify(v);}
  else assert(false);
  if(k.endsWith('_sha256'))assert(SHA.test(v));
  if(k==='p_confirmed')assert(v===true);
  return v;
 });
}
const QUOTE=['offer_scope_id','revision','mode','terms_sha256','listing_id','sku_id','sku_code','product_name','seller_name','seller_id','sale_model','seller_of_record_id','stock_owner_id','invoice_issuer_id','refund_owner_id','pickup_approval_id','pickup_location_id','pickup_site_name','pickup_slot_id','pickup_partner_id','pin','opens_at','closes_at','quantity','currency','unit_price_minor','subtotal_minor','tax_minor','pickup_fee_minor','total_minor'];
function quoteOkay(q,p){
 return sameKeys(q,QUOTE)&&jsonValue(q)&&q.mode==='test'&&q.offer_scope_id===p.offerId&&q.pickup_slot_id===p.slotId&&q.pin==='456001'&&q.quantity===1&&q.currency==='INR'&&q.sale_model==='INDEPENDENT_SELLER_ONLINE'&&['seller_id','seller_of_record_id','stock_owner_id','invoice_issuer_id','refund_owner_id'].every(k=>q[k]===p.sellerOrg)&&q.terms_sha256===p.termsSha&&q.unit_price_minor===2500&&q.subtotal_minor===2500&&q.tax_minor===0&&q.pickup_fee_minor===500&&q.total_minor===3000&&Number.isSafeInteger(q.revision)&&q.revision>0&&['listing_id','sku_id','pickup_approval_id','pickup_location_id','pickup_partner_id'].every(k=>uuid(q[k]))&&['sku_code','product_name','seller_name','pickup_site_name','opens_at','closes_at'].every(k=>typeof q[k]==='string'&&q[k].length<=250);
}
function resultCheck(v){assert(jsonValue(v)&&bounded(v,64000));return v;}
// Plan is a server-reviewed, immutable stage packet, NEVER browser input.
// Order IDs added only upon independent canonical readback by orchestrator.
export function createCanonicalScope({stage,plan}={}){
 assert(['CHECKOUT','PROVISION'].includes(stage)&&isObject(plan)&&plan.mode==='test'&&plan.pin==='456001'&&SHA.test(plan.reviewSha||'')&&isObject(plan.actors));
 const roles=Object.entries(plan.actors);
 assert(roles.length>=2&&roles.length<=8&&roles.every(([k,v])=>['BUYER','OUTSIDER','SELLER','PRODUCER','FRANCHISE','VERIFIER','OPS','RECEIVER'].includes(k)&&uuid(v))&&new Set(roles.map(x=>x[1])).size===roles.length);
 const p=structuredClone(plan),actorRole=id=>roles.find(x=>x[1]===id)?.[0];
 if(stage==='CHECKOUT')assert(['BUYER','OUTSIDER','SELLER'].every(k=>uuid(p.actors[k]))&&uuid(p.offerId)&&uuid(p.slotId)&&uuid(p.sellerOrg)&&SHA.test(p.termsSha||'')&&Array.isArray(p.orderIds)&&p.orderIds.length<=2&&p.orderIds.every(uuid)&&new Set(p.orderIds).size===p.orderIds.length);
 // Provisioning is an independent fixture-runner stage with one exact approved
 // actor+method+payload per commit. No generic browser admission.
 if(stage==='PROVISION'){
  assert(isObject(p.action)&&PROVISION.has(p.action.method)&&actorRole(p.action.actor)&&isObject(p.action.args));
  checkedArgs(p.action.method,p.action.args);
  const a=p.action.args,r=actorRole(p.action.actor);
  if(p.action.method==='submit_city_commercial_enrollment')assert(['BUYER','PRODUCER','SELLER','FRANCHISE'].includes(a.p_role)&&a.p_role===(r==='OUTSIDER'?'BUYER':r));
  if(p.action.method==='review_registration')assert(r==='VERIFIER'&&a.p_event_type==='STARTED_REVIEW'&&a.p_decision_code==='REVIEW_STARTED'||r==='VERIFIER'&&a.p_event_type==='APPROVED_IN_PRINCIPLE'&&a.p_decision_code==='PRELIMINARY_REVIEW_PASSED');
  if(p.action.method==='attest_city_commercial_business_role')assert(r==='VERIFIER');
  if(['bind_city_commercial_pending_role','activate_city_commercial_business_role'].includes(p.action.method))assert(r==='OPS');
  if(p.action.method==='activate_my_city_commercial_buyer')assert(['BUYER','OUTSIDER'].includes(r));
  if(p.action.method==='dispatch_city_inventory_custody')assert(r==='SELLER'&&a.p_quantity===1);
  if(p.action.method==='receive_city_inventory_custody')assert(r==='RECEIVER'&&a.p_received_quantity===1&&a.p_received_intact===true);
 }
 return Object.freeze({
  select({lane,name,args,verifiedActor}){
   assert(typeof name==='string'&&Object.hasOwn(SIGNATURES,name));
   if(lane==='guest'){
    assert(stage==='CHECKOUT'&&GUEST.has(name)&&verifiedActor===undefined);
    checkedArgs(name,args);
    assert(/^[1-9][0-9]{5}$/.test(args.p_pin)&&args.p_limit<=20);
    const collection=name==='list_city_commercial_pickup_offers'?'ALL':args.p_collection;
    assert(COLLECTIONS.has(collection)&&(name==='list_city_commercial_pickup_offers'||args.p_mode==='test'));
    if(args.p_pin!==p.pin)return {immediate:name==='list_city_commercial_pickup_offers'?[]:{offers:[],limited:false}};
    return {sql:GUEST_COLLECTION_SQL,params:[p.pin,collection,'test',args.p_limit],mutation:false,
     result(v){
      resultCheck(v);assert(sameKeys(v,['offers','limited'])&&Array.isArray(v.offers)&&v.limited===false&&v.offers.every(o=>o&&o.mode==='test'));
      const offers=v.offers.filter(o=>o.id===p.offerId);
      assert(offers.length<=1&&offers.every(o=>o.unit_price_minor===2500&&o.tax_per_unit_minor===0&&o.pickup_fee_minor===500));
      return name==='list_city_commercial_pickup_offers'?offers:{offers,limited:false};
     }};
   }
   assert(lane==='private'&&actorRole(verifiedActor));
   const r=actorRole(verifiedActor),spec=SIGNATURES[name],params=checkedArgs(name,args);
   if(stage==='PROVISION'){
    assert(PROVISION.has(name)&&p.action.method===name&&p.action.actor===verifiedActor&&JSON.stringify(normalized(args))===JSON.stringify(normalized(p.action.args)));
    return {sql:spec.sql,params,mutation:MUTATIONS.has(name),result(v){resultCheck(v);if(spec.result==='uuid')assert(uuid(v));if(name==='current_auth_user_id')assert(v===verifiedActor);return v;}};
   }
   assert(PRIVATE.has(name));
   const buyer=r==='BUYER'||r==='OUTSIDER',seller=r==='SELLER';
   if(name==='current_auth_user_id'||name==='read_my_city_commercial_enrollments')assert(buyer||seller);
   else if(name==='list_my_city_commercial_orders')assert(buyer&&args.p_limit<=50);
   else if(name==='list_my_city_commercial_pickup_slots')assert(buyer&&args.p_scope===p.offerId);
   else if(name==='read_my_city_commercial_pickup_quote')assert(buyer&&args.p_scope===p.offerId&&args.p_slot===p.slotId&&args.p_quantity===1);
   else if(name==='submit_my_city_commercial_pickup')assert(r==='BUYER'&&args.p_scope===p.offerId&&args.p_slot===p.slotId&&args.p_quantity===1&&quoteOkay(args.p_reviewed_quote,p));
   else if(name==='read_my_city_commercial_cancel')assert(buyer&&p.orderIds.includes(args.p_order));
   else if(name==='request_my_city_commercial_cancel')assert(r==='BUYER'&&p.orderIds.includes(args.p_order)&&args.p_reason==='CHANGED_MIND');
   else if(name==='list_my_city_commercial_operations_work')assert(seller&&args.p_operation==='ACCEPT'&&args.p_limit<=20);
   else if(name==='accept_city_commercial_pickup_order')assert(seller&&p.orderIds.includes(args.p_order_id));
   return {sql:spec.sql,params,mutation:MUTATIONS.has(name),result(v){
    resultCheck(v);
    if(name==='current_auth_user_id')assert(v===verifiedActor);
    else if(name==='read_my_city_commercial_enrollments')assert(Array.isArray(v)&&v.length<=50);
    else if(name==='list_my_city_commercial_orders'){assert(Array.isArray(v)&&v.every(x=>x&&x.mode==='test'));return v.filter(x=>p.orderIds.includes(x.order_id)&&x.seller_of_record_id===p.sellerOrg);}
    else if(name==='list_my_city_commercial_pickup_slots'){assert(Array.isArray(v)&&v.every(x=>x&&uuid(x.slot_id)));return v.filter(x=>x.slot_id===p.slotId);}
    else if(name==='read_my_city_commercial_pickup_quote')assert(v===null||quoteOkay(v,p));
    else if(name==='submit_my_city_commercial_pickup')assert(uuid(v));
    else if(name==='read_my_city_commercial_cancel')assert(v===null||isObject(v));
    else if(name==='request_my_city_commercial_cancel')assert(v==='CANCELLED'||v==='CANCEL_REQUESTED');
    else if(name==='list_my_city_commercial_operations_work'){assert(isObject(v)&&v.actor_id===verifiedActor&&v.mode==='test'&&v.operation==='ACCEPT'&&Array.isArray(v.rows));return {...v,rows:v.rows.filter(x=>x&&p.orderIds.includes(x.order_id))};}
    else if(name==='accept_city_commercial_pickup_order')assert(v===args.p_order_id);
    return v;
   }};
  }
 });
}
export const FIRST_GUEST=Object.freeze([...GUEST]),FIRST_PRIVATE=Object.freeze([...PRIVATE]),FIXTURE_PROVISION=Object.freeze([...PROVISION]);
