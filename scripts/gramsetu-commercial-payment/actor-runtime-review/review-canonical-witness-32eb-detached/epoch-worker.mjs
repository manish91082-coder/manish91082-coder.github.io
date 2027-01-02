/** LOCAL synthetic gate only; independent process, epoch-specific public keys. */
import {DatabaseSync} from 'node:sqlite';
import {verify,createPublicKey} from 'node:crypto';
import {createLocalAuthorityV3} from './witness/authority-v3.mjs';
import {digest,exact,dual,publicKeys,base64,need} from './witness/broker-contract.mjs';
let authority,db,keys;
process.on('message',m=>{
 if(m.initialize){const {clockMs,epochBinding,...config}=m.initialize;
  const {binding,signatures}=epochBinding;
  need(exact(binding,['serviceId','scopeId','epochs'])&&binding.serviceId===config.serviceId&&binding.scopeId===config.scopeId&&exact(binding.epochs,['1','2'])&&[1,2].every(e=>exact(binding.epochs[e],['broker','tech','operations'])));
  dual(publicKeys(config.reviewPublicKeys),signatures,'GS-LOCAL-EPOCH-WORKLOAD-BINDING-v1',binding);
  keys=Object.fromEntries([1,2].map(e=>[e,Object.fromEntries(Object.entries(binding.epochs[e]).map(([r,p])=>[r,createPublicKey(p)]))]));
  need(Object.values(keys).flatMap(x=>Object.values(x)).every(k=>k.asymmetricKeyType==='ed25519'));
  need(new Set(Object.values(keys).flatMap(x=>Object.values(x)).map(k=>digest(k.export({type:'spki',format:'pem'}).toString()))).size===6);
  authority=createLocalAuthorityV3({...config,clock:()=>clockMs});db=new DatabaseSync(config.databasePath,{readOnly:true});process.send({ready:true});return
 }
 try{
  const {epoch,caller,envelopeSha256}=m.proof;const current=db.prepare('SELECT epoch FROM lease WHERE id=1').get();
  need(exact(m.proof,['epoch','caller','envelopeSha256'])&&current.epoch===epoch&&caller===m.envelope.request.caller&&digest(m.envelope)===envelopeSha256&&keys[epoch]?.[caller]);
  need(verify(null,Buffer.from('GS-LOCAL-EPOCH-WORKLOAD-REQUEST-v1|'+digest(m.proof)),keys[epoch][caller],base64(m.signature,64)));
  const x=authority.handle(m.envelope);if(!m.drop)process.send({id:m.id,value:x})
 }catch{process.send({id:m.id,denied:true})}
});
