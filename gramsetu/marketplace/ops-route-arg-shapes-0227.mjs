// Exact 0227 dedicated TEST delivery wrappers. Existing 0210+0212 shapes retained. Operations require explicit manifest admission.
import {OPS_ARG_SHAPES as prior} from './ops-route-arg-shapes-0212.mjs';
const arg=(name,type)=>Object.freeze({name,type,optional:false});
export const DELIVERY_OPS=Object.freeze(['submit_city_commercial_delivery_enrollment','read_my_city_commercial_delivery_status','approve_my_city_commercial_delivery_assignment']);
export const MAKE_TO_ORDER_OPS=Object.freeze({
 options:'list_city_test_make_to_order_options',
 enquiry:'submit_my_city_test_make_to_order',
 estimate:'record_city_test_make_to_order_estimate',
 history:'list_my_city_test_make_to_order',
});
export const BUY_AGAIN_OP='read_my_city_test_buy_again_offer';
export const STOCK_INTEREST_OPS=Object.freeze({
 list:'list_my_city_test_commercial_stock_interest',
 review:'review_my_city_test_commercial_stock_interest',
});
export const SHORTAGE_OPS=Object.freeze({
 list:'list_my_city_test_pickup_shortages',
 choose:'choose_my_city_test_pickup_shortage',
});
export const COUNTER_ASSIST_OPS=Object.freeze({
 start:'start_my_city_test_counter_order',
 read:'read_city_test_counter_order',
 review:'review_city_test_counter_order',
 submit:'submit_my_city_test_counter_order',
});
export const LOCALITY_REVIEW_OPS=Object.freeze({
 read:'read_city_test_locality_review',propose:'propose_city_test_locality_review',
 approve:'approve_city_test_locality_review',revoke:'revoke_city_test_locality_review',
});
export const OPS_ARG_SHAPES=Object.freeze({...prior,
 [LOCALITY_REVIEW_OPS.read]:Object.freeze([arg('p_request','uuid')]),
 [LOCALITY_REVIEW_OPS.propose]:Object.freeze([
  arg('p_link','uuid'),arg('p_request','uuid'),arg('p_jurisdiction','text'),arg('p_authority','text'),
  arg('p_evidence_sha256','text'),arg('p_valid_until','text'),arg('p_confirmed','boolean'),
 ]),
 [LOCALITY_REVIEW_OPS.approve]:Object.freeze([arg('p_request','uuid'),arg('p_confirmed','boolean')]),
 [LOCALITY_REVIEW_OPS.revoke]:Object.freeze([arg('p_request','uuid'),arg('p_confirmed','boolean')]),
 [COUNTER_ASSIST_OPS.start]:Object.freeze([arg('p_request','uuid'),arg('p_scope','uuid'),arg('p_slot','uuid'),arg('p_quantity','integer'),arg('p_reviewed_quote','jsonb'),arg('p_confirmed','boolean')]),
 [COUNTER_ASSIST_OPS.read]:Object.freeze([arg('p_draft','uuid'),arg('p_role','text')]),
 [COUNTER_ASSIST_OPS.review]:Object.freeze([arg('p_draft','uuid'),arg('p_request','uuid'),arg('p_confirmed','boolean')]),
 [COUNTER_ASSIST_OPS.submit]:Object.freeze([arg('p_draft','uuid'),arg('p_reviewed_quote','jsonb'),arg('p_proof_sha256','text'),arg('p_confirmed','boolean')]),
 [BUY_AGAIN_OP]:Object.freeze([arg('p_order','uuid')]),
 [STOCK_INTEREST_OPS.list]:Object.freeze([arg('p_pin','text'),arg('p_after','uuid'),arg('p_limit','integer')]),
 [STOCK_INTEREST_OPS.review]:Object.freeze([arg('p_scope','uuid'),arg('p_follow','boolean'),arg('p_notice_version','text'),arg('p_expected_actor','uuid'),arg('p_expected_revision','uuid')]),
 [SHORTAGE_OPS.list]:Object.freeze([arg('p_role','text'),arg('p_limit','integer')]),
 [SHORTAGE_OPS.choose]:Object.freeze([arg('p_order','uuid'),arg('p_request','uuid'),arg('p_choice','text'),arg('p_confirmed','boolean')]),
 [MAKE_TO_ORDER_OPS.options]:Object.freeze([arg('p_limit','integer')]),
 [MAKE_TO_ORDER_OPS.enquiry]:Object.freeze([arg('p_option','uuid'),arg('p_request','uuid'),arg('p_quantity','integer'),arg('p_confirmed','boolean')]),
 [MAKE_TO_ORDER_OPS.estimate]:Object.freeze([arg('p_enquiry','uuid'),arg('p_request','uuid'),arg('p_total_minor','integer'),arg('p_lead_days','integer'),arg('p_valid_until','text'),arg('p_confirmed','boolean')]),
 [MAKE_TO_ORDER_OPS.history]:Object.freeze([arg('p_role','text'),arg('p_limit','integer')]),
 confirm_city_test_pickup_parcels:Object.freeze([arg('p_order_id','uuid'),arg('p_request_id','uuid'),arg('p_operation','text'),arg('p_parcel_ids','jsonb'),arg('p_counted_units','integer'),arg('p_seal_status','text'),arg('p_pack_evidence_sha256','text'),arg('p_pickup_proof','text'),arg('p_confirmed','boolean')]),
 list_my_city_seller_compliance_expiries:Object.freeze([arg('p_limit','integer')]),
 read_my_verified_pickup_rating_panel:Object.freeze([arg('p_order_id','uuid')]),
 record_my_verified_pickup_rating:Object.freeze([arg('p_order_line_id','uuid'),arg('p_aspect','text'),arg('p_score','integer'),arg('p_text','text'),arg('p_text_confirmed','boolean')]),
 submit_city_commercial_delivery_enrollment:Object.freeze([arg('p_policy_id','uuid'),arg('p_terms_sha256','text'),arg('p_privacy_sha256','text'),arg('p_payload','jsonb'),arg('p_consent','jsonb'),arg('p_request_id','uuid'),arg('p_confirmed','boolean')]),
 read_my_city_commercial_delivery_status:Object.freeze([]),
 approve_my_city_commercial_delivery_assignment:Object.freeze([arg('p_assignment','uuid'),arg('p_request_id','uuid'),arg('p_confirmed','boolean')])
});
