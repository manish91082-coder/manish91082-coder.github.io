"""Prepare minimal combined Q90 after exact Q12 patch, not a source reissue.
Usage: output directory only; input exact reviewed Q12 detached candidate."""
from pathlib import Path
import hashlib,difflib,sys
p=Path(__file__).resolve().parent
q=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
def replace(s,a,b):
 assert s.count(a)==1,a
 return s.replace(a,b)
def diff(old,new,path):
 return ''.join(difflib.unified_diff(old.splitlines(keepends=True),new.splitlines(keepends=True),fromfile='a/'+path,tofile='b/'+path))
source=[]
b=(q/'patched/rich-city-shell.js').read_text();s=b
s=replace(s,"import {configureCityCommercialBuyer,mountCityCommercialBuyer} from './city-commercial-buyer.js';","import {configureCityCommercialBuyer,mountCityCommercialBuyer} from './city-commercial-buyer.js';\nimport {createSlotReplacementClient} from './city-slot-replacement-client.js';")
s=replace(s,"if(cfg.enabled)configureCityCommercialBuyer({...cfg,pickupCheckoutEnabled:checkoutReady(),pickupCheckoutSignInRequired:checkoutNeedsSignIn()});", """if(cfg.enabled){const approval=reviewedBuild.RICH_CITY_SLOT_REPLACEMENT_UI_BUILD??null;let slotCfg=approval===null?{}:{slotReplacementEnabled:true};if(approval!==null&&v.audience==='protected'&&actorValid(v.actor)){try{slotCfg=await createSlotReplacementClient({build:RICH_CITY_BUILD,approval,actor:v.actor,getSession:v.config.getSession});}catch{}}if(current!==v||document.hidden)return null;configureCityCommercialBuyer({...cfg,...slotCfg,pickupCheckoutEnabled:checkoutReady(),pickupCheckoutSignInRequired:checkoutNeedsSignIn()});}""")
(out/'rich-city-shell.js').write_text(s);source.append(diff(b,s,'gramsetu/marketplace/rich-city-shell.js'))
b=(q/'patched/rich-city-build.js').read_text();s=replace(b,'export const RICH_CITY_COMPLAINT_PHOTO_UI_BUILD=null;','export const RICH_CITY_COMPLAINT_PHOTO_UI_BUILD=null;\n\n// Separate exact signed local TEST pickup replacement, default closed.\nexport const RICH_CITY_SLOT_REPLACEMENT_UI_BUILD=null;');(out/'rich-city-build.js').write_text(s);source.append(diff(b,s,'gramsetu/marketplace/rich-city-build.js'))
(out/'source-after-q12.patch').write_text(''.join(source))
host=[]
b=(q/'host/rich-reviewed-host-binding.mjs').read_text();s=b
s=replace(s,'complaintPhotoUiAdmission:async()=>false','complaintPhotoUiAdmission:async()=>false,slotReplacementUiAdmission:async()=>false')
s=replace(s,'complaintPhotoUiApproval=null})','complaintPhotoUiApproval=null,slotReplacementUiApproval=null})')
a=' const assets=reviewedBytes;'
s=replace(s,a, """ const checkedSlot=slotReplacementUiApproval===null?null:(()=>{const a=slotReplacementUiApproval;need(exact(a,['version','mode','origin','sourceSha','routeManifestSha256','reviewSha256'])&&a.version==='GS_RICH_SLOT_REPLACEMENT_UI_V1'&&a.mode==='test'&&a.origin===origin&&/^https:\\/\\/[a-z0-9-]+\\.invalid$/.test(origin)&&a.sourceSha===SOURCE&&a.routeManifestSha256===config.routeManifestSha256&&SHA.test(a.reviewSha256)&&m.audience==='full_synthetic'&&m.routes.private.includes('list_my_city_commercial_orders')&&m.routes.auth.includes('session'));return Object.freeze({...a})})();
"""+a)
s=replace(s,"['RICH_CITY_COMPLAINT_PHOTO_UI_BUILD',checkedPhoto]])","['RICH_CITY_COMPLAINT_PHOTO_UI_BUILD',checkedPhoto],['RICH_CITY_SLOT_REPLACEMENT_UI_BUILD',checkedSlot]])")
s=replace(s,"...(checkedPhoto?{complaintPhotoUiSha256:signer.commercialManifestFingerprint(checkedPhoto)}:{}),productionReady","...(checkedPhoto?{complaintPhotoUiSha256:signer.commercialManifestFingerprint(checkedPhoto)}:{}),...(checkedSlot?{slotReplacementUiSha256:signer.commercialManifestFingerprint(checkedSlot)}:{}),productionReady")
s=replace(s,"...(checkedPhoto?{complaintPhotoUiApproval:checkedPhoto}:{}),readAsset","...(checkedPhoto?{complaintPhotoUiApproval:checkedPhoto}:{}),...(checkedSlot?{slotReplacementUiApproval:checkedSlot}:{}),readAsset")
s=replace(s,'paymentAdmission:async(req,approvalDigest)=>frozen.paymentApprovalSha256!==null',"""slotReplacementUiAdmission:async(req,approvalDigest)=>artifact.slotReplacementUiApproval&&/^https:\\/\\/[a-z0-9-]+\\.invalid$/.test(frozen.origin)&&approvalDigest===manifest.slotReplacementUiSha256&&approvalDigest===signer.commercialManifestFingerprint(artifact.slotReplacementUiApproval)&&['/api/gramsetu/slot-replacement/read','/api/gramsetu/slot-replacement/apply'].includes(validRequest(req))&&await current(),paymentAdmission:async(req,approvalDigest)=>frozen.paymentApprovalSha256!==null""")
(out/'rich-reviewed-host-binding.mjs').write_text(s);host.append(diff(b,s,'host-binder/rich-reviewed-host-binding.mjs'))
binder_sha=hashlib.sha256(s.encode()).hexdigest()
b=(q/'host/rich-test-host-dispatcher.mjs').read_text();s=b
old_sha=hashlib.sha256((q/'host/rich-reviewed-host-binding.mjs').read_bytes()).hexdigest();s=replace(s,"'rich-reviewed-host-binding.mjs':'"+old_sha+"'","'rich-reviewed-host-binding.mjs':'"+binder_sha+"'")
s=replace(s,'complaintPhotoConfig,verifyProtectedRequest','complaintPhotoConfig,slotReplacementConfig,verifyProtectedRequest')
# All exact combinations supported for independent closed flags; no arbitrary extra fields.
old="(exact(m,fields)||exact(m,[...fields,'complaintPhotoUiSha256','complaintPhotoRateReviewSha256']))"
s=replace(s,old,"(exact(m,fields)||exact(m,[...fields,'complaintPhotoUiSha256','complaintPhotoRateReviewSha256'])||exact(m,[...fields,'slotReplacementUiSha256','slotReplacementRateReviewSha256'])||exact(m,[...fields,'complaintPhotoUiSha256','complaintPhotoRateReviewSha256','slotReplacementUiSha256','slotReplacementRateReviewSha256']))")
anchor="  const binding=await mods.binder.createRichReviewedHostBinding"
s=replace(s,anchor,"""  const slotSha=m.slotReplacementUiSha256??null,slotRate=m.slotReplacementRateReviewSha256??null;need(slotSha===null?slotRate===null&&slotReplacementConfig===undefined&&artifact.slotReplacementUiApproval===undefined:SHA.test(slotSha)&&SHA.test(slotRate)&&slotSha===artifact.manifest.slotReplacementUiSha256&&m.nativeReview!==null&&slotReplacementConfig?.enabled===true&&slotReplacementConfig.reviewSha256===slotSha&&/^https:\\/\\/[a-z0-9-]+\\.invalid$/.test(m.origin));
"""+anchor)
pins={n:hashlib.sha256((p/n).read_bytes()).hexdigest() for n in ['slot-replacement-http.mjs','pinned-slot-replacement-driver.mjs']}
anchor="  const prefix='/gramsetu/marketplace/'"
s=replace(s,anchor,"""  let slotReplacement=null;
  if(slotSha!==null){const cfg=slotReplacementConfig,r=cfg.rateAdmission,p=nativeConfig.profile,nr=m.nativeReview,profileSha=nr.profileSha;const scope=Object.freeze({profileSha,sourceSha:SOURCE,origin,deploymentId:m.deploymentId,archiveSha256:nr.archiveSha256});
   const others=[...Object.values(nativeConfig.coreProofKeys??{}),...Object.values(nativeConfig.pickupProofKeys??{}),...Object.values(nativeConfig.aftercareProofKeys??{}),...Object.values(nativeConfig.support?.proofKeys??{}),...Object.values(nativeConfig.enrollment?.proofKeys??{}),nativeConfig.offer?.proofKey,nativeConfig.refundDiscovery?.proofKey,complaintPhotoConfig?.proofKey].filter(x=>Buffer.isBuffer(x));
   need(r?.enabled===true&&r.mode==='test'&&r.profileSha===profileSha&&r.reviewSha256===slotRate&&typeof r.consumeGlobal==='function'&&typeof r.consumeActor==='function'&&Buffer.isBuffer(cfg.proofKey)&&cfg.proofKey.length===32&&hash(cfg.proofKey)===p.lanes.gs_test_city_slot_replacement.key_sha256&&!others.some(x=>x.equals(cfg.proofKey))&&![photoRate,...Object.values(nr)].includes(slotRate)&&slotRate!==slotSha);
   const root=resolve(new URL('.',import.meta.url).pathname),pins={...nativePins,...PIN_JSON};const sd=await wait(async signal=>{for(const[n,h]of Object.entries(pins)){const file=n.startsWith('../')?n.substring(3):n;need(!signal.aborted&&hash(await readFile(resolve(root,file),{signal}))===h)}const load=n=>import(pathToFileURL(resolve(root,n)).href);return{...await load('slot-replacement-http.mjs'),...await load('pinned-slot-replacement-driver.mjs')}},5000);need(sd);
   const connect=sd.createPinnedSlotReplacementConnect({...cfg.driver,enabled:true,profile:p,profileSha});
   const current=async()=>await binding.verify()&&await wait(signal=>nativeConfig.backendAdmission.verify(scope,artifact.manifestSha256,{signal}),1500)===true;
   need(await current());slotReplacement=sd.createScopedSlotReplacement({enabled:true,profile:p,profileSha,scope,proofKey:cfg.proofKey,connect,currentSession:session,hostAdmission:{enabled:true,admit:async req=>await binding.slotReplacementUiAdmission(req,slotSha)&&await current(),verify:current},limitGlobal:op=>r.consumeGlobal('test_slot_replacement_global',op),limitActor:(op,actor)=>r.consumeActor('test_slot_replacement_actor',op,actor),clock});
  }
""".replace('PIN_JSON',str(pins).replace("'",'"'))+anchor)
anchor="    if(photoPath(p))return photo?await photo(req):closed();"
s=replace(s,anchor,anchor+"\n    if(p==='/api/gramsetu/slot-replacement'||p.startsWith('/api/gramsetu/slot-replacement/'))return slotReplacement&&['/api/gramsetu/slot-replacement/read','/api/gramsetu/slot-replacement/apply'].includes(p)?await slotReplacement(req):closed();")
(out/'rich-test-host-dispatcher.mjs').write_text(s);host.append(diff(b,s,'rich-test-host-dispatcher.mjs'))
(out/'host-after-q12.patch').write_text(''.join(host))
print('PASS exact Q12 anchors merged',binder_sha,hashlib.sha256(s.encode()).hexdigest())
