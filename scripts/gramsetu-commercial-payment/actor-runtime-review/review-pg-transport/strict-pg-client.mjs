/** Internal reviewed pg client for exact TEST runtime role connections only.
 * No import-time sockets, no owner role, no caller SQL or env credentials.
 * pg 8.23.1 private auth hooks are intentionally pinned and tested. */
import pg from 'pg';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import tls from 'node:tls';
const require=createRequire(import.meta.url),sha=b=>createHash('sha256').update(b).digest('hex');
const VERSION='8.23.1';
const PKG_PINS=Object.freeze({
 'package.json':'b1e53333a3d0c2c47c49a5cb919d221135dc03145df740925b899bc2baacc435','lib/client.js':'ad6aa93c26b0bf26db1f2ebe74216212790a04c41af5585c63760f9fa8322a32','lib/connection.js':'f93e914bf408657f2301393489da561a5a464e9c30f4f51b681b18a21a5f1c84','lib/connection-parameters.js':'6b6548f99acba3502663a17a180582ba8e1f1725aa9d94b5f47cac19dcb6211b','lib/crypto/sasl.js':'99f1a2607fe2a29f1c4dd1aaf43dec0fc2b5de8755de72b39d3aa8c575bd6a71',
});
export function verifyPinnedPg(){
 const base=require.resolve('pg/package.json').slice(0,-'package.json'.length);
 if(require('pg/package.json').version!==VERSION||Object.entries(PKG_PINS).some(([file,h])=>sha(readFileSync(base+file))!==h))throw Error('PG_REVIEW_PACKAGE_MISMATCH');
 return VERSION;
}
const ROLE=Object.freeze(['gs_live_customer_rpc','gs_live_seller_rpc','gs_test_pickup_slot_read','gs_test_pickup_accept_read','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_refund_status_discovery']);
const hostRe=/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/;
const dbRe=/^gramsetu_stock_test_[a-f0-9]{12}$/;
const knownFields=['host','port','database','user','password','ssl','enableChannelBinding','connectionTimeoutMillis','query_timeout','statement_timeout','lock_timeout','idle_in_transaction_session_timeout','options','application_name'];
const reject=()=>{throw Error('PG_REVIEW_CONFIG_CLOSED')};
const applicationFor=role=>role==='gs_live_customer_rpc'||role==='gs_live_seller_rpc'?'gramsetu-test-private-core-rpc':role==='gs_test_pickup_slot_read'||role==='gs_test_pickup_accept_read'?'gramsetu-test-pickup-read':role==='gs_refund_status_discovery'?'gramsetu-test-refund-discovery':'gramsetu-test-aftercare-grant';
function envNamesAllowed(names){
 // Never read env credential values; deny ambiguous libpq or CA/TLS overrides
 // entirely in this isolated reviewed Node process. Explicit reviewed DSNs only.
 return !names.some(k=>/^PG[A-Z_]/.test(k)||['NODE_TLS_REJECT_UNAUTHORIZED','NODE_EXTRA_CA_CERTS','SSL_CERT_FILE','SSL_CERT_DIR'].includes(k));
}
export function strictClientConfig(config,{hostname,database,roles},envNames=Object.keys(process.env)){
 if(!config||Object.getPrototypeOf(config)!==Object.prototype||Object.keys(config).length!==knownFields.length||knownFields.some(k=>!Object.hasOwn(config,k))||!envNamesAllowed(envNames))reject();
 const {host,port,user,password,ssl}=config;
 if(host!==hostname||typeof host!=='string'||!hostRe.test(host)||host.includes('-pooler')||port!==5432||config.database!==database||!dbRe.test(database)||!ROLE.includes(user)||!roles.includes(user)||typeof password!=='string'||password.length<1||password.length>4096||password.includes('\0'))reject();
 if(!ssl||Object.keys(ssl).sort().join(',')!=='checkServerIdentity,rejectUnauthorized,servername'||ssl.rejectUnauthorized!==true||ssl.servername!==host||typeof ssl.checkServerIdentity!=='function'||config.enableChannelBinding!==true||config.connectionTimeoutMillis!==4000||config.query_timeout!==5000||config.statement_timeout!==4000||config.lock_timeout!==1500||config.idle_in_transaction_session_timeout!==5000||config.options!=='-c search_path=pg_catalog,pg_temp'||config.application_name!==applicationFor(user))reject();
 return {...config,
   // Do not use connectionString: pg can replace the SSL object from URI.
   ssl:{rejectUnauthorized:true,servername:host,minVersion:'TLSv1.2',checkServerIdentity:(_,cert)=>tls.checkServerIdentity(host,cert)},
   sslnegotiation:'postgres',client_encoding:'UTF8',scramMaxIterations:100000
 };
}
const bad=()=>Error('PG_REVIEW_CHANNEL_CLOSED');
/** Factory only for pinned role-specific drivers. No new role permitted.
 * Additional hard SCRAM-PLUS gate: pg option alone is opportunistic. */
