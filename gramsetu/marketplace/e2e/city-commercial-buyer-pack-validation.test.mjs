import test from 'node:test';
import assert from 'node:assert/strict';
import {comparablePackPrice, validOffer} from '../city-commercial-buyer.js';
const card={id:'22222222-2222-4222-8222-222222222222',mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',product_name:'परीक्षण उत्पाद',public_name:'परीक्षण विक्रेता',net_quantity:250,quantity_unit:'ग्राम',unit_price_minor:7000,tax_per_unit_minor:50,pickup_fee_minor:500,max_quantity:1};
test('actual buyer predicate keeps declared valid canonical packs and sale model',()=>{
 for(const row of [card,{...card,net_quantity:.001,quantity_unit:'kg'},{...card,net_quantity:999999999.999,quantity_unit:'ग्राम'},{...card,net_quantity:1,quantity_unit:'पैक'},{...card,net_quantity:1,quantity_unit:'packet'},{...card,net_quantity:1,quantity_unit:'piece',sale_model:'FRANCHISE_RETAIL_OWNED'}])assert.equal(validOffer(row),true);
});
test('missing/invalid pack quantity and malformed labels deny before any card',()=>{
 for(const q of [undefined,null,'250',0,-1,NaN,Infinity,.0001,1.0001,1000000000])assert.equal(validOffer({...card,net_quantity:q}),false);
 for(const key of ['product_name','public_name','quantity_unit']){
  for(const value of [undefined,null,7,'',' ','\n','invalid\u0000','<tag>','\ud800','a'.repeat(key==='quantity_unit'?201:301)])assert.equal(validOffer({...card,[key]:value}),false, key);
 }
 assert.equal(validOffer(null),false);
});
test('existing canonical permission-independent price, sale model, quantity gates unchanged',()=>{
 for(const bad of [{id:'not-id'},{sale_model:'INVENTORY_OVERRIDE'},{unit_price_minor:0},{unit_price_minor:1.1},{tax_per_unit_minor:-1},{pickup_fee_minor:NaN},{max_quantity:0},{max_quantity:101}])assert.equal(validOffer({...card,...bad}),false);
});

test('comparison bases preserve integer paise and omit ambiguous or redundant units',()=>{
 for(const [net_quantity,quantity_unit,price,expected] of [
  [250,'ग्राम',7000,'प्रति 100 ग्राम ₹28.00'],
  [0.5,'kg',7000,'प्रति 100 ग्राम ₹14.00'],
  [250,' ML ',8000,'प्रति 100 मिलीलीटर ₹32.00'],
  [1,'लीटर',12001,'प्रति 100 मिलीलीटर ₹12.00'],
  [200,'g',1,'प्रति 100 ग्राम ₹0.01'],
  [201,'g',1,'प्रति 100 ग्राम ₹0.01 से कम'],
  [3,'piece',10000,'प्रति पीस ₹33.33'],
  [100,'ग्राम',7000,''],
  [1,'piece',2500,''],
  [1.5,'piece',2500,''],
  [250,'मिश्रित',2500,''],
 ]){
  assert.equal(comparablePackPrice({...card,net_quantity,quantity_unit},price),expected);
 }
});

test('offer identity requires a scalar UUID before comparing prices', () => {
  assert.equal(validOffer(card), true);
  for (const id of [[card.id], [[card.id]], [], {}, null]) {
    assert.equal(validOffer({...card, id}), false);
  }
});
