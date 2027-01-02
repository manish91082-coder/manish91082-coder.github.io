  // Exclusive local synthetic mixed-bag review/action. These modules never
  // provide a native endpoint or authority. Other optional capabilities cannot
  // coexist with one of these independently signed test bindings.
  const mixedOptions=[
   ['RICH_CITY_MIXED_BAG_REVIEW_TEST_UI_BUILD','https://gs-mixed-bag-review.invalid',['/workspace/customer/cart'],mountSignedMixedBagReview],
   ['RICH_CITY_MIXED_ATOMIC_TEST_UI_BUILD','https://gs-mixed-atomic.invalid',['/workspace/customer/cart','/workspace/customer/orders'],mountMixedAtomicTest],
   ['RICH_CITY_MIXED_PAYABLE_TEST_UI_BUILD','https://gs-mixed-payable.invalid',['/workspace/customer/orders'],mountMixedPayableTest]
  ],mixedSelected=mixedOptions.filter(([name])=>localBuild[name]!=null);
  if(mixedSelected.length&&['/workspace/customer/cart','/workspace/customer/orders'].includes(p)){
   const optionalActive=Object.entries(localBuild).filter(([name,value])=>name.startsWith('RICH_CITY_')&&name!=='RICH_CITY_BUILD'&&value!=null);
   if(mixedSelected.length!==1||optionalActive.length!==1||!active())return;
   const [name,origin,paths,open]=mixedSelected[0],b=RICH_CITY_BUILD;
   if(!paths.includes(p)||!b||b.enabled!==true||b.mode!=='test'||b.rpcMode!=='same_origin_village_city_v8'||b.origin!==origin||location.origin!==origin)return;
   let manifest;try{manifest=JSON.parse(b.routeManifestJson);}catch{return;}
   const routeKeys=['guest','private','operations','auth','payment','packet','aftercare','refundStatus'];
   if(manifest?.version!=='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'||manifest.mode!=='test'||manifest.audience!=='full_synthetic'||manifest.sourceSha!==b.sourceSha||manifest.origin!==origin||!manifest.routes||Object.keys(manifest.routes).length!==routeKeys.length||!routeKeys.every(k=>Array.isArray(manifest.routes[k]))||manifest.routes.auth.join(',')!=='session,signin,logout'||routeKeys.filter(k=>k!=='auth').some(k=>manifest.routes[k].length!==0)||!manifest.offerArtifacts||Object.getPrototypeOf(manifest.offerArtifacts)!==Object.prototype||Object.keys(manifest.offerArtifacts).length!==0)return;
   const section=document.createElement('section');section.setAttribute('data-rich-mixed-dormant','true');section.setAttribute('aria-label','अलग स्थानीय मिश्रित थैला टेस्ट');host.append(section);
   try{
    const m=await open({panel:section,route:p,actor:view.actor,build:b,approval:localBuild[name],getSession:view.config.getSession,isCurrent:active});
    if(m&&active())homeMounts.push({dispose(){m.dispose();section.remove();}});else{m?.dispose();section.remove();}
   }catch{section.remove();}
   return;
  }
