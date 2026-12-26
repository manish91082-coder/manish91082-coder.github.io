import{workerData,parentPort}from'node:worker_threads';import{createReviewedBrokerStore}from'./store.mjs';
const {opts,input,barrier}=workerData,s=createReviewedBrokerStore({...opts,payloadKey:Buffer.from(opts.payloadKey),observationKey:Buffer.from(opts.observationKey)}),b=new Int32Array(barrier);
parentPort.postMessage('ready');Atomics.wait(b,0,0,2000);try{s.prepare('PORT',input,Date.now()+10000);parentPort.postMessage('accepted')}catch{parentPort.postMessage('denied')}finally{s.clear()}
