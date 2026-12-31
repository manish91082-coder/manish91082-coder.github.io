import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const src=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const d=JSON.parse(fs.readFileSync(new URL('../catalogue-v0.5.json',import.meta.url),'utf8'));
const districts=d.district_directory.map(x=>typeof x==='string'?x:x.district);
const between=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i);return s.slice(i,j)};
const pick=(s,p)=>{const rows=s.split('\n').filter(x=>x.startsWith(p));assert.equal(rows.length,1,p);return rows[0]};
const ctx={S:{records:d.records,districts},URL};vm.createContext(ctx);
vm.runInContext([pick(src,'const esc='),pick(src,'const divFor='),pick(src,'const isCatalogueService='),pick(src,'const productRecords='),between(src,'function localityInfo','const counts='),between(src,'function catalogueProductLocality','function cards('),between(src,'const districtHindiNames = new Map([','const districtSearchKey = '),'globalThis.f={localityInfo,localityMarkup,catalogueProductLocality,catalogueDistrictLabel,productRecords,card}'].join('\n'),ctx);
const a=ctx.f,list=a.productRecords();let changed=0,hidden=0,other=0;
assert.equal(list.length,1196);assert.equal(districts.length,55);
for(const district of districts){const info=a.localityInfo(district),label=a.catalogueDistrictLabel(district);assert.equal(info.value,district);assert.equal(info.type,'district');assert.match(label,/^[\u0900-\u097f]/u);assert(label.endsWith(' · '+district));assert(a.localityMarkup(district,false).includes(label));assert(!a.localityMarkup(district,false).includes('locality-identity--compact'))}
for(const row of list){const info=a.localityInfo(row.district),html=a.catalogueProductLocality(row);
 if(row.source_reference_scope==='CATEGORY_REFERENCE'){assert(html.includes('निर्माण स्थान की पुष्टि बाकी'));assert(!html.includes('locality-scope--district'));hidden++;continue}
 if(info.type==='district'){const label=a.catalogueDistrictLabel(info.value);assert(html.includes('<span class="locality-name">'+label+'</span>'));assert(a.card(row).includes(html));changed++}
 else{const expected=a.localityMarkup(row.district,true);assert.equal(html,expected);other++}}
assert.deepEqual([changed,hidden,other],[157,150,889]);
for(const raw of [null,'','Alirajpur / Umaria','Jhabua / Mandla craft clusters','location to confirm','<img src=x onerror=alert(1)>','Nimar','Genuine unknown locality']){const info=a.localityInfo(raw);assert.notEqual(info.type,'district');assert(!a.localityMarkup(raw,true).includes('<img'))}
assert.equal(a.catalogueDistrictLabel('UNKNOWN-DISTRICT'),'UNKNOWN-DISTRICT');
assert.equal((src.match(/catalogueProductLocality\(p\)/g)||[]).length,2);
console.log('PASS Hindi locality source VM: 1196 products, 157 exact district labels, 150 hidden category references, 889 other scopes, 55 district labels; no browser or commercial assertions');