export function createStrictReviewedClient({hostname,database,roles}={}){
 verifyPinnedPg();
 if(typeof hostname!=='string'||!hostRe.test(hostname)||hostname.includes('-pooler')||typeof database!=='string'||!dbRe.test(database)||!Array.isArray(roles)||roles.length<1||roles.some(r=>!ROLE.includes(r))||new Set(roles).size!==roles.length)reject();
 const expected=Object.freeze({hostname,database,roles:Object.freeze([...roles])});
 const active=new Set();let total=0;
 return class StrictReviewedPgClient extends pg.Client{
  #bound=false;#leased=false;#closed=false;#connected=false;#role;
  constructor(config){
   super(strictClientConfig(config,expected));this.#role=config.user;
   this.once('end',()=>{this.#connected=false;this.#release()});
  }
  #release(){if(this.#leased){this.#leased=false;active.delete(this.#role);total--;}}
  #abortAuth(){this.#closed=true;this.#connected=false;try{this.connection.stream.destroy()}catch{};this.connection.emit('error',bad());}
  #tlsConfirmed(){
   const s=this.connection?.stream;
   try{return s?.authorized===true&&s.encrypted===true&&s.destroyed!==true&&s.writable!==false&&typeof s.getPeerCertificate==='function'&&typeof s.getProtocol==='function'&&['TLSv1.2','TLSv1.3'].includes(s.getProtocol())&&!tls.checkServerIdentity(expected.hostname,s.getPeerCertificate());}catch{return false;}
  }
  _handleAuthCleartextPassword(){this.#abortAuth();}
  _handleAuthMD5Password(){this.#abortAuth();}
  _handleAuthSASL(msg){
   if(this.#closed||!this.#tlsConfirmed()||!Array.isArray(msg?.mechanisms)||!msg.mechanisms.includes('SCRAM-SHA-256-PLUS')){this.#abortAuth();return;}
   // Force the authenticated TLS channel binding mechanism, never fall back.
   super._handleAuthSASL({...msg,mechanisms:['SCRAM-SHA-256-PLUS']});
  }
  _handleAuthSASLContinue(msg){
   if(this.#closed||this.saslSession?.mechanism!=='SCRAM-SHA-256-PLUS'){this.#abortAuth();return;}
   return super._handleAuthSASLContinue(msg);
  }
  _handleAuthSASLFinal(msg){
   if(this.#closed||this.saslSession?.mechanism!=='SCRAM-SHA-256-PLUS'){this.#abortAuth();return;}
   super._handleAuthSASLFinal(msg);
   // pg clears saslSession only after validating the server SCRAM signature.
   if(this.saslSession===null&&!this.#closed)this.#bound=true;
  }
  async connect(callback){
   if(callback!==undefined||this.#closed||this.#leased||active.has(this.#role)||total>=4)throw bad();
   this.#leased=true;active.add(this.#role);total++;
   try{await super.connect();if(this.#closed||!this.#bound||!this.#tlsConfirmed())throw bad();this.#connected=true;}
   catch{this.#closed=true;this.#connected=false;try{this.connection.stream.destroy()}catch{};try{await super.end()}catch{};this.#release();throw bad();}
  }
  async query(config,values,callback){
   // Never invoke pg.query before fully awaited, independently verified
   // TLS+SCRAM-PLUS connect. pg otherwise queues preconnect SQL.
   // Only reviewed connectors' promise-based config form is supported.
   if(!this.#connected||this.#closed||this._queryable!==true||!this.#bound||!this.#tlsConfirmed()||values!==undefined||callback!==undefined||
      !config||Object.getPrototypeOf(config)!==Object.prototype||Object.keys(config).sort().join(',')!=='query_timeout,text,values'||
      typeof config.text!=='string'||!config.text.length||!Array.isArray(config.values)||!Number.isSafeInteger(config.query_timeout)||config.query_timeout<1||config.query_timeout>5000)throw bad();
   return super.query(config);
  }
  async end(callback){
   if(callback!==undefined)throw bad();
   this.#closed=true;this.#connected=false;
   try{await super.end();}finally{this.#release();}
  }
 };
}
