import {RICH_CITY_BUILD,RICH_CITY_OPS_UI_BUILD,RICH_CITY_CATALOGUE_STOCK_BUILD,RICH_CITY_PACKET_UI_BUILD,RICH_CITY_AFTERCARE_UI_BUILD,RICH_CITY_REFUND_UI_BUILD,RICH_CITY_COLLECTION_UI_BUILD} from './rich-city-build.js';
import {createRichShellBinding as bindV3} from './rich-shell-binding-v3.mjs';
import {createRichShellBinding as bindV4} from './rich-shell-binding-v4.mjs';
import {createRichShellBinding as bindV5} from './rich-shell-binding-v5.mjs';
import {createRichShellBinding as bindV6} from './rich-shell-binding-v6.mjs';
import {createRichShellBinding as bindV8} from './rich-shell-binding-v8.mjs';
import {createRichShellBinding as bindV7} from './rich-shell-binding-v7.mjs';
import * as reviewedBuild from './rich-city-build.js';
import {createBeneficiaryStatementClient} from './beneficiary-statement-client.mjs';
import {mountRichBeneficiaryStatement} from './rich-beneficiary-statement.mjs';
import {createDashboardSummary,DASHBOARD_ROUTES} from './dashboard-readonly-summary.mjs';
import {mountRichRoleSummary} from './rich-role-summary.mjs';
import {mountCityRefundDiscovery} from './city-commercial-refund-discovery.mjs';
import {createCollectionPageClient} from './collection-page-client.mjs';
import {COLLECTION_PAGE_RPC} from './collection-page-contract.mjs';
import {mountCityCollectionDiscovery} from './city-commercial-collection-discovery.mjs';
import {mountAssignedCityStock} from './city-commercial-assigned-stock.mjs';
import {configureCityCommercialSupport,mountCityCommercialSupport} from './city-commercial-support.js';
import {mountCityCommercialAftercare} from './city-commercial-aftercare.js';
import {mountCityCommercialCustomerReceipts} from './city-commercial-customer-receipts.js';
import {configureCityCommercialCatalogue,renderCityCommercialCatalogue} from './city-commercial-catalogue.js';
import {mountCityCommercialStock} from './city-commercial-stock.js';
import {createOperationalArtifactLoader} from './operational-artifact-loader.mjs';
import {configureCityCommercialBuyer,mountCityCommercialBuyer} from './city-commercial-buyer.js';
import {cityCommercialOperationsEnabled,mountCityCommercialOperations} from './city-commercial-operations.js';
import {configureCityCommercialEnrollment,renderCityCommercialEnrollment} from './city-commercial-enrollment.js';
import {configureCityCommercialEnrollmentReview,mountCityCommercialEnrollmentReview} from './city-commercial-enrollment-review.js';
import {configureCityCommercialMembershipDocuments,mountCityCommercialMembershipDocuments} from './city-commercial-membership-documents.js';
const node=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
const link=(path,label)=>node('a',label,{href:'#'+path,class:'gs-action'});
const roles=[['customer','खरीदार','orders'],['producer','उत्पादक','overview'],['seller','विक्रेता','orders'],['franchise','शहर फ़्रेंचाइज़ / केंद्र','operations'],['distributor','वितरक','overview'],['delivery','डिलीवरी पार्टनर','deliveries'],['ops','संचालन','overview'],['finance','वित्त','settlements'],['verifier','सत्यापन','catalogue'],['partner','स्थानीय केंद्र','deliveries']];
const sourceOptions=[["customer/overview","मेरी झलक"],["customer/orders","मेरे ऑर्डर"],["customer/cart","कार्ट preview"],["customer/wishlist","पसंद की चीज़ें"],["customer/addresses","डिलीवरी पता"],["customer/support","मदद और शिकायत"],["producer/overview","मेरी झलक"],["producer/profile","मेरा परिचय"],["producer/application","आवेदन"],["producer/products","मेरे उत्पाद"],["producer/orders","ऑर्डर"],["producer/settlements","हिसाब"],["producer/verification","जाँच की स्थिति"],["seller/overview","मेरी झलक"],["seller/application","व्यवसाय पंजीकरण"],["seller/products","उत्पाद सूची"],["seller/add-product","नया उत्पाद"],["seller/inventory","स्टॉक"],["seller/orders","ऑर्डर"],["seller/service-area","डिलीवरी क्षेत्र"],["seller/billing","बिल और हिसाब"],["partner/overview","मेरी झलक"],["partner/application","पार्टनर पंजीकरण"],["partner/delivery-application","डिलीवरी पंजीकरण"],["partner/tasks","मेरे काम"],["partner/coverage","सेवा क्षेत्र"],["partner/deliveries","डिलीवरी"],["partner/settlement","सेवा का हिसाब"],["partner/training","काम सीखें"],["franchise/overview","मेरी झलक"],["franchise/territories","क्षेत्र देखें"],["franchise/application","आवेदन"],["franchise/operations","संचालन"],["franchise/billing","फीस और हिसाब"],["franchise/training","प्रशिक्षण"],["ops/overview","नियंत्रण कक्ष"],["ops/verification","विक्रेता जाँच"],["ops/catalogue","कैटलॉग"],["ops/legacy-images","पुरानी 584 image library"],["ops/orders","ऑर्डर"],["ops/logistics","परिवहन"],["ops/finance","बिलिंग और भुगतान"],["ops/partners","पार्टनर नेटवर्क"],["ops/ai","AI सहायता"],["ops/audit","ऑडिट रिकॉर्ड"],["ops/media-review","चित्र QA समीक्षा"],["ops/system","MP Master / सेटिंग"]];
const buyerRoutes=new Set(['/commercial-city','/workspace/customer/cart','/workspace/customer/orders','/workspace/customer/overview','/workspace/customer']);
const applicantRoutes=new Map([
 ['/apply/buyer','/apply/buyer'],['/apply/producer','/apply/producer'],['/apply/seller','/apply/seller'],['/apply/franchise','/apply/franchise'],['/apply/distributor','/apply/distributor'],
 ['/workspace/customer/application','/apply/buyer'],['/workspace/producer/application','/apply/producer'],['/workspace/seller/application','/apply/seller'],['/workspace/franchise/application','/apply/franchise'],['/workspace/distributor/application','/apply/distributor']
]);
const staffRoutes=new Set(['/workspace/verifier/enrollment','/workspace/operations/enrollment']);
const documentRoutes=new Set(['/membership/documents','/workspace/customer/documents','/workspace/producer/documents','/workspace/seller/documents','/workspace/franchise/documents','/workspace/distributor/documents','/workspace/delivery/documents']);
const applicantRPC=['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','submit_city_commercial_enrollment','activate_my_city_commercial_buyer'];
const staffRPC=['list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review'];
const deliveryRoutes=new Set(['/apply/delivery','/workspace/delivery/overview','/workspace/partner/delivery-application']);
const deliveryRPC=['read_my_city_commercial_enrollments','list_my_city_commercial_membership_documents'];
const documentRPC=['list_my_city_commercial_membership_documents','issue_my_city_commercial_membership_document','read_my_city_commercial_membership_document'];
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sha64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function reviewedOpsUi(config,approval){
 try{
  const m=JSON.parse(config.routeManifestJson);
  return exact(approval,['version','mode','sourceSha','routeManifestSha256','opsUiReviewSha256','groups','artifactConfig'])&&approval.version==='GS_RICH_OPS_UI_BINDING_V1'&&approval.mode==='test'&&approval.sourceSha===config.sourceSha&&approval.routeManifestSha256===config.routeManifestSha256&&sha64(approval.opsUiReviewSha256)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V3','GS_VILLAGE_CITY_ROUTE_MANIFEST_V4','GS_VILLAGE_CITY_ROUTE_MANIFEST_V5','GS_VILLAGE_CITY_ROUTE_MANIFEST_V6','GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(m.version)&&m.audience==='full_synthetic'&&Array.isArray(approval.groups)&&new Set(approval.groups).size===approval.groups.length&&approval.groups.every(g=>['applicant','staffReview','membership','deliveryRead','deliveryEnrollment','deliveryDocuments','deliveryReview','dashboardRead'].includes(g))&&exact(approval.artifactConfig,['manifestJson','manifestSha256'])&&sha64(approval.artifactConfig.manifestSha256)?approval:null;
 }catch{return null;}
}
const catalogueCore=['list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions'];
const catalogueRoles=new Map([['/workspace/seller/catalogue','seller'],['/workspace/seller/products','seller'],['/workspace/seller/add-product','seller'],['/workspace/producer/catalogue','producer'],['/workspace/producer/products','producer'],['/workspace/verifier/catalogue','verifier'],['/workspace/operations/catalogue','operations'],['/workspace/ops/catalogue','operations']]);
const stockRoutes=new Map([['/workspace/seller/inventory',['seller','inventory']],['/workspace/franchise/operations',['franchise','operations']],['/workspace/franchise/inventory',['franchise','inventory']],['/workspace/distributor/inventory',['distributor','inventory']],['/workspace/distributor/operations',['distributor','operations']],['/workspace/partner/tasks',['partner','tasks']],['/workspace/partner/deliveries',['partner','deliveries']]]);
function reviewedCatalogueStockUi(config,approval){try{const m=JSON.parse(config.routeManifestJson);return exact(approval,['version','mode','sourceSha','routeManifestSha256','uiReviewSha256','groups'])&&approval.version==='GS_RICH_CATALOGUE_STOCK_V1'&&approval.mode==='test'&&approval.sourceSha===config.sourceSha&&approval.routeManifestSha256===config.routeManifestSha256&&sha64(approval.uiReviewSha256)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V4','GS_VILLAGE_CITY_ROUTE_MANIFEST_V5','GS_VILLAGE_CITY_ROUTE_MANIFEST_V6','GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(m.version)&&m.audience==='full_synthetic'&&Array.isArray(approval.groups)&&new Set(approval.groups).size===approval.groups.length&&approval.groups.every(g=>['catalogueRead','stockRead'].includes(g))?approval:null;}catch{return null;}}
const packetRoutes=new Map([
 ['/workspace/seller/source-receipt',['RECEIVE','मूल स्थल की प्राप्ति']],['/workspace/verifier/source-inspection',['INSPECT','स्वतंत्र माल जाँच']],
 ['/workspace/seller/custody-dispatch',['DISPATCH','अधिकृत माल भेजें']],['/workspace/distributor/custody-dispatch',['DISPATCH','अधिकृत माल भेजें']],['/workspace/franchise/custody-dispatch',['DISPATCH','अधिकृत माल भेजें']],
 ['/workspace/distributor/custody-receive',['CUSTODY_RECEIVE','अधिकृत माल स्वीकारें']],['/workspace/franchise/custody-receive',['CUSTODY_RECEIVE','अधिकृत माल स्वीकारें']],['/workspace/partner/custody-receive',['CUSTODY_RECEIVE','अधिकृत माल स्वीकारें']]
]);
function reviewedPacketUi(config,approval){try{const m=JSON.parse(config.routeManifestJson);return exact(approval,['version','mode','sourceSha','routeManifestSha256','uiReviewSha256'])&&approval.version==='GS_RICH_PACKET_UI_V1'&&approval.mode==='test'&&approval.sourceSha===config.sourceSha&&approval.routeManifestSha256===config.routeManifestSha256&&sha64(approval.uiReviewSha256)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V5','GS_VILLAGE_CITY_ROUTE_MANIFEST_V6','GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(m.version)&&m.audience==='full_synthetic'?approval:null;}catch{return null;}}
const careRoutes=new Map([
 ['/workspace/customer/receipts',['receipt','मेरी भुगतान पावती']],['/workspace/customer/support',['buyerSupport','मेरी शिकायतें']],['/workspace/customer/returns',['buyerReturn','मेरी वापसी की स्थिति']],
 ['/workspace/support/tickets',['staffSupport','आवंटित शिकायत समीक्षा']],['/workspace/operations/support',['staffSupport','आवंटित शिकायत समीक्षा']],['/workspace/ops/support',['staffSupport','आवंटित शिकायत समीक्षा']],
 ['/workspace/seller/returns',['sellerReturn','वापसी की स्थिति']],['/workspace/franchise/returns',['counterReturn','वापस आया माल — स्थिति']],['/workspace/partner/returns',['partnerReturn','वापस आया माल — स्थिति']],
 ['/workspace/franchise/pickup-proof',['counterProof','केंद्र का एकबारगी प्रमाण']],['/workspace/partner/pickup-proof',['partnerProof','केंद्र का एकबारगी प्रमाण']]
]);
const aftercareGroups=['receipt','buyerSupportRead','buyerSupportWrite','staffSupportRead','staffSupportWrite','buyerReturnRead','buyerReturnWrite','returnStaffRead','counterRead','counterProof'];
function reviewedAftercare(config,a){try{const m=JSON.parse(config.routeManifestJson);return exact(a,['version','mode','sourceSha','routeManifestSha256','uiReviewSha256','groups'])&&a.version==='GS_RICH_AFTERCARE_UI_V1'&&a.mode==='test'&&a.sourceSha===config.sourceSha&&a.routeManifestSha256===config.routeManifestSha256&&sha64(a.uiReviewSha256)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V6','GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(m.version)&&m.audience==='full_synthetic'&&Array.isArray(a.groups)&&new Set(a.groups).size===a.groups.length&&a.groups.every(g=>aftercareGroups.includes(g))?a:null;}catch{return null;}}
const refundRoutes=new Map([['/workspace/customer/refund-status','owner'],['/workspace/finance/refund-status','finance']]);
function reviewedRefundUi(config,a){try{const m=JSON.parse(config.routeManifestJson);return exact(a,['version','mode','sourceSha','routeManifestSha256','uiReviewSha256','roles'])&&a.version==='GS_RICH_REFUND_UI_V1'&&a.mode==='test'&&a.sourceSha===config.sourceSha&&a.routeManifestSha256===config.routeManifestSha256&&sha64(a.uiReviewSha256)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(m.version)&&m.audience==='full_synthetic'&&Array.isArray(a.roles)&&new Set(a.roles).size===a.roles.length&&a.roles.every(g=>['owner','finance'].includes(g))?a:null;}catch{return null;}}
function reviewedCollectionUi(a,build){try{return exact(a,['version','mode','sourceSha','origin','routeReviewSha256','uiReviewSha256','route'])&&a.version==='GS_RICH_COLLECTION_UI_V1'&&a.mode==='test'&&/^[a-f0-9]{40}$/.test(a.sourceSha)&&a.origin===location.origin&&a.origin.startsWith('https://')&&sha64(a.routeReviewSha256)&&sha64(a.uiReviewSha256)&&a.route===COLLECTION_PAGE_RPC&&(!build||build.sourceSha===a.sourceSha&&build.origin===a.origin&&build.mode===a.mode)?a:null;}catch{return null;}}
function collectionContext(p){const q=new URLSearchParams(location.hash.split('?')[1]||'');if(!['/','/commercial-city','/browse/village-origin','/browse/local-food','/browse/arts-crafts','/search'].includes(p))return null;const c=p==='/browse/village-origin'?(q.get('availability')==='cow'?'VILLAGE_COW_BASED':'VILLAGE_ORIGIN'):p==='/browse/local-food'?'MP_LOCAL_FOOD':p==='/browse/arts-crafts'?'MP_ART_HANDLOOM':'ALL';return {collection:c,search:q.get('q')||'',key:p+'|'+c+'|'+(q.get('q')||'')};}
const actorValid=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export async function createRichCityShell(){
 // Only reviewed new config is accepted by the manifest binding. Neither
 // rejected config nor legacy direct transport may fall back to private APIs.
 let audience='unavailable',cfg=null,current=null,binding=null,bindPending=null,artifactLoaders=null;
 const opsUi=reviewedOpsUi(RICH_CITY_BUILD,RICH_CITY_OPS_UI_BUILD),catalogueStockUi=reviewedCatalogueStockUi(RICH_CITY_BUILD,RICH_CITY_CATALOGUE_STOCK_BUILD),packetUi=reviewedPacketUi(RICH_CITY_BUILD,RICH_CITY_PACKET_UI_BUILD),careUi=reviewedAftercare(RICH_CITY_BUILD,RICH_CITY_AFTERCARE_UI_BUILD),refundUi=reviewedRefundUi(RICH_CITY_BUILD,RICH_CITY_REFUND_UI_BUILD),collectionUi=reviewedCollectionUi(RICH_CITY_COLLECTION_UI_BUILD,RICH_CITY_BUILD);
 let collectionClient=null,collectionMount=null,collectionHost=null,collectionKey=null,collectionPin='';try{if(collectionUi)collectionClient=createCollectionPageClient({origin:collectionUi.origin,mode:collectionUi.mode});}catch{}
 let packetPending=new Set();let serial=0,panelMount=null,buyerMount=null,buyerHost=null,lastPath='',mountedHost=null;
 const handles=p=>p==='/commercial-city'||p==='/account'||p==='/join'||p==='/workspaces'||p==='/franchise'||p==='/membership/documents'||p.startsWith('/apply/')||p.startsWith('/workspace/')||p.startsWith('/gaon-saathi');
 const routeAllowed=(lane,name)=>binding?.enabledRoute(lane,name)===true;
 const privateAllowed=()=>cfg?.enabled===true&&audience==='protected';
 const buyerAllowed=p=>p==='/commercial-city'?routeAllowed('guest','list_city_commercial_pickup_offers'):
   p==='/workspace/customer/cart'?['list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup'].every(n=>routeAllowed('private',n)):
   buyerRoutes.has(p)&&routeAllowed('private','list_my_city_commercial_orders');
 const sellerAllowed=p=>p==='/workspace/seller/orders'&&cfg?.serverCheckoutOnly===true&&['list_my_city_commercial_operations_work','accept_city_commercial_pickup_order'].every(n=>routeAllowed('private',n));
 const opsGroup=(g,methods)=>!!(opsUi?.groups.includes(g)&&artifactLoaders&&privateAllowed()&&actorValid(current?.actor)&&methods.every(n=>routeAllowed('operations',n)));
 const applicantAllowed=p=>applicantRoutes.has(p)&&opsGroup('applicant',applicantRPC)&&typeof artifactLoaders?.loadApprovedArtifacts==='function';
 const deliveryReview=()=>opsGroup('deliveryReview',staffRPC)&&JSON.parse(RICH_CITY_BUILD.routeManifestJson).version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8';
 const staffAllowed=p=>staffRoutes.has(p)&&(opsGroup('staffReview',staffRPC)||deliveryReview());
 const deliveryDedicated=()=>opsGroup('deliveryEnrollment',['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_delivery_status','submit_city_commercial_delivery_enrollment'])&&JSON.parse(RICH_CITY_BUILD.routeManifestJson).version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'&&typeof artifactLoaders?.loadApprovedArtifacts==='function';
 const deliveryDocumentation=()=>deliveryDedicated()&&opsGroup('deliveryDocuments',documentRPC);
 const deliveryAllowed=p=>deliveryRoutes.has(p)&&opsGroup('deliveryRead',deliveryRPC)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(JSON.parse(RICH_CITY_BUILD.routeManifestJson).version);
 const membershipAllowed=p=>documentRoutes.has(p)&&typeof artifactLoaders?.loadApprovedDocumentTemplate==='function'&&typeof artifactLoaders?.loadApprovedAgreementTerms==='function'&&(p==='/workspace/delivery/documents'?(deliveryDocumentation()||deliveryAllowed('/apply/delivery')&&opsGroup('deliveryRead',['read_my_city_commercial_membership_document'])):opsGroup('membership',documentRPC));
 const catalogueAllowed=p=>catalogueStockUi?.groups.includes('catalogueRead')&&privateAllowed()&&actorValid(current?.actor)&&catalogueRoles.has(p)&&catalogueCore.every(n=>routeAllowed('operations',n));
 const stockAllowed=p=>catalogueStockUi?.groups.includes('stockRead')&&privateAllowed()&&actorValid(current?.actor)&&stockRoutes.has(p)&&routeAllowed('operations','list_my_city_commercial_stock_dashboard');
 const refundAllowed=p=>{const role=refundRoutes.get(p);return !!(role&&refundUi?.roles.includes(role)&&privateAllowed()&&actorValid(current?.actor)&&['list','read'].every(n=>routeAllowed('refundStatus',role+'-'+n))&&(role==='owner'?typeof cfg.listMyRefundStatuses==='function'&&typeof cfg.readMyRefundStatus==='function':typeof cfg.listFinanceRefundStatuses==='function'&&typeof cfg.readFinanceRefundStatus==='function'));};
 const careGroup=(g,names)=>!!(careUi?.groups.includes(g)&&privateAllowed()&&actorValid(current?.actor)&&names.every(n=>routeAllowed(n==='list_my_city_commercial_orders'?'private':'aftercare',n)));
 const supportRead=['list_my_city_commercial_support','read_my_city_commercial_support_case'];
 const careAllowed=p=>{const k=careRoutes.get(p)?.[0];if(k==='receipt')return careGroup('receipt',['list_my_city_commercial_customer_receipt_orders','read_my_city_commercial_customer_receipt']);if(k==='buyerSupport')return careGroup('buyerSupportRead',supportRead);if(k==='staffSupport')return careGroup('staffSupportRead',supportRead);if(k==='buyerReturn')return careGroup('buyerReturnRead',['list_my_city_commercial_return_work']);if(['sellerReturn','counterReturn','partnerReturn'].includes(k))return careGroup('returnStaffRead',['list_my_city_commercial_return_work']);if(['counterProof','partnerProof'].includes(k))return careGroup('counterRead',['list_my_city_commercial_operations_work']);return false;};
 const statementRoutes=new Map([['/workspace/seller/billing','seller'],['/workspace/franchise/billing','franchise'],['/workspace/partner/settlement','counter'],['/workspace/producer/settlements','producer'],['/workspace/finance/settlements','finance']]);
 let statementReaders=new Map();
 const statementAllowed=p=>statementRoutes.has(p)&&privateAllowed()&&actorValid(current?.actor)&&statementReaders.has(statementRoutes.get(p));
 const dashboardPaths=new Set(DASHBOARD_ROUTES.filter(p=>!['/workspace/seller/service-area','/workspace/franchise/territories'].includes(p)));
 const dashRoleMethods=p=>p.startsWith('/workspace/partner/')?['read_my_city_commercial_delivery_status']:['read_my_city_commercial_actor_activations','read_my_city_commercial_enrollments'];
 const dashboardAllowed=p=>dashboardPaths.has(p)&&opsGroup('dashboardRead',dashRoleMethods(p))&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(JSON.parse(RICH_CITY_BUILD.routeManifestJson).version);
 const dashboardRoute=(p,n)=>n==='list_my_city_commercial_operations_work'?(p==='/workspace/seller/overview'?routeAllowed('private',n)&&!routeAllowed('aftercare',n):p==='/workspace/franchise/overview'&&routeAllowed('aftercare',n)):routeAllowed('operations',n);
 const packetAllowed=p=>!!(packetUi&&privateAllowed()&&actorValid(current?.actor)&&packetRoutes.has(p)&&routeAllowed('operations','list_my_reviewed_packet_actions')&&routeAllowed('packet','action')&&typeof cfg.listApprovedStockPackets==='function'&&typeof cfg.actApprovedStockPacket==='function');
 function disposePanel(){panelMount?.dispose?.();panelMount=null;}
 function clearPrivate(){
  serial++;disposePanel();packetPending=new Set();buyerMount?.dispose?.();buyerMount=null;buyerHost=null;current=null;cfg=null;artifactLoaders=null;statementReaders=new Map();audience='unavailable';configureCityCommercialSupport({enabled:false});configureCityCommercialCatalogue({enabled:false});configureCityCommercialEnrollment({enabled:false});configureCityCommercialEnrollmentReview({enabled:false});configureCityCommercialMembershipDocuments({enabled:false});
  // Clear credentials, receipts, custody proof and any private panel immediately,
  // not only on the next RPC. No cached view is restored without fresh bind.
  if(mountedHost?.isConnected){mountedHost.replaceChildren(node('p','खाते की स्थिति फिर जाँची जा रही है।',{role:'status'}));}
 }
 function resetIdentity(){clearPrivate();}
 function prepare(p){const next=collectionContext(p)?.key||null;if(collectionMount&&next!==collectionKey){collectionPin=collectionMount.readPin();collectionMount.dispose();collectionMount=null;collectionHost=null;collectionKey=null;}serial++;disposePanel();if(!buyerRoutes.has(p))buyerMount?.hide?.();lastPath=p;mountedHost=null;}
 const refresh=()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed'));
 let channel=null;try{channel=new BroadcastChannel('gramsetu-rich-account-session-v1');channel.onmessage=e=>{if(e.data==='changed'){clearPrivate();if(!document.hidden)refresh();}};}catch{}
 function notifyLocalIdentity(){try{channel?.postMessage('changed');localStorage.setItem('gramsetu-rich-account-session-v1',crypto.randomUUID());}catch{}refresh();}
 window.addEventListener('storage',e=>{if(e.key==='gramsetu-rich-account-session-v1'){clearPrivate();if(!document.hidden)refresh();}});
 document.addEventListener('visibilitychange',()=>{clearPrivate();if(!document.hidden)refresh();});
 window.addEventListener('focus',()=>{if(!document.hidden){clearPrivate();refresh();}});
 window.addEventListener('pageshow',e=>{if(e.persisted){clearPrivate();refresh();}});
 window.addEventListener('pagehide',()=>{clearPrivate();channel?.close();},{once:true});
 try{binding=await (RICH_CITY_BUILD?.rpcMode==='same_origin_village_city_v8'?bindV8:RICH_CITY_BUILD?.rpcMode==='same_origin_village_city_v7'?bindV7:RICH_CITY_BUILD?.rpcMode==='same_origin_village_city_v6'?bindV6:RICH_CITY_BUILD?.rpcMode==='same_origin_village_city_v5'?bindV5:RICH_CITY_BUILD?.rpcMode==='same_origin_village_city_v4'?bindV4:bindV3)({config:RICH_CITY_BUILD,onClearPrivate:clearPrivate});}catch{}
 async function ensureBinding(){
  if(current)return current;if(!binding)return null;
  if(!bindPending)bindPending=(async()=>{try{const v=await binding.bind();if(document.hidden)return null;current=v;audience=v.audience;cfg=v.config;if(cfg.enabled)configureCityCommercialBuyer(cfg);
    if(opsUi&&v.audience==='protected'&&actorValid(v.actor)){
      try{const loaders=await createOperationalArtifactLoader({...opsUi.artifactConfig,sourceSha:RICH_CITY_BUILD.sourceSha,origin:RICH_CITY_BUILD.origin,mode:'test',expectedActor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)artifactLoaders=loaders;}catch{artifactLoaders=null;}
    }
    if(reviewedBuild.RICH_CITY_STATEMENT_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){const readers=new Map();for(const role of statementRoutes.values()){try{readers.set(role,await createBeneficiaryStatementClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_STATEMENT_UI_BUILD,role,actor:v.actor,getSession:v.config.getSession}));}catch{}}if(current===v&&!document.hidden)statementReaders=readers;}
    return current===v?v:null;}catch{clearPrivate();return null;}finally{bindPending=null;}})();
  return bindPending;
 }
 await ensureBinding();
 function heading(host,title,detail){host.replaceChildren(node('h1',title),node('p',detail));}
 function blocked(host,reason){heading(host,'यह सुविधा अभी उपलब्ध नहीं है',reason);host.append(link('/commercial-city','वर्तमान उपलब्धता देखें'),link('/workspaces','कार्य क्षेत्रों की जानकारी'),link('/','मुख्य बाज़ार'));}
 function roleInfo(host){const grid=node('div',null,{class:'gs-grid'});for(const [id,title,tab] of roles){const card=node('article',null,{class:'gs-card'});card.append(node('h2',title),node('p',id==='customer'&&privateAllowed()?'अपने खाते से जाँचे ऑर्डर।':id==='seller'&&privateAllowed()?'सर्वर से आवंटित स्वीकार कार्य।':'सुविधा की सक्रियता और पात्रता की अलग जाँच जरूरी है।'));const options=sourceOptions.filter(([path])=>path.startsWith(id+'/'));for(const [path,label] of options){const supported=privateAllowed()&&(buyerAllowed('/workspace/'+path)||sellerAllowed('/workspace/'+path)||applicantAllowed('/workspace/'+path)||deliveryAllowed('/workspace/'+path)||dashboardAllowed('/workspace/'+path)||statementAllowed('/workspace/'+path)||staffAllowed('/workspace/'+path)||membershipAllowed('/workspace/'+path)||catalogueAllowed('/workspace/'+path)||stockAllowed('/workspace/'+path)||careAllowed('/workspace/'+path));card.append(link('/workspace/'+path,label+(path==='partner/delivery-application'&&deliveryDedicated()?' · नियंत्रित आवेदन':deliveryAllowed('/workspace/'+path)?' · स्थिति पढ़ें':dashboardAllowed('/workspace/'+path)||statementAllowed('/workspace/'+path)?' · नियंत्रित पढ़ना':supported?' · नियंत्रित टेस्ट':' · अभी बंद')));}if(!options.length)card.append(link('/workspace/'+id+'/'+tab,'कार्य क्षेत्र देखें · अभी बंद'));
 const application=id==='customer'?'/apply/buyer':'/apply/'+id;if(['customer','producer','seller','franchise','distributor','delivery'].includes(id))card.append(link(application,'पंजीकरण'+(id==='delivery'&&deliveryDedicated()?' · नियंत्रित आवेदन':deliveryAllowed(application)?' · स्थिति पढ़ें':applicantAllowed(application)?' · नियंत्रित टेस्ट':' · अभी बंद')));
 if(id==='delivery')card.append(link('/workspace/delivery/overview','मेरे आवेदन की स्थिति'+(deliveryAllowed('/workspace/delivery/overview')?' · नियंत्रित पढ़ना':' · अभी बंद')));
 const documents='/workspace/'+id+'/documents';if(documentRoutes.has(documents))card.append(link(documents,'निजी दस्तावेज़'+(membershipAllowed(documents)?' · नियंत्रित टेस्ट':' · अभी बंद')));
 if(['seller','producer','verifier','ops'].includes(id)){const target='/workspace/'+(id==='ops'?'operations':id)+'/catalogue';card.append(link(target,'जाँचा उत्पाद कार्यक्षेत्र'+(catalogueAllowed(target)?' · नियंत्रित पढ़ना':' · अभी बंद')));}
 if(['seller','franchise','distributor'].includes(id)){const target='/workspace/'+id+'/inventory';card.append(link(target,'स्टॉक रिकॉर्ड'+(stockAllowed(target)?' · नियंत्रित पढ़ना':' · अभी बंद')));}
 for(const [target,[,label]] of careRoutes)if(target.startsWith('/workspace/'+id+'/')||target==='/workspace/support/tickets'&&id==='ops')card.append(link(target,label+(careAllowed(target)?' · नियंत्रित टेस्ट':' · अभी बंद')));
 if(id==='finance')card.append(link('/workspace/finance/settlements','आवंटित वित्त विवरण'+(statementAllowed('/workspace/finance/settlements')?' · नियंत्रित पढ़ना':' · अभी बंद')));
 if(id==='finance'||id==='customer'){const target='/workspace/'+id+'/refund-status';card.append(link(target,'धनवापसी की सर्वर पुष्टि'+(refundAllowed(target)?' · नियंत्रित पढ़ना':' · अभी बंद')));}
 for(const [target,[,label]] of packetRoutes)if(target.startsWith('/workspace/'+id+'/'))card.append(link(target,label+(packetAllowed(target)?' · नियंत्रित आवंटित कार्य':' · अभी बंद')));
 if(id==='verifier')card.append(link('/workspace/verifier/enrollment','स्वतंत्र आवेदन जाँच'+(staffAllowed('/workspace/verifier/enrollment')?' · नियंत्रित टेस्ट':' · अभी बंद')));
 if(id==='ops')card.append(link('/workspace/operations/enrollment','स्वतंत्र संचालन पुष्टि'+(staffAllowed('/workspace/operations/enrollment')?' · नियंत्रित टेस्ट':' · अभी बंद')));
 grid.append(card);}host.append(grid);}
 async function mount(p,host){
  if(!host||p!==lastPath)return;mountedHost=host;await ensureBinding();if(!host.isConnected||p!==lastPath||document.hidden)return;const token=serial,active=()=>token===serial&&host.isConnected&&p===lastPath&&!document.hidden;
  if(p==='/workspaces'||p==='/join'||p==='/franchise'){
   heading(host,'GramSetu के कार्य क्षेत्र','हर भूमिका अलग सत्यापित अधिकारों से खुलेगी। आवेदन और कार्य अभी केवल स्वीकृत परीक्षण क्षमता में।');roleInfo(host);return;
  }
  if(p.startsWith('/gaon-saathi')){blocked(host,'गाँव साथी की मूल योजना सुरक्षित है। इस गाँव से शहर MVP में अभी सक्रिय नहीं।');return;}
  if(p==='/commercial-city'&&collectionClient&&(!privateAllowed()||!buyerAllowed(p))){heading(host,'वर्तमान क्षेत्र उपलब्धता','यह स्वतंत्र जाँची उपलब्धता है; वास्तविक खरीद, खाता या भुगतान यहाँ सक्रिय नहीं।');const scope=collectionContext(p);if(!collectionHost){collectionHost=node('section',null,{class:'gs-rich-collection-discovery','data-rich-city-availability':'true','aria-labelledby':'gs-collection-availability-title'});collectionKey=scope.key;collectionMount=mountCityCollectionDiscovery(collectionHost,{mode:collectionUi.mode,readPage:collectionClient,initialPin:collectionPin,collection:scope.collection,search:scope.search});}host.append(collectionHost);return;}
  if(audience==='unavailable'||!cfg){blocked(host,'सर्वर की स्वीकृत व्यावसायिक क्षमता की पुष्टि नहीं हुई। कैटलॉग शोध संदर्भ उपलब्ध हैं, खरीद या खाता सक्रिय नहीं।');return;}
  if((p==='/commercial-city'||privateAllowed()&&buyerRoutes.has(p))&&buyerAllowed(p)){
   heading(host,p==='/commercial-city'?'वर्तमान उत्पाद उपलब्धता':'मेरा थैला और ऑर्डर',audience==='public'?'नियंत्रित देखने का परीक्षण। वास्तविक खरीद नहीं।':'नियंत्रित शहर पिकअप परीक्षण। पैसा, डिलीवरी और वास्तविक बिक्री अभी बंद।');
   if(p.startsWith('/workspace/customer'))for(const target of ['/workspace/customer/receipts','/workspace/customer/returns','/workspace/customer/support'])host.append(link(target,careRoutes.get(target)[1]+(careAllowed(target)?' · नियंत्रित टेस्ट':' · अभी बंद')));
   if(p.startsWith('/workspace/customer'))host.append(link('/workspace/customer/refund-status','धनवापसी की सर्वर पुष्टि'+(refundAllowed('/workspace/customer/refund-status')?' · नियंत्रित पढ़ना':' · अभी बंद')));
   if(!buyerHost)buyerHost=node('section',null);host.append(buyerHost);
   if(!buyerMount)buyerMount=mountCityCommercialBuyer(p,buyerHost);else buyerMount.navigate(p);return;
  }
  if(!privateAllowed()){blocked(host,'यह केवल देखने की समीक्षा है। खाता, आवेदन, निजी ऑर्डर और भुगतान उपलब्ध नहीं।');return;}
  if(p==='/account'){
   heading(host,'मेरा खाता','केवल जारी किए अधिकृत परीक्षण खाते का प्रवेश।');
   const status=node('p','खाता सेवाओं की जाँच हो रही है।',{role:'status'});host.append(status);let session;
   try{session=await cfg.getSession();}catch{if(active())status.textContent='खाता सेवा उपलब्ध नहीं।';return;}if(!active())return;
   if(actorValid(session?.user?.id)){status.textContent='आप अपने खाते में हैं।';const out=node('button','साइन आउट करें',{type:'button',class:'gs-action'});const auth=current?.auth;if(!routeAllowed('auth','logout')||!auth){host.append(node('p','इस परीक्षण में साइन आउट सेवा स्वीकृत नहीं है।'));return;}out.onclick=async()=>{out.disabled=true;try{await auth.signOut();notifyLocalIdentity();}catch{clearPrivate();if(host.isConnected)host.append(node('p','खाता स्थिति स्पष्ट नहीं है। फिर खोलें।'));}};host.append(out,link('/workspace/customer/orders','मेरे ऑर्डर'));return;}
   const auth=current?.auth;if(!routeAllowed('auth','signin')||!auth){status.textContent='इस परीक्षण में साइन इन उपलब्ध नहीं है।';return;}status.textContent='अपने अधिकृत खाते से साइन इन करें।';
   const form=node('form'),email=node('input',null,{type:'email',name:'email',autocomplete:'username',required:'',maxlength:'254'}),pass=node('input',null,{type:'password',name:'password',autocomplete:'current-password',required:'',maxlength:'512'}),el=node('label','ईमेल'),pl=node('label','पासवर्ड'),submit=node('button','साइन इन',{type:'submit',class:'gs-action'});el.append(email);pl.append(pass);form.append(el,pl,submit);host.append(form);form.onsubmit=async e=>{e.preventDefault();if(!active())return;submit.disabled=true;try{await auth.signIn(email.value,pass.value);form.reset();notifyLocalIdentity();}catch{clearPrivate();if(host.isConnected)host.append(node('p','साइन इन की स्थिति स्पष्ट नहीं है। फिर खोलें।'));}finally{pass.value='';if(active())submit.disabled=false;}};return;
  }
  if(deliveryDedicated()&&['/apply/delivery','/workspace/partner/delivery-application'].includes(p)){
   heading(host,'डिलीवरी पार्टनर · नियंत्रित पंजीकरण','अलग स्वीकृत परीक्षण शर्तों के आधार पर आवेदन। कोई वास्तविक सेवा, भंडार, नकद या भुगतान सक्रिय नहीं।');const target=node('section');host.append(target,link('/workspace/delivery/overview','मेरी भूमिका और आवेदन स्थिति'),link('/workspace/delivery/documents','निजी दस्तावेज़'));
   configureCityCommercialEnrollment({...cfg,...artifactLoaders,enabled:true,mode:'test',deliveryDedicated:true});panelMount={dispose(){configureCityCommercialEnrollment({enabled:false});target.replaceChildren();}};await renderCityCommercialEnrollment('/apply/delivery',target);return;
  }
  if(deliveryAllowed(p)){
   heading(host,'डिलीवरी पार्टनर · आवेदन की स्थिति','केवल अपने खाते के जाँचे आवेदन और स्वतंत्र भूमिका स्थिति। नया आवेदन, काम का आवंटन, नकद, वास्तविक डिलीवरी और वापसी कार्रवाई अभी सक्रिय नहीं।');
   const state=node('p','अपना रिकॉर्ड जाँचा जा रहा है।',{role:'status','aria-live':'polite'}),rows=node('section'),refreshButton=node('button','स्थिति फिर जाँचें',{class:'gs-action',type:'button'});host.append(state,rows,refreshButton,link('/workspace/delivery/documents','निजी दस्तावेज़'+(membershipAllowed('/workspace/delivery/documents')?' · नियंत्रित पढ़ना':' · अभी बंद')),link('/workspace/delivery/deliveries','आवंटित डिलीवरी · अभी बंद'),link('/workspaces','सभी कार्य क्षेत्र'));
   const view=cfg,actor=current.actor;let version=0;
   const load=async()=>{const v=++version;rows.replaceChildren();state.textContent='अपना रिकॉर्ड जाँचा जा रहा है।';refreshButton.disabled=true;const same=async()=>active()&&v===version&&(await view.getSession())?.user?.id===actor&&active()&&v===version;
    try{if(!await same())return;const [applications,documents,dedicated]=await Promise.all([...deliveryRPC.map(n=>view.callRpc(n,{})),deliveryDedicated()?view.callRpc('read_my_city_commercial_delivery_status',{}):Promise.resolve(null)]);if(!await same())return;
     if(dedicated!==null&&(!Array.isArray(dedicated)||dedicated.some(x=>!actorValid(x?.enrollment_id)||typeof x.admission_current!=='boolean'||x.home_delivery_active!==false||!Array.isArray(x.coverage)||x.coverage.some(c=>!c||typeof c.district!=='string'||!(/^[1-9][0-9]{5}$/.test(c.pincode))||!['REVIEWED_PENDING_ROUTE','REVIEW_REQUIRED'].includes(c.status)))))throw Error('DELIVERY_STATUS_INVALID');
     if(!Array.isArray(applications)||!Array.isArray(documents))throw Error('DELIVERY_RECORD_UNAVAILABLE');
     const relevant=applications.filter(x=>x?.role==='DELIVERY'),docs=documents.filter(x=>x?.role==='DELIVERY');
     if(relevant.some(x=>!actorValid(x.enrollment_id)||!actorValid(x.policy_id)||typeof x.policy_current!=='boolean'||(x.intake_status!==null&&typeof x.intake_status!=='string'))||docs.some(x=>!actorValid(x.enrollment_id)||!actorValid(x.policy_id)||typeof x.role_current!=='boolean'||!relevant.some(y=>x.enrollment_id===y.enrollment_id&&x.policy_id===y.policy_id))||new Set(relevant.map(x=>x.enrollment_id)).size!==relevant.length||new Set(docs.map(x=>x.enrollment_id)).size!==docs.length)throw Error('DELIVERY_RECORD_INVALID');
     relevant.forEach(x=>{const doc=docs.find(y=>y.enrollment_id===x.enrollment_id),card=node('article',null,{class:'gs-card'});card.append(node('h2','मेरा डिलीवरी आवेदन'),node('p',['REJECTED','WITHDRAWN'].includes(x.intake_status)?'आवेदन वापस / अस्वीकृत।':x.policy_current!==true?'शर्तों की नई जाँच जरूरी।':'आवेदन का रिकॉर्ड मिला।'),node('p',(dedicated===null?doc?.role_current===true:dedicated.some(y=>y.enrollment_id===x.enrollment_id&&y.admission_current)&&doc?.role_current===true)&&x.policy_current===true?'स्वतंत्र भूमिका की वर्तमान जाँच सर्वर पर दर्ज है। काम या भुगतान की मंज़ूरी नहीं।':'भूमिका की स्वतंत्र मंज़ूरी अभी प्रमाणित नहीं।'));rows.append(card);});
     state.textContent=relevant.length?'अपने खाते की आवेदन स्थिति जाँची गई।':'अपने खाते में डिलीवरी आवेदन का रिकॉर्ड नहीं मिला। नया पंजीकरण अभी बंद है।';
    }catch{if(active()&&v===version){rows.replaceChildren();state.textContent='आवेदन की वर्तमान स्थिति सत्यापित नहीं हुई।';}}
    finally{if(active()&&v===version)refreshButton.disabled=false;}};
   refreshButton.onclick=()=>void load();panelMount={dispose(){version++;rows.replaceChildren();}};await load();return;
  }
  if(applicantAllowed(p)){heading(host,'पंजीकरण · नियंत्रित परीक्षण','जाँची हुई शर्तें और निजता सूचना मिलने पर ही आवेदन। कोई वास्तविक व्यवसाय सक्रियता नहीं।');const target=node('section');host.append(target);configureCityCommercialEnrollment({...cfg,...artifactLoaders,enabled:true,mode:'test'});panelMount={dispose(){configureCityCommercialEnrollment({enabled:false});target.replaceChildren();}};await renderCityCommercialEnrollment(applicantRoutes.get(p),target);return;}
  if(staffAllowed(p)){heading(host,p.includes('/verifier/')?'स्वतंत्र आवेदन जाँच':'स्वतंत्र संचालन पुष्टि','केवल सर्वर से आवंटित काम। अधिकार, समीक्षा और सक्रियता अलग हैं।');const target=node('section');host.append(target);configureCityCommercialEnrollmentReview({...cfg,enabled:true,deliveryReview:deliveryReview(),onlyDelivery:!opsGroup('staffReview',staffRPC)});const mounted=await mountCityCommercialEnrollmentReview(p,target);if(active())panelMount=mounted;else mounted?.dispose?.();return;}
  if(membershipAllowed(p)){heading(host,'निजी ग्रामसेतु दस्तावेज़','केवल अपने खाते की स्वीकृत शर्तों और भूमिका की वर्तमान जाँच के बाद। सरकारी प्रमाणपत्र नहीं।');const target=node('section');host.append(target);configureCityCommercialMembershipDocuments({...cfg,...artifactLoaders,enabled:true,...(p==='/workspace/delivery/documents'?{membershipRole:'DELIVERY',membershipReadOnly:!deliveryDocumentation()}:{})});panelMount=mountCityCommercialMembershipDocuments(p,target);return;}
  if(p==='/workspace/ops/verification'){heading(host,'स्वतंत्र पंजीकरण समीक्षा','भूमिका अधिकार सर्वर तय करता है। अलग कार्यक्षेत्र खोलें।');host.append(link('/workspace/verifier/enrollment','स्वतंत्र जाँच'),link('/workspace/operations/enrollment','संचालन पुष्टि'));return;}
  if(statementAllowed(p)){const view=current,role=statementRoutes.get(p);heading(host,'अपने खाते का वित्त विवरण · नियंत्रित परीक्षण','सिर्फ अधिकृत निजी विवरण; वास्तविक भुगतान या निकासी नहीं।');const target=node('section');host.append(target);panelMount=mountRichBeneficiaryStatement(target,{role:role.toUpperCase(),readPage:statementReaders.get(role),isCurrent:()=>active()&&current===view});return;}
  if(dashboardAllowed(p)){heading(host,'मेरी झलक · नियंत्रित परीक्षण','वर्तमान स्वतंत्र अधिकारों के आधार पर सीमित पढ़ने की समीक्षा। वास्तविक संचालन, भुगतान या नई सेवा नहीं।');const target=node('section');host.append(target);const view=current,captured=String(current.generation);
   const readSummary=createDashboardSummary({getCurrent:()=>active()&&current===view?{actor:view.actor,sessionEpoch:captured}:null,enabledRoute:n=>dashboardRoute(p,n),rpc:(name,args)=>view.config.callRpc(name,args)});panelMount=mountRichRoleSummary(target,{path:p,readSummary,isCurrent:()=>active()&&current===view});return;}
  if(catalogueAllowed(p)){heading(host,'जाँचा उत्पाद कार्यक्षेत्र · नियंत्रित परीक्षण','केवल अपने खाते के अधिकृत रिकॉर्ड। नई पुष्टि और समीक्षा के लिए स्वतंत्र जाँचे आवंटन और दस्तावेज़ सेवा अभी बंद हैं।');const target=node('section');host.append(target);configureCityCommercialCatalogue({...cfg,ops0212:true,allowedActions:catalogueCore,enabled:true});panelMount={dispose(){configureCityCommercialCatalogue({enabled:false});target.replaceChildren();}};await renderCityCommercialCatalogue('/workspace/'+catalogueRoles.get(p)+'/catalogue',target);return;}
  if(careAllowed(p)){const [kind,label]=careRoutes.get(p);heading(host,label+' · नियंत्रित परीक्षण','केवल इस खाते के सर्वर-सत्यापित रिकॉर्ड। कोई वास्तविक धनवापसी या भुगतान नहीं।');const target=node('section');host.append(target);
   if(kind==='receipt'){panelMount=mountCityCommercialCustomerReceipts(target,'customer','orders',{...cfg,customerReceiptsEnabled:true});return;}
   if(kind==='buyerSupport'||kind==='staffSupport'){const owner=kind==='buyerSupport',write=owner?careGroup('buyerSupportWrite',[...supportRead,'list_my_city_commercial_orders','open_my_city_commercial_support','act_my_city_commercial_support']):careGroup('staffSupportWrite',[...supportRead,'act_my_city_commercial_support']);configureCityCommercialSupport({...cfg,richAftercareRole:owner?'OWNER':'ASSIGNED',richAftercareWrite:write});panelMount=mountCityCommercialSupport(owner?'/workspace/customer/support':'/workspace/support/tickets',target);return;}
   if(['buyerReturn','sellerReturn','counterReturn','partnerReturn'].includes(kind)){const who=kind==='buyerReturn'?['customer','orders']:kind==='sellerReturn'?['seller','orders']:kind==='counterReturn'?['franchise','operations']:['partner','deliveries'];const write=kind==='buyerReturn'&&careGroup('buyerReturnWrite',['list_my_city_commercial_return_work','request_my_city_commercial_return']);panelMount=mountCityCommercialAftercare(target,...who,{...cfg,richAftercareUi:true,richAftercareReadOnly:!write});return;}
   const who=kind==='counterProof'?['franchise','operations']:['partner','deliveries'];panelMount=mountCityCommercialOperations(target,...who,{...cfg,serverCheckoutOnly:false,richAftercareReadOnly:!careGroup('counterProof',['list_my_city_commercial_operations_work','handover_city_commercial_pickup'])});return;
  }
  if(refundAllowed(p)){const owner=refundRoutes.get(p)==='owner';heading(host,'धनवापसी की सर्वर पुष्टि · नियंत्रित परीक्षण','केवल अपने खाते का या स्वतंत्र रूप से आवंटित वित्त रिकॉर्ड। नया भुगतान या धनवापसी भेजने का अधिकार नहीं।');const target=node('section');host.append(target);panelMount=mountCityRefundDiscovery(target,{mode:cfg.mode,role:owner?'OWNER':'FINANCE_STATUS',expectedActor:current.actor,getSession:cfg.getSession,listRefundStatus:owner?cfg.listMyRefundStatuses:cfg.listFinanceRefundStatuses,readRefundStatus:owner?cfg.readMyRefundStatus:cfg.readFinanceRefundStatus});return;}
  if(p==='/workspace/finance/refund-status'||p==='/workspace/customer/refund-status'){blocked(host,'धनवापसी की अलग मालिक/वित्त रीड-ओनली सेवा के लिए अधिकृत रिकॉर्ड की सूची और सर्वर पुष्टि बाकी है। पहचान संख्या स्वयं दर्ज नहीं करें। कोई धनवापसी कार्रवाई उपलब्ध नहीं।');return;}
  if(packetAllowed(p)){const [kind,label]=packetRoutes.get(p);heading(host,label+' · नियंत्रित आवंटित काम','केवल आपके चालू स्वतंत्र आवंटन। मात्रा या हालत अलग है तो पुष्टि न करें। वास्तविक बिक्री या भुगतान नहीं।');const target=node('section');host.append(target);panelMount=mountAssignedCityStock(target,{kind,config:cfg,expectedActor:current.actor,listApprovedStockPackets:cfg.listApprovedStockPackets,actApprovedStockPacket:cfg.actApprovedStockPacket,pendingHandles:packetPending});return;}
  if(stockAllowed(p)){heading(host,'स्टॉक का जाँचा रिकॉर्ड · नियंत्रित परीक्षण','यह स्टॉक रिकॉर्ड केवल पढ़ने की समीक्षा है। नया काम अलग जाँचा आवंटन मिलने पर ही संभव।');for(const [target,[,label]] of packetRoutes)if(target.startsWith('/workspace/'+stockRoutes.get(p)[0]+'/'))host.append(link(target,label+(packetAllowed(target)?' · आवंटित काम':' · अभी बंद')));const target=node('section');host.append(target);panelMount=mountCityCommercialStock(target,...stockRoutes.get(p),{...cfg,ops0212:true});return;}
  if(p.startsWith('/workspace/')){
   const [,_,role,tab]=p.split('/');const detail=roles.find(x=>x[0]===role);
   if(!detail){blocked(host,'यह भूमिका सत्यापित नहीं है।');return;}
   // Existing canonical operation validates actor/route and never trusts visible
   // role labels. No other role or legacy fixture dashboard is mounted.
   if(sellerAllowed(p)&&cityCommercialOperationsEnabled(role,tab,cfg)){heading(host,detail[1]+' कार्यक्षेत्र','केवल सर्वर से आवंटित अधिकृत काम।');const target=node('section');host.append(target);panelMount=mountCityCommercialOperations(target,role,tab,cfg);return;}
   blocked(host,detail[1]+' की इस सुविधा का अलग सर्वर, पात्रता और ऑपरेशन सत्यापन बाकी है।');return;
  }
  blocked(host,'पंजीकरण और व्यवसाय सक्रियता की अलग जाँच बाकी है। जानकारी यहाँ से अनधिकृत रूप से नहीं ली जाएगी।');
 }
 function placeAvailability(target,p){if(!collectionHost)return;if(p==='/'){const hero=target.querySelector('[data-home-hero]'),photo=hero?.querySelector('[data-gs-home-photo-stage]'),sections=hero?.querySelector('[data-home-collections]');if(hero){if(window.matchMedia('(max-width:760px)').matches&&photo){(sections||photo).before(collectionHost);}else hero.after(collectionHost);}else target.prepend(collectionHost);}else target.prepend(collectionHost);}
 const guestNarrow=window.matchMedia('(max-width:760px)');guestNarrow.addEventListener('change',()=>{if(lastPath==='/'&&collectionHost){const target=document.querySelector('#app-main');if(target)placeAvailability(target,lastPath);}});
 function decoratePublic(p,root){
  if(p==='/'||p.startsWith('/browse/')||p.startsWith('/product/')||p==='/search'){
   const target=root.querySelector('#app-main');if(!target)return;
   const scope=collectionContext(p);
   if(collectionClient&&scope){
    if(!collectionHost){collectionHost=node('section',null,{class:'gs-rich-collection-discovery','data-rich-city-availability':'true','aria-labelledby':'gs-collection-availability-title'});collectionKey=scope.key;collectionMount=mountCityCollectionDiscovery(collectionHost,{mode:collectionUi.mode,readPage:collectionClient,initialPin:collectionPin,collection:scope.collection,search:scope.search,checkoutPath:buyerAllowed('/commercial-city')&&privateAllowed()?'#/commercial-city':null});}
    placeAvailability(target,p);
    const sections=target.querySelector('[data-home-collections]');if(sections&&!sections.querySelector('[data-cow-availability-link]')){const cow=link('/browse/village-origin?availability=cow','गौ-आधारित उत्पादों की अलग उपलब्धता जाँच');cow.dataset.cowAvailabilityLink='';sections.querySelector('.section-inner')?.append(cow);}
   }else{const card=node('section',null,{class:'gs-card','data-rich-city-discovery-note':'true'});card.append(node('h2','संदर्भ और वर्तमान उपलब्धता अलग हैं'),node('p','कैटलॉग में शोध से मिले संदर्भ हैं; गाँव की उत्पत्ति, विक्रेता, स्टॉक, कीमत और सेवा की पुष्टि के बाद ही खरीद की क्षमता बनती है।'),link('/commercial-city','पिन कोड से वर्तमान उपलब्धता देखें'));if(p==='/'){const sections=target.querySelector('[data-home-collections]');if(sections)sections.after(card);else target.append(card);}else target.prepend(card);}
  }
 }
 return Object.freeze({get audience(){return audience;},handles,prepare,mount,resetIdentity,decoratePublic});
}
