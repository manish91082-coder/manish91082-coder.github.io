import {mountCityStockInterest} from './city-commercial-stock-interest.js';
import {MAKE_TO_ORDER_OPS,SHORTAGE_OPS,COUNTER_ASSIST_OPS,STOCK_INTEREST_OPS,BUY_AGAIN_OP} from './ops-route-arg-shapes-0227.mjs';
import {reverseCostPaths,createReverseCostReadClient,mountReverseCostRead} from './rich-reverse-cost-read.mjs';
import {mountSignedMixedBagReview} from './rich-mixed-bag-review.mjs';
import {mountMixedAtomicTest} from './rich-mixed-atomic-test.mjs';
import {mountMixedNativeV2} from './rich-mixed-native-v2.mjs';
import {mountMixedPayableTest} from './rich-mixed-payable-test.mjs';
import {createPickupRequestRecoveryClient} from './rich-pickup-request-recovery.mjs';
import {mountSignedBatchTest} from './rich-batch-action-test.mjs';
import {isBatchAftercarePath,mountSignedBatchAftercareTest} from './rich-batch-aftercare-review.mjs';
import {mountSignedHomeCod} from './rich-home-cod-test.mjs';
import {createSignedHomeStaffWrite} from './rich-home-staff-write-test.mjs';
import {createSignedHomeBuyerWrite} from './rich-home-buyer-write-test.mjs';
import {createHomeScopedPane,scopes as homeScopes,reviewHomeApproval} from './rich-home-scoped.mjs';
import {mountCityCommercialHome} from './city-commercial-home.js';
import {mountCityCommercialHomeReturns} from './city-commercial-home-returns.js';
import {RICH_CITY_BUILD,RICH_CITY_OPS_UI_BUILD,RICH_CITY_CATALOGUE_STOCK_BUILD,RICH_CITY_PACKET_UI_BUILD,RICH_CITY_AFTERCARE_UI_BUILD,RICH_CITY_REFUND_UI_BUILD,RICH_CITY_COLLECTION_UI_BUILD} from './rich-city-build.js';
import * as localBuild from './rich-city-build.js';
import {createCatalogueActionReview,mountCatalogueLocalityReview} from './rich-catalogue-action-review.mjs';
import {createRichShellBinding as bindV3} from './rich-shell-binding-v3.mjs';
import {createRichShellBinding as bindV4} from './rich-shell-binding-v4.mjs';
import {createRichShellBinding as bindV5} from './rich-shell-binding-v5.mjs';
import {createRichShellBinding as bindV6} from './rich-shell-binding-v6.mjs';
import {createRichShellBinding as bindV8} from './rich-shell-binding-v8.mjs';
import {createRichShellBinding as bindV7} from './rich-shell-binding-v7.mjs';
import {createLegacyImageMetadataClient,mountLegacyImageMetadata} from './rich-legacy-image-metadata.mjs';
import {createOpsAIClient,mountOpsAI} from './rich-ops-ai.mjs';
import {createOpsSystemClient,mountOpsSystem} from './rich-ops-system.mjs';
import {createTrainingReceiptClient,mountTrainingReceipt} from './rich-training-receipt.mjs';
import {createOpsAuditClient,mountOpsAudit} from './rich-ops-audit.mjs';
import {createMediaMetadataClient,mountMediaMetadata} from './rich-media-metadata.mjs';
import {createOpsWorkClient,mountOpsWork} from './rich-ops-work.mjs';
import {mountTrainingPractice} from './training-practice-panel.mjs';
import {roleForTrainingRoute} from './training-practice-engine.mjs';
import {createWishlistClient,mountRichWishlist} from './rich-wishlist.mjs';
import {createOpsHealthClient,mountOpsHealthSummary} from './rich-ops-health.mjs';
import {createSavedAddressClient,mountSavedAddressSummary} from './rich-saved-addresses.mjs';
import * as reviewedBuild from './rich-city-build.js';
import {createFinanceSettlementClient,settlementLane} from './rich-finance-settlement-client.mjs';
import {createReviewedPosClient,mountReviewedPos} from './rich-pos-reviewed-client.mjs';
import {mountCityCommercialFinance} from './city-commercial-finance.js';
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
import {admitTitleScope,titleScopeCurrent,mountFranchiseTitle} from './city-franchise-title-test.js';
import {createOperationalArtifactLoader} from './operational-artifact-loader.mjs';
import {configureCityCommercialBag,mountCityCommercialBag,cityCommercialBagEnabled} from './city-commercial-bag.js';
import {configureCityCommercialBuyer,mountCityCommercialBuyer} from './city-commercial-buyer.js';
import {createSlotReplacementClient} from './city-slot-replacement-client.js';
import {createRichE08CashClient,createRichE08SuccessorClient,mountRichE08Successor} from './rich-e08-cash-client.mjs';
import {mountCityCommercialCenterCash as mountReviewedE08Cash} from './city-commercial-center-cash-reviewed.js';
import {cityCommercialOperationsEnabled,mountCityCommercialOperations,mountCityMadeToOrder,mountCityPickupShortage,mountCityCounterDraftReview} from './city-commercial-operations.js';
import {configureCityCommercialEnrollment,renderCityCommercialEnrollment} from './city-commercial-enrollment.js';
import {CITY_ENROLLMENT_REVIEW_LIMIT,canOpenCityPartnerReview,configureCityCommercialEnrollmentReview,mountCityCommercialEnrollmentReview} from './city-commercial-enrollment-review.js';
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
const staffRoutes=new Set(['/workspace/verifier/enrollment','/workspace/operations/enrollment','/workspace/ops/verification']);
const documentRoutes=new Set(['/membership/documents','/workspace/customer/documents','/workspace/producer/documents','/workspace/seller/documents','/workspace/franchise/documents','/workspace/distributor/documents','/workspace/delivery/documents']);
const applicantRPC=['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','submit_city_commercial_enrollment'];
const applicantDocumentRoles=new Map([['/apply/buyer',['customer','खरीदार']],['/apply/producer',['producer','उत्पादक']],['/apply/seller',['seller','विक्रेता']],['/apply/franchise',['franchise','शहर फ़्रेंचाइज़']],['/apply/distributor',['distributor','वितरक']]]);
const staffRPC=['list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review'];
const deliveryRoutes=new Set(['/apply/delivery','/workspace/delivery/overview','/workspace/partner/delivery-application']);
const deliveryRPC=['read_my_city_commercial_enrollments','list_my_city_commercial_membership_documents'];
const documentRPC=['list_my_city_commercial_membership_documents','issue_my_city_commercial_membership_document','read_my_city_commercial_membership_document'];
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sha64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function reviewedOpsUi(config,approval){
 try{
  const m=JSON.parse(config.routeManifestJson);
  return exact(approval,['version','mode','sourceSha','routeManifestSha256','opsUiReviewSha256','groups','artifactConfig'])&&approval.version==='GS_RICH_OPS_UI_BINDING_V1'&&approval.mode==='test'&&approval.sourceSha===config.sourceSha&&approval.routeManifestSha256===config.routeManifestSha256&&sha64(approval.opsUiReviewSha256)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V3','GS_VILLAGE_CITY_ROUTE_MANIFEST_V4','GS_VILLAGE_CITY_ROUTE_MANIFEST_V5','GS_VILLAGE_CITY_ROUTE_MANIFEST_V6','GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(m.version)&&m.audience==='full_synthetic'&&Array.isArray(approval.groups)&&new Set(approval.groups).size===approval.groups.length&&approval.groups.every(g=>['applicant','staffReview','membership','deliveryRead','deliveryEnrollment','deliveryDocuments','deliveryReview','dashboardRead','deliveryApprove','pickupCoverage','partnerApplicationRead'].includes(g))&&exact(approval.artifactConfig,['manifestJson','manifestSha256'])&&sha64(approval.artifactConfig.manifestSha256)?approval:null;
 }catch{return null;}
}
const catalogueCore=['list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions'];
const catalogueRoles=new Map([['/workspace/seller/catalogue','seller'],['/workspace/seller/products','seller'],['/workspace/seller/add-product','seller'],['/workspace/producer/catalogue','producer'],['/workspace/producer/products','producer'],['/workspace/verifier/catalogue','verifier'],['/workspace/operations/catalogue','operations'],['/workspace/ops/catalogue','operations']]);
const stockRoutes=new Map([['/workspace/seller/inventory',['seller','inventory']],['/workspace/franchise/operations',['franchise','operations']],['/workspace/franchise/inventory',['franchise','inventory']],['/workspace/distributor/inventory',['distributor','inventory']],['/workspace/distributor/operations',['distributor','operations']],['/workspace/partner/tasks',['partner','tasks']],['/workspace/partner/deliveries',['partner','deliveries']]]);
function reviewedCatalogueStockUi(config,approval){try{const m=JSON.parse(config.routeManifestJson);return exact(approval,['version','mode','sourceSha','routeManifestSha256','uiReviewSha256','groups'])&&approval.version==='GS_RICH_CATALOGUE_STOCK_V1'&&approval.mode==='test'&&approval.sourceSha===config.sourceSha&&approval.routeManifestSha256===config.routeManifestSha256&&sha64(approval.uiReviewSha256)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V4','GS_VILLAGE_CITY_ROUTE_MANIFEST_V5','GS_VILLAGE_CITY_ROUTE_MANIFEST_V6','GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(m.version)&&m.audience==='full_synthetic'&&Array.isArray(approval.groups)&&new Set(approval.groups).size===approval.groups.length&&approval.groups.every(g=>['catalogueRead','stockRead','sellerDraft'].includes(g))?approval:null;}catch{return null;}}
const packetRoutes=new Map([
 ['/workspace/seller/source-receipt',['RECEIVE','मूल स्थल की प्राप्ति']],['/workspace/verifier/source-inspection',['INSPECT','स्वतंत्र माल जाँच']],
 ['/workspace/seller/custody-dispatch',['DISPATCH','अधिकृत माल भेजें']],['/workspace/distributor/custody-dispatch',['DISPATCH','अधिकृत माल भेजें']],['/workspace/franchise/custody-dispatch',['DISPATCH','अधिकृत माल भेजें']],
 ['/workspace/distributor/custody-receive',['CUSTODY_RECEIVE','अधिकृत माल स्वीकारें']],['/workspace/franchise/custody-receive',['CUSTODY_RECEIVE','अधिकृत माल स्वीकारें']],['/workspace/partner/custody-receive',['CUSTODY_RECEIVE','अधिकृत माल स्वीकारें']]
]);
function reviewedPacketUi(config,approval){try{const m=JSON.parse(config.routeManifestJson);return exact(approval,['version','mode','sourceSha','routeManifestSha256','uiReviewSha256'])&&approval.version==='GS_RICH_PACKET_UI_V1'&&approval.mode==='test'&&approval.sourceSha===config.sourceSha&&approval.routeManifestSha256===config.routeManifestSha256&&sha64(approval.uiReviewSha256)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V5','GS_VILLAGE_CITY_ROUTE_MANIFEST_V6','GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(m.version)&&m.audience==='full_synthetic'?approval:null;}catch{return null;}}
const careRoutes=new Map([
 ['/workspace/customer/receipts',['receipt','मेरी भुगतान पावती']],['/workspace/customer/support',['buyerSupport','मेरी शिकायतें']],['/workspace/customer/returns',['buyerReturn','मेरी वापसी की स्थिति']],
 ['/workspace/support/tickets',['staffSupport','आवंटित शिकायत समीक्षा']],['/workspace/operations/support',['staffSupport','आवंटित शिकायत समीक्षा']],['/workspace/ops/support',['staffSupport','आवंटित शिकायत समीक्षा']],['/workspace/ops/support-assignment',['opsSupport','स्वतंत्र सहायता अधिकारी तय करें']],
 ['/workspace/seller/returns',['sellerReturn','वापसी की स्थिति']],['/workspace/franchise/returns',['counterReturn','वापस आया माल — स्थिति']],['/workspace/partner/returns',['partnerReturn','वापस आया माल — स्थिति']],
 ['/workspace/franchise/pickup-proof',['counterProof','केंद्र का एकबारगी प्रमाण']],['/workspace/partner/pickup-proof',['partnerProof','केंद्र का एकबारगी प्रमाण']]
]);
// Original stock/custody tabs and assigned counter pickup are distinct work.
const originalPickupLinks=new Map([
 ['/workspace/franchise/operations','/workspace/franchise/pickup-proof'],
 ['/workspace/partner/tasks','/workspace/partner/pickup-proof'],
 ['/workspace/partner/deliveries','/workspace/partner/pickup-proof']
]);
const aftercareGroups=['receipt','buyerSupportRead','buyerSupportWrite','staffSupportRead','staffSupportWrite','buyerReturnRead','buyerReturnWrite','returnStaffRead','counterRead','counterProof','sellerPickupAccept','sellerPickupPack','returnStaffReview','returnStaffReceive','opsSupportRead','opsSupportAssign'];
function reviewedAftercare(config,a){try{const m=JSON.parse(config.routeManifestJson);return exact(a,['version','mode','sourceSha','routeManifestSha256','uiReviewSha256','groups'])&&a.version==='GS_RICH_AFTERCARE_UI_V1'&&a.mode==='test'&&a.sourceSha===config.sourceSha&&a.routeManifestSha256===config.routeManifestSha256&&sha64(a.uiReviewSha256)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V6','GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(m.version)&&m.audience==='full_synthetic'&&Array.isArray(a.groups)&&new Set(a.groups).size===a.groups.length&&a.groups.every(g=>aftercareGroups.includes(g))&&(!a.groups.some(g=>['sellerPickupAccept','sellerPickupPack','returnStaffReview','returnStaffReceive','opsSupportRead','opsSupportAssign'].includes(g))||m.version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8')?a:null;}catch{return null;}}
// The original finance statement and assigned refund status are independent capabilities.
const financeRefundLinks=new Set(['/workspace/ops/finance','/workspace/finance/settlements']);
const financeRefundTarget='/workspace/finance/refund-status';
const refundRoutes=new Map([['/workspace/customer/refund-status','owner'],['/workspace/finance/refund-status','finance']]);
function reviewedRefundUi(config,a){try{const m=JSON.parse(config.routeManifestJson);return exact(a,['version','mode','sourceSha','routeManifestSha256','uiReviewSha256','roles'])&&a.version==='GS_RICH_REFUND_UI_V1'&&a.mode==='test'&&a.sourceSha===config.sourceSha&&a.routeManifestSha256===config.routeManifestSha256&&sha64(a.uiReviewSha256)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(m.version)&&m.audience==='full_synthetic'&&Array.isArray(a.roles)&&new Set(a.roles).size===a.roles.length&&a.roles.every(g=>['owner','finance'].includes(g))?a:null;}catch{return null;}}
function reviewedCollectionUi(a,build){try{return exact(a,['version','mode','sourceSha','origin','routeReviewSha256','uiReviewSha256','route'])&&a.version==='GS_RICH_COLLECTION_UI_V1'&&a.mode==='test'&&/^[a-f0-9]{40}$/.test(a.sourceSha)&&a.origin===location.origin&&a.origin.startsWith('https://')&&sha64(a.routeReviewSha256)&&sha64(a.uiReviewSha256)&&a.route===COLLECTION_PAGE_RPC&&(!build||build.sourceSha===a.sourceSha&&build.origin===a.origin&&build.mode===a.mode)?a:null;}catch{return null;}}
function collectionContext(p){const q=new URLSearchParams(location.hash.split('?')[1]||'');if(!['/','/commercial-city','/browse/village-origin','/browse/local-food','/browse/arts-crafts','/search'].includes(p))return null;const division=p==='/search'?q.get('division'):p.startsWith('/browse/')?p.slice('/browse/'.length):null;if(division&&!['village-origin','local-food','arts-crafts'].includes(division))return null;if(q.get('district')||q.get('category'))return null;const c=division==='village-origin'?(p!='/search'&&q.get('availability')==='cow'?'VILLAGE_COW_BASED':'VILLAGE_ORIGIN'):division==='local-food'?'MP_LOCAL_FOOD':division==='arts-crafts'?'MP_ART_HANDLOOM':'ALL';return {collection:c,search:q.get('q')||'',key:p+'|'+c+'|'+(q.get('q')||'')};}
const actorValid=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export async function createRichCityShell(){
 // Only reviewed new config is accepted by the manifest binding. Neither
 // rejected config nor legacy direct transport may fall back to private APIs.
 let audience='unavailable',cfg=null,current=null,binding=null,bindPending=null,bindPendingEpoch=-1,bindEpoch=0,artifactLoaders=null;
 const opsUi=reviewedOpsUi(RICH_CITY_BUILD,RICH_CITY_OPS_UI_BUILD),catalogueStockUi=reviewedCatalogueStockUi(RICH_CITY_BUILD,RICH_CITY_CATALOGUE_STOCK_BUILD),packetUi=reviewedPacketUi(RICH_CITY_BUILD,RICH_CITY_PACKET_UI_BUILD),careUi=reviewedAftercare(RICH_CITY_BUILD,RICH_CITY_AFTERCARE_UI_BUILD),refundUi=reviewedRefundUi(RICH_CITY_BUILD,RICH_CITY_REFUND_UI_BUILD),collectionUi=reviewedCollectionUi(RICH_CITY_COLLECTION_UI_BUILD,RICH_CITY_BUILD);
 let collectionClient=null,collectionMount=null,collectionHost=null,collectionKey=null,collectionPin='',checkoutPin='';try{if(collectionUi)collectionClient=createCollectionPageClient({origin:collectionUi.origin,mode:collectionUi.mode});}catch{}
 let e08CashClient=null,e08SuccessorClient=null;
 const e08Paths=new Map([
 ['/workspace/customer/center-cash',['BUYER','customer','orders','केंद्र पर टेस्ट नकद विकल्प']],
 ['/workspace/franchise/cash-collection',['COLLECTED','franchise','cash-collection','केंद्र पर जाँची नकद प्राप्ति']],
 ['/workspace/partner/cash-collection',['COLLECTED','partner','cash-collection','केंद्र पर जाँची नकद प्राप्ति']],
 ['/workspace/franchise/cash-count',['COUNTED','franchise','cash-count','स्वतंत्र टेस्ट नकद गिनती']],
 ['/workspace/partner/cash-count',['COUNTED','partner','cash-count','स्वतंत्र टेस्ट नकद गिनती']],
 ['/workspace/finance/cash-review',['FINANCE','finance','cash-review','स्वतंत्र टेस्ट नकद मिलान']]
 ]);
 const e08RecoveryPath='/workspace/cash-recovery';
 const e08Allowed=p=>privateAllowed()&&actorValid(current?.actor)&&e08CashClient?.actor===current.actor&&e08CashClient.isCurrent()&&e08Paths.get(p)?.[0]===e08CashClient.role;
 const e08RecoverAllowed=()=>privateAllowed()&&actorValid(current?.actor)&&e08SuccessorClient?.actor===current.actor&&e08SuccessorClient.isCurrent();
 function appendE08Cash(host,p){if(!e08Allowed(p))return;const [,,tab,label]=e08Paths.get(p),role=e08Paths.get(p)[1],target=node('section',null,{'data-rich-e08-cash':'true','aria-label':label});host.append(target);const previous=panelMount,part=mountReviewedE08Cash(target,role,tab,e08CashClient.config);panelMount={dispose(){previous?.dispose?.();part.dispose();}};}
 function appendE08ToOriginal(host,p){
  if(p==='/workspace/customer/orders'&&e08Allowed('/workspace/customer/center-cash'))appendE08Cash(host,'/workspace/customer/center-cash');
  const parentRole=p==='/workspace/franchise/operations'?'franchise':['/workspace/partner/tasks','/workspace/partner/deliveries'].includes(p)?'partner':null;
  if(parentRole)for(const suffix of ['cash-collection','cash-count']){const target='/workspace/'+parentRole+'/'+suffix;if(e08Allowed(target))host.append(link(target,e08Paths.get(target)[3]+' · नियंत्रित टेस्ट'));}
  if(['/workspace/finance/settlements','/workspace/ops/finance'].includes(p)&&e08Allowed('/workspace/finance/cash-review'))host.append(link('/workspace/finance/cash-review','नकद का अलग स्वतंत्र टेस्ट मिलान'));
  if(e08RecoverAllowed()&&['/workspace/customer/orders','/workspace/franchise/operations','/workspace/partner/tasks','/workspace/partner/deliveries','/workspace/finance/settlements','/workspace/ops/finance'].includes(p))host.append(link(e08RecoveryPath,'पुराने अनिश्चित टेस्ट रिकॉर्ड की केवल पुष्टि'));
 }
 const titlePaths=['/workspace/ops/franchise-title-finance','/workspace/ops/franchise-title-ops'];
 let titleViews=new Map();
 // Requested route is not authority. Build/session and a fresh native role,
 // actor, exact packet/review/session ADMIT must all verify before any label.
 async function titleAdmission(path,view){
  const approval=localBuild.RICH_CITY_FRANCHISE_TITLE_UI_BUILD??null,b=RICH_CITY_BUILD;
  if(!privateAllowed()||!actorValid(view?.actor)||!titlePaths.includes(path)||!approval||Object.keys(approval).sort().join(',')!=='mode,origin,reviewSha256,routeManifestSha256,sourceSha,version'||approval.version!=='GS_RICH_FRANCHISE_TITLE_UI_V2'||approval.mode!=='test'||b?.mode!=='test'||b?.rpcMode!=='same_origin_village_city_v8'||approval.origin!==location.origin||!/^https:\/\/[a-z0-9-]+\.invalid$/.test(location.origin)||approval.origin!==b.origin||approval.sourceSha!==b.sourceSha||approval.routeManifestSha256!==b.routeManifestSha256||!sha64(approval.reviewSha256))return null;
  const isCurrent=()=>current===view&&!document.hidden&&privateAllowed(),roleIntent=path===titlePaths[0]?'FINANCE':'OPS';
  async function send(role,op,args,scope){if(!isCurrent()||(await view.config.getSession())?.user?.id!==view.actor)throw Error('TITLE_DENIED');
   const r=await fetch('/api/gramsetu/local-test/franchise-title/'+role+'/'+op,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','x-gramsetu-expected-actor':view.actor,...(scope?{'x-gramsetu-title-scope':scope}:{})},body:JSON.stringify(args)});
   if(!r.ok||!isCurrent()||r.headers.get('content-type')?.split(';')[0].trim()!=='application/json'||!r.body)throw Error('TITLE_DENIED');
   const reader=r.body.getReader();let count=0,text='';const decoder=new TextDecoder('utf-8',{fatal:true});try{while(true){const x=await reader.read();if(x.done)break;count+=x.value.byteLength;if(count>1024)throw Error('TITLE_DENIED');text+=decoder.decode(x.value,{stream:true});}text+=decoder.decode();}catch(e){await reader.cancel().catch(()=>{});throw e;}
   if(!isCurrent()||(await view.config.getSession())?.user?.id!==view.actor)throw Error('TITLE_DENIED');return JSON.parse(text);
  }
  return admitTitleScope({enabled:true,mode:'test',actor:view.actor,path,isCurrent,getSession:view.config.getSession,admit:p=>{if(p!==path)throw Error('TITLE_DENIED');return send(roleIntent,'ADMIT',{});},request:(v,op,args)=>{if(v.path!==path||v.actor!==view.actor||v.role!==roleIntent||!sha64(v.scopeSha256))throw Error('TITLE_DENIED');const allowed=v.role==='FINANCE'?['CONFIRM_PAID_REVIEW']:['APPROVE_RETAIL','CONVERT_TITLE'];const keys=Object.keys(args||{}).sort().join(',');if(op==='READ'?keys!=='':op==='ACK'?keys!=='operation,requestId'||!allowed.includes(args.operation)||!actorValid(args.requestId):!allowed.includes(op)||keys!=='confirmed,requestId'||args.confirmed!==true||!actorValid(args.requestId))throw Error('TITLE_DENIED');return send(v.role,op,args,v.scopeSha256);}});
 }
 let homeMounts=[];let packetOutcomes=new Map(),verifiedEnrollmentPolicies=new Set(),issuedDocumentKeys=new Set();let serial=0,panelMount=null,buyerMount=null,buyerHost=null,lastPath='',mountedHost=null;
 const practiceApproval=reviewedBuild.RICH_CITY_TRAINING_PRACTICE_BUILD;
 const practiceAllowed=p=>!!(roleForTrainingRoute(p)&&exact(practiceApproval,['version','mode','origin','sourceSha','contentSha256','reviewSha256','routes','officialCompletion'])&&practiceApproval.version==='GS_RICH_TRAINING_PRACTICE_V1'&&practiceApproval.mode==='review_only'&&practiceApproval.origin===location.origin&&/^https:\/\//.test(location.origin)&&/^[a-f0-9]{40}$/.test(practiceApproval.sourceSha)&&(!RICH_CITY_BUILD||practiceApproval.sourceSha===RICH_CITY_BUILD.sourceSha)&&practiceApproval.contentSha256==='42c5ffd97779d206403512c3dd36b80419e95fbe4f3dfefb0918968ab965fe87'&&sha64(practiceApproval.reviewSha256)&&practiceApproval.officialCompletion===false&&Array.isArray(practiceApproval.routes)&&new Set(practiceApproval.routes).size===practiceApproval.routes.length&&practiceApproval.routes.every(x=>!!roleForTrainingRoute(x))&&practiceApproval.routes.includes(p));
 const handles=p=>p==='/commercial-city'||p==='/account'||p==='/join'||p==='/workspaces'||p==='/franchise'||p==='/membership/documents'||p.startsWith('/apply/')||p.startsWith('/workspace/')||p.startsWith('/gaon-saathi');
 const routeAllowed=(lane,name)=>binding?.enabledRoute(lane,name)===true;
 const privateAllowed=()=>cfg?.enabled===true&&audience==='protected';
 const counterAssistAllowed=p=>p==='/workspace/franchise/pickup-proof'&&privateAllowed()&&cfg?.mode==='test'&&actorValid(current?.actor)&&
  [COUNTER_ASSIST_OPS.read,COUNTER_ASSIST_OPS.review].every(name=>routeAllowed('operations',name));
 const shortageRole=p=>p==='/workspace/customer/orders'?'BUYER':p===financeRefundTarget?'FINANCE':null;
 const shortageAllowed=p=>!!(shortageRole(p)&&privateAllowed()&&cfg?.mode==='test'&&actorValid(current?.actor)&&
  routeAllowed('operations',SHORTAGE_OPS.list)&&(shortageRole(p)==='FINANCE'||routeAllowed('operations',SHORTAGE_OPS.choose)));
 const buyerAllowed=p=>p==='/commercial-city'?routeAllowed('guest','list_city_commercial_pickup_offers'):
   p==='/workspace/customer/cart'?['list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','list_my_city_commercial_orders'].every(n=>routeAllowed('private',n)):
   buyerRoutes.has(p)&&routeAllowed('private','list_my_city_commercial_orders');
 const checkoutGroupReady=()=>privateAllowed()&&buyerAllowed('/commercial-city')&&buyerAllowed('/workspace/customer/cart');
 const checkoutActorReady=()=>checkoutGroupReady()&&actorValid(current?.actor);
 // The ordinary bag uses the bound private RPC client only. Keep signed
 // fixture carts and controlled review lanes separate from this TEST view.
 const ordinaryBatchReady=()=>checkoutActorReady()&&cfg.mode==='test'&&cfg.serverCheckoutOnly===false&&
  RICH_CITY_BUILD?.rpcMode==='same_origin_village_city_v8'&&location.hostname.endsWith('.invalid')&&
  cfg.batchBagEnabled===true&&['submit_my_city_commercial_pickup_batch','read_my_city_commercial_pickup_batch']
   .every(name=>routeAllowed('private',name))&&
  !Object.keys(localBuild).some(k=>/^RICH_CITY_(?:MIXED_|BATCH_|OFFER_PREVIEW)/.test(k)&&localBuild[k]!=null);
 const checkoutReady=()=>checkoutActorReady()&&(cfg.batchBagEnabled!==true||ordinaryBatchReady());
 const checkoutNeedsSignIn=()=>checkoutGroupReady()&&!actorValid(current?.actor);
 const sellerLegacy=p=>p==='/workspace/seller/orders'&&cfg?.serverCheckoutOnly===true&&['list_my_city_commercial_operations_work','accept_city_commercial_pickup_order'].every(n=>routeAllowed('private',n));
 const sellerTestAccept=p=>p==='/workspace/seller/orders'&&careGroup('sellerPickupAccept',['list_my_city_commercial_operations_work'])&&routeAllowed('private','accept_city_commercial_pickup_order');
 const sellerTestPack=p=>p==='/workspace/seller/orders'&&careGroup('sellerPickupPack',['list_my_city_commercial_operations_work','pack_city_commercial_pickup']);
 const sellerAllowed=p=>sellerLegacy(p)||sellerTestAccept(p)||sellerTestPack(p);
 const opsGroup=(g,methods)=>!!(opsUi?.groups.includes(g)&&artifactLoaders&&privateAllowed()&&actorValid(current?.actor)&&methods.every(n=>routeAllowed('operations',n)));
 const applicantAllowed=p=>applicantRoutes.has(p)&&opsGroup('applicant',applicantRoutes.get(p)==='/apply/buyer'?[...applicantRPC,'activate_my_city_commercial_buyer']:applicantRPC)&&typeof artifactLoaders?.loadApprovedArtifacts==='function';
 const deliveryReview=()=>opsGroup('deliveryReview',staffRPC)&&JSON.parse(RICH_CITY_BUILD.routeManifestJson).version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8';
 const deliveryApprove=()=>deliveryReview()&&opsGroup('deliveryApprove',[...staffRPC,'approve_my_city_commercial_delivery_assignment']);
 const staffAllowed=p=>staffRoutes.has(p)&&(opsGroup('staffReview',staffRPC)||deliveryReview());
 const deliveryDedicated=()=>opsGroup('deliveryEnrollment',['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_delivery_status','submit_city_commercial_delivery_enrollment'])&&JSON.parse(RICH_CITY_BUILD.routeManifestJson).version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'&&typeof artifactLoaders?.loadApprovedArtifacts==='function';
 const deliveryDocumentation=()=>deliveryDedicated()&&opsGroup('deliveryDocuments',documentRPC);
 const deliveryAllowed=p=>deliveryRoutes.has(p)&&opsGroup('deliveryRead',deliveryRPC)&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V7','GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(JSON.parse(RICH_CITY_BUILD.routeManifestJson).version);
 const membershipAllowed=p=>documentRoutes.has(p)&&typeof artifactLoaders?.loadApprovedDocumentTemplate==='function'&&typeof artifactLoaders?.loadApprovedAgreementTerms==='function'&&(p==='/workspace/delivery/documents'?(deliveryDocumentation()||deliveryAllowed('/apply/delivery')&&opsGroup('deliveryRead',['read_my_city_commercial_membership_document'])):opsGroup('membership',documentRPC));
 const sellerDraftMethods=[...catalogueCore,'read_my_city_commercial_catalogue_context','submit_city_commercial_catalogue_draft','read_my_city_commercial_actor_activations'];
 const sellerDraftAllowed=p=>p==='/workspace/seller/add-product'&&catalogueStockUi?.groups.includes('sellerDraft')&&privateAllowed()&&actorValid(current?.actor)&&JSON.parse(RICH_CITY_BUILD.routeManifestJson).version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'&&sellerDraftMethods.every(n=>routeAllowed('operations',n));
 const catalogueAllowed=p=>catalogueStockUi?.groups.includes('catalogueRead')&&privateAllowed()&&actorValid(current?.actor)&&catalogueRoles.has(p)&&catalogueCore.every(n=>routeAllowed('operations',n));
 const stockAllowed=p=>catalogueStockUi?.groups.includes('stockRead')&&privateAllowed()&&actorValid(current?.actor)&&stockRoutes.has(p)&&routeAllowed('operations','list_my_city_commercial_stock_dashboard');
 const refundAllowed=p=>{const role=refundRoutes.get(p);return !!(role&&refundUi?.roles.includes(role)&&privateAllowed()&&actorValid(current?.actor)&&['list','read'].every(n=>routeAllowed('refundStatus',role+'-'+n))&&(role==='owner'?typeof cfg.listMyRefundStatuses==='function'&&typeof cfg.readMyRefundStatus==='function':typeof cfg.listFinanceRefundStatuses==='function'&&typeof cfg.readFinanceRefundStatus==='function'));};
 const linkedFinanceRefundAllowed=p=>financeRefundLinks.has(p)&&refundAllowed(financeRefundTarget);
 function appendFinanceRefundLink(host,p){
  if(!financeRefundLinks.has(p))return;
  const section=node('section',null,{class:'gs-card','data-rich-finance-refund-link':'true'});
  section.append(node('h2','धनवापसी की अलग सर्वर स्थिति'),node('p','केवल स्वतंत्र रूप से आवंटित रिकॉर्ड जाँचें। यह निकासी, सेटलमेंट या नई धनवापसी शुरू करने का अधिकार नहीं है। आवंटन की पुष्टि सर्वर करेगा।'));
  if(linkedFinanceRefundAllowed(p))section.append(link(financeRefundTarget,'आवंटित धनवापसी स्थिति जाँचें'));
  else section.append(node('p','धनवापसी स्थिति की अलग सेवा अभी उपलब्ध नहीं है।'));
  host.append(section);
 }

 const careGroup=(g,names)=>!!(careUi?.groups.includes(g)&&privateAllowed()&&actorValid(current?.actor)&&names.every(n=>routeAllowed(n==='list_my_city_commercial_orders'?'private':'aftercare',n)));
 const supportRead=['list_my_city_commercial_support','read_my_city_commercial_support_case'];
 const careAllowed=p=>{const k=careRoutes.get(p)?.[0];if(k==='receipt')return careGroup('receipt',['list_my_city_commercial_customer_receipt_orders','read_my_city_commercial_customer_receipt']);if(k==='buyerSupport')return careGroup('buyerSupportRead',supportRead);if(k==='staffSupport')return careGroup('staffSupportRead',supportRead);if(k==='opsSupport')return careGroup('opsSupportRead',['list_my_city_commercial_support']);if(k==='buyerReturn')return careGroup('buyerReturnRead',['list_my_city_commercial_return_work']);if(['sellerReturn','counterReturn','partnerReturn'].includes(k))return careGroup('returnStaffRead',['list_my_city_commercial_return_work']);if(['counterProof','partnerProof'].includes(k))return careGroup('counterRead',['list_my_city_commercial_operations_work']);return false;};
 const linkedPickupAllowed=p=>originalPickupLinks.has(p)&&careAllowed(originalPickupLinks.get(p));
 function appendOriginalPickupLink(host,p){
  const target=originalPickupLinks.get(p);if(!target)return;
  const section=node('section',null,{class:'gs-card','data-rich-assigned-pickup-link':'true'});
  section.append(node('h2','केंद्र पर सामान सौंपने का अलग काम'),node('p','यह ग्राहक को निर्धारित केंद्र पर सामान सौंपने की जाँच है। स्टॉक स्वामित्व, घर तक डिलीवरी या डिलीवरी की कमाई नहीं। आवंटन सर्वर जाँचेगा।'));
  if(linkedPickupAllowed(p))section.append(link(target,'आवंटित केंद्र पिकअप काम जाँचें'));
  else section.append(node('p','केंद्र पिकअप की अलग सेवा अभी उपलब्ध नहीं है।'));
  host.append(section);
 }

 const statementRoutes=new Map([['/workspace/seller/billing','seller'],['/workspace/franchise/billing','franchise'],['/workspace/partner/settlement','counter'],['/workspace/producer/settlements','producer'],['/workspace/finance/settlements','finance'],['/workspace/ops/finance','finance']]);
 let financeSettlementClients=new Map(),statementReaders=new Map(),savedAddressReader=null,opsHealthReader=null,wishlistClient=null,opsWorkClient=null,mediaMetadataReader=null,opsAuditReader=null,trainingReceiptClient=null,opsSystemReader=null,opsAIReader=null,legacyMetadataReader=null;
 const legacyMetadataAllowed=p=>p==='/workspace/ops/legacy-images'&&privateAllowed()&&actorValid(current?.actor)&&typeof legacyMetadataReader==='function';
 const opsAIAllowed=p=>p==='/workspace/ops/ai'&&privateAllowed()&&actorValid(current?.actor)&&typeof opsAIReader==='function';
 const opsSystemAllowed=p=>p==='/workspace/ops/system'&&privateAllowed()&&actorValid(current?.actor)&&typeof opsSystemReader==='function';
 const trainingRole=p=>p==='/workspace/partner/training'?'partner':p==='/workspace/franchise/training'?'franchise':null;
 const trainingReceiptAllowed=p=>!!(trainingRole(p)&&privateAllowed()&&actorValid(current?.actor)&&trainingReceiptClient?.[trainingRole(p)]);
 const opsAuditAllowed=p=>p==='/workspace/ops/audit'&&privateAllowed()&&actorValid(current?.actor)&&typeof opsAuditReader==='function';
 const mediaMetadataAllowed=p=>p==='/workspace/ops/media-review'&&privateAllowed()&&actorValid(current?.actor)&&typeof mediaMetadataReader==='function';
 const opsWorkRoutes=new Map([['/workspace/ops/orders','orders'],['/workspace/ops/logistics','logistics']]);
 const opsWorkAllowed=p=>opsWorkRoutes.has(p)&&privateAllowed()&&actorValid(current?.actor)&&typeof opsWorkClient?.[opsWorkRoutes.get(p)]==='function';
 const wishlistAllowed=p=>p==='/workspace/customer/wishlist'&&privateAllowed()&&actorValid(current?.actor)&&!!wishlistClient;
 const opsHealthAllowed=p=>p==='/workspace/ops/overview'&&privateAllowed()&&actorValid(current?.actor)&&typeof opsHealthReader==='function';
 const savedAddressAllowed=p=>p==='/workspace/customer/addresses'&&privateAllowed()&&actorValid(current?.actor)&&typeof savedAddressReader==='function';
 // Original buyer tabs are navigation only. No UI route grants a role,
 // data access or permission; every existing pane rechecks the server/session.
 function appendCustomerNav(host,p){
  if(!privateAllowed()||!actorValid(current?.actor)||!p.startsWith('/workspace/customer'))return;
  const nav=node('nav',null,{class:'gs-action-row','data-rich-customer-nav':'true','aria-label':'मेरे खाते के काम'});
  const activePath=p==='/workspace/customer'?'/workspace/customer/overview':p;
  for(const [item,label] of sourceOptions.filter(([key])=>key.startsWith('customer/'))){
   const path='/workspace/'+item,allowed=path.endsWith('/wishlist')?wishlistAllowed(path):path.endsWith('/addresses')?savedAddressAllowed(path):path.endsWith('/support')?careAllowed(path):buyerAllowed(path);
   if(allowed){const a=link(path,label);if(path===activePath){a.setAttribute('aria-current','page');a.setAttribute('class','gs-action primary');}nav.append(a);}
   else nav.append(node('span',label+' · अभी बंद',{class:'gs-action ghost','aria-disabled':'true',style:'cursor:default'}));
  }
  host.append(nav);
 }
 const settlementAllowed=p=>settlementLane(p)&&privateAllowed()&&actorValid(current?.actor)&&financeSettlementClients.get(p)?.isCurrent()===true;
 function appendSettlement(host,p){const cfg=financeSettlementClients.get(p)?.config;if(!settlementAllowed(p)||!cfg)return;const target=node('section',null,{'data-rich-finance-settlement':'true'});host.append(target);const previous=panelMount;const finance=mountCityCommercialFinance(target,settlementLane(p)==='finance'?'finance':'operations',settlementLane(p)==='finance'?'settlements':'finance',cfg);panelMount={dispose(){previous?.dispose?.();finance.dispose();}};}
 const statementAllowed=p=>statementRoutes.has(p)&&privateAllowed()&&actorValid(current?.actor)&&statementReaders.has(statementRoutes.get(p));
 const profileAllowed=p=>p==='/workspace/producer/profile'&&opsGroup('dashboardRead',['read_my_city_commercial_actor_activations','read_my_city_commercial_enrollments']);
 const partnerApplicationAllowed=p=>p==='/workspace/partner/application'&&opsGroup('partnerApplicationRead',['read_my_city_commercial_enrollments'])&&JSON.parse(RICH_CITY_BUILD.routeManifestJson).version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8';
 const partnerNetworkAllowed=p=>p==='/workspace/ops/partners'&&opsGroup('staffReview',['list_my_city_commercial_enrollment_review_work']);
 const dashboardPaths=new Set(DASHBOARD_ROUTES),pickupCoveragePaths=new Set(['/workspace/seller/service-area','/workspace/franchise/territories']);
 const dashRoleMethods=p=>p.startsWith('/workspace/partner/')?['read_my_city_commercial_delivery_status']:['read_my_city_commercial_actor_activations','read_my_city_commercial_enrollments'];
 const dashboardAllowed=p=>dashboardPaths.has(p)&&(!pickupCoveragePaths.has(p)||opsGroup('pickupCoverage',dashRoleMethods(p)))&&opsGroup('dashboardRead',dashRoleMethods(p))&&['GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'].includes(JSON.parse(RICH_CITY_BUILD.routeManifestJson).version);
 const dashboardRoute=(p,n)=>n==='list_my_city_commercial_operations_work'?(p==='/workspace/seller/overview'?routeAllowed('private',n)&&!routeAllowed('aftercare',n):p==='/workspace/franchise/overview'&&routeAllowed('aftercare',n)):routeAllowed('operations',n);
 const packetAllowed=p=>!!(packetUi&&privateAllowed()&&actorValid(current?.actor)&&packetRoutes.has(p)&&routeAllowed('operations','list_my_reviewed_packet_actions')&&routeAllowed('packet','action')&&typeof cfg.listApprovedStockPackets==='function'&&typeof cfg.actApprovedStockPacket==='function');
 function disposePanel(){for(const x of homeMounts)x.dispose?.();homeMounts=[];panelMount?.dispose?.();panelMount=null;}
 function clearPrivate(reason,retainUnpublishedBind=false){
  if(!retainUnpublishedBind)bindEpoch++;configureCityCommercialBuyer(null);configureCityCommercialBag();serial++;checkoutPin='';collectionMount?.clearCheckout?.();disposePanel();packetOutcomes=new Map();verifiedEnrollmentPolicies=new Set();issuedDocumentKeys=new Set();titleViews=new Map();e08CashClient=null;e08SuccessorClient=null;buyerMount?.dispose?.();buyerMount=null;buyerHost=null;current=null;cfg=null;artifactLoaders=null;financeSettlementClients=new Map();statementReaders=new Map();savedAddressReader=null;opsHealthReader=null;wishlistClient=null;opsWorkClient=null;mediaMetadataReader=null;opsAuditReader=null;trainingReceiptClient=null;opsSystemReader=null;opsAIReader=null;legacyMetadataReader=null;audience='unavailable';configureCityCommercialSupport({enabled:false});configureCityCommercialCatalogue({enabled:false});configureCityCommercialEnrollment({enabled:false});configureCityCommercialEnrollmentReview({enabled:false});configureCityCommercialMembershipDocuments({enabled:false});
  // Clear credentials, receipts, custody proof and any private panel immediately,
  // not only on the next RPC. No cached view is restored without fresh bind.
  if(mountedHost?.isConnected){mountedHost.replaceChildren(node('p',reason==='private_request_denied'?'निजी रिकॉर्ड उपलब्ध नहीं हैं। अनुमति या खाते की स्थिति फिर जाँचें।':'खाते की स्थिति फिर जाँची जा रही है।',{role:'status'}));if(reason==='private_request_denied'){const retry=node('button','स्थिति फिर जाँचें',{class:'gs-action',type:'button'});retry.addEventListener('click',()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));mountedHost.append(retry);}}
 }
 function resetIdentity(){clearPrivate();}
 function prepare(p){if(p!=='/commercial-city')checkoutPin='';const next=collectionContext(p)?.key||null;if(collectionMount&&next!==collectionKey){collectionPin=collectionMount.readPin();collectionMount.dispose();collectionMount=null;collectionHost=null;collectionKey=null;}serial++;disposePanel();if(!buyerRoutes.has(p))buyerMount?.hide?.();lastPath=p;mountedHost=null;}
 const refresh=()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed'));
 let channel=null;try{channel=new BroadcastChannel('gramsetu-rich-account-session-v1');channel.onmessage=e=>{if(e.data==='changed'){clearPrivate();if(!document.hidden)refresh();}};}catch{}
 function notifyLocalIdentity(){try{channel?.postMessage('changed');localStorage.setItem('gramsetu-rich-account-session-v1',crypto.randomUUID());}catch{}refresh();}
 window.addEventListener('storage',e=>{if(e.key==='gramsetu-rich-account-session-v1'){clearPrivate();if(!document.hidden)refresh();}});
 document.addEventListener('visibilitychange',()=>{clearPrivate();if(!document.hidden)refresh();});
 window.addEventListener('focus',()=>{if(!document.hidden){clearPrivate();refresh();}});
 window.addEventListener('pageshow',e=>{if(e.persisted){clearPrivate();refresh();}});
 window.addEventListener('pagehide',()=>{clearPrivate();channel?.close();},{once:true});
 try{binding=await (RICH_CITY_BUILD?.rpcMode==='same_origin_village_city_v8'?bindV8:RICH_CITY_BUILD?.rpcMode==='same_origin_village_city_v7'?bindV7:RICH_CITY_BUILD?.rpcMode==='same_origin_village_city_v6'?bindV6:RICH_CITY_BUILD?.rpcMode==='same_origin_village_city_v5'?bindV5:RICH_CITY_BUILD?.rpcMode==='same_origin_village_city_v4'?bindV4:bindV3)({config:RICH_CITY_BUILD,onClearPrivate:reason=>clearPrivate(reason,reason!=='private_request_denied'&&current===null&&!!bindPending),localPaymentApproval:localBuild.RICH_CITY_LOCAL_TEST_PAYMENT_UI_BUILD??null});}catch{}
 async function ensureBinding(){
  if(bindPending){
   const previous=bindPending,previousEpoch=bindPendingEpoch,requestedEpoch=bindEpoch;
   const completed=await previous;if(completed&&completed===current)return completed;
   if(document.hidden||requestedEpoch!==bindEpoch||requestedEpoch<=previousEpoch)return null;
   if(bindPending)return bindPending; // newer mount already started its fresh bind
  }
  if(current)return current;if(!binding)return null;
  const attempt=bindEpoch;bindPendingEpoch=attempt;
  const work=Promise.resolve().then(async()=>{try{const v=await binding.bind();if(attempt!==bindEpoch||document.hidden)return null;current=v;audience=v.audience;cfg=v.config;if(cfg.enabled){const approval=reviewedBuild.RICH_CITY_SLOT_REPLACEMENT_UI_BUILD??null;let slotCfg=approval===null?{}:{slotReplacementEnabled:true};if(approval!==null&&v.audience==='protected'&&actorValid(v.actor)){try{slotCfg=await createSlotReplacementClient({build:RICH_CITY_BUILD,approval,actor:v.actor,getSession:v.config.getSession});}catch{}}let pickupRequestRecovery=null;const recoveryApproval=reviewedBuild.RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD??null;if(recoveryApproval&&v.audience==='protected'&&actorValid(v.actor)){try{pickupRequestRecovery=await createPickupRequestRecoveryClient({build:RICH_CITY_BUILD,approval:recoveryApproval,actor:v.actor,getSession:v.config.getSession,isCurrent:()=>current===v&&!document.hidden});}catch{}}if(attempt!==bindEpoch||current!==v||document.hidden)return null;configureCityCommercialBag(ordinaryBatchReady()?cfg:undefined);
   configureCityCommercialBuyer({...cfg,...slotCfg,pickupRequestRecovery,buyAgainEnabled:cfg.mode==='test'&&v.audience==='protected'&&routeAllowed('operations',BUY_AGAIN_OP),pickupCheckoutEnabled:checkoutReady(),pickupCheckoutSignInRequired:checkoutNeedsSignIn()});}
    if(opsUi&&v.audience==='protected'&&actorValid(v.actor)){
      try{const loaders=await createOperationalArtifactLoader({...opsUi.artifactConfig,sourceSha:RICH_CITY_BUILD.sourceSha,origin:RICH_CITY_BUILD.origin,mode:'test',expectedActor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)artifactLoaders=loaders;}catch{if(attempt===bindEpoch&&current===v)artifactLoaders=null;}
    }
    if(reviewedBuild.RICH_CITY_FINANCE_SETTLEMENT_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){const clients=new Map();try{const only=await createFinanceSettlementClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_FINANCE_SETTLEMENT_UI_BUILD,actor:v.actor,getSession:v.config.getSession});clients.set(only.path,only);}catch{}if(current===v&&!document.hidden)financeSettlementClients=clients;}
    if(reviewedBuild.RICH_CITY_STATEMENT_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){const readers=new Map();for(const role of statementRoutes.values()){try{readers.set(role,await createBeneficiaryStatementClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_STATEMENT_UI_BUILD,role,actor:v.actor,getSession:v.config.getSession}));}catch{}}if(current===v&&!document.hidden)statementReaders=readers;}
    if(v.audience==='protected'&&actorValid(v.actor)){
      const ctx={build:RICH_CITY_BUILD,actor:v.actor,getSession:v.config.getSession,isCurrent:()=>current===v&&!document.hidden};
      if(localBuild.RICH_CITY_CENTER_CASH_UI_BUILD){try{const x=await createRichE08CashClient({...ctx,approval:localBuild.RICH_CITY_CENTER_CASH_UI_BUILD});if(current===v&&!document.hidden)e08CashClient=x;}catch{}}
      if(localBuild.RICH_CITY_CENTER_CASH_RECOVERY_UI_BUILD){try{const x=createRichE08SuccessorClient({...ctx,approval:localBuild.RICH_CITY_CENTER_CASH_RECOVERY_UI_BUILD});if(current===v&&!document.hidden)e08SuccessorClient=x;}catch{}}
    }
    if(reviewedBuild.RICH_CITY_SAVED_ADDRESS_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){try{const reader=await createSavedAddressClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_SAVED_ADDRESS_UI_BUILD,actor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)savedAddressReader=reader;}catch{}}
    if(reviewedBuild.RICH_CITY_OPS_HEALTH_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){try{const reader=await createOpsHealthClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_OPS_HEALTH_UI_BUILD,actor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)opsHealthReader=reader;}catch{}}
    if(reviewedBuild.RICH_CITY_WISHLIST_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){try{const client=await createWishlistClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_WISHLIST_UI_BUILD,actor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)wishlistClient=client;}catch{}}
    if(reviewedBuild.RICH_CITY_OPS_WORK_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){try{const client=await createOpsWorkClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_OPS_WORK_UI_BUILD,actor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)opsWorkClient=client;}catch{}}
    if(reviewedBuild.RICH_CITY_MEDIA_METADATA_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){try{const reader=await createMediaMetadataClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_MEDIA_METADATA_UI_BUILD,actor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)mediaMetadataReader=reader;}catch{}}
    if(reviewedBuild.RICH_CITY_OPS_AUDIT_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){try{const reader=await createOpsAuditClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_OPS_AUDIT_UI_BUILD,actor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)opsAuditReader=reader;}catch{}}
    if(reviewedBuild.RICH_CITY_TRAINING_RECEIPT_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){try{const client=await createTrainingReceiptClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_TRAINING_RECEIPT_UI_BUILD,actor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)trainingReceiptClient=client;}catch{}}
    if(reviewedBuild.RICH_CITY_OPS_SYSTEM_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){try{const reader=await createOpsSystemClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_OPS_SYSTEM_UI_BUILD,actor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)opsSystemReader=reader;}catch{}}
    if(reviewedBuild.RICH_CITY_OPS_AI_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){try{const reader=await createOpsAIClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_OPS_AI_UI_BUILD,actor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)opsAIReader=reader;}catch{}}
    if(reviewedBuild.RICH_CITY_LEGACY_METADATA_UI_BUILD&&v.audience==='protected'&&actorValid(v.actor)){try{const reader=await createLegacyImageMetadataClient({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_LEGACY_METADATA_UI_BUILD,actor:v.actor,getSession:v.config.getSession});if(current===v&&!document.hidden)legacyMetadataReader=reader;}catch{}}
    return attempt===bindEpoch&&current===v?v:null;}catch{if(attempt===bindEpoch)clearPrivate();return null;}finally{if(bindPending===work){bindPending=null;bindPendingEpoch=-1;}}});
  bindPending=work;return work;
 }
 await ensureBinding();
 function heading(host,title,detail){host.replaceChildren(node('h1',title),node('p',detail));}
 function blocked(host,reason){heading(host,'यह सुविधा अभी उपलब्ध नहीं है',reason);host.append(link('/commercial-city','वर्तमान उपलब्धता देखें'),link('/workspaces','कार्य क्षेत्रों की जानकारी'),link('/','मुख्य बाज़ार'));}
 function roleInfo(host){const grid=node('div',null,{class:'gs-grid'});for(const [id,title,tab] of roles){const card=node('article',null,{class:'gs-card'});card.append(node('h2',title),node('p',id==='customer'&&privateAllowed()?'अपने खाते से जाँचे ऑर्डर।':id==='seller'&&privateAllowed()?'सर्वर से आवंटित स्वीकार कार्य।':'सुविधा की सक्रियता और पात्रता की अलग जाँच जरूरी है।'));const options=sourceOptions.filter(([path])=>path.startsWith(id+'/'));for(const [path,label] of options){const supported=privateAllowed()&&(buyerAllowed('/workspace/'+path)||sellerAllowed('/workspace/'+path)||applicantAllowed('/workspace/'+path)||deliveryAllowed('/workspace/'+path)||dashboardAllowed('/workspace/'+path)||profileAllowed('/workspace/'+path)||partnerApplicationAllowed('/workspace/'+path)||partnerNetworkAllowed('/workspace/'+path)||sellerDraftAllowed('/workspace/'+path)||settlementAllowed('/workspace/'+path)||statementAllowed('/workspace/'+path)||savedAddressAllowed('/workspace/'+path)||opsHealthAllowed('/workspace/'+path)||wishlistAllowed('/workspace/'+path)||opsWorkAllowed('/workspace/'+path)||mediaMetadataAllowed('/workspace/'+path)||opsAuditAllowed('/workspace/'+path)||trainingReceiptAllowed('/workspace/'+path)||opsSystemAllowed('/workspace/'+path)||opsAIAllowed('/workspace/'+path)||legacyMetadataAllowed('/workspace/'+path)||staffAllowed('/workspace/'+path)||membershipAllowed('/workspace/'+path)||catalogueAllowed('/workspace/'+path)||stockAllowed('/workspace/'+path)||careAllowed('/workspace/'+path));card.append(link('/workspace/'+path,label+(settlementAllowed('/workspace/'+path)?financeSettlementClients.get('/workspace/'+path)?.config.readbackOnly?' · केवल नियंत्रित पढ़ना':' · नियंत्रित लेखा समीक्षा':trainingReceiptAllowed('/workspace/'+path)?' · नियंत्रित अभ्यास रसीद, आधिकारिक प्रशिक्षण बंद':practiceAllowed('/workspace/'+path)?' · स्थानीय अभ्यास, आधिकारिक प्रशिक्षण बंद':wishlistAllowed('/workspace/'+path)?' · नियंत्रित पसंद':path==='partner/delivery-application'&&deliveryDedicated()?' · नियंत्रित आवेदन':deliveryAllowed('/workspace/'+path)?' · स्थिति पढ़ें':dashboardAllowed('/workspace/'+path)||profileAllowed('/workspace/'+path)||partnerApplicationAllowed('/workspace/'+path)||partnerNetworkAllowed('/workspace/'+path)||statementAllowed('/workspace/'+path)||savedAddressAllowed('/workspace/'+path)||opsHealthAllowed('/workspace/'+path)||opsWorkAllowed('/workspace/'+path)||mediaMetadataAllowed('/workspace/'+path)||opsAuditAllowed('/workspace/'+path)||opsSystemAllowed('/workspace/'+path)||opsAIAllowed('/workspace/'+path)||legacyMetadataAllowed('/workspace/'+path)?' · नियंत्रित पढ़ना':supported?' · नियंत्रित टेस्ट':linkedPickupAllowed('/workspace/'+path)?' · केंद्र काम की अलग जाँच':linkedFinanceRefundAllowed('/workspace/'+path)?' · धनवापसी स्थिति की अलग जाँच':' · अभी बंद')));}if(!options.length){const target='/workspace/'+id+'/'+tab;card.append(link(target,id==='distributor'?'वितरक की झलक'+(dashboardAllowed(target)?' · पात्रता जाँचें':' · अभी बंद'):'कार्य क्षेत्र देखें · अभी बंद'));}
 const application=id==='customer'?'/apply/buyer':'/apply/'+id;if(['customer','producer','seller','franchise','distributor','delivery'].includes(id))card.append(link(application,'पंजीकरण'+(id==='delivery'&&deliveryDedicated()?' · नियंत्रित आवेदन':deliveryAllowed(application)?' · स्थिति पढ़ें':applicantAllowed(application)?' · नियंत्रित टेस्ट':' · अभी बंद')));
 if(id==='delivery')card.append(link('/workspace/delivery/overview','मेरे आवेदन की स्थिति'+(deliveryAllowed('/workspace/delivery/overview')?' · नियंत्रित पढ़ना':' · अभी बंद')));
 const documents='/workspace/'+id+'/documents';if(documentRoutes.has(documents))card.append(link(documents,'निजी दस्तावेज़'+(membershipAllowed(documents)?' · नियंत्रित टेस्ट':' · अभी बंद')));
 if(['seller','producer','verifier','ops'].includes(id)){const target='/workspace/'+(id==='ops'?'operations':id)+'/catalogue';card.append(link(target,'जाँचा उत्पाद कार्यक्षेत्र'+(catalogueAllowed(target)?' · नियंत्रित पढ़ना':' · अभी बंद')));}
 if(id==='ops')for(const path of titlePaths){const view=titleViews.get(path);if(titleScopeCurrent(view))card.append(link(path,view.role==='FINANCE'?'आवंटित फ्रेंचाइजी वित्त समीक्षा':'आवंटित फ्रेंचाइजी स्वामित्व समीक्षा'));}
 if(['seller','franchise','distributor'].includes(id)){const target='/workspace/'+id+'/inventory';card.append(link(target,'स्टॉक रिकॉर्ड'+(stockAllowed(target)?' · नियंत्रित पढ़ना':' · अभी बंद')));}
 for(const [target,[,label]] of careRoutes)if(target.startsWith('/workspace/'+id+'/')||target==='/workspace/support/tickets'&&id==='ops')card.append(link(target,label+(careAllowed(target)?' · नियंत्रित टेस्ट':' · अभी बंद')));
 if(id==='finance')card.append(link('/workspace/finance/settlements','आवंटित वित्त विवरण'+(settlementAllowed('/workspace/finance/settlements')?(financeSettlementClients.get('/workspace/finance/settlements')?.config.readbackOnly?' · केवल नियंत्रित पढ़ना':' · नियंत्रित लेखा समीक्षा'):statementAllowed('/workspace/finance/settlements')?' · नियंत्रित पढ़ना':linkedFinanceRefundAllowed('/workspace/finance/settlements')?' · धनवापसी स्थिति की अलग जाँच':' · अभी बंद')));
 for(const target of Object.keys(homeScopes))if(target.startsWith('/workspace/'+id+'/'))card.append(link(target,'घर डिलीवरी का अलग नियंत्रित रिकॉर्ड · पात्रता जाँचें'));
 if(id==='finance'||id==='customer'){const target='/workspace/'+id+'/refund-status';card.append(link(target,'धनवापसी की सर्वर पुष्टि'+(refundAllowed(target)?' · नियंत्रित पढ़ना':' · अभी बंद')));}
 for(const [target,[,label]] of packetRoutes)if(target.startsWith('/workspace/'+id+'/'))card.append(link(target,label+(packetAllowed(target)?' · नियंत्रित आवंटित कार्य':' · अभी बंद')));
 if(id==='verifier')card.append(link('/workspace/verifier/enrollment','स्वतंत्र आवेदन जाँच'+(staffAllowed('/workspace/verifier/enrollment')?' · नियंत्रित टेस्ट':' · अभी बंद')));
 if(id==='ops'&&settlementAllowed('/workspace/ops/finance'))card.append(link('/workspace/ops/finance',financeSettlementClients.get('/workspace/ops/finance')?.config.readbackOnly?'स्वतंत्र लेखा स्थिति · केवल नियंत्रित पढ़ना':'स्वतंत्र लेखा समीक्षा · नियंत्रित टेस्ट'));
 if(id==='ops')card.append(link('/workspace/operations/enrollment','स्वतंत्र संचालन पुष्टि'+(staffAllowed('/workspace/operations/enrollment')?' · नियंत्रित टेस्ट':' · अभी बंद')));
 for(const [target,[,role,,label]] of e08Paths)if(id===role&&e08Allowed(target))card.append(link(target,label+' · नियंत्रित टेस्ट'));
 if(id==='customer'&&e08RecoverAllowed())card.append(link(e08RecoveryPath,'पुराने अनिश्चित टेस्ट रिकॉर्ड की केवल पुष्टि'));
 grid.append(card);}host.append(grid);}
 async function mountOriginal(p,host,reportMounted){
  if(!host||p!==lastPath)return;mountedHost=host;const bound=await ensureBinding();if(bindPending||bound!==current||!host.isConnected||p!==lastPath||document.hidden)return;const token=serial,active=()=>!bindPending&&bound===current&&token===serial&&mountedHost===host&&host.isConnected&&p===lastPath&&!document.hidden;for(const [path,client] of financeSettlementClients){if(!await client.check())financeSettlementClients.delete(path);}if(!active())return;if(p==='/workspaces'){titleViews=new Map();if(localBuild.RICH_CITY_FRANCHISE_TITLE_UI_BUILD&&current?.actor){const view=current;for(const path of titlePaths){const admitted=await titleAdmission(path,view);if(!active()||current!==view)return;if(admitted)titleViews.set(path,admitted);}}}
  try{
  if(p==='/workspaces'||p==='/join'||p==='/franchise'){
   heading(host,'GramSetu के कार्य क्षेत्र','हर भूमिका अलग सत्यापित अधिकारों से खुलेगी। आवेदन और कार्य अभी केवल स्वीकृत परीक्षण क्षमता में।');roleInfo(host);return;
  }
  if(p.startsWith('/gaon-saathi')){blocked(host,'गाँव साथी की मूल योजना सुरक्षित है। इस गाँव से शहर MVP में अभी सक्रिय नहीं।');return;}
  if(p==='/commercial-city'&&collectionClient&&(!privateAllowed()||!buyerAllowed(p))){heading(host,'वर्तमान क्षेत्र उपलब्धता','यह स्वतंत्र जाँची उपलब्धता है; वास्तविक खरीद, खाता या भुगतान यहाँ सक्रिय नहीं।');const scope=collectionContext(p);if(!collectionHost){collectionHost=node('section',null,{class:'gs-rich-collection-discovery','data-rich-city-availability':'true','aria-labelledby':'gs-collection-availability-title'});collectionKey=scope.key;collectionMount=mountCityCollectionDiscovery(collectionHost,{mode:collectionUi.mode,readPage:collectionClient,readFoodLabel:binding?.readFoodLabel,initialPin:collectionPin,collection:scope.collection,search:scope.search});}host.append(collectionHost);return;}
  if(trainingReceiptAllowed(p)){const view=current,role=trainingRole(p);heading(host,'मेरे नियंत्रित अभ्यास की सर्वर रसीद','स्वतंत्र आवंटित परीक्षण भूमिका के लिए खुले प्रश्न का अभ्यास। आधिकारिक परीक्षा, प्रमाणपत्र या काम शुरू करने का अधिकार नहीं।');const target=node('section');host.append(target);const scored=mountTrainingReceipt(target,{role,client:trainingReceiptClient[role],isCurrent:()=>active()&&current===view});let practice=null;if(practiceAllowed(p)){const local=node('section');host.append(node('h2','अलग स्थानीय अभ्यास · सर्वर में जमा नहीं'),local);practice=mountTrainingPractice(local,{path:p,reviewedPractice:true});}panelMount={dispose(){scored.dispose();practice?.dispose();}};return;}
  if(practiceAllowed(p)){heading(host,'भूमिका अभ्यास · केवल सीखने की समीक्षा','यह स्थानीय प्रश्न अभ्यास है, आधिकारिक प्रशिक्षण पूरा नहीं होता; कोई सर्वर रिकॉर्ड, प्रमाणपत्र या काम की अनुमति नहीं।');const target=node('section');host.append(target);panelMount=mountTrainingPractice(target,{path:p,reviewedPractice:true});return;}
  if(audience==='unavailable'||!cfg){blocked(host,'सर्वर की स्वीकृत व्यावसायिक क्षमता की पुष्टि नहीं हुई। कैटलॉग शोध संदर्भ उपलब्ध हैं, खरीद या खाता सक्रिय नहीं।');return;}
  if((p==='/commercial-city'||privateAllowed()&&buyerRoutes.has(p))&&buyerAllowed(p)){
   heading(host,p==='/commercial-city'?'वर्तमान उत्पाद उपलब्धता':cfg.firstReadOnly?'परीक्षण ऑर्डर की स्थिति':'मेरा थैला और ऑर्डर',audience==='public'?'नियंत्रित देखने का परीक्षण। वास्तविक खरीद नहीं।':'नियंत्रित शहर पिकअप परीक्षण। पैसा, डिलीवरी और वास्तविक बिक्री अभी बंद।');
   if(p.startsWith('/workspace/customer'))appendCustomerNav(host,p);
   if(p.startsWith('/workspace/customer'))for(const target of ['/workspace/customer/receipts','/workspace/customer/returns','/workspace/customer/support'])host.append(link(target,careRoutes.get(target)[1]+(careAllowed(target)?' · नियंत्रित टेस्ट':' · अभी बंद')));
   if(p.startsWith('/workspace/customer'))host.append(link('/workspace/customer/refund-status','धनवापसी की सर्वर पुष्टि'+(refundAllowed('/workspace/customer/refund-status')?' · नियंत्रित पढ़ना':' · अभी बंद')));
   if(ordinaryBatchReady()&&cityCommercialBagEnabled(p)){
    buyerMount?.hide?.();
    const target=node('section',null);host.append(target);
    panelMount=mountCityCommercialBag(p,target);
    return;
   }
   if(!buyerHost)buyerHost=node('section',null);host.append(buyerHost);
   const initialPin=p==='/commercial-city'&&checkoutReady()?checkoutPin:'';checkoutPin='';if(!buyerMount)buyerMount=mountCityCommercialBuyer(p,buyerHost,{initialPin});else buyerMount.navigate(p,{initialPin});return;
  }
  if(!privateAllowed()){blocked(host,'यह केवल देखने की समीक्षा है। खाता, आवेदन, निजी ऑर्डर और भुगतान उपलब्ध नहीं।');return;}
  if(e08Paths.has(p)){if(!e08Allowed(p)){blocked(host,'केवल अलग मंज़ूर TEST नकद भूमिका का अधिकृत रिकॉर्ड।');return;}heading(host,e08Paths.get(p)[3]+' · नियंत्रित परीक्षण','वास्तविक नकद, भुगतान, स्टॉक रिलीज या पेमेन्ट सेवा सक्रिय नहीं।');appendE08Cash(host,p);return;}
  if(p===e08RecoveryPath){if(!e08RecoverAllowed()){blocked(host,'पुराने रिकॉर्ड की अलग पढ़ने की अनुमति नहीं है।');return;}heading(host,'पुराने टेस्ट रिकॉर्ड की केवल पुष्टि','अलग मंज़ूर पढ़ने की सेवा। नई कार्रवाई या भुगतान नहीं।');const target=node('section',null,{'data-rich-e08-successor':'true'});host.append(target);panelMount=mountRichE08Successor(target,e08SuccessorClient);return;}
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
   configureCityCommercialEnrollment({...cfg,...artifactLoaders,verifiedEnrollmentPolicies,enabled:true,mode:'test',deliveryDedicated:true});panelMount={dispose(){configureCityCommercialEnrollment({enabled:false});target.replaceChildren();}};await renderCityCommercialEnrollment('/apply/delivery',target);return;
  }
  if(deliveryAllowed(p)){
   const canApply=deliveryDedicated();
   heading(host,'डिलीवरी पार्टनर · आवेदन की स्थिति',canApply?
    'केवल अपने खाते के जाँचे आवेदन और स्वतंत्र भूमिका स्थिति। नया आवेदन केवल परीक्षण के लिए है। वास्तविक डिलीवरी और भुगतान बंद हैं।':
    'केवल अपने खाते के जाँचे आवेदन और स्वतंत्र भूमिका स्थिति। नया आवेदन, काम का आवंटन, नकद, वास्तविक डिलीवरी और वापसी कार्रवाई अभी सक्रिय नहीं।');
   const state=node('p','अपना रिकॉर्ड जाँचा जा रहा है।',{role:'status','aria-live':'polite'}),rows=node('section'),refreshButton=node('button','स्थिति फिर जाँचें',{class:'gs-action',type:'button'});host.append(state,rows,refreshButton,link('/workspace/delivery/documents','निजी दस्तावेज़'+(membershipAllowed('/workspace/delivery/documents')?' · नियंत्रित पढ़ना':' · अभी बंद')),link('/workspace/delivery/deliveries','आवंटित डिलीवरी · अभी बंद'),link('/workspaces','सभी कार्य क्षेत्र'));
   const view=cfg,actor=current.actor;let version=0,loading=false;
   const load=async()=>{
    if(loading||!active())return;
    loading=true;refreshButton.setAttribute('aria-disabled','true');
    const v=++version;rows.replaceChildren();state.textContent='अपना रिकॉर्ड जाँचा जा रहा है।';
    const same=async()=>active()&&v===version&&(await view.getSession())?.user?.id===actor&&active()&&v===version;
    try{if(!await same())return;const [applications,documents,dedicated]=await Promise.all([...deliveryRPC.map(n=>view.callRpc(n,{})),canApply?view.callRpc('read_my_city_commercial_delivery_status',{}):Promise.resolve(null)]);if(!await same())return;
     if(dedicated!==null&&(!Array.isArray(dedicated)||dedicated.some(x=>!actorValid(x?.enrollment_id)||typeof x.admission_current!=='boolean'||x.home_delivery_active!==false||!Array.isArray(x.coverage)||x.coverage.some(c=>!c||typeof c.district!=='string'||!(/^[1-9][0-9]{5}$/.test(c.pincode))||!['REVIEWED_PENDING_ROUTE','REVIEW_REQUIRED'].includes(c.status)))))throw Error('DELIVERY_STATUS_INVALID');
     if(!Array.isArray(applications)||!Array.isArray(documents))throw Error('DELIVERY_RECORD_UNAVAILABLE');
     const relevant=applications.filter(x=>x?.role==='DELIVERY'),docs=documents.filter(x=>x?.role==='DELIVERY');
     if(relevant.some(x=>!actorValid(x.enrollment_id)||!actorValid(x.policy_id)||typeof x.policy_current!=='boolean'||(x.intake_status!==null&&typeof x.intake_status!=='string'))||docs.some(x=>!actorValid(x.enrollment_id)||!actorValid(x.policy_id)||typeof x.role_current!=='boolean'||!relevant.some(y=>x.enrollment_id===y.enrollment_id&&x.policy_id===y.policy_id))||new Set(relevant.map(x=>x.enrollment_id)).size!==relevant.length||new Set(docs.map(x=>x.enrollment_id)).size!==docs.length)throw Error('DELIVERY_RECORD_INVALID');
     relevant.forEach(x=>{const doc=docs.find(y=>y.enrollment_id===x.enrollment_id),card=node('article',null,{class:'gs-card'});card.append(node('h2','मेरा डिलीवरी आवेदन'),node('p',['REJECTED','WITHDRAWN'].includes(x.intake_status)?'आवेदन वापस / अस्वीकृत।':x.policy_current!==true?'शर्तों की नई जाँच जरूरी।':'आवेदन का रिकॉर्ड मिला।'),node('p',(dedicated===null?doc?.role_current===true:dedicated.some(y=>y.enrollment_id===x.enrollment_id&&y.admission_current)&&doc?.role_current===true)&&x.policy_current===true?'स्वतंत्र भूमिका की वर्तमान जाँच सर्वर पर दर्ज है। काम या भुगतान की मंज़ूरी नहीं।':'भूमिका की स्वतंत्र मंज़ूरी अभी प्रमाणित नहीं।'));rows.append(card);});
     if(relevant.length)state.textContent='अपने खाते की आवेदन स्थिति जाँची गई।';
     else if(canApply){
      state.textContent='अपने खाते में डिलीवरी आवेदन का रिकॉर्ड नहीं मिला।';
      rows.append(link('/apply/delivery','नया परीक्षण डिलीवरी आवेदन खोलें'));
     }else state.textContent='अपने खाते में डिलीवरी आवेदन का रिकॉर्ड नहीं मिला। नया पंजीकरण अभी बंद है।';
    }catch{if(active()&&v===version){rows.replaceChildren();state.textContent='आवेदन की वर्तमान स्थिति सत्यापित नहीं हुई।';}}
    finally{if(active()&&v===version){loading=false;refreshButton.removeAttribute('aria-disabled');}}};
   refreshButton.onclick=()=>void load();panelMount={dispose(){version++;rows.replaceChildren();}};await load();return;
  }
  if(applicantAllowed(p)){const application=applicantRoutes.get(p),[role,label]=applicantDocumentRoles.get(application);heading(host,'पंजीकरण · नियंत्रित परीक्षण','जाँची हुई शर्तें और निजता सूचना मिलने पर ही आवेदन। कोई वास्तविक व्यवसाय सक्रियता नहीं।');const target=node('section'),docs=node('section',null,{'data-rich-enrollment-documents':'true','aria-label':label+' के निजी दस्तावेज़'}),documentPath='/workspace/'+role+'/documents';docs.append(node('h2',label+' के निजी दस्तावेज़'),node('p','आवेदन के बाद स्वीकृत शर्तों की पावती, कार्ड या प्रमाणपत्र की अलग पात्रता सर्वर से जाँची जाएगी। ये सरकारी प्रमाणपत्र नहीं हैं।'));if(membershipAllowed(documentPath))docs.append(link(documentPath,label+' के जाँचे दस्तावेज़ खोलें'));else docs.append(node('p','निजी दस्तावेज़ की अलग सेवा इस परीक्षण में अभी उपलब्ध नहीं है।'));host.append(target,docs);configureCityCommercialEnrollment({...cfg,...artifactLoaders,verifiedEnrollmentPolicies,enabled:true,mode:'test'});panelMount={dispose(){configureCityCommercialEnrollment({enabled:false});target.replaceChildren();docs.replaceChildren();}};await renderCityCommercialEnrollment(application,target);return;}
  if(staffAllowed(p)){heading(host,p.includes('/verifier/')?'स्वतंत्र आवेदन जाँच':'स्वतंत्र संचालन पुष्टि','केवल सर्वर से आवंटित काम। अधिकार, समीक्षा और सक्रियता अलग हैं।');const target=node('section');host.append(target);configureCityCommercialEnrollmentReview({...cfg,enabled:true,typedOperational:true,deliveryReview:deliveryReview(),deliveryApprove:deliveryApprove(),onlyDelivery:!opsGroup('staffReview',staffRPC)});const mounted=await mountCityCommercialEnrollmentReview(p==='/workspace/ops/verification'?'/workspace/operations/enrollment':p,target);if(active())panelMount=mounted;else mounted?.dispose?.();return;}
  if(membershipAllowed(p)){heading(host,'निजी ग्रामसेतु दस्तावेज़','केवल अपने खाते की स्वीकृत शर्तों और भूमिका की वर्तमान जाँच के बाद। सरकारी प्रमाणपत्र नहीं।');const target=node('section');host.append(target);configureCityCommercialMembershipDocuments({...cfg,...artifactLoaders,issuedDocumentKeys,enabled:true,...(p==='/workspace/delivery/documents'?{membershipRole:'DELIVERY',membershipReadOnly:!deliveryDocumentation()}:{})});panelMount=mountCityCommercialMembershipDocuments(p,target);return;}
  if(p==='/workspace/ops/verification'){heading(host,'स्वतंत्र पंजीकरण समीक्षा','भूमिका अधिकार सर्वर तय करता है। अलग कार्यक्षेत्र खोलें।');host.append(link('/workspace/verifier/enrollment','स्वतंत्र जाँच'),link('/workspace/operations/enrollment','संचालन पुष्टि'));return;}
  if(legacyMetadataAllowed(p)){const view=current;heading(host,'पुराने चित्र संदर्भ · उज्जैन का सीमित शोध विवरण','केवल स्वतंत्र स्वीकृत 15 शोध संदर्भों का रीड-ओनली मेटाडेटा। पूरी चित्र लाइब्रेरी और वास्तविक चित्र बंद।');const target=node('section');host.append(target);panelMount=mountLegacyImageMetadata(target,{reader:legacyMetadataReader,isCurrent:()=>active()&&current===view});return;}
  if(opsAIAllowed(p)){const view=current;heading(host,'आंतरिक AI का कृत्रिम प्रयोग · नियंत्रित परीक्षण','ऑफलाइन प्रयोग की सुरक्षित जानकारी मात्र। वास्तविक AI सुविधाएँ या ट्रेनिंग नियंत्रण सक्रिय नहीं।');const target=node('section');host.append(target);panelMount=mountOpsAI(target,{reader:opsAIReader,isCurrent:()=>active()&&current===view});return;}
  if(opsSystemAllowed(p)){const view=current;heading(host,'मेरी आवंटित TEST प्रोफ़ाइल की स्थिति','सिर्फ सीमित पिकअप स्थिति पढ़ना। वास्तविक सेटिंग, वैश्विक सिस्टम स्वास्थ्य या प्रशासनिक कार्रवाई नहीं।');const target=node('section');host.append(target);panelMount=mountOpsSystem(target,{reader:opsSystemReader,isCurrent:()=>active()&&current===view});return;}
  if(opsAuditAllowed(p)){const view=current;heading(host,'आवंटित ऑर्डर की दर्ज गतिविधि · नियंत्रित परीक्षण','चार संभावित जर्नल घटनाओं का सुरक्षित पढ़ना; संपूर्ण ऑडिट नहीं।');const target=node('section');host.append(target);panelMount=mountOpsAudit(target,{reader:opsAuditReader,isCurrent:()=>active()&&current===view});return;}
  if(mediaMetadataAllowed(p)){const view=current;heading(host,'चित्र समीक्षा · केवल दर्ज विवरण · नियंत्रित परीक्षण','केवल एक आवंटित प्रकाशन का सुरक्षित मेटाडेटा; वास्तविक फोटो, अधिकार प्रमाण और स्वीकृति कार्रवाई अलग और बंद।');const target=node('section');host.append(target);panelMount=mountMediaMetadata(target,{reader:mediaMetadataReader,isCurrent:()=>active()&&current===view});return;}
  if(opsWorkAllowed(p)){
   const view=current,action=opsWorkRoutes.get(p);
   const relatedPath=action==='orders'?'/workspace/ops/logistics':'/workspace/ops/orders';
   const relatedLabel=action==='orders'?'पिकअप परिवहन की स्थिति देखें':'आवंटित पिकअप ऑर्डर देखें';
   heading(host,action==='orders'?'आवंटित पिकअप ऑर्डर · नियंत्रित परीक्षण':'आवंटित पिकअप परिवहन और माल की स्थिति · नियंत्रित परीक्षण','केवल आवंटित रिकॉर्ड की जाँची हुई स्थिति।');
   const target=node('section');host.append(target);
   panelMount=mountOpsWork(target,{action,reader:opsWorkClient[action],isCurrent:()=>active()&&current===view,relatedLink:opsWorkAllowed(relatedPath)?link(relatedPath,relatedLabel):null});
   return;
  }
  if(wishlistAllowed(p)){const view=current;heading(host,'मेरी पसंद के उत्पाद संदर्भ · नियंत्रित परीक्षण','केवल अपना निजी पसंद रिकॉर्ड। खरीद, स्टॉक आरक्षण या वास्तविक भुगतान नहीं।');appendCustomerNav(host,p);const target=node('section');host.append(target);panelMount=mountRichWishlist(target,{client:wishlistClient,isCurrent:()=>active()&&current===view});return;}
  if(opsHealthAllowed(p)){const view=current;heading(host,'संचालन के प्राथमिक संकेत · नियंत्रित परीक्षण','सिर्फ आवंटित सीमित पिकअप समीक्षा। कोई वैश्विक अलर्ट, संचालन अधिकार या भुगतान कार्रवाई नहीं।');const target=node('section');host.append(target);panelMount=mountOpsHealthSummary(target,{readHealth:opsHealthReader,isCurrent:()=>active()&&current===view});return;}
  if(savedAddressAllowed(p)){
   const view=current,isOwnView=()=>active()&&current===view&&savedAddressAllowed(p)&&actorValid(view?.actor);
   heading(host,'मेरे जाँचे डिलीवरी पते · नियंत्रित परीक्षण','यह निजी रीड-ओनली क्षेत्र समीक्षा है। किसी पते पर नया ऑर्डर या होम डिलीवरी सक्रिय नहीं।');appendCustomerNav(host,p);
   let draftReview=null;
   // Separate exact local TEST write/status approvals; existing owner summary remains independent.
   if(RICH_CITY_BUILD?.mode==='test'&&reviewedBuild.RICH_CITY_PENDING_ADDRESS_WRITE_UI_BUILD&&reviewedBuild.RICH_CITY_PENDING_ADDRESS_STATUS_UI_BUILD){
    try{
     const [write,status]=await Promise.all([import('./rich-pending-address-write.mjs'),import('./rich-pending-address-status.mjs')]);
     const getSession=async()=>{if(!isOwnView())throw Error('GS_PENDING_ADDRESS_CLOSED');const s=await view.config.getSession();if(!isOwnView()||s?.user?.id!==view.actor)throw Error('GS_PENDING_ADDRESS_CLOSED');return s;};
     const args={build:RICH_CITY_BUILD,actor:view.actor,getSession};
     const [client,statusClient]=await Promise.all([write.createPendingAddressClient({...args,approval:reviewedBuild.RICH_CITY_PENDING_ADDRESS_WRITE_UI_BUILD}),status.createPendingStatusClient({...args,approval:reviewedBuild.RICH_CITY_PENDING_ADDRESS_STATUS_UI_BUILD})]);
     if(isOwnView())draftReview={client,statusClient,mount:status.mountPendingAddressLifecycle};
    }catch{}
   }
   if(!isOwnView())return;
   const target=node('section',null,{'data-rich-confirmed-addresses':'true'});host.append(target);
   const summary=mountSavedAddressSummary(target,{readPage:savedAddressReader,isCurrent:isOwnView,pendingDraftSeparate:!!draftReview});
   let pending=null;
   if(draftReview){const draftHost=node('section',null,{class:'gs-card','data-rich-pending-address':'true'});host.append(draftHost);pending=draftReview.mount(draftHost,{client:draftReview.client,statusClient:draftReview.statusClient,isCurrent:isOwnView});}
   panelMount={dispose(){summary.dispose();pending?.dispose?.();}};return;
  }
  if(statementAllowed(p)){const view=current,role=statementRoutes.get(p);heading(host,'अपने खाते का वित्त विवरण · नियंत्रित परीक्षण','सिर्फ अधिकृत निजी विवरण; वास्तविक भुगतान या निकासी नहीं।');appendFinanceRefundLink(host,p);const target=node('section');host.append(target);panelMount=mountRichBeneficiaryStatement(target,{role:role.toUpperCase(),readPage:statementReaders.get(role),isCurrent:()=>active()&&current===view});appendSettlement(host,p);return;}
  if(settlementAllowed(p)){heading(host,'वित्तीय समीक्षा · नियंत्रित परीक्षण','निजी मंज़ूर TEST प्रमाण का लेखा मिलान मात्र। कोई पैसा जारी नहीं।');appendFinanceRefundLink(host,p);appendSettlement(host,p);return;}
  if(linkedFinanceRefundAllowed(p)){heading(host,'वित्त रिकॉर्ड की नियंत्रित जाँच','वित्त विवरण की अलग सेवा अभी उपलब्ध नहीं है। कोई भुगतान, निकासी या धनवापसी कार्रवाई सक्रिय नहीं।');appendFinanceRefundLink(host,p);return;}

  if(partnerApplicationAllowed(p)){
   heading(host,'पार्टनर पंजीकरण · मेरे आवेदन','गाँव से शहर के इस नियंत्रित परीक्षण में वितरक और डिलीवरी पार्टनर अलग भूमिकाएँ हैं। कोई सामान्य पार्टनर भूमिका स्वतः नहीं बनती।');
   const view=current,target=node('section'),status=node('p','अपने आवेदन जाँचे जा रहे हैं।',{role:'status','aria-live':'polite'}),refreshButton=node('button','स्थिति फिर जाँचें',{type:'button',class:'gs-action'}),records=node('div'),options=node('div');host.append(target);target.append(status,refreshButton,records,options);let seq=0,busy=false;
   async function load(){
    if(busy)return;
    busy=true;
    const v=++seq;
    records.replaceChildren();options.replaceChildren();refreshButton.setAttribute('aria-disabled','true');status.textContent='अपने आवेदन जाँचे जा रहे हैं।';const same=async()=>active()&&current===view&&v===seq&&(await view.config.getSession())?.user?.id===view.actor&&active()&&current===view&&v===seq;
    try{if(!await same())return;const rows=await view.config.callRpc('read_my_city_commercial_enrollments',{});if(!await same())return;if(!Array.isArray(rows)||rows.length>40)throw Error('scope');
     const roles={DISTRIBUTOR:'वितरक',DELIVERY:'डिलीवरी पार्टनर'},relevant=rows.filter(x=>x&&Object.hasOwn(roles,x.role));
     if(relevant.some(x=>!actorValid(x.enrollment_id)||!actorValid(x.policy_id)||typeof x.policy_current!=='boolean'||(x.intake_status!==null&&typeof x.intake_status!=='string'))||new Set(relevant.map(x=>x.enrollment_id)).size!==relevant.length)throw Error('scope');
     const counts=[];
     for(const [role,label] of Object.entries(roles)){const card=node('article',null,{class:'gs-card'}),own=relevant.filter(x=>x.role===role);card.append(node('h2',label));
      counts.push(label+' के '+own.length);
      if(!own.length)card.append(node('p','अपने खाते में इस भूमिका का आवेदन नहीं मिला।'));
      for(const row of own)card.append(node('p',['REJECTED','WITHDRAWN'].includes(row.intake_status)?'आवेदन वापस / अस्वीकृत।':row.policy_current?'आवेदन का रिकॉर्ड मिला। स्वतंत्र भूमिका की मंज़ूरी अलग जाँची जाएगी।':'स्वीकृत शर्तों की नई जाँच आवश्यक।'));
      const path=role==='DELIVERY'?'/apply/delivery':'/apply/distributor',canApply=role==='DELIVERY'?deliveryDedicated():applicantAllowed(path);
      if(canApply)card.append(link(path,label+' का अलग नियंत्रित आवेदन / स्थिति'));
      else card.append(node('p','नया आवेदन इस परीक्षण में स्वीकृत नहीं। केवल वर्तमान रिकॉर्ड पढ़ सकते हैं।'));
      if(role==='DELIVERY'&&deliveryAllowed('/workspace/delivery/overview'))card.append(link('/workspace/delivery/overview','डिलीवरी की स्वतंत्र भूमिका जाँच'));
      if(role==='DISTRIBUTOR'&&dashboardAllowed('/workspace/distributor/overview'))card.append(link('/workspace/distributor/overview','वितरक की स्वतंत्र भूमिका जाँच'));
      records.append(card);}
     status.textContent='अपने खाते में '+counts.join(' और ')+' आवेदन मिले। भूमिका की मंज़ूरी अलग से जाँची जाएगी।';
    }catch{if(active()&&v===seq){records.replaceChildren();options.replaceChildren();status.textContent='अपने पार्टनर आवेदन की वर्तमान पुष्टि नहीं मिली।';}}finally{if(active()&&v===seq){busy=false;refreshButton.removeAttribute('aria-disabled');}}}
   refreshButton.onclick=()=>void load();panelMount={dispose(){seq++;records.replaceChildren();options.replaceChildren();}};void load();return;
  }
  if(partnerNetworkAllowed(p)){heading(host,'पार्टनर नेटवर्क · केवल आवंटित समीक्षा','वितरक, फ़्रेंचाइज़ और डिलीवरी के सिर्फ़ आपके आवंटित आवेदन।');
   const view=current,target=node('section'),status=node('p','आवंटित रिकॉर्ड जाँचे जा रहे हैं।',{role:'status','aria-live':'polite'}),refreshButton=node('button','स्थिति फिर जाँचें',{type:'button',class:'gs-action'}),rows=node('div');host.append(target);target.append(status,refreshButton,rows);let seq=0,loading=false;
   async function load(){if(loading||!active())return;loading=true;const v=++seq;rows.replaceChildren();refreshButton.setAttribute('aria-disabled','true');status.textContent='आवंटित रिकॉर्ड जाँचे जा रहे हैं।';const same=async()=>active()&&current===view&&v===seq&&(await view.config.getSession())?.user?.id===view.actor&&active()&&current===view&&v===seq;
    try{if(!await same())return;const result=await view.config.callRpc('list_my_city_commercial_enrollment_review_work',{p_limit:CITY_ENROLLMENT_REVIEW_LIMIT});if(!await same())return;if(!Array.isArray(result)||result.length>CITY_ENROLLMENT_REVIEW_LIMIT)throw Error('scope');
     const names={FRANCHISE:'फ़्रेंचाइज़',DISTRIBUTOR:'वितरक',DELIVERY:'डिलीवरी पार्टनर'},filtered=result.filter(x=>x?.is_operations===true&&Object.hasOwn(names,x.role));if(filtered.some(x=>typeof x.organisation_display_name!=='string'||x.organisation_display_name.length>160||typeof x.district!=='string'||!(/^[1-9][0-9]{5}$/.test(x.pincode))||typeof x.attested!=='boolean'||typeof x.pending_bound!=='boolean'))throw Error('scope');
     for(const x of filtered){const card=node('article',null,{class:'gs-card'});card.append(node('h2',names[x.role]+' · '+x.organisation_display_name),node('p',x.district+' · '+x.pincode),node('p',x.attested?'स्वतंत्र समीक्षा दर्ज':'स्वतंत्र समीक्षा बाकी'),node('p',x.pending_bound?'प्रारंभिक संस्था दर्ज':'प्रारंभिक संस्था की पुष्टि बाकी'));rows.append(card);}
     const reviewAccess={staff:opsGroup('staffReview',staffRPC),deliveryReview:deliveryReview(),deliveryApprove:deliveryApprove()};
     if(filtered.some(row=>canOpenCityPartnerReview(row,reviewAccess)))rows.append(link('/workspace/operations/enrollment','आवंटित संचालन समीक्षा खोलें'));
     status.textContent=filtered.length?'आवंटित सीमित रिकॉर्ड जाँचे गए।':'इस कर्मचारी को कोई वर्तमान अधिकृत पार्टनर आवेदन आवंटित नहीं है।';if(result.length===CITY_ENROLLMENT_REVIEW_LIMIT)rows.append(node('p','एक बार में 30 तक के आवंटित रिकॉर्ड दिखते हैं।'));
    }catch{if(active()&&v===seq){rows.replaceChildren();status.textContent='आवंटित पार्टनर रिकॉर्ड की वर्तमान पुष्टि नहीं मिली।';}}finally{if(active()&&v===seq){loading=false;refreshButton.removeAttribute('aria-disabled');}}}
   refreshButton.onclick=()=>void load();panelMount={dispose(){seq++;rows.replaceChildren();}};void load();return;}
  if(dashboardAllowed(p)||profileAllowed(p)){
   const producerOrders=p==='/workspace/producer/orders';
   heading(host,producerOrders?'उत्पादक ऑर्डर · आपूर्ति सहमति':profileAllowed(p)?'मेरा उत्पादक परिचय · निजी भूमिका स्थिति':'मेरी झलक · नियंत्रित परीक्षण',
    producerOrders?'अपने उत्पादों की आपूर्ति सहमति और कैटलॉग की स्थिति देखें। खरीदार ऑर्डर की सूची अभी उपलब्ध नहीं है।':'वर्तमान स्वतंत्र अधिकारों के आधार पर सीमित पढ़ने की समीक्षा। वास्तविक संचालन, भुगतान या नई सेवा नहीं।');const target=node('section');host.append(target);if(profileAllowed(p)){host.append(node('p','यह केवल अपने आवेदन और भूमिका की जाँची स्थिति है। निजी पहचान, सार्वजनिक परिचय और बैंक विवरण की सेवा अभी अलग मंज़ूरी में है।'),link('/workspace/producer/documents','अपने निजी दस्तावेज़'+(membershipAllowed('/workspace/producer/documents')?' · जाँचे रिकॉर्ड':' · अभी बंद')));}const view=current,captured=String(current.generation);
   const readSummary=createDashboardSummary({getCurrent:()=>active()&&current===view?{actor:view.actor,sessionEpoch:captured}:null,enabledRoute:n=>dashboardRoute(p,n),rpc:(name,args)=>view.config.callRpc(name,args)});panelMount=mountRichRoleSummary(target,{path:profileAllowed(p)?'/workspace/producer/verification':p,readSummary,isCurrent:()=>active()&&current===view,scopedNavigation:p==='/workspace/distributor/overview'?()=>{if(!active()||current!==view)return null;const nav=node('nav',null,{'aria-label':'वितरक के अगले अधिकृत काम'});const items=[['/workspace/distributor/inventory','माल का पूरा रिकॉर्ड',stockAllowed],['/workspace/distributor/custody-receive','माल प्राप्त करने का आवंटन जाँचें',packetAllowed],['/workspace/distributor/custody-dispatch','माल भेजने का आवंटन जाँचें',packetAllowed]];for(const [path,label,allowed] of items)if(allowed(path))nav.append(link(path,label));if(!nav.childElementCount)return null;nav.prepend(node('h2','अगला काम'),node('p','केवल चालू स्वतंत्र आवंटन खुलेंगे। माल की अभिरक्षा से बिक्री या स्वामित्व का अधिकार नहीं मिलता।'));return nav;}:['/workspace/producer/overview','/workspace/producer/orders'].includes(p)?()=>{
    if(!active()||current!==view||!actorValid(view.actor))return null;
    const nav=node('nav',null,{class:'gs-action-row','data-rich-producer-next-work':'true','aria-label':'उत्पादक के अगले अधिकृत काम'});
    for(const [path,label,allowed] of [['/workspace/producer/products','मेरे उत्पाद',catalogueAllowed],['/workspace/producer/verification','जाँच की स्थिति',dashboardAllowed]])if(allowed(path))nav.append(link(path,label));
    if(!nav.childElementCount)return null;
    const section=node('section',null,{class:'gs-card'});section.append(node('h2','आपूर्ति सहमति और उत्पाद जाँच का अगला काम'),node('p','अपने उत्पाद और पुष्टि की अलग सर्वर जाँच खोलें। इससे सहमति देने, सूची प्रकाशित करने, बिक्री या भुगतान की मंज़ूरी नहीं मिलती।'),nav);return section;
   }:undefined,staffCapability:destination=>{
    if(!active()||current!==view||!actorValid(view.actor))return false;
    if(['/workspace/seller/inventory','/workspace/franchise/operations'].includes(destination))return !!stockAllowed(destination);
    if(destination==='/workspace/seller/products')return !!catalogueAllowed(destination);
    if(destination==='/workspace/seller/orders')return !!sellerAllowed(destination);
    if(['/workspace/seller/service-area','/workspace/franchise/territories','/workspace/partner/coverage'].includes(destination))return !!dashboardAllowed(destination);
    if(['/workspace/seller/billing','/workspace/franchise/billing'].includes(destination))return !!statementAllowed(destination);
    if(destination==='/workspace/franchise/pickup-proof')return !!careAllowed(destination);
    if(destination==='/workspace/franchise/training')return !!(trainingReceiptAllowed(destination)||practiceAllowed(destination));
    if(destination==='/workspace/delivery/overview')return !!deliveryAllowed(destination);
    if(destination==='/workspace/delivery/documents')return !!membershipAllowed(destination);
    return false;
   }});return;}
  if(catalogueAllowed(p)||sellerDraftAllowed(p)){const draft=sellerDraftAllowed(p),role=catalogueRoles.get(p);heading(host,draft?'नया कला / गैर-खाद्य उत्पाद प्रारूप · नियंत्रित परीक्षण':'जाँचा उत्पाद कार्यक्षेत्र · नियंत्रित परीक्षण',draft?'केवल अपने वर्तमान अधिकृत विक्रेता स्थान, उत्पादक और परिवार से नया प्रारूप। उत्पादक की पुष्टि, स्वतंत्र समीक्षा, सूची और वास्तविक बिक्री अलग हैं।':'केवल अपने खाते के अधिकृत रिकॉर्ड। नई पुष्टि और समीक्षा के लिए स्वतंत्र जाँचे आवंटन और दस्तावेज़ सेवा अभी बंद हैं।');const target=node('section');host.append(target);const view=current;let actions=null;if(!draft&&reviewedBuild.RICH_CITY_CATALOGUE_ACTION_UI_BUILD){try{actions=await createCatalogueActionReview({build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_CATALOGUE_ACTION_UI_BUILD,actor:view.actor,role,path:p,getSession:view.config.getSession,isCurrent:()=>active()&&current===view,enabledRoute:n=>routeAllowed('operations',n)});}catch{}}if(!active()||current!==view)return;const core=draft?sellerDraftMethods:catalogueCore;const call=(name,args)=>{if(actions?.actions.includes(name)&&args?.p_draft!==actions.draft)throw Error('CATALOGUE_DRAFT_SCOPE');return view.config.callRpc(name,args);};configureCityCommercialCatalogue({...cfg,callRpc:call,ops0212:true,sellerDraft:draft,roleProjection:["seller","producer"].includes(role)?role:null,allowedActions:actions?[...core,...actions.actions]:core,actionDraft:actions?.draft??null,loadApprovedSupplyTerms:actions?.loadApprovedSupplyTerms,loadReviewedEvidence:actions?.loadReviewedEvidence,sellerNextWork:role==='seller'&&!draft?()=>{if(!active()||current!==view)return null;const nav=node('nav',null,{'aria-label':'विक्रेता के अगले स्वतंत्र माल कार्य'});for(const [path,label,allowed] of [['/workspace/seller/source-receipt','मूल स्थल पर माल प्राप्ति का आवंटन जाँचें',packetAllowed],['/workspace/seller/inventory','माल का जाँचा रिकॉर्ड खोलें',stockAllowed]])if(allowed(path))nav.append(link(path,label));if(!nav.childElementCount)return null;nav.prepend(node('h3','सूची के बाद अगला अलग काम'),node('p','यह सूची माल प्राप्ति, निरीक्षण या बिक्री की मंज़ूरी नहीं है। केवल स्वतंत्र आवंटन की सर्वर जाँच करें।'));return nav;}:undefined,enabled:true});if(actions)host.append(node('p','केवल इस आवंटित कृत्रिम परीक्षण प्रारूप की जाँची कार्रवाई। असली तस्वीर या व्यावसायिक अधिकार का दावा नहीं।'));let locality=null;
   panelMount={dispose(){locality?.dispose();configureCityCommercialCatalogue({enabled:false});target.replaceChildren();}};
   if(['verifier','operations'].includes(role)&&reviewedBuild.RICH_CITY_CATALOGUE_LOCALITY_UI_BUILD){
    const section=node('section',null,{class:'gs-card'});
    host.append(section);
    try{
     locality=await mountCatalogueLocalityReview(section,{build:RICH_CITY_BUILD,approval:reviewedBuild.RICH_CITY_CATALOGUE_LOCALITY_UI_BUILD,
      actor:view.actor,role,path:p,getSession:view.config.getSession,isCurrent:()=>active()&&current===view,
      enabledRoute:n=>routeAllowed('operations',n),callRpc:view.config.callRpc});
    }catch{section.remove();}
    if(!active()||current!==view){locality?.dispose();return;}
   }
   await renderCityCommercialCatalogue('/workspace/'+catalogueRoles.get(p)+'/catalogue',target);return;}
  if(careAllowed(p)){const [kind,label]=careRoutes.get(p);heading(host,label+' · नियंत्रित परीक्षण','केवल इस खाते के सर्वर-सत्यापित रिकॉर्ड। कोई वास्तविक धनवापसी या भुगतान नहीं।');if(p.startsWith('/workspace/customer/'))appendCustomerNav(host,p);const target=node('section');host.append(target);
   if(kind==='receipt'){panelMount=mountCityCommercialCustomerReceipts(target,'customer','orders',{...cfg,customerReceiptsEnabled:true});return;}
   if(['buyerSupport','staffSupport','opsSupport'].includes(kind)){const owner=kind==='buyerSupport',ops=kind==='opsSupport',write=owner?careGroup('buyerSupportWrite',[...supportRead,'list_my_city_commercial_orders','open_my_city_commercial_support','act_my_city_commercial_support']):ops?careGroup('opsSupportAssign',['list_my_city_commercial_support','list_city_commercial_support_assignees','act_my_city_commercial_support']):careGroup('staffSupportWrite',[...supportRead,'act_my_city_commercial_support']);const photoApproval=localBuild.RICH_CITY_COMPLAINT_PHOTO_UI_BUILD??null;const pbuild=RICH_CITY_BUILD;let complaintPhoto;
    const recoveryOnly=owner&&photoApproval?.version==='GS_RICH_COMPLAINT_PHOTO_RECOVERY_UI_V1';
    if(!ops&&photoApproval&&Object.keys(photoApproval).sort().join(',')==='mode,origin,reviewSha256,routeManifestSha256,sourceSha,version'&&(photoApproval.version==='GS_RICH_COMPLAINT_PHOTO_UI_V1'||recoveryOnly)&&photoApproval.mode==='test'&&pbuild?.mode==='test'&&pbuild?.rpcMode==='same_origin_village_city_v8'&&photoApproval.origin===location.origin&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(location.origin)&&photoApproval.origin===pbuild.origin&&photoApproval.sourceSha===pbuild.sourceSha&&photoApproval.routeManifestSha256===pbuild.routeManifestSha256&&/^[a-f0-9]{64}$/.test(photoApproval.reviewSha256||'')){
     const client=cfg,uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
     complaintPhoto={enabled:true,recoveryOnly,request:async(ticket,op,args,bytes)=>{if(!uuid.test(ticket||'')||!(recoveryOnly?op==='recovery'&&args&&Object.getPrototypeOf(args)===Object.prototype&&Object.keys(args).length===0:['intent','list','read','upload'].includes(op))||op==='upload'&&!uuid.test(args?.intentId||'')||!owner&&['intent','upload'].includes(op))throw Error('PHOTO_DENIED');const a=(await client.getSession())?.user?.id;if(!uuid.test(a||'')||client!==cfg)throw Error('PHOTO_DENIED');const url='/api/gramsetu/local-test/complaint-photo/'+ticket+'/'+op+(op==='upload'?'/'+args.intentId:'');const upload=op==='upload';if(upload&&(!(bytes instanceof ArrayBuffer)||bytes.byteLength<1||bytes.byteLength>2097152))throw Error('PHOTO_DENIED');const r=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':upload?'application/octet-stream':'application/json','x-gramsetu-expected-actor':a},body:upload?bytes:JSON.stringify(args)});if(!r.ok||client!==cfg||(await client.getSession())?.user?.id!==a)throw Error('PHOTO_DENIED');if(recoveryOnly){if(r.redirected||r.url!==location.origin+url||!active()||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||'')||!r.body)throw Error('PHOTO_DENIED');const rd=r.body.getReader(),parts=[];let n=0;try{for(;;){const {done,value}=await rd.read();if(done)break;if((n+=value.byteLength)>4096){await rd.cancel();throw Error('PHOTO_DENIED');}parts.push(value);}}finally{rd.releaseLock();}const b=new Uint8Array(n);let i=0;for(const x of parts){b.set(x,i);i+=x.length;}const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));if(client!==cfg||!active()||(await client.getSession())?.user?.id!==a)throw Error('PHOTO_DENIED');return v;}if(op==='read'){const b=await r.blob();if(client!==cfg||(await client.getSession())?.user?.id!==a||b.size<1||b.size>2097152||b.type!=='application/octet-stream')throw Error('PHOTO_DENIED');return b;}const v=await r.json();if(client!==cfg||(await client.getSession())?.user?.id!==a)throw Error('PHOTO_DENIED');return v;}};
    }
    configureCityCommercialSupport({...cfg,richAftercareRole:owner?'OWNER':ops?'OPS_ASSIGN':'ASSIGNED',richAftercareWrite:write,complaintPhoto});panelMount=mountCityCommercialSupport(owner?'/workspace/customer/support':'/workspace/support/tickets',target);return;}
   if(['buyerReturn','sellerReturn','counterReturn','partnerReturn'].includes(kind)){const who=kind==='buyerReturn'?['customer','orders']:kind==='sellerReturn'?['seller','orders']:kind==='counterReturn'?['franchise','operations']:['partner','deliveries'];const buyerWrite=kind==='buyerReturn'&&careGroup('buyerReturnWrite',['list_my_city_commercial_return_work','request_my_city_commercial_return']),staffWrite=kind==='sellerReturn'?careGroup('returnStaffReview',['list_my_city_commercial_return_work','approve_city_commercial_return']):['counterReturn','partnerReturn'].includes(kind)&&careGroup('returnStaffReceive',['list_my_city_commercial_return_work','receive_city_commercial_return']);panelMount=mountCityCommercialAftercare(target,...who,{...cfg,richAftercareUi:true,richAftercareReadOnly:!(buyerWrite||staffWrite),reviewedTestStaffEvidence:staffWrite===true});return;}
   const who=kind==='counterProof'?['franchise','operations']:['partner','deliveries'];panelMount=mountCityCommercialOperations(target,...who,{...cfg,serverCheckoutOnly:false,richAftercareReadOnly:!careGroup('counterProof',['list_my_city_commercial_operations_work','handover_city_commercial_pickup'])});return;
  }
  if(refundAllowed(p)){const owner=refundRoutes.get(p)==='owner';heading(host,'धनवापसी की सर्वर पुष्टि · नियंत्रित परीक्षण','केवल अपने खाते का या स्वतंत्र रूप से आवंटित वित्त रिकॉर्ड। नया भुगतान या धनवापसी भेजने का अधिकार नहीं।');if(owner)appendCustomerNav(host,p);const target=node('section');host.append(target);panelMount=mountCityRefundDiscovery(target,{mode:cfg.mode,role:owner?'OWNER':'FINANCE_STATUS',expectedActor:current.actor,getSession:cfg.getSession,listRefundStatus:owner?cfg.listMyRefundStatuses:cfg.listFinanceRefundStatuses,readRefundStatus:owner?cfg.readMyRefundStatus:cfg.readFinanceRefundStatus});return;}
  if(counterAssistAllowed(p)){heading(host,'केंद्र कार्यक्षेत्र','खरीदार से मिली मसौदे की पहचान से समीक्षा खोलें।');return;}
  if(shortageAllowed(p)){heading(host,shortageRole(p)==='BUYER'?'मेरे ऑर्डर':'वित्त कार्यक्षेत्र','सिर्फ़ सर्वर से मिले अपने या आवंटित मामले।');return;}
  if(p==='/workspace/finance/refund-status'||p==='/workspace/customer/refund-status'){blocked(host,'धनवापसी की अलग मालिक/वित्त रीड-ओनली सेवा के लिए अधिकृत रिकॉर्ड की सूची और सर्वर पुष्टि बाकी है। पहचान संख्या स्वयं दर्ज नहीं करें। कोई धनवापसी कार्रवाई उपलब्ध नहीं।');return;}
  if(packetAllowed(p)){const [kind,label]=packetRoutes.get(p);heading(host,label+' · नियंत्रित आवंटित काम','केवल आपके चालू स्वतंत्र आवंटन। मात्रा या हालत अलग है तो पुष्टि न करें। वास्तविक बिक्री या भुगतान नहीं।');const target=node('section');host.append(target);
   if(kind==='CUSTODY_RECEIVE'){
    const role=p.split('/')[2],historyPath='/workspace/'+role+(role==='partner'?'/tasks':'/inventory');
    if(stockAllowed(historyPath))host.append(link(historyPath,'दर्ज स्टॉक प्राप्ति देखें'));
   }
   panelMount=mountAssignedCityStock(target,{kind,config:cfg,expectedActor:current.actor,listApprovedStockPackets:cfg.listApprovedStockPackets,actApprovedStockPacket:cfg.actApprovedStockPacket,packetOutcomes});return;}
  if(titlePaths.includes(p)){
   const view=current,admitted=await titleAdmission(p,view);
   if(!active()||current!==view)return;
   if(!admitted){blocked(host,'आपके खाते के लिए यह सुविधा उपलब्ध नहीं है।');return;}
   const target=node('section');host.append(target);
   const dispose=await mountFranchiseTitle(target,admitted);
   if(!active()||current!==view){dispose();return;}panelMount={dispose};return;
  }
  if(stockAllowed(p)){heading(host,'स्टॉक का जाँचा रिकॉर्ड · नियंत्रित परीक्षण','यह स्टॉक रिकॉर्ड केवल पढ़ने की समीक्षा है। नया काम अलग जाँचा आवंटन मिलने पर ही संभव।');for(const [target,[,label]] of packetRoutes)if(target.startsWith('/workspace/'+stockRoutes.get(p)[0]+'/'))host.append(link(target,label+(packetAllowed(target)?' · आवंटित काम':' · अभी बंद')));const target=node('section');appendOriginalPickupLink(host,p);host.append(target);panelMount=mountCityCommercialStock(target,...stockRoutes.get(p),{...cfg,ops0212:true});return;}
  if(linkedPickupAllowed(p)){heading(host,'आवंटित केंद्र कार्य · नियंत्रित परीक्षण','स्टॉक रिकॉर्ड की अलग सेवा अभी उपलब्ध नहीं है। कोई नया अधिकार या वास्तविक डिलीवरी सक्रिय नहीं।');appendOriginalPickupLink(host,p);return;}
  if(p.startsWith('/workspace/')){
   const [,_,role,tab]=p.split('/');const detail=roles.find(x=>x[0]===role);
   if(!detail){blocked(host,'यह भूमिका सत्यापित नहीं है।');return;}
   // Existing canonical operation validates actor/route and never trusts visible
   // role labels. No other role or legacy fixture dashboard is mounted.
   if(sellerAllowed(p)){const reviewed=sellerLegacy(p)?cfg:{...cfg,reviewedTestOperations:[...(sellerTestAccept(p)?['ACCEPT']:[]),...(sellerTestPack(p)?['PACK']:[])]};if(cityCommercialOperationsEnabled(role,tab,reviewed)){heading(host,detail[1]+' कार्यक्षेत्र','केवल सर्वर से आवंटित अधिकृत काम।');const target=node('section');host.append(target);panelMount=mountCityCommercialOperations(target,role,tab,reviewed);return;}}
   blocked(host,detail[1]+' की इस सुविधा का अलग सर्वर, पात्रता और ऑपरेशन सत्यापन बाकी है।');return;
  }
  blocked(host,'पंजीकरण और व्यवसाय सक्रियता की अलग जाँच बाकी है। जानकारी यहाँ से अनधिकृत रूप से नहीं ली जाएगी।');
  }finally{if(active()){appendE08ToOriginal(host,p);if(active())reportMounted({token,view:bound,path:p,host});}}
 }
 async function mount(p,host){
  let mounted=null;await mountOriginal(p,host,value=>{mounted=value;});
  if(!mounted||mounted.path!==p||mounted.host!==host)return;
  const {token,view}=mounted,scope=homeScopes[p],approval=reviewHomeApproval(RICH_CITY_BUILD,localBuild.RICH_CITY_HOME_READ_UI_BUILD,location.origin);
  const active=()=>!bindPending&&token===serial&&mountedHost===host&&p===lastPath&&host?.isConnected&&!document.hidden&&current===view&&privateAllowed()&&actorValid(view?.actor);
  if(active()&&counterAssistAllowed(p)){
   const section=node('section',null,{class:'gs-card','data-city-counter-assist-review':'true','aria-label':'काउंटर सहायता'});
   host.append(section);
   const part=mountCityCounterDraftReview(section,{actor:view.actor,getSession:view.config.getSession,isCurrent:active,callRpc:view.config.callRpc});
   homeMounts.push({dispose(){part.dispose();section.remove();}});
  }
  if(active()&&shortageAllowed(p)){
   const role=shortageRole(p);
   const section=node('section',null,{class:'gs-card','data-city-pickup-shortage':role,'aria-label':'पिकअप में कम सामान'});
   host.append(section);
   const part=mountCityPickupShortage(section,{role,actor:view.actor,getSession:view.config.getSession,isCurrent:active,callRpc:view.config.callRpc});
   homeMounts.push({dispose(){part.dispose();section.remove();}});
  }
  if(p==='/workspace/customer/orders'&&active()&&view.config.mode==='test'&&
   Object.values(STOCK_INTEREST_OPS).every(name=>routeAllowed('operations',name))){
   const section=node('section',null,{class:'gs-card','data-city-stock-interest':'true','aria-label':'स्टॉक सूचना के अनुरोध'});
   host.append(section);
   const part=mountCityStockInterest(section,{actor:view.actor,getSession:view.config.getSession,isCurrent:active,callRpc:view.config.callRpc});
   homeMounts.push({dispose(){part.dispose();section.remove();}});
  }
  const makeRole=p==='/workspace/customer/orders'?'BUYER':p==='/workspace/seller/orders'?'SELLER':null;
  const makeMethods=makeRole==='BUYER'?[MAKE_TO_ORDER_OPS.history,MAKE_TO_ORDER_OPS.options,MAKE_TO_ORDER_OPS.enquiry]:
   [MAKE_TO_ORDER_OPS.history,MAKE_TO_ORDER_OPS.estimate];
  if(makeRole&&active()&&view.config.mode==='test'&&makeMethods.every(name=>routeAllowed('operations',name))){
   const section=node('section',null,{class:'gs-card','data-city-made-to-order':makeRole,'aria-label':'बनवाने की पूछताछ'});
   host.append(section);
   const part=mountCityMadeToOrder(section,{role:makeRole,actor:view.actor,getSession:view.config.getSession,isCurrent:active,callRpc:view.config.callRpc});
   homeMounts.push({dispose(){part.dispose();section.remove();}});
  }
  // One separately reviewed, local-only cart projection. No native route is created.
  if(p==='/workspace/customer/cart'&&localBuild.RICH_CITY_OFFER_PREVIEW_UI_BUILD){
   const optional=Object.entries(localBuild).filter(([k,v])=>k.startsWith('RICH_CITY_')&&k!=='RICH_CITY_BUILD'&&v!=null);
   if(!active()||optional.length!==1||RICH_CITY_BUILD?.origin!=='https://protected.example.invalid')return;
   let r;try{r=JSON.parse(RICH_CITY_BUILD.routeManifestJson);}catch{return;}
   if(r?.version!=='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'||r.mode!=='test'||r.audience!=='full_synthetic'||r.sourceSha!==RICH_CITY_BUILD.sourceSha||r.origin!==location.origin||Object.keys(r.routes||{}).sort().join(',')!=='aftercare,auth,guest,operations,packet,payment,private,refundStatus'||r.routes.auth.join(',')!=='session,signin,logout'||Object.entries(r.routes).some(([k,v])=>k!=='auth'&&(!Array.isArray(v)||v.length!==0))||!r.offerArtifacts||Object.getPrototypeOf(r.offerArtifacts)!==Object.prototype||Object.keys(r.offerArtifacts).length!==0)return;
   let section;try{
    const {mountRichCartOfferPreview}=await import('./rich-offer-preview.mjs');if(!active())return;
    section=node('section',null,{'data-rich-offer-preview':'true','aria-label':'अलग पात्र ऑफ़र और बॉक्स परीक्षण'});host.append(section);
    const part=await mountRichCartOfferPreview({panel:section,path:p,actor:view.actor,build:RICH_CITY_BUILD,approval:localBuild.RICH_CITY_OFFER_PREVIEW_UI_BUILD,generation:view.generation,getSession:view.config.getSession,isCurrent:active});
    if(active())homeMounts.push({dispose(){part.dispose();section.remove();}});else{part.dispose();section.remove();}
   }catch{section?.remove();}
   return;
  }
  // Separate reviewed read-only reverse transport liability projection (TEST).
  if(reverseCostPaths.has(p)&&localBuild.RICH_CITY_REVERSE_COST_READ_UI_BUILD){
   const live=Object.entries(localBuild).filter(([k,v])=>k.startsWith('RICH_CITY_')&&k!=='RICH_CITY_BUILD'&&v!=null);
   if(!active()||live.length!==1||RICH_CITY_BUILD?.mode!=='test'||RICH_CITY_BUILD.origin!=='https://gs-reverse-cost.invalid'||location.origin!==RICH_CITY_BUILD.origin)return;
   let r;try{r=JSON.parse(RICH_CITY_BUILD.routeManifestJson);}catch{return;}
   if(r?.version!=='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'||r.mode!=='test'||r.audience!=='full_synthetic'||r.sourceSha!==RICH_CITY_BUILD.sourceSha||r.origin!==location.origin||Object.keys(r.routes||{}).sort().join(',')!=='aftercare,auth,guest,operations,packet,payment,private,refundStatus'||!Array.isArray(r.routes.auth)||r.routes.auth.join(',')!=='session,signin,logout'||Object.entries(r.routes).some(([k,v])=>k!=='auth'&&(!Array.isArray(v)||v.length!==0))||!r.offerArtifacts||Object.getPrototypeOf(r.offerArtifacts)!==Object.prototype||Object.keys(r.offerArtifacts).length!==0)return;
   let section=null;try{const client=await createReverseCostReadClient({build:RICH_CITY_BUILD,approval:localBuild.RICH_CITY_REVERSE_COST_READ_UI_BUILD,actor:view.actor,path:p,getSession:view.config.getSession,isCurrent:active});if(!active()){client.dispose();return;}
    section=node('section',null,{'data-rich-reverse-cost-read':'true','aria-label':'वापसी खर्च की जाँच'});host.append(section);const part=mountReverseCostRead(section,client);homeMounts.push({dispose(){part.dispose();section.remove();}});
   }catch{section?.remove();}
   return;
  }
  // Private dormant POS TEST only; single independently signed optional lane.
  if(['/workspace/franchise/operations','/workspace/seller/inventory','/workspace/ops/verification'].includes(p)&&localBuild.RICH_CITY_POS_REVIEW_UI_BUILD){
   const live=Object.entries(localBuild).filter(([k,v])=>k.startsWith('RICH_CITY_')&&k!=='RICH_CITY_BUILD'&&v!=null);
   if(!active()||live.length!==1||RICH_CITY_BUILD?.mode!=='test'||RICH_CITY_BUILD.origin!=='https://gs-pos-reviewed.invalid'||location.origin!==RICH_CITY_BUILD.origin)return;
   let r;try{r=JSON.parse(RICH_CITY_BUILD.routeManifestJson);}catch{return;}
   if(r?.version!=='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'||r.mode!=='test'||r.audience!=='full_synthetic'||r.sourceSha!==RICH_CITY_BUILD.sourceSha||r.origin!==location.origin||Object.keys(r.routes||{}).sort().join(',')!=='aftercare,auth,guest,operations,packet,payment,private,refundStatus'||!Array.isArray(r.routes.auth)||r.routes.auth.join(',')!=='session,signin,logout'||Object.entries(r.routes).some(([k,v])=>k!=='auth'&&(!Array.isArray(v)||v.length!==0))||!r.offerArtifacts||Object.getPrototypeOf(r.offerArtifacts)!==Object.prototype||Object.keys(r.offerArtifacts).length!==0)return;
   let target=null;try{
    const cap=await createReviewedPosClient({build:RICH_CITY_BUILD,approval:localBuild.RICH_CITY_POS_REVIEW_UI_BUILD,actor:view.actor,path:p,getSession:view.config.getSession,isCurrent:active});
    if(!active()){cap.dispose();return;}
    target=node('section',null,{'data-rich-pos-reviewed':'true','aria-label':'जाँचा टेस्ट POS मिलान'});host.append(target);
    const part=mountReviewedPos(target,cap);homeMounts.push({dispose(){part.dispose();target.remove();}});
   }catch{target?.remove();}
   return;
  }
  if(['/workspace/customer/orders','/workspace/seller/orders','/workspace/delivery/deliveries','/workspace/franchise/operations','/workspace/finance/settlements'].includes(p)&&localBuild.RICH_CITY_HOME_COD_TEST_UI_BUILD&&active()){
   try{const section=node('section',null,{'data-rich-home-cod-test':'true','aria-label':'घर डिलीवरी का अलग नियंत्रित नकद परीक्षण'});host.append(section);
    const m=await mountSignedHomeCod({panel:section,path:p,actor:view.actor,build:RICH_CITY_BUILD,approval:localBuild.RICH_CITY_HOME_COD_TEST_UI_BUILD,getSession:view.config.getSession,isCurrent:active});
    if(active())homeMounts.push({dispose(){m.dispose();section.remove();}});else{m.dispose();section.remove();}
   }catch{host.querySelector('[data-rich-home-cod-test=true]')?.remove();}
   return;
  }
  if(p==='/workspace/customer/orders'&&localBuild.RICH_CITY_HOME_BUYER_WRITE_UI_BUILD&&active()){
   try{
    const cap=await createSignedHomeBuyerWrite({build:RICH_CITY_BUILD,approval:localBuild.RICH_CITY_HOME_BUYER_WRITE_UI_BUILD,actor:view.actor,getSession:view.config.getSession,isCurrent:active});
    if(!active())return;
    const section=node('section',null,{'data-rich-home-buyer-write-test':'true','aria-label':'घर डिलीवरी का अलग नियंत्रित परीक्षण'});
    const head=host.querySelector('h1');if(head?.textContent==='यह सुविधा अभी उपलब्ध नहीं है')head.textContent='घर डिलीवरी का अलग नियंत्रित कार्यक्षेत्र';
    host.append(section);const m=mountCityCommercialHome(section,cap.role,cap.tab,cap.config);
    if(active())homeMounts.push({dispose(){m.dispose();section.remove();}});else{m.dispose();section.remove();}
   }catch{/* No generic fallback or unauthorized mount. */}
   return;
  }
  if(['/workspace/seller/orders','/workspace/delivery/deliveries'].includes(p)&&localBuild.RICH_CITY_HOME_STAFF_WRITE_UI_BUILD&&active()){
   try{
    const cap=await createSignedHomeStaffWrite({build:RICH_CITY_BUILD,approval:localBuild.RICH_CITY_HOME_STAFF_WRITE_UI_BUILD,actor:view.actor,path:p,getSession:view.config.getSession,isCurrent:active});
    if(!active())return;
    const section=node('section',null,{'data-rich-home-staff-write-test':'true','aria-label':'घर डिलीवरी का अलग नियंत्रित परीक्षण'});
    const head=host.querySelector('h1');if(head?.textContent==='यह सुविधा अभी उपलब्ध नहीं है')head.textContent='घर डिलीवरी का अलग नियंत्रित कार्यक्षेत्र';
    host.append(section);const m=mountCityCommercialHome(section,cap.role,cap.tab,cap.config);
    if(active())homeMounts.push({dispose(){m.dispose();section.remove();}});else{m.dispose();section.remove();}
   }catch{/* No generic fallback or unauthorized mount. */}
   return;
  }
  if(isBatchAftercarePath(p)&&(localBuild.RICH_CITY_BATCH_TEST_UI_BUILD||localBuild.RICH_CITY_BATCH_FULL_RETURN_UI_BUILD)&&!(localBuild.RICH_CITY_BATCH_TEST_UI_BUILD&&localBuild.RICH_CITY_BATCH_FULL_RETURN_UI_BUILD)&&active()&&!localBuild.RICH_CITY_AFTERCARE_UI_BUILD&&!localBuild.RICH_CITY_REFUND_UI_BUILD&&!localBuild.RICH_CITY_COMPLAINT_PHOTO_UI_BUILD){
   try{const section=node('section',null,{'data-rich-batch-aftercare-test':'true','aria-label':'दो विक्रेता · नियंत्रित टेस्ट वापसी/शिकायत'});host.append(section);
    const m=await mountSignedBatchAftercareTest({panel:section,path:p,actor:view.actor,build:RICH_CITY_BUILD,approval:localBuild.RICH_CITY_BATCH_FULL_RETURN_UI_BUILD||localBuild.RICH_CITY_BATCH_TEST_UI_BUILD,getSession:view.config.getSession,isCurrent:active});
    if(active())homeMounts.push({dispose(){m.dispose();section.remove();}});else{m.dispose();section.remove();}
   }catch{host.querySelector('[data-rich-batch-aftercare-test=true]')?.remove();}
   return;
  }
  // Exclusive local synthetic mixed-bag review/action. These modules never
  // provide a native endpoint or authority. Other optional capabilities cannot
  // coexist with one of these independently signed test bindings.
  const mixedOptions=[
   ['RICH_CITY_MIXED_BAG_REVIEW_TEST_UI_BUILD','https://gs-mixed-bag-review.invalid',['/workspace/customer/cart'],mountSignedMixedBagReview],
   ['RICH_CITY_MIXED_ATOMIC_TEST_UI_BUILD','https://gs-mixed-atomic.invalid',['/workspace/customer/cart','/workspace/customer/orders'],mountMixedAtomicTest],
   ['RICH_CITY_MIXED_PAYABLE_TEST_UI_BUILD','https://gs-mixed-payable.invalid',['/workspace/customer/orders'],mountMixedPayableTest],
   ['RICH_CITY_MIXED_NATIVE_V2_UI_BUILD','https://gs-mixed-native.invalid',['/workspace/customer/cart','/workspace/customer/orders'],mountMixedNativeV2]
  ],mixedSelected=mixedOptions.filter(([name])=>localBuild[name]!=null);
  if(mixedSelected.length&&['/workspace/customer/cart','/workspace/customer/orders'].includes(p)){
   const optionalActive=Object.entries(localBuild).filter(([name,value])=>name.startsWith('RICH_CITY_')&&name!=='RICH_CITY_BUILD'&&value!=null);
   if(mixedSelected.length!==1||optionalActive.length!==1||!active())return;
   const [name,origin,paths,open]=mixedSelected[0],b=RICH_CITY_BUILD;
   if(!paths.includes(p)||!b||b.enabled!==true||b.mode!=='test'||b.rpcMode!=='same_origin_village_city_v8'||b.origin!==origin||location.origin!==origin)return;
   let manifest;try{manifest=JSON.parse(b.routeManifestJson);}catch{return;}
   const routeKeys=['guest','private','operations','auth','payment','packet','aftercare','refundStatus'];
   if(manifest?.version!=='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'||manifest.mode!=='test'||manifest.audience!=='full_synthetic'||manifest.sourceSha!==b.sourceSha||manifest.origin!==origin||!manifest.routes||Object.keys(manifest.routes).length!==routeKeys.length||!routeKeys.every(k=>Array.isArray(manifest.routes[k]))||manifest.routes.auth.join(',')!=='session,signin,logout'||routeKeys.filter(k=>k!=='auth').some(k=>manifest.routes[k].length!==0)||!manifest.offerArtifacts||Object.getPrototypeOf(manifest.offerArtifacts)!==Object.prototype||Object.keys(manifest.offerArtifacts).length!==0)return;
   const section=document.createElement('section');section.setAttribute('data-rich-mixed-dormant','true');section.setAttribute('aria-label','अलग स्थानीय मिश्रित थैला टेस्ट');host.append(section);
   try{
    const m=await open({panel:section,route:p,actor:view.actor,build:b,approval:localBuild[name],getSession:view.config.getSession,isCurrent:active});
    if(m&&active())homeMounts.push({dispose(){m.dispose();section.remove();}});else{m?.dispose();section.remove();}
   }catch{section.remove();}
   return;
  }
  if(['/workspace/customer/cart','/workspace/customer/orders','/workspace/seller/orders','/workspace/franchise/pickup-proof'].includes(p)&&localBuild.RICH_CITY_BATCH_TEST_UI_BUILD&&active()){
   try{const section=node('section',null,{'data-rich-batch-test':'true','aria-label':'दो स्वतंत्र विक्रेता · नियंत्रित टेस्ट थैला'});host.append(section);
    const m=await mountSignedBatchTest({panel:section,path:p,actor:view.actor,build:RICH_CITY_BUILD,approval:localBuild.RICH_CITY_BATCH_TEST_UI_BUILD,getSession:view.config.getSession,isCurrent:active});
    if(active())homeMounts.push({dispose(){m.dispose();section.remove();}});else{m.dispose();section.remove();}
   }catch{host.querySelector('[data-rich-batch-test=true]')?.remove();}
   return;
  }
  if(!scope||!approval||!active())return;
  for(const pane of Object.keys(scope)){
   try{
    const cap=await createHomeScopedPane({build:RICH_CITY_BUILD,approval,path:p,pane,actor:view.actor,getSession:view.config.getSession,isCurrent:active});
    if(!active())return;
    const section=node('section',null,{'data-rich-home-pane':pane,'aria-label':'घर डिलीवरी का अलग नियंत्रित रिकॉर्ड'});
    // A legacy blocked-only route may have no other authorized capability. Keep its navigation.
    const head=host.querySelector('h1');if(head?.textContent==='यह सुविधा अभी उपलब्ध नहीं है')head.textContent='घर डिलीवरी का अलग नियंत्रित कार्यक्षेत्र';
    host.append(section);
    const m=pane==='home'?mountCityCommercialHome(section,cap.role,cap.tab,cap.config):mountCityCommercialHomeReturns(section,cap.role,cap.tab,cap.config);
    if(active())homeMounts.push({dispose(){m.dispose();section.remove();}});else{m.dispose();section.remove();}
   }catch{/* No privilege inferred from visible role, and no fallback. */}
  }
 }
 function placeAvailability(target,p){if(!collectionHost)return;if(p==='/'){const hero=target.querySelector('[data-home-hero]'),photo=hero?.querySelector('[data-gs-home-photo-stage]'),sections=hero?.querySelector('[data-home-collections]');if(hero){if(window.matchMedia('(max-width:760px)').matches&&photo){(sections||photo).before(collectionHost);}else hero.after(collectionHost);}else target.prepend(collectionHost);}else target.prepend(collectionHost);}
 const guestNarrow=window.matchMedia('(max-width:760px)');guestNarrow.addEventListener('change',()=>{if(lastPath==='/'&&collectionHost){const target=document.querySelector('#app-main');if(target)placeAvailability(target,lastPath);}});
 function decoratePublic(p,root){
  if(p==='/'||p.startsWith('/browse/')||p.startsWith('/product/')||p==='/search'){
   const target=root.querySelector('#app-main');
   if(!target||target.querySelector('[data-catalogue-service-reference]'))return;
   const scope=collectionContext(p);
   if(collectionClient&&scope){
    if(!collectionHost){collectionHost=node('section',null,{class:'gs-rich-collection-discovery','data-rich-city-availability':'true','aria-labelledby':'gs-collection-availability-title'});collectionKey=scope.key;collectionMount=mountCityCollectionDiscovery(collectionHost,{mode:collectionUi.mode,readPage:collectionClient,readFoodLabel:binding?.readFoodLabel,initialPin:collectionPin,collection:scope.collection,search:scope.search,checkoutPath:'#/commercial-city',canCheckout:checkoutReady,checkoutNeedsSignIn,onCheckout:pin=>{if(!checkoutReady()||!/^[1-9][0-9]{5}$/.test(pin))return false;checkoutPin=pin;return true;}});}
    placeAvailability(target,p);
    const sections=target.querySelector('[data-home-collections]');if(sections&&!sections.querySelector('[data-cow-availability-link]')){const cow=link('/browse/village-origin?availability=cow','गौ-आधारित उत्पादों की अलग उपलब्धता जाँच');cow.dataset.cowAvailabilityLink='';sections.querySelector('.section-inner')?.append(cow);}
   }else{const card=node('section',null,{class:'gs-card','data-rich-city-discovery-note':'true'});card.append(node('h2','संदर्भ और वर्तमान उपलब्धता अलग हैं'),node('p','कैटलॉग में शोध से मिले संदर्भ हैं; गाँव की उत्पत्ति, विक्रेता, स्टॉक, कीमत और सेवा की पुष्टि के बाद ही खरीद की क्षमता बनती है।'),link('/commercial-city','पिन कोड से वर्तमान उपलब्धता देखें'));if((p==='/search'||p.startsWith('/browse/'))&&new URLSearchParams(location.hash.split('?')[1]||'').get('district'))card.append(node('p','जिला फ़िल्टर केवल इन कैटलॉग संदर्भों पर लागू है। उपलब्धता अलग से पिन कोड से जाँचें; यहाँ जिले के बाहर के ऑफ़र नहीं दिखाए जाएँगे।',{'role':'note'}));else if(p.startsWith('/browse/')&&new URLSearchParams(location.hash.split('?')[1]||'').get('category'))card.append(node('p','श्रेणी फ़िल्टर केवल इन कैटलॉग संदर्भों पर लागू है। उपलब्धता अलग से समर्थित संग्रह और पिन कोड से जाँचें।',{'role':'note'}));if(p==='/'){const sections=target.querySelector('[data-home-collections]');if(sections)sections.after(card);else target.append(card);}else target.prepend(card);}
  }
 }
 return Object.freeze({get audience(){return audience;},handles,prepare,mount,resetIdentity,decoratePublic});
}
