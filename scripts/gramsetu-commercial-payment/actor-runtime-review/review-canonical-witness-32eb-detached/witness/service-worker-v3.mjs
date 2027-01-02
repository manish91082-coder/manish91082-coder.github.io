import{createLocalAuthorityV3}from'./authority-v3.mjs';
let a;process.on('message',m=>{if(m.initialize){const {clockMs,...config}=m.initialize;a=createLocalAuthorityV3({...config,clock:()=>clockMs});process.send({ready:true});return}try{const x=a.handle(m.envelope);if(!m.drop)process.send({id:m.id,value:x})}catch{process.send({id:m.id,denied:true})}});
