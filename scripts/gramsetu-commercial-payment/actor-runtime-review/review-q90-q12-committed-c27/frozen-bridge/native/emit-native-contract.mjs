import {SLOT_LANE,slotSQLAllowlist} from '../review-0258-slot-rich-integration/slot-replacement-http.mjs';
import {roleAuditSQL,txSettings} from '../bounds.mjs';import {ROLE_ACL_AUDIT_SQL} from '../live-native-driver.mjs';import {sqlAllowlist} from '../live-rpc-contract.mjs';import {readSQLAllowlist,PICKUP_READ_LANES} from '../review-0257-v8/pickup-read-http.mjs';
import {AFTERCARE_LANES,aftercareSQLAllowlist} from '../review-fulfilment-aftercare-http/aftercare-http.mjs';
import {aftercareSQLAllowlist as supportSQLAllowlist,AFTERCARE_LANES as SUPPORT_LANES} from '../review-support-http/support-http.mjs';
import {offerSQLAllowlist,OFFER_LANE} from '../review-guest-pickup-offer-TEST/pickup-offer-http.mjs';
import {enrollmentSQLAllowlist,ENROLLMENT_LANES} from '../review-rich-dispatcher-enrollment-904/enrollment-http.mjs';
import {allowedRefundDiscoverySQL} from '../increment-0226/refund-status-discovery.mjs';
import {allowedPaymentPreflightSQL} from '../increment-0226/payment-buyer-preflight.mjs';
import {pathToFileURL} from "node:url";import {dirname,resolve} from "node:path";const {photoSQLAllowlist,LANE:PHOTO}=await import(pathToFileURL(resolve(dirname(process.env.GS_CURRENT_HOST_SCRIPT),"complaint-photo-http.mjs")).href);
const roles={gs_live_customer_rpc:Object.fromEntries(sqlAllowlist('customer')),gs_live_seller_rpc:Object.fromEntries(sqlAllowlist('seller'))};for(const lane of Object.values(PICKUP_READ_LANES))roles[lane]=Object.fromEntries(readSQLAllowlist());
const guest='gs_public_collection_rpc',guestCheck="SELECT current_user AS current_role, session_user AS session_role, current_database() AS database, current_setting('transaction_isolation') AS isolation, current_setting('transaction_read_only') AS read_only, current_setting('statement_timeout') AS statement_timeout, current_setting('lock_timeout') AS lock_timeout",guestSql='SELECT gramsetu_public_collection_runtime.collection_page($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::text,$7::text,$8::text,$9::integer) AS value';
roles[guest]={'BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE':0,"SET LOCAL statement_timeout = '1500ms'":0,"SET LOCAL lock_timeout = '500ms'":0,[guestCheck]:0,[guestSql]:9,'COMMIT':0,'ROLLBACK':0};
for(const lane of AFTERCARE_LANES)roles[lane]=Object.fromEntries(aftercareSQLAllowlist(lane));
for(const lane of SUPPORT_LANES)roles[lane]={...roles[lane],...Object.fromEntries(supportSQLAllowlist(lane))};
roles[OFFER_LANE]=Object.fromEntries(offerSQLAllowlist());
roles[SLOT_LANE]=Object.fromEntries(slotSQLAllowlist());
for(const lane of ENROLLMENT_LANES)roles[lane]=Object.fromEntries(enrollmentSQLAllowlist(lane));
roles.gs_payment_buyer_preflight=Object.fromEntries(allowedPaymentPreflightSQL.map(s=>[s,s.includes('authorize(')?8:0]));
const worker='gramsetu_commercial_payment_runtime',payment=[
 'SELECT gramsetu_payment_runtime.authorize($1::text,$2::text,$3::text) AS value',
 'SELECT gramsetu_payment_runtime.claim_intent($1::uuid,$2::uuid,$3::text,$4::text) AS value',
 'SELECT gramsetu_payment_runtime.complete_intent($1::uuid,$2::uuid,$3::text,$4::text,$5::text,$6::text,$7::text) AS value',
 'SELECT gramsetu_payment_runtime.mark_ambiguous($1::uuid,$2::uuid,$3::text,$4::text,$5::text) AS value',
 'SELECT gramsetu_payment_runtime.buyer_status($1::uuid,$2::uuid,$3::text,$4::text) AS value',
 'SELECT gramsetu_payment_runtime.find_buyer_intent($1::uuid,$2::uuid,$3::text,$4::text) AS value',
 'SELECT gramsetu_payment_runtime.find_provider_intent($1::text,$2::text,$3::text) AS value',
 'SELECT gramsetu_payment_runtime.record_evidence($1::text,$2::text,$3::text,$4::text,$5::text,$6::uuid,$7::uuid,$8::jsonb) AS value'
];
roles[worker]=Object.fromEntries(payment.map(s=>[s,[...s.matchAll(/\$(\d+)/g)].length]));
roles.gs_refund_status_discovery=Object.fromEntries(allowedRefundDiscoverySQL.map(s=>[s,[...s.matchAll(/\$(\d+)/g)].length]));
const refundWorker='gramsetu_commercial_refund_worker',refund=[
'SELECT gramsetu_refund_runtime.view($1::uuid,$2::text,$3::text) AS value',
'SELECT gramsetu_refund_runtime.claim($1::uuid,$2::text,$3::text) AS value',
'SELECT gramsetu_refund_runtime.mark_review($1::uuid,$2::uuid,$3::text,$4::text,$5::text) AS value',
'SELECT gramsetu_refund_runtime.bind($1::uuid,$2::uuid,$3::text,$4::text,$5::text,$6::bigint,$7::text) AS value',
'SELECT gramsetu_refund_runtime.record_evidence($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::jsonb) AS value',
'SELECT gramsetu_refund_runtime.finalize($1::uuid,$2::text,$3::text) AS value'];
roles[refundWorker]=Object.fromEntries(refund.map(s=>[s,[...s.matchAll(/\$(\d+)/g)].length]));
roles[PHOTO]=Object.fromEntries(photoSQLAllowlist());
for(const r of Object.values(roles)){r[roleAuditSQL]=0;r[ROLE_ACL_AUDIT_SQL]=0}
console.log(JSON.stringify({roles,roleAuditSQL,aclSQL:ROLE_ACL_AUDIT_SQL,guestCheck,guestSql,guest,worker,refundWorker,txSettings}));
