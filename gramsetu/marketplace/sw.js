const CACHE="gramsetu-ui-v9-compact-marketplace-decode-clean";
const CORE=["./","./index.html","./styles.css","./experience.css","./app.js","./experience.js","./registrations.js","./registration-payload.schema.json","./catalogue-v0.5.json","./mp-administrative-master-v1.json","./image-review-manifest.json","./legacy-hosted-image-manifest.json","./catalogue-image-index-v1.json","./v26-image-candidates.json","./manifest.webmanifest","./icon.svg"];

async function cacheCatalogueImages(cache){
  const indexResponse=await cache.match("./catalogue-image-index-v1.json");
  if(!indexResponse||!indexResponse.ok)return {total:0,cached:0};
  const index=await indexResponse.json();
  const imageUrls=new Set();
  (index.records||[]).forEach(record=>{
    (Array.isArray(record.sources)?record.sources:[]).forEach(source=>{
      if(!source||!source.src)return;
      try{
        const url=new URL(source.src,self.location.href);
        if(url.origin===self.location.origin&&/\.(?:webp|svg|png|jpe?g)$/i.test(url.pathname))imageUrls.add(url.href);
      }catch(error){}
    });
  });
  const reviewResponse=await cache.match("./v26-image-candidates.json");
  if(reviewResponse&&reviewResponse.ok){
    const review=await reviewResponse.json();
    (review.assets||[]).forEach(asset=>{
      if(!asset||!asset.file)return;
      try{
        const url=new URL(asset.file,self.location.href);
        if(url.origin===self.location.origin&&/\.(?:webp|svg|png|jpe?g)$/i.test(url.pathname))imageUrls.add(url.href);
      }catch(error){}
    });
  }
  const results=await Promise.all(Array.from(imageUrls).map(async href=>{
    try{
      const request=new Request(href,{method:"GET",credentials:"same-origin"});
      if(await cache.match(request))return true;
      const response=await fetch(request);
      if(!response.ok)return false;
      await cache.put(request,response.clone());
      return true;
    }catch(error){return false;}
  }));
  return {total:imageUrls.size,cached:results.filter(Boolean).length};
}

self.addEventListener("install",event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(CORE);
  await cacheCatalogueImages(cache);
  await self.skipWaiting();
})()));

self.addEventListener("activate",event=>event.waitUntil(
  caches.keys()
    .then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key))))
    .then(()=>self.clients.claim())
));

self.addEventListener("fetch",event=>{
  if(event.request.method!=="GET")return;
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin)return;

  // Catalogue data must stay network-first so a data-only publish is visible
  // without waiting for a service-worker code/version change.
  if(url.pathname.endsWith("/catalogue-v0.5.json")){
    event.respondWith((async()=>{
      try{
        const response=await fetch(event.request);
        if(response.ok){
          const cache=await caches.open(CACHE);
          await cache.put(event.request,response.clone());
        }
        return response;
      }catch(error){
        const cached=await caches.match(event.request);
        if(cached)return cached;
        throw error;
      }
    })());
    return;
  }

  // Static shell and reviewed catalogue images are cache-first after install.
  event.respondWith((async()=>{
    const cached=await caches.match(event.request);
    if(cached)return cached;
    const response=await fetch(event.request);
    if(response.ok&&(/\.(?:webp|svg|png|jpe?g)$/i.test(url.pathname)||url.pathname.includes("/marketplace/"))){
      const cache=await caches.open(CACHE);
      await cache.put(event.request,response.clone());
    }
    return response;
  })());
});
