// Synthetic controlled local test only: real verifier/signatures/session checking,
// no actual hosted identity, no live provider, no configured external credentials.
import{generateKeyPairSync,sign}from'node:crypto';
import{createNeonCommercialAuth,LOCAL_SESSION_COOKIE}from './source/scripts/gramsetu-commercial-payment/neon-auth.mjs';
const base='https://ep-e08-synthetic.neonauth.us-east-2.aws.neon.tech/neondb/auth',issuer=new URL(base).origin;
export function createSyntheticManagedSession(actor,origin,clock=Date.now){
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');const kid='e08-fixture';const jwk={...publicKey.export({format:'jwk'}),kid,alg:'EdDSA',use:'sig'};
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');const token=()=>{const n=Math.floor(clock()/1000),p=enc({alg:'EdDSA',kid,typ:'JWT'})+'.'+enc({iss:issuer,aud:issuer,sub:actor,role:'authenticated',iat:n-1,exp:n+500});return p+'.'+sign(null,Buffer.from(p),privateKey).toString('base64url')};
 const cookie='e08_synthetic_opaque_session_cookie',upstream='__Secure-neon-auth.session_token';let active=true;
 const json=(v,h={})=>new Response(JSON.stringify(v),{headers:{'content-type':'application/json',...h}});
 const authConfig={baseUrl:base,issuer,audience:issuer,allowedOrigin:origin,cookieName:upstream,clock,fetchImpl:async(url,opts)=>{
  if(opts.redirect!=='error'||opts.cache!=='no-store')throw Error('unreviewed');
  if(url===base+'/.well-known/jwks.json')return json({keys:[jwk]});
  if(url!==base+'/get-session?disableCookieCache=true'||opts.headers.Cookie!==upstream+'='+cookie||opts.headers.Origin!==origin)throw Error('scope');
  if(!active)return new Response(null,{status:401});
  return json({user:{id:actor,emailVerified:true},session:{id:'e08-synthetic-session',userId:actor,expiresAt:new Date(clock()+500000).toISOString()}},{'set-auth-jwt':token()});
 }};const auth=createNeonCommercialAuth(authConfig);
 const request=new Request(origin+'/api/gramsetu/auth/session',{method:'POST',headers:{Origin:origin,Cookie:LOCAL_SESSION_COOKIE+'='+cookie}});
 return {authConfig,requestCookie:LOCAL_SESSION_COOKIE+'='+cookie,verify:()=>auth.verifySession({accessToken:token(),request}),logout:()=>{active=false;}};
}
