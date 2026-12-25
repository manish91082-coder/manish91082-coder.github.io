/* Test synchronization for a single explicit read-only receipt request. */
const assert=require('node:assert/strict');
const {expect}=require('@playwright/test');
async function submitReceiptLookup(page,panel,order,requestCount){
  // Use the existing cached module's promise; never fetch the catalogue again.
  await page.evaluate(async()=>{
    const module=await import(new URL('app.js',location.href).href);
    if(!await module.catalogueReady)throw Error('catalogue unavailable');
  });
  const field=panel.getByLabel('परीक्षण ऑर्डर कोड');
  await expect(field).toBeVisible();
  await field.fill(order);
  await expect(field).toHaveValue(order);
  const before=requestCount();
  const endpoint=value=>value.url().endsWith('/read_gaon_saathi_sandbox_lifecycle');
  const [request,response]=await Promise.all([
    page.waitForRequest(endpoint,{timeout:10000}),
    page.waitForResponse(endpoint,{timeout:20000}),
    field.press('Enter')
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
