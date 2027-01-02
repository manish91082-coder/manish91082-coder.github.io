// No network or production driver at import.
export const LIMITS=Object.freeze({body:2000,acquire:4000,statement:5000,serverStatement:4000,lock:1500,idleTransaction:5000,auth:7000});
export async function within(promise,ms,onTimeout=()=>{}){
 let timer;
 try{return await Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>{try{onTimeout();}catch{}reject(Error('deadline'));},ms);})]);}
 finally{clearTimeout(timer);}
}
// Explicit transitive role audit, independent of inheritance. Any other role
// membership/USAGE/SET permission (including indirect SET ROLE) is denied.
// PGlite uses PG17; actual branch must support audited pg_has_role semantics.
// Database TEMP can create a catalog-managed, transient pg_temp_N or
// pg_toast_temp_N namespace even with no durable schema CREATE. Exclude ONLY
// those exact reserved names. Fixed schema-qualified SQL, temp-last search
// path, no raw caller SQL, no database CREATE and all other namespaces kept.
export const roleAuditSQL="SELECT current_database() AS db,session_user AS login,current_setting('role',true) AS active_role,(SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit FROM pg_catalog.pg_roles WHERE rolname=session_user) AS elevated,(SELECT count(*)::int FROM pg_catalog.pg_roles r WHERE r.rolname<>session_user AND (pg_catalog.pg_has_role(session_user,r.oid,'MEMBER') OR pg_catalog.pg_has_role(session_user,r.oid,'USAGE') OR pg_catalog.pg_has_role(session_user,r.oid,'SET'))) AS memberships,(SELECT datdba=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname=session_user) FROM pg_catalog.pg_database WHERE datname=current_database()) AS db_owner,pg_catalog.has_database_privilege(session_user,current_database(),'CREATE') AS db_create,(SELECT count(*)::int FROM pg_catalog.pg_namespace n WHERE n.nspname !~ '^pg_(toast_)?temp_[0-9]+$' AND pg_catalog.has_schema_privilege(session_user,n.oid,'CREATE')) AS schema_create";
export const txSettings=Object.freeze([
 "SET LOCAL statement_timeout = '4000ms'",
 "SET LOCAL lock_timeout = '1500ms'",
 "SET LOCAL idle_in_transaction_session_timeout = '5000ms'"
]);
export function checkRole(r,db,role){
 if(!r||r.db!==db||r.login!==role||r.active_role!=='none'||r.elevated!==false||r.memberships!==0||r.db_owner!==false||r.db_create!==false||r.schema_create!==0)throw Error('role denied');
}
