import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const source = readFileSync(process.argv[2]);
const {mountCityCommercialStock} = await import('data:text/javascript;base64,'+source.toString('base64'));
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.isConnected=true;}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  addEventListener(){} setAttribute(){} removeAttribute(){}
  walk(){return [this,...this.children.flatMap(x=>x instanceof Element?x.walk():[])];}
}
globalThis.document={createElement:tag=>new Element(tag)};
const user='abcdef01-0000-4000-8000-000000000001';
const lot='abcdef02-0000-4000-8000-000000000001';
const row={view_scope:'OWNER',ownership_model:'ORIGINAL_OWNER',lot_code:'LOT',product_name:'नमूना',sku_code:'TEST',owner_name:'Test owner',location_name:'Test site',lot_status:'AVAILABLE',sale_scope_status:'OFFER_REVIEW_REQUIRED',quantity_received:1,recorded_available_quantity:1,reviewable_available_quantity:1,active_held_quantity:0,expired_unreleased_quantity:0,title_out_quantity:0,expires_on:null};
const baseline=process.argv[3]==='baseline';
for(const [name,ids,expected] of [
 ['single',[lot],1],['uppercase single',[lot.toUpperCase()],1],['two distinct',[lot,lot.slice(0,-1)+'2'],2],
 ['exact duplicate',[lot,lot],0],['case duplicate',[lot,lot.toUpperCase()],baseline?2:0],
 ['array identity',[[lot]],baseline?1:0],['distinct arrays same ID',[[lot],[lot]],baseline?2:0]
]){
 const panel=new Element('section'),calls=[];
 const view=mountCityCommercialStock(panel,'seller','inventory',{enabled:true,mode:'test',getSession:async()=>({user:{id:user}}),callRpc:async(method,args)=>{
   calls.push([method,args]);return {mode:'test',actor_id:user,lots:ids.map(lot_id=>({...row,lot_id})),dispatch:[],receive:[],history:[]};
 }});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,[['list_my_city_commercial_stock_dashboard',{p_limit:20}]]);
 assert.equal(panel.walk().filter(e=>e.tag==='article').length,expected,name);
 const status=panel.walk().find(e=>e.role==='status').textContent;
 assert.match(status,expected?/सर्वर के वर्तमान स्टॉक रिकॉर्ड/:/मौजूदा मात्रा की पुष्टि नहीं हुई/,name);
 view.dispose();
 console.log(name,expected);
}
