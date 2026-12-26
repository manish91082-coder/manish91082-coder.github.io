// Exact 0227 dedicated TEST delivery wrappers. Existing 0210+0212 shapes retained. Operations require explicit manifest admission.
import {OPS_ARG_SHAPES as prior} from './ops-route-arg-shapes-0212.mjs';
const arg=(name,type)=>Object.freeze({name,type,optional:false});
export const DELIVERY_OPS=Object.freeze(['submit_city_commercial_delivery_enrollment','read_my_city_commercial_delivery_status','approve_my_city_commercial_delivery_assignment']);
export const OPS_ARG_SHAPES=Object.freeze({...prior,
 confirm_city_test_pickup_parcels:Object.freeze([arg('p_order_id','uuid'),arg('p_request_id','uuid'),arg('p_operation','text'),arg('p_parcel_ids','jsonb'),arg('p_counted_units','integer'),arg('p_seal_status','text'),arg('p_pack_evidence_sha256','text'),arg('p_pickup_proof','text'),arg('p_confirmed','boolean')]),
 list_my_city_seller_compliance_expiries:Object.freeze([arg('p_limit','integer')]),
 read_my_verified_pickup_rating_panel:Object.freeze([arg('p_order_id','uuid')]),
 record_my_verified_pickup_rating:Object.freeze([arg('p_order_line_id','uuid'),arg('p_aspect','text'),arg('p_score','integer'),arg('p_text','text'),arg('p_text_confirmed','boolean')]),
 submit_city_commercial_delivery_enrollment:Object.freeze([arg('p_policy_id','uuid'),arg('p_terms_sha256','text'),arg('p_privacy_sha256','text'),arg('p_payload','jsonb'),arg('p_consent','jsonb'),arg('p_request_id','uuid'),arg('p_confirmed','boolean')]),
 read_my_city_commercial_delivery_status:Object.freeze([]),
 approve_my_city_commercial_delivery_assignment:Object.freeze([arg('p_assignment','uuid'),arg('p_request_id','uuid'),arg('p_confirmed','boolean')])
});
