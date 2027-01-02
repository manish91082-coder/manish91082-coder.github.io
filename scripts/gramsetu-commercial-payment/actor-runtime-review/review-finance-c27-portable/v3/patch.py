from pathlib import Path
import difflib,hashlib,json
R=Path('../gs-c27-protected-reissue/mirror/gramsetu/marketplace')
base=R/'rich-city-build.js';src=R/'rich-city-shell.js';p=Path('.')
s=src.read_text()
def sub(a,b):
 global s
 assert s.count(a)==1,a
 s=s.replace(a,b,1)
sub("import {createBeneficiaryStatementClient}", "import {createFinanceSettlementClient,settlementLane} from './rich-finance-settlement-client.mjs';\nimport {mountCityCommercialFinance} from './city-commercial-finance.js';\nimport {createBeneficiaryStatementClient}")
sub('let statementReaders=new Map(),savedAddressReader', 'let financeSettlementClients=new Map(),statementReaders=new Map(),savedAddressReader')
sub('artifactLoaders=null;statementReaders=new Map();','artifactLoaders=null;financeSettlementClients=new Map();statementReaders=new Map();')
sub(" const statementAllowed=p=>", """ const settlementAllowed=p=>settlementLane(p)&&privateAllowed()&&actorValid(current?.actor)&&financeSettlementClients.get(p)?.isCurrent()===true;
 function appendSettlement(host,p){const cfg=financeSettlementClients.get(p)?.config;if(!settlementAllowed(p)||!cfg)return;const target=node('section',null,{'data-rich-finance-settlement':'true'});host.append(target);const previous=panelMount;const finance=mountCityCommercialFinance(target,settlementLane(p)==='finance'?'finance':'operations',settlementLane(p)==='finance'?'settlements':'finance',cfg);panelMount={dispose(){previous?.dispose?.();finance.dispose();}};}
 const statementAllowed=p=>""")
sub('    if(reviewedBuild.RICH_CITY_STATEMENT_UI_BUILD', """    if(reviewedBuild.RICH_CITY_FINANCE_SETTLEMENT_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){const clients=new Map();try{const only=await createFinanceSettlementClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_FINANCE_SETTLEMENT_UI_BUILD,actor:v.actor,getSession:v.config.getSession});clients.set(only.path,only);}catch{}if(current===v&&!document.hidden)financeSettlementClients=clients;}
    if(reviewedBuild.RICH_CITY_STATEMENT_UI_BUILD""")
sub("readPage:statementReaders.get(role),isCurrent:()=>active()&&current===view});return;}", "readPage:statementReaders.get(role),isCurrent:()=>active()&&current===view});appendSettlement(host,p);return;}")
sub("  if(linkedFinanceRefundAllowed(p)){heading", "  if(settlementAllowed(p)){heading(host,'वित्तीय समीक्षा · नियंत्रित परीक्षण','निजी मंज़ूर TEST प्रमाण का लेखा मिलान मात्र। कोई पैसा जारी नहीं।');appendFinanceRefundLink(host,p);appendSettlement(host,p);return;}\n  if(linkedFinanceRefundAllowed(p)){heading")
sub("statementAllowed('/workspace/finance/settlements')?' · नियंत्रित पढ़ना':linkedFinanceRefundAllowed", "settlementAllowed('/workspace/finance/settlements')?' · नियंत्रित लेखा समीक्षा':statementAllowed('/workspace/finance/settlements')?' · नियंत्रित पढ़ना':linkedFinanceRefundAllowed")
sub(" if(id==='ops')card.append(link('/workspace/operations/enrollment'", " if(id==='ops'&&settlementAllowed('/workspace/ops/finance'))card.append(link('/workspace/ops/finance','स्वतंत्र लेखा समीक्षा · नियंत्रित टेस्ट'));\n if(id==='ops')card.append(link('/workspace/operations/enrollment'")
sub("const token=serial,active=()=>token===serial&&host.isConnected&&p===lastPath&&!document.hidden;","const token=serial,active=()=>token===serial&&host.isConnected&&p===lastPath&&!document.hidden;for(const [path,client] of financeSettlementClients){if(!await client.check())financeSettlementClients.delete(path);}if(!active())return;")
b=base.read_text()+'\n// Separately reviewed local synthetic settlement UI; default closed.\nexport const RICH_CITY_FINANCE_SETTLEMENT_UI_BUILD=null;\n'
Path('rich-city-shell.js').write_text(s);Path('rich-city-build.js').write_text(b)
f=R/'city-commercial-finance.js';oldf=f.read_text();newf=oldf.replace('let generation=0,busy=false,disposed=false;', 'let generation=0,busy=false,disposed=false,unknown=false;')
newf=newf.replace('if(busy||disposed)return;', 'if(busy||disposed||unknown)return;')
newf=newf.replace('if(busy||!active(g)||!checkbox.checked)return;', 'if(busy||unknown||!active(g)||!checkbox.checked)return;')
newf=newf.replace('function fail(){', 'function unknownResult(){unknown=true;grid.replaceChildren();refresh.disabled=true;status.textContent="नतीजा अज्ञात — लेखा दर्ज हो चुका हो सकता है। दोबारा न भेजें। नए अधिकृत सत्र में केवल वर्तमान रिकॉर्ड जाँचें।";}\n function fail(){')
newf=newf.replace('}catch{if(active(g))fail();}', '}catch{if(active(g)){if(expectedResult)unknownResult();else fail();}}')
newf=newf.replace('finally{busy=false;if(!disposed)refresh.disabled=false;}', 'finally{busy=false;if(!disposed)refresh.disabled=unknown;}')
newf=newf.replace('busy=true;refresh.disabled=true;fieldset.disabled=true;', 'busy=true;refresh.disabled=true;fieldset.disabled=true;let completed=false;')
newf=newf.replace('const result=await config.callRpc(rpc,{p_packet_id:row.packetId,p_mode:config.mode,p_confirmed:true});', 'const result=await config.callRpc(rpc,{p_packet_id:row.packetId,p_mode:config.mode,p_confirmed:true});completed=true;')
newf=newf.replace('}catch{if(active(g)){try{await check(actor);}', '}catch(error){if(active(g)){if(completed||error?.code==="GS_SETTLEMENT_OUTCOME_UNKNOWN"){unknownResult();return;}try{await check(actor);}')
newf=newf.replace('if(!disposed)refresh.disabled=false;fieldset.disabled=false;', 'if(!disposed)refresh.disabled=unknown;fieldset.disabled=unknown;')
newf=newf.replace('card.append(text("h4",STATES[row.state]),details(row)', 'card.append(text("h4",STATES[row.state]),...(config.reviewedOrderId?[text("p","समीक्षित ऑर्डर: "+config.reviewedOrderId)]:[]),details(row)')
Path('city-commercial-finance.js').write_text(newf)
patch=''
for n,old,new in [('rich-city-shell.js',src.read_text(),s),('rich-city-build.js',base.read_text(),b),('rich-finance-settlement-client.mjs','',Path('rich-finance-settlement-client.mjs').read_text()),('city-commercial-finance.js',oldf,newf)]:
 a='a/gramsetu/marketplace/'+n if old else '/dev/null'
 patch+=''.join(difflib.unified_diff(old.splitlines(True),new.splitlines(True),fromfile=a,tofile='b/gramsetu/marketplace/'+n))
Path('source.patch').write_text(patch)
Path('source-pins.json').write_text(json.dumps({n:hashlib.sha256((R/n).read_bytes()).hexdigest() for n in ('rich-city-shell.js','rich-city-build.js','city-commercial-finance.js')},indent=2)+'\n')
