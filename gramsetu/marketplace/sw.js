const CACHE="gramsetu-ui-v6-catalogue-images-compact";
const CORE=["./","./index.html","./styles.css","./experience.css","./app.js","./experience.js","./registrations.js","./registration-payload.schema.json","./catalogue-v0.5.json","./mp-administrative-master-v1.json","./image-review-manifest.json","./legacy-hosted-image-manifest.json","./catalogue-image-index-v1.json","./manifest.webmanifest","./icon.svg"];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
 if(event.request.method!=="GET")return;
 const url=new URL(event.request.url);
 if(url.origin!==location.origin)return;
 if(url.pathname.endsWith("catalogue-v0.5.json")){
  event.respondWith(fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(c=>c.put(event.request,copy));}return response;}).catch(()=>caches.match(event.request)));
  return;
 }
 event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request).then(response=>{
  if(response.ok&&(url.pathname.includes("/marketplace/")||/\\.(?:webp|svg|png|jpe?g)$/i.test(url.pathname))){const copy=response.clone();caches.open(CACHE).then(c=>c.put(event.request,copy));}
  return response;
 })));
});