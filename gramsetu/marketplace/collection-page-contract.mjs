// Detached shared pure contract; no host activation or network at import.
export const COLLECTION_PAGE_RPC='list_city_commercial_pickup_collection_page';
export const COLLECTION_PAGE_PATH='/api/gramsetu/rpc/guest/'+COLLECTION_PAGE_RPC;
const PIN=/^[1-9][0-9]{5}$/,HEX=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const OPAQUE=/^v1\.[A-Za-z0-9_-]{100,180}\.[A-Za-z0-9_-]{43}$/;
const C={ALL:['VILLAGE_NONFOOD','VILLAGE_FOOD','VILLAGE_COW_BASED','MP_FOOD_SPECIALTY','MP_ART_HANDLOOM'],VILLAGE_ORIGIN:['VILLAGE_NONFOOD','VILLAGE_FOOD','VILLAGE_COW_BASED','MP_ART_HANDLOOM'],MP_LOCAL_FOOD:['MP_FOOD_SPECIALTY'],MP_ART_HANDLOOM:['MP_ART_HANDLOOM'],VILLAGE_COW_BASED:['VILLAGE_COW_BASED']};
const O={ANY:['GROWN','HARVESTED','MADE','PROCESSED','PACKED','ASSEMBLED'],GROWN:['GROWN'],MADE_OR_PROCESSED:['MADE','PROCESSED'],PACKED:['PACKED']};
const fields=['p_pin','p_collection','p_mode','p_search','p_origin','p_cursor','p_limit'];
const card=['id','revision','mode','sale_model','category_class','unit_price_minor','tax_per_unit_minor','pickup_fee_minor','max_quantity','product_name','sku_code','net_quantity','quantity_unit','public_name','district','village','activity_claim','location_name'];
const own=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const label=(v,max=200)=>typeof v==='string'&&v.length>=1&&Array.from(v).length<=max&&!/[\u0000-\u001f\u007f<>]/.test(v)&&v===v.toWellFormed();
const fail=()=>{throw Error('COLLECTION_PAGE_CONTRACT_DENIED');};
export const emptyCollectionPage=()=>({offers:[],limited:false,next_cursor:null});
export function validateCollectionPageArgs(a,mode){
 if(!own(a,fields)||!['test','live'].includes(mode)||a.p_mode!==mode||typeof a.p_pin!=='string'||!PIN.test(a.p_pin)||!Object.hasOwn(C,a.p_collection)||!Object.hasOwn(O,a.p_origin)||a.p_origin!=='ANY'&&!['VILLAGE_ORIGIN','VILLAGE_COW_BASED'].includes(a.p_collection)||!integer(a.p_limit,1,20)||typeof a.p_search!=='string'||Array.from(a.p_search).length>120||/[\u0000-\u001f\u007f]/.test(a.p_search)||a.p_search!==a.p_search.toWellFormed()||!(a.p_cursor===null||typeof a.p_cursor==='string'&&OPAQUE.test(a.p_cursor)))fail();
 const q=a.p_search.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
 if(Array.from(q).length>120||q.split(' ').length>8)fail();
 return Object.fromEntries(fields.map(k=>[k,a[k]])); // canonical SQL owns normalization/cursor derivation
}
function validateResult(v,a,opaque){
 if(!own(v,['offers','limited','next_cursor'])||!Array.isArray(v.offers)||v.offers.length>a.p_limit||typeof v.limited!=='boolean'||v.limited!==Boolean(v.next_cursor)||!(v.next_cursor===null||typeof v.next_cursor==='string'&&(opaque?OPAQUE:HEX).test(v.next_cursor)))fail();
 const ids=new Set();
 for(const row of v.offers){
  if(!own(row,card)||typeof row.id!=='string'||!UUID.test(row.id)||ids.has(row.id)||row.mode!==a.p_mode||!C[a.p_collection].includes(row.category_class)||a.p_mode==='live'&&!['VILLAGE_NONFOOD','MP_ART_HANDLOOM'].includes(row.category_class)||!O[a.p_origin].includes(row.activity_claim)||!['INDEPENDENT_SELLER_ONLINE','FRANCHISE_RETAIL_OWNED'].includes(row.sale_model)||!integer(row.revision,1,Number.MAX_SAFE_INTEGER)||!integer(row.unit_price_minor,1,999999999999)||!integer(row.tax_per_unit_minor,0,999999999999)||!integer(row.pickup_fee_minor,0,999999999999)||!integer(row.max_quantity,1,100)||typeof row.net_quantity!=='number'||!Number.isFinite(row.net_quantity)||row.net_quantity<=0||row.net_quantity>999999999.999||!['product_name','sku_code','quantity_unit','public_name','district','village','location_name'].every(k=>label(row[k])))fail();
  ids.add(row.id);
 }
 if(v.next_cursor!==null&&v.next_cursor===a.p_cursor)fail(); // never loop a stale page token
 if(new TextEncoder().encode(JSON.stringify(v)).length>65536)fail();
 return v;
}

export const validateCollectionPageResult=(v,a)=>validateResult(v,a,true);
export const validateCanonicalCollectionPageResult=(v,a)=>validateResult(v,a,false);

// Q34 / benchmark A03: price for comparable measured quantity, not delivery
// quote. Only exact supported unit labels; integer paise arithmetic avoids
// float rounding and incompatible unit guesses. Pickup fee is never included.
const measuredUnits=new Map();
for(const [names,factor,baseLabel] of [
 [['g','gram','grams','ग्राम'],1000n,'किलोग्राम'],
 [['kg','kilogram','kilograms','किग्रा','किलोग्राम'],1n,'किलोग्राम'],
 [['ml','millilitre','milliliter','मिलीलीटर'],1000n,'लीटर'],
 [['l','litre','liter','लीटर'],1n,'लीटर'],
 [['piece','pieces','पीस'],1n,'पीस'],
])for(const name of names)measuredUnits.set(name,{factor,baseLabel});
export function collectionComparablePrice(row){
 if(!row||typeof row.quantity_unit!=='string'||typeof row.net_quantity!=='number'||!Number.isFinite(row.net_quantity)||row.net_quantity<=0||row.net_quantity>999999999.999||!integer(row.unit_price_minor,1,999999999999)||!integer(row.tax_per_unit_minor,0,999999999999))return null;
 const unit=measuredUnits.get(row.quantity_unit.normalize('NFKC').trim().toLowerCase());if(!unit)return null;
 const q=String(row.net_quantity);if(!/^\d+(?:\.\d{1,3})?$/.test(q)||unit.baseLabel==='पीस'&&!Number.isSafeInteger(row.net_quantity))return null;
 const [whole,fraction='']=q.split('.'),quantityMilli=BigInt(whole)*1000n+BigInt(fraction.padEnd(3,'0'));
 const packMinor=BigInt(row.unit_price_minor)+BigInt(row.tax_per_unit_minor);
 if(quantityMilli<=0n||packMinor>999999999999n)return null;
 const numerator=packMinor*unit.factor*1000n;
 const rounded=(numerator+quantityMilli/2n)/quantityMilli;
 if(rounded>999999999999n)return null;
 return {baseLabel:unit.baseLabel,minor:Number(rounded),lessThanPaisa:rounded===0n};
}
