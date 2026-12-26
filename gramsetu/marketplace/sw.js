const CACHE="gramsetu-ui-v22-exact-catalogue-media-1";
const CORE=["./","./index.html","./styles.css","./experience.css","./app.js","./local-hindi-speech.js","./rich-home-concepts.mjs","./experience.js","./backend.js","./assisted-request.js","./assisted-intake-fixture.js","./repair-quote-fixture.js","./rental-fixture.js","./assisted-checkout-fixture.js","./assisted-sandbox-order-fixture.js","./gaon-lifecycle-fixture.js","./gaon-supplies-transport.js","./gaon-collective-quotes.js","./gaon-pickup-waitlist.js","./gaon-walkin-fixture.js","./franchise-pickup-fixture.js","./franchise-orders-fixture.js","./p0-test-documents.js","./p0-city-catalogue.js","./p0-pickup-transport.js","./p0-split-pickup.js","./p0-offer-preview.js","./p0-offer-funding.js","./p0-campaign-calendar.js","./p0-offer-hub.js","./p0-box-suggestions.js","./p0-role-intake.js","./p0-intake-queue.js","./pickup-window-review.js","./franchise-return-work-fixture.js","./pickup-finance-fixture.js","./cod-shift-fixture.js","./pickup-operations-fixture.js","./fixture-api.js","./demand-signals-fixture.js","./workspace-suggestions-fixture.js","./pilot-pickup-fixture.js", "./city-stock-interest-fixture.js","./pickup-pincode.js","./customer-data-request-fixture.js","./pickup-notice-fixture.js","./pickup-ratings-fixture.js","./local-discovery-fixture.js","./support-triage-fixture.js","./return-custody-fixture.js","./transfer-reconciliation-fixture.js","./listing-queue-fixture.js","./wholesale-rfq-fixture.js","./registrations.js","./registration-payload.schema.json","./catalogue-v0.5.json","./mp-administrative-master-v1.json","./image-review-manifest.json","./legacy-hosted-image-manifest.json","./catalogue-image-index-v1.json","./v26-image-candidates.json","./product-media-manifest-v1.json","./product-image-manifest-v2.json","./manifest.webmanifest","./icon.svg"];

async function cacheCatalogueImages(cache){
  const imageUrls=new Set();
  const productManifestResponse=await cache.match("./product-image-manifest-v2.json");
  const productManifest=productManifestResponse&&productManifestResponse.ok
    ? await productManifestResponse.json() : null;
  for(const record of productManifest?.records||[]){
    const image=record?.image;
    if(!image?.url||image.source_product_id!==record.product_id||image.visible_text_or_brand!==false||
      !["EXACT_SKU_PHOTO_PREVIEW","AI_CONCEPT"].includes(record.image_kind))continue;
    try{
      const url=new URL(image.url,self.location.href);
      const productMediaPath=new URL("./product-images/",self.location.href).pathname;
      if(url.origin===self.location.origin&&url.pathname.startsWith(productMediaPath)&&/\.webp$/i.test(url.pathname))imageUrls.add(url.href);
    }catch(error){}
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
