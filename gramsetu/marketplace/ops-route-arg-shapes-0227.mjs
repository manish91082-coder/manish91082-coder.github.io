// Exact 0227 dedicated TEST delivery wrappers. Existing 0210+0212 shapes retained. Operations require explicit manifest admission.
import {OPS_ARG_SHAPES as prior} from './ops-route-arg-shapes-0212.mjs';
const arg=(name,type)=>Object.freeze({name,type,optional:false});
export const DELIVERY_OPS=Object.freeze(['submit_city_commercial_delivery_enrollment','read_my_city_commercial_delivery_status','approve_my_city_commercial_delivery_assignment']);
export const OPS_ARG_SHAPES=Object.freeze({...prior,
 list_my_city_seller_compliance_expiries:Object.freeze([arg('p_limit','integer')]),
 submit_city_commercial_delivery_enrollment:Object.freeze([arg('p_policy_id','uuid'),arg('p_terms_sha256','text'),arg('p_privacy_sha256','text'),arg('p_payload','jsonb'),arg('p_consent','jsonb'),arg('p_request_id','uuid'),arg('p_confirmed','boolean')]),
 read_my_city_commercial_delivery_status:Object.freeze([]),
 approve_my_city_commercial_delivery_assignment:Object.freeze([arg('p_assignment','uuid'),arg('p_request_id','uuid'),arg('p_confirmed','boolean')])
});
