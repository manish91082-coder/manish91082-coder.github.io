// Protected TEST route candidate. The caller supplies reviewed host admission,
// the current server-side session, and a bound TEST database executor.
export const LOCALITY_PREFIX = '/api/gramsetu/ops/private/';
export const LOCALITY_METHODS = Object.freeze({
  read: 'read_city_test_locality_review',
  propose: 'propose_city_test_locality_review',
  approve: 'approve_city_test_locality_review',
  revoke: 'revoke_city_test_locality_review',
});
const {read, propose, approve, revoke} = LOCALITY_METHODS;
const roles = {verifier: [read, propose], operations: [read, approve, revoke]};
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const sha = /^[0-9a-f]{64}$/;
const cap = 4096;
const exact = (value, keys) => value && Object.getPrototypeOf(value) === Object.prototype
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const id = value => typeof value === 'string' && uuid.test(value);
const reply = (status, body) => new Response(JSON.stringify(body), {status, headers: {
  'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
}});
const denied = () => reply(403, {code: 'LOCALITY_ROUTE_DENIED'});
const unavailable = () => reply(503, {code: 'LOCALITY_STATUS_UNAVAILABLE'});

async function readBody(request) {
  const length = request.headers.get('content-length');
  if (!request.body || !/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') ?? '')
    || request.headers.has('content-encoding')
    || (length !== null && (!/^\d{1,4}$/.test(length) || Number(length) > cap))) return null;
  const reader = request.body.getReader(), parts = [];
  let count = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > cap) { void reader.cancel().catch(() => {}); return null; }
      parts.push(value);
    }
    if (!count || (length !== null && count !== Number(length))) return null;
    return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(parts, count)));
  } finally { reader.releaseLock(); }
}

function acceptedArgs(method, args, assignment) {
  const keys = method === read ? ['p_request'] : method === propose ? [
    'p_request', 'p_link', 'p_jurisdiction', 'p_authority', 'p_evidence_sha256', 'p_valid_until', 'p_confirmed',
  ] : ['p_request', 'p_confirmed'];
  if (!exact(args, keys) || args.p_request !== assignment.request
    || (method !== read && args.p_confirmed !== true)) return false;
  if (method !== propose) return true;
  return args.p_link === assignment.supply
    && ['RURAL','MUNICIPAL','UNKNOWN'].includes(args.p_jurisdiction)
    && typeof args.p_authority === 'string' && args.p_authority.trim().length >= 1 && args.p_authority.length <= 250
    && typeof args.p_evidence_sha256 === 'string' && sha.test(args.p_evidence_sha256)
    && typeof args.p_valid_until === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(args.p_valid_until)
    && Number.isFinite(Date.parse(args.p_valid_until));
}

function scopedRead(value, assignment) {
  return exact(value, [
    'request_id','scope','jurisdiction','authority_reference','evidence_sha256',
    'proposed_at','valid_until','reviewed_at','revoked_at',
  ]) && value.request_id === assignment.request && exact(value.scope, [
    'claim','site','sku','activity','state','district','locality','gram_panchayat','block',
    'pincode','verifier','approver','link_valid_until_epoch',
  ]) && value.scope[assignment.role === 'verifier' ? 'verifier' : 'approver'] === assignment.actor;
}

export function createLocalityTestOperations({
  enabled = false, mode, origin, verifyProtectedRequest, currentSession, assignmentFor, runScoped,
} = {}) {
  let available = false;
  try {
    available = enabled === true && mode === 'test' && new URL(origin).origin === origin
      && origin.startsWith('https://')
      && [verifyProtectedRequest,currentSession,assignmentFor,runScoped].every(f => typeof f === 'function');
  } catch {}
  if (!available) return async () => unavailable();

  return async request => {
    try {
      const url = new URL(request.url);
      const method = url.pathname.startsWith(LOCALITY_PREFIX) && url.pathname.slice(LOCALITY_PREFIX.length);
      if (!Object.values(LOCALITY_METHODS).includes(method) || url.origin !== origin || url.search || url.hash
        || url.username || url.password || request.method !== 'POST'
        || request.headers.get('origin') !== origin || request.headers.get('sec-fetch-site') === 'cross-site'
        || request.headers.has('authorization')) return denied();
      if (await verifyProtectedRequest(request) !== true) return denied();
      const session = await currentSession(request);
      const actor = session?.userId;
      if (!id(actor) || actor !== request.headers.get('x-gramsetu-expected-actor')) return denied();
      const assignment = await assignmentFor(actor);
      if (!exact(assignment,['actor','role','request','supply']) || assignment.actor !== actor
        || !id(assignment.request) || !id(assignment.supply)
        || !Object.hasOwn(roles,assignment.role) || !roles[assignment.role].includes(method)) return denied();
      let args;
      try { args = await readBody(request); } catch { return denied(); }
      if (!acceptedArgs(method,args,assignment) || request.signal.aborted) return denied();
      const value = await runScoped({actor,method,args,request,session,signal:request.signal});
      if (method === read ? !scopedRead(value,assignment)
        : method === propose ? value !== assignment.request : typeof value !== 'string') return unavailable();
      return reply(200,{value});
    } catch (error) {
      if (error?.code === '42501') return denied();
      return unavailable();
    }
  };
}
