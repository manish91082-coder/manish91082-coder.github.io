from pathlib import Path
import hashlib,difflib,os
root=Path(os.environ['GS_SOURCE_ROOT'])/'gramsetu/marketplace'
out=Path(__file__).parent
mods={}
def derive(name,fn):
 s=(root/name).read_text();n=fn(s);assert n!=s;mods[name]=(s,n)
def replace(s,old,new):
 assert s.count(old)==1,old[:50];return s.replace(old,new)
def shell(s):
 s=replace(s,"import {mountCityCommercialStock} from './city-commercial-stock.js';","import {mountCityCommercialStock} from './city-commercial-stock.js';\nimport {admitTitleScope,titleScopeCurrent,mountFranchiseTitle} from './city-franchise-title-test.js';")
 s=replace(s,' let homeMounts=[];',""" const titlePaths=['/workspace/ops/franchise-title-finance','/workspace/ops/franchise-title-ops'];
 let titleViews=new Map();
 // Requested route is not authority. Build/session and a fresh native role,
 // actor, exact packet/review/session ADMIT must all verify before any label.
 async function titleAdmission(path,view){
  const approval=localBuild.RICH_CITY_FRANCHISE_TITLE_UI_BUILD??null,b=RICH_CITY_BUILD;
  if(!privateAllowed()||!actorValid(view?.actor)||!titlePaths.includes(path)||!approval||Object.keys(approval).sort().join(',')!=='mode,origin,reviewSha256,routeManifestSha256,sourceSha,version'||approval.version!=='GS_RICH_FRANCHISE_TITLE_UI_V2'||approval.mode!=='test'||b?.mode!=='test'||b?.rpcMode!=='same_origin_village_city_v8'||approval.origin!==location.origin||!/^https:\\/\\/[a-z0-9-]+\\.invalid$/.test(location.origin)||approval.origin!==b.origin||approval.sourceSha!==b.sourceSha||approval.routeManifestSha256!==b.routeManifestSha256||!sha64(approval.reviewSha256))return null;
  const isCurrent=()=>current===view&&!document.hidden&&privateAllowed(),roleIntent=path===titlePaths[0]?'FINANCE':'OPS';
  async function send(role,op,args,scope){if(!isCurrent()||(await view.config.getSession())?.user?.id!==view.actor)throw Error('TITLE_DENIED');
   const r=await fetch('/api/gramsetu/local-test/franchise-title/'+role+'/'+op,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','x-gramsetu-expected-actor':view.actor,...(scope?{'x-gramsetu-title-scope':scope}:{})},body:JSON.stringify(args)});
   if(!r.ok||!isCurrent()||r.headers.get('content-type')?.split(';')[0].trim()!=='application/json'||!r.body)throw Error('TITLE_DENIED');
   const reader=r.body.getReader();let count=0,text='';const decoder=new TextDecoder('utf-8',{fatal:true});try{while(true){const x=await reader.read();if(x.done)break;count+=x.value.byteLength;if(count>1024)throw Error('TITLE_DENIED');text+=decoder.decode(x.value,{stream:true});}text+=decoder.decode();}catch(e){await reader.cancel().catch(()=>{});throw e;}
   if(!isCurrent()||(await view.config.getSession())?.user?.id!==view.actor)throw Error('TITLE_DENIED');return JSON.parse(text);
  }
  return admitTitleScope({enabled:true,mode:'test',actor:view.actor,path,isCurrent,getSession:view.config.getSession,admit:p=>{if(p!==path)throw Error('TITLE_DENIED');return send(roleIntent,'ADMIT',{});},request:(v,op,args)=>{if(v.path!==path||v.actor!==view.actor||v.role!==roleIntent||!sha64(v.scopeSha256))throw Error('TITLE_DENIED');const allowed=v.role==='FINANCE'?['CONFIRM_PAID_REVIEW']:['APPROVE_RETAIL','CONVERT_TITLE'];const keys=Object.keys(args||{}).sort().join(',');if(op==='READ'?keys!=='':op==='ACK'?keys!=='operation,requestId'||!allowed.includes(args.operation)||!actorValid(args.requestId):!allowed.includes(op)||keys!=='confirmed,requestId'||args.confirmed!==true||!actorValid(args.requestId))throw Error('TITLE_DENIED');return send(v.role,op,args,v.scopeSha256);}});
 }
 let homeMounts=[];""")
 s=replace(s,"packetPending=new Set();e08CashClient=null;","packetPending=new Set();titleViews=new Map();e08CashClient=null;")
 needle="if(['seller','franchise','distributor'].includes(id)){const target="
 s=replace(s,needle,"if(id==='ops')for(const path of titlePaths){const view=titleViews.get(path);if(titleScopeCurrent(view))card.append(link(path,view.role==='FINANCE'?'आवंटित फ्रेंचाइजी वित्त समीक्षा':'आवंटित फ्रेंचाइजी स्वामित्व समीक्षा'));}\n "+needle)
 needle="for(const [path,client] of financeSettlementClients){if(!await client.check())financeSettlementClients.delete(path);}if(!active())return;"
 s=replace(s,needle,needle+"if(p==='/workspaces'){titleViews=new Map();if(localBuild.RICH_CITY_FRANCHISE_TITLE_UI_BUILD&&current?.actor){const view=current;for(const path of titlePaths){const admitted=await titleAdmission(path,view);if(!active()||current!==view)return;if(admitted)titleViews.set(path,admitted);}}}")
 needle="  if(stockAllowed(p)){heading(host"
 s=replace(s,needle,"""  if(titlePaths.includes(p)){
   const view=current,admitted=await titleAdmission(p,view);
   if(!active()||current!==view)return;
   if(!admitted){blocked(host,'आपके खाते के लिए यह सुविधा उपलब्ध नहीं है।');return;}
   const target=node('section');host.append(target);
   const dispose=await mountFranchiseTitle(target,admitted);
   if(!active()||current!==view){dispose();return;}panelMount={dispose};return;
  }
"""+needle)
 return s
derive('rich-city-shell.js',shell)
derive('rich-city-build.js',lambda s:s+"\n// Independent signed local TEST franchise title review; default closed.\nexport const RICH_CITY_FRANCHISE_TITLE_UI_BUILD=null;\n")
mods['city-franchise-title-test.js']=('',(out/'title-panel.js').read_text())
patch=[]
for name,(s,n) in mods.items():
 path='gramsetu/marketplace/'+name
 patch.extend(difflib.unified_diff(s.splitlines(True),n.splitlines(True),fromfile='a/'+path if s else '/dev/null',tofile='b/'+path))
 print(name,hashlib.sha256(s.encode()).hexdigest(),hashlib.sha256(n.encode()).hexdigest())
 (out/('patched-'+name)).write_text(n)
(out/'rich-v5-title.patch').write_text(''.join(patch))
