/* Test synchronization for a single explicit read-only receipt request. */
const assert=require('node:assert/strict');
const {expect}=require('@playwright/test');
async function submitReceiptLookup(page,panel,order,requestCount,{forceSameWorkspaceHydration=false}={}){
  // The fixture panel is mounted by experience.js, which already imports app.js.
  // Wait for that document before inspecting its existing cached promise.
  // waitForFunction re-runs only this bounded, read-only readiness check if
  // navigation replaces the execution context. No receipt action is retried.
  await expect(panel).toBeVisible();
  await page.waitForFunction(async()=>{
    const module=await import(new URL('app.js',location.href).href);
    if(!await module.catalogueReady)throw Error('catalogue unavailable');
    return true;
  },undefined,{timeout:20000});
  const field=panel.getByLabel('परीक्षण ऑर्डर कोड');
  await expect(field).toBeVisible();
  await field.fill(order);
  await expect(field).toHaveValue(order);
  if(forceSameWorkspaceHydration){
    await field.focus();
    await expect(field).toBeFocused();
    const previousHost=await page.locator('#gs-workspace-experience').elementHandle();
    assert(previousHost,'fixture workspace host exists');
    try{
      await page.evaluate(async()=>{
        const mod=await import(new URL('app.js',location.href).href);
        const catalogue=await mod.catalogueReady;
        if(!catalogue)throw Error('catalogue unavailable');
        document.dispatchEvent(new CustomEvent('gramsetu:catalogue-ready',{detail:{catalogue}}));
      });
      await page.waitForFunction(old=>document.getElementById('gs-workspace-experience')!==old,previousHost,{timeout:10000});
      await expect(field).toHaveValue(order);
      await expect(field).toBeFocused({timeout:1000});
    }finally{await previousHost.dispose();}
  }
  const before=requestCount();
  const endpoint=value=>value.url().endsWith('/read_gaon_saathi_sandbox_lifecycle');
  const [request,response]=await Promise.all([
    page.waitForRequest(endpoint,{timeout:10000}),
    page.waitForResponse(endpoint,{timeout:20000}),
    forceSameWorkspaceHydration?page.keyboard.press('Enter'):field.press('Enter')
  ]).catch(error=>{
    throw Error('Receipt lookup failed after one explicit submit; observed lifecycle requests: '+(requestCount()-before),{cause:error});
  });
  assert.equal(request.postDataJSON().p_order_id,order);
  assert.equal(request.postDataJSON().p_workspace_role,'buyer');
  assert.equal(response.status(),200);
  assert.equal(requestCount(),before+1,'exactly one receipt lookup per explicit submission');
  return response;
}
module.exports={submitReceiptLookup};
