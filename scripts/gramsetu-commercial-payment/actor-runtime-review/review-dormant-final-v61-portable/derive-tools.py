#!/usr/bin/env python3
"""V6.1 tool derivative from exact frozen V6.0. Requires final reviewed combined application source and externally supplied byte receipt."""
import pathlib,sys,re,json,hashlib
repo=pathlib.Path(sys.argv[1]);source=pathlib.Path(sys.argv[2]);receipt=json.loads(pathlib.Path(sys.argv[3]).read_text());out=pathlib.Path(sys.argv[4]);out.mkdir()
H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
N=['rich-offer-preview.mjs','rich-reverse-cost-read.mjs']
F=['RICH_CITY_OFFER_PREVIEW_UI_BUILD','RICH_CITY_REVERSE_COST_READ_UI_BUILD']
D=[*N,'city-commercial-support.js']
assert set(receipt)==set(D)
for n in D:
 assert re.fullmatch('[0-9a-f]{64}',receipt[n]) and H(source/n)==receipt[n],n
assert receipt[N[0]]=='2aa0cbbea4352824bda9fa3eab6575bf00ed02ca4af6e3f8d7d3b7552e27a1cd'
assert receipt[N[1]]=='4ccf2fdbca4507fd0a6b732ac6bc4b14875c2ce19ec650309a1d6d6520d0c6ae'
def one(s,a,b):
 assert s.count(a)==1,(a,s.count(a));return s.replace(a,b,1)
def ver(s):return s.replace('V6_0','V6_1').replace('V6.0','V6.1').replace('v6_0','v6_1').replace('v6-0','v6-1')
def save(name,s):
 p=out/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(s)
def prior(name):return (repo/name).read_text()
prefix='scripts/'
oldpack=prefix+'package_gramsetu_rich_city_closed_v6_0.py';pack=ver(oldpack)
s=ver(prior(oldpack))
s=one(s,"    'RICH_CITY_POS_REVIEW_UI_BUILD',","    'RICH_CITY_POS_REVIEW_UI_BUILD',\n"+''.join("    '"+f+"',\n" for f in F).rstrip())
s=one(s,'len(modules)==138 and len(assets)==14 and len(names)==152','len(modules)==140 and len(assets)==14 and len(names)==154')
s=one(s,"('rich-pos-reviewed-client.mjs', '4dbf335d810f98f264107a714d93df37517d4062e263e1ea4a1e9adb6dafb29b')]:","('rich-pos-reviewed-client.mjs', '4dbf335d810f98f264107a714d93df37517d4062e263e1ea4a1e9adb6dafb29b'), "+', '.join(repr((n,receipt[n])) for n in D)+']:' )
save(pack,s)
name=prefix+'rich-city-closed-source-allowlist-v6-0.json';v=json.loads(prior(name));v['version']='GS_RICH_CLOSED_REVIEW_V6_1';assert len(v['modules'])==138 and not set(N)&set(v['modules']);v['modules']=sorted(v['modules']+N);save(ver(name),json.dumps(v,indent=2)+'\n')
name=prefix+'verify_gramsetu_reviewed_v6_0_source.py';s=prior(name)
s=one(s,"PIN='scripts/reviewed-gramsetu-v6-0-source.inventory'","PIN='scripts/reviewed-gramsetu-v6-1-source.inventory'")
s=one(s,'SINGLE={','SINGLE={\n'+repr(pack)+','+repr(ver(name))+','+repr(ver(prefix+'rich-city-closed-source-allowlist-v6-0.json'))+','+repr(ver(prefix+'test_gramsetu_rich_city_closed_v6_0.py'))+",'scripts/reviewed-gramsetu-v6-0-source.inventory',")
s=one(s,'def included(n):','def included(n):\n if any(n.startswith(\'scripts/gramsetu-commercial-payment/actor-runtime-review/\'+p+\'/\') for p in (\'review-e12-v60-cart-228657-portable\',\'review-q12-owner-recovery-228-portable\',\'review-reverse-cost-rich-228657-portable\',\'review-v60-exact2286-closure-proof\',\'review-dormant-final-v61-portable\')):return True')
s=s.replace('GS_REVIEWED_V6_0_SOURCE_INVENTORY_V1','GS_REVIEWED_V6_1_SOURCE_INVENTORY_V1').replace('V6_0_SOURCE_MISMATCH','V6_1_SOURCE_MISMATCH').replace('missing V6.0 verification','missing V6.1 verification').replace('PASS exact V6.0 trigger','PASS exact V6.1 trigger')
save(ver(name),s)
name=prefix+'test_gramsetu_rich_city_closed_v6_0.py';s=ver(prior(name))
s=s.replace('package_gramsetu_rich_city_closed_v5_9 as historical','package_gramsetu_rich_city_closed_v6_0 as historical')
s=s.replace('rich-city-closed-source-allowlist-v5-9.json','rich-city-closed-source-allowlist-v6-0.json').replace('HISTORICAL-V5-9-ALLOWLIST.json','HISTORICAL-V6-0-ALLOWLIST.json')
s=s.replace('),41)', '),43)').replace('),152)', '),154)').replace('),153)', '),155)')
s=s.replace("['RICH_CITY_MIXED_NATIVE_V2_UI_BUILD', 'RICH_CITY_POS_REVIEW_UI_BUILD']",repr(F))
# Only module delta comparison uses new set; preserve old mutation cases.
s=one(s,"self.assertEqual(diff,set(['rich-mixed-native-v2.mjs', 'rich-pos-reviewed-client.mjs']))","self.assertEqual(diff,set("+repr(N)+"))")
s=one(s,"for n,name in enumerate(['rich-mixed-native-v2.mjs', 'rich-pos-reviewed-client.mjs']):","for n,name in enumerate("+repr(D)+"+['rich-mixed-native-v2.mjs', 'rich-pos-reviewed-client.mjs']):")
s=one(s,"for name in ['rich-mixed-native-v2.mjs', 'rich-pos-reviewed-client.mjs']+","for name in "+repr(N)+"+['rich-mixed-native-v2.mjs', 'rich-pos-reviewed-client.mjs']+")
save(ver(name),s)
base='gramsetu/marketplace/e2e/'
name=base+'rich-city-closed-v6-0-routes.cjs';s=ver(prior(name))
s=s.replace('names.length,152','names.length,154').replace('flags.length,41','flags.length,43').replace('Set(flags).size,41','Set(flags).size,43')
s=one(s,"for(const n of ['RICH_CITY_POS_REVIEW_UI_BUILD'","for(const n of ['"+F[0]+"','"+F[1]+"','RICH_CITY_COMPLAINT_PHOTO_UI_BUILD','RICH_CITY_POS_REVIEW_UI_BUILD'")
s=one(s,"'/workspace/finance/settlements',","'/workspace/finance/settlements','/workspace/ops/orders',")
s=one(s,'[data-rich-pos-reviewed],','[data-rich-pos-reviewed],[data-rich-offer-preview],[data-rich-reverse-cost-read],[data-private-complaint-photo-recovery],')
save(ver(name),s)
name=base+'rich-city-saved-address-v6-0-packaged-dormant.cjs';save(ver(name),ver(prior(name)))
print('PASS exact reviewed V6.1 tool generation; 43 flags, 154 assets, old V6.0 tooling unchanged')
