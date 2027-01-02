// Hosted TEST candidate. This module does not configure or deploy a host.
import {createHash} from 'node:crypto';
import {authBaseUrl,boundedJson,createNeonCommercialAuth,publicOrigin} from '../../neon-auth.mjs';
import {createLocalityTestOperations, LOCALITY_PREFIX, LOCALITY_METHODS} from './locality-test-operations.mjs';

const names = Object.freeze(Object.values(LOCALITY_METHODS));
const paths = new Set(names.map(name=>LOCALITY_PREFIX+name));
const sha = (value,length) => typeof value==='string' && value.length===length && /^[0-9a-f]+$/.test(value);
const uuid = value => typeof value==='string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const exact = (value,keys) => value && Object.getPrototypeOf(value)===Object.prototype
  && Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));
const fields = ['version','mode','origin','sourceSha','routeManifestSha256','archiveSha256','deploymentId',
  'projectId','branchId','authBaseUrl','authIssuer','authAudience','authCookieName','dataApiUrl',
  'expiresAtMs','assignments'];
const authorize = supported => { if (!supported) throw Error('LOCALITY_PROTECTED_HOST_CLOSED'); };
const rejection = () => Object.assign(new Error('LOCALITY_SESSION_NOT_CURRENT'),{code:'42501'});

function handles(request) {
  try { return paths.has(new URL(request.url).pathname); } catch { return false; }
}

export function createProtectedLocalityHost({
  enabled=false, approval, observed, routeManifestJson, verifyProtectedRequest,
  verifyCurrentBinding, consumeAdmission, authFetch, dataFetch, clock=Date.now,
}={}) {
  const closed=Object.freeze({handles, handle:createLocalityTestOperations()});
  if (enabled!==true) return closed;
  try {
    authorize(exact(approval,['json','sha256']) && typeof approval.json==='string'
      && Buffer.byteLength(approval.json)<=8192 && digest(approval.json)===approval.sha256);
    const pin=JSON.parse(approval.json);
    authorize(exact(pin,fields) && pin.version==='GS_LOCALITY_PROTECTED_HOST_V1' && pin.mode==='test'
      && exact(observed,['origin','sourceSha','routeManifestSha256','archiveSha256','deploymentId'])
      && Object.entries(observed).every(([key,value])=>value===pin[key])
      && publicOrigin(pin.origin)===pin.origin && sha(pin.sourceSha,40)
      && sha(pin.archiveSha256,64) && sha(pin.routeManifestSha256,64)
      && /^dpl_[a-zA-Z0-9]{1,120}$/.test(pin.deploymentId)
      && typeof pin.projectId==='string' && /^[a-z0-9-]{5,100}$/.test(pin.projectId)
      && typeof pin.branchId==='string' && /^br-[a-z0-9-]{6,100}$/.test(pin.branchId)
      && Number.isSafeInteger(pin.expiresAtMs) && pin.expiresAtMs>clock()
      && [verifyProtectedRequest,verifyCurrentBinding,consumeAdmission,authFetch,dataFetch].every(f=>typeof f==='function'));
    authorize(typeof routeManifestJson==='string' && Buffer.byteLength(routeManifestJson)<=131072
      && digest(routeManifestJson)===pin.routeManifestSha256);
    const manifest=JSON.parse(routeManifestJson);
    authorize(manifest.version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8' && manifest.audience==='full_synthetic' && manifest.mode==='test' && manifest.sourceSha===pin.sourceSha && manifest.origin===pin.origin
      && sha(manifest.reviewSha256,64)
      && Array.isArray(manifest.routes?.operations)
      && new Set(manifest.routes.operations).size===manifest.routes.operations.length
      && names.every(name=>manifest.routes.operations.includes(name)));
    const auth=authBaseUrl(pin.authBaseUrl), upstream=new URL(auth);
    const database=upstream.pathname.split('/')[1];
    const dataApi=auth.replace('.neonauth.','.apirest.').replace(/\/auth$/,'/rest/v1');
    authorize(/^gramsetu_stock_test_[0-9a-f]{12}$/.test(database) && pin.dataApiUrl===dataApi);
    authorize(Array.isArray(pin.assignments) && pin.assignments.length===2 && pin.assignments.every(a=>
      exact(a,['actor','role','request','supply']) && ['verifier','operations'].includes(a.role)
      && uuid(a.actor) && uuid(a.request) && uuid(a.supply)));
    const [left,right]=pin.assignments;
    authorize(left.role!==right.role && left.actor!==right.actor && left.request===right.request && left.supply===right.supply);
    const pinSha=approval.sha256;
    const scope=Object.freeze({...pin,assignments:Object.freeze(pin.assignments.map(a=>Object.freeze({...a})))});
    const assignmentFor=actor=>scope.assignments.find(a=>a.actor===actor);
    const stillCurrent=async request=>!request.signal.aborted && scope.expiresAtMs>clock()
      && await verifyCurrentBinding(scope,pinSha,{signal:request.signal})===true
      && !request.signal.aborted && scope.expiresAtMs>clock();
    const managed=createNeonCommercialAuth({
      baseUrl:auth,issuer:scope.authIssuer,audience:scope.authAudience,cookieName:scope.authCookieName,
      allowedOrigin:scope.origin,clock,fetchImpl:async(url,options)=>{
        authorize(options.method==='GET'&&options.redirect==='error'&&options.cache==='no-store'
          && (url===auth+'/.well-known/jwks.json'||url===auth+'/get-session?disableCookieCache=true'));
        return authFetch(url,options);
      },
    });
    const handle=createLocalityTestOperations({
      enabled:true,mode:'test',origin:scope.origin,assignmentFor,
      verifyProtectedRequest:async request=>await verifyProtectedRequest(request)===true&&await stillCurrent(request),
      currentSession:managed.currentSession,
      runScoped:async({actor,method,args,session,request,signal})=>{
        authorize(names.includes(method) && session?.userId===actor && session.expiresAtMs>clock());
        const assignment=assignmentFor(actor);
        authorize(assignment&&args.p_request===assignment.request
          && (method!==LOCALITY_METHODS.propose||args.p_link===assignment.supply));
        authorize(await stillCurrent(request));
        authorize(await consumeAdmission({actor,method,scope},{signal})===true);
        const fresh=await managed.currentSession(request);
        if(fresh?.userId!==actor||fresh.sessionId!==session.sessionId||fresh.expiresAtMs<=clock())throw rejection();
        authorize(await stillCurrent(request));
        const endpoint=dataApi+'/rpc/'+method;
        const response=await dataFetch(endpoint,{
          method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(5000)]),
          headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:'Bearer '+fresh.accessToken,
            'Accept-Profile':'marketplace','Content-Profile':'marketplace'},
          body:JSON.stringify(args),
        });
        if(response.status===401||response.status===403)throw rejection();
        authorize(response.url===endpoint);
        const value=await boundedJson(response,16384);
        const after=await managed.currentSession(request);
        if(after?.userId!==actor||after.sessionId!==session.sessionId||after.expiresAtMs<=clock())throw rejection();
        authorize(await stillCurrent(request));
        return value;
      },
    });
    return Object.freeze({handles,handle});
  } catch { return closed; }
}
