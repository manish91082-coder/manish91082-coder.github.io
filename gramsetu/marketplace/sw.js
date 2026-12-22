const CACHE="gramsetu-ui-v22-stable-pickup-and-catalogue-forms-1";
const CORE=["./","./index.html","./styles.css","./experience.css","./app.js","./local-hindi-speech.js","./experience.js","./backend.js","./assisted-request.js","./assisted-intake-fixture.js","./repair-quote-fixture.js","./rental-fixture.js","./assisted-checkout-fixture.js","./assisted-sandbox-order-fixture.js","./gaon-lifecycle-fixture.js","./gaon-supplies-transport.js","./gaon-collective-quotes.js","./gaon-pickup-waitlist.js","./gaon-walkin-fixture.js","./franchise-pickup-fixture.js","./franchise-orders-fixture.js","./p0-test-documents.js","./p0-city-catalogue.js","./p0-pickup-transport.js","./p0-split-pickup.js","./p0-offer-preview.js","./p0-offer-funding.js","./p0-campaign-calendar.js","./p0-offer-hub.js","./p0-box-suggestions.js","./p0-role-intake.js","./p0-intake-queue.js","./pickup-window-review.js","./franchise-return-work-fixture.js","./pickup-finance-fixture.js","./cod-shift-fixture.js","./pickup-operations-fixture.js","./fixture-api.js","./demand-signals-fixture.js","./workspace-suggestions-fixture.js","./pilot-pickup-fixture.js", "./city-stock-interest-fixture.js","./pickup-pincode.js","./customer-data-request-fixture.js","./pickup-notice-fixture.js","./pickup-ratings-fixture.js","./local-discovery-fixture.js","./support-triage-fixture.js","./return-custody-fixture.js","./transfer-reconciliation-fixture.js","./listing-queue-fixture.js","./wholesale-rfq-fixture.js","./registrations.js","./registration-payload.schema.json","./catalogue-v0.5.json","./mp-administrative-master-v1.json","./image-review-manifest.json","./legacy-hosted-image-manifest.json","./catalogue-image-index-v1.json","./v26-image-candidates.json","./product-media-manifest-v1.json","./product-image-manifest-v2.json","./manifest.webmanifest","./icon.svg"];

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
  const productManifestResponse=await cache.match("./product-image-manifest-v2.json");
  const productManifest=productManifestResponse&&productManifestResponse.ok
    ? await productManifestResponse.json() : null;
  const mirroredOrigins=new Set();
  for(const record of productManifest?.records||[]){
    const image=record?.image;
    if(!image?.repository_path||!image.source_url||!image.url)continue;
    try{
      if(new URL(image.url,self.location.href).origin===self.location.origin)mirroredOrigins.add(image.source_url);
    }catch(error){}
  }
  const mediaResponse=await cache.match("./product-media-manifest-v1.json");
  if(mediaResponse&&mediaResponse.ok){
    const media=await mediaResponse.json();
    (media.records||[]).forEach(record=>{
      if(!record?.image?.url||mirroredOrigins.has(record.image.url))return;
      try{
        const url=new URL(record.image.url,self.location.href);
        // Same-origin images are safe to cache on HTTPS Pages and the local HTTP test mirror.
        // External Neon media remains HTTPS-only.
        if(url.origin===self.location.origin||(url.protocol==="https:"&&url.hostname==="br-dry-firefly-bipkh5qy.storage.c-5.ap-southeast-1.aws.neon.tech"))imageUrls.add(url.href);
      }catch(error){}
    });
  }
  if(productManifest){
    (productManifest.records||[]).forEach(record=>{
      if(!record||!record.image||!record.image.url)return;
      try{
        const url=new URL(record.image.url,self.location.href);
        // Same-origin images are safe to cache on HTTPS Pages and the local HTTP test mirror.
        // External Neon media remains HTTPS-only.
        if(url.origin===self.location.origin||(url.protocol==="https:"&&url.hostname==="br-dry-firefly-bipkh5qy.storage.c-5.ap-southeast-1.aws.neon.tech"))imageUrls.add(url.href);
      }catch(error){}
    });
  }
  const results=await Promise.all(Array.from(imageUrls).map(async href=>{
    try{
      const target=new URL(href);
      const request=new Request(href,{method:"GET",credentials:target.origin===self.location.origin?"same-origin":"omit",mode:target.origin===self.location.origin?"same-origin":"no-cors"});
      if(await cache.match(request))return true;
      const response=await fetch(request);
      // Cross-origin no-cors image requests resolve as opaque responses. They are
      // intentionally cacheable for <img> rendering even though response.ok is false.
      if(!response.ok&&response.type!=="opaque")return false;
      await cache.put(request,response.clone());
      return true;
    }catch(error){return false;}
  }));
  return {total:imageUrls.size,cached:results.filter(Boolean).length};
}

self.addEventListener("install",event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // A rolled-back build can have older HTTP timestamps than cached assets.
  // Install the shell from the active origin instead of reusing HTTP cache entries.
  await cache.addAll(CORE.map(path=>new Request(new URL(path,self.location.href),{cache:"reload"})));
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
  if(url.hostname==="br-dry-firefly-bipkh5qy.storage.c-5.ap-southeast-1.aws.neon.tech"){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      const cached=await cache.match(event.request);
      if(cached)return cached;
      try{
        const response=await fetch(event.request);
        if(response.ok||response.type==="opaque")await cache.put(event.request,response.clone());
        return response;
      }catch(error){
        const fallback=await cache.match(event.request);
        if(fallback)return fallback;
        throw error;
      }
    })());
    return;
  }
  if(url.origin!==self.location.origin)return;

  // Mutable same-origin marketplace JSON must revalidate on every request.
  // A data-only manifest publish should be visible without a JS/service-worker release.
  // Keep the last successful response as the offline fallback.
  if(/\.json$/i.test(url.pathname)&&url.pathname.includes("/marketplace/")){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      try{
        const networkRequest=new Request(event.request,{cache:"no-cache"});
        const response=await fetch(networkRequest);
        if(response.ok){
          await cache.put(event.request,response.clone());
          return response;
        }
        const cached=await cache.match(event.request);
        return cached||response;
      }catch(error){
        const cached=await cache.match(event.request);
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
