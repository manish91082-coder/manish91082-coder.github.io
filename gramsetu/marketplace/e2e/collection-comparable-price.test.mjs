import test from 'node:test';import assert from 'node:assert/strict';import {collectionComparablePrice as comparable} from '../collection-page-contract.mjs';
const row=(q,u,price,tax=0,fee=0)=>({net_quantity:q,quantity_unit:u,unit_price_minor:price,tax_per_unit_minor:tax,pickup_fee_minor:fee});
const expected=(baseLabel,minor,lessThanPaisa=false)=>({baseLabel,minor,lessThanPaisa});
test('Q34 exact equivalent kg and gram, tax included; pickup fee excluded',()=>{
 assert.deepEqual(comparable(row(250,'g',7000)),expected('किलोग्राम',28000));
 assert.deepEqual(comparable(row(500,'g',12000)),expected('किलोग्राम',24000));
 assert.deepEqual(comparable(row(.25,'kg',7000,50,99999)),expected('किलोग्राम',28200));
 assert.deepEqual(comparable(row(250,'ग्राम',7000,50,1)),expected('किलोग्राम',28200));
});
test('volume/piece separate; decimal and paisa rounding explicit',()=>{
 assert.deepEqual(comparable(row(500,'ml',5000)),expected('लीटर',10000));
 assert.deepEqual(comparable(row(.5,'लीटर',5000)),expected('लीटर',10000));
 assert.deepEqual(comparable(row(3,'piece',100)),expected('पीस',33));
 assert.deepEqual(comparable(row(8,'पीस',1)),expected('पीस',0,true));
 assert.deepEqual(comparable(row(.001,'kg',1)),expected('किलोग्राम',1000));
});
test('unsafe or incompatible units/precision/amounts never guessed',()=>{
 for(const bad of [row(1,'packet',100),row(1,'bottle',100),row(1.5,'piece',100),row(0,'g',100),row(.0001,'kg',100),row(1.0001,'kg',100),row(NaN,'g',100),row('1','kg',100),row(1,'g',-1),row(1,'g',100,-1),row(1,'kg',999999999999,1),row(.001,'g',999999999999),row(1,'<g>',100)])assert.equal(comparable(bad),null);
});
