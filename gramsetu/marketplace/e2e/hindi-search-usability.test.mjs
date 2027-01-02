import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const src=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const catalogue=JSON.parse(fs.readFileSync(new URL('../catalogue-v0.5.json',import.meta.url),'utf8'));
const between=(s,a,b)=>{let start=s.indexOf(a),end=s.indexOf(b,start);assert(start>=0&&end>start);return s.slice(start,end)};
const pick=(s,a)=>{const v=s.split('\n').filter(z=>z.startsWith(a));assert.equal(v.length,1);return v[0]};
function testPage(params,records=catalogue.records,error=null){
 const sandbox={URLSearchParams,S:{records,districts:[...new Set(catalogue.records.map(p=>p.district).filter(Boolean))],district:'Ujjain',catalogueError:error},
  catalogueResults:list=>'<results>'+list.map(p=>p.id).join(',')+'</results>',relatedCatalogueReferences:list=>'<related>'+list.map(p=>p.id).join(',')+'</related>',catalogueRecovery:()=>'<recovery/>'};
 vm.createContext(sandbox);
 const code=[between(src,'const DIV = {','const ROLES='),pick(src,'const esc='),pick(src,'const fmt='),pick(src,'const divFor='),pick(src,'const isCatalogueService='),pick(src,'const productRecords='),pick(src,'function header('),
 between(src,'const districtHindiNames = new Map([','function catalogueDistrictLabel'),src.match(/const discoveryCategoryGroup=product=>[^;]+;/)[0],between(src,'function normalizeCatalogueQuery','function browse(r)'),between(src,'function catalogueLoading()','// These aliases label'),
 'function catalogueDistrictLabel(d){return districtHindiNames.get(d)||d;}','globalThis.r=searchPage({params:new URLSearchParams('+JSON.stringify(params)+')});'].join('\n');
 vm.runInContext(code,sandbox);return sandbox.r;
}
const query=q=>testPage('q='+encodeURIComponent(q)), ids=html=>(html.match(/<results>(.*?)<\/results>/)?.[1]||'').split(',').filter(Boolean);
const orange=ids(query('संतरा')),inflected=ids(query('संतरे'));
assert.equal(orange.length,14);assert.deepEqual(orange,inflected);assert(orange.includes('MP-0001'));assert(!orange.includes('MP-0002'));
assert.deepEqual(ids(query('संतरा रस')),ids(query('संतरे रस')));
assert.equal(ids(query('संतरेखा')).length,0);
assert(query('unmatched-reference-764').includes('<h1>कोई उत्पाद-संदर्भ नहीं मिला</h1>'));
assert(query('MP-0001').includes('<h1>आपकी खोज के नतीजे</h1>'));
assert.deepEqual(ids(query('MP-०००१')),ids(query('MP-0001')));
for(const q of ['district=NONEXISTENT','division=NONEXISTENT']) {
 const html=testPage(q);assert(html.includes('data-invalid-search-scope'));assert(html.includes('<h1>आपकी खोज के नतीजे</h1>'));assert.equal(ids(html).length,0);
}
assert(testPage('q=unmatched',[]).includes('कैटलॉग खुल रहा है'));
assert(testPage('q=unmatched',[],'error').includes('<recovery/>'));
const service=catalogue.records.find(p=>p.kind==='service'||p.category_group==='services');assert(service);assert.equal(ids(query(service.id)).length,0);assert(query(service.id).includes('<h1>कोई उत्पाद-संदर्भ नहीं मिला</h1>'));
console.log('PASS Hindi static reference search source VM: inflections, distinct empty heading, scope/loading/error and service exclusion; no browser/commercial assertions');
