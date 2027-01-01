const assert = require('node:assert/strict');
const {chromium} = require('playwright');

(async () => {
  const {render} = await import('./render.mjs');
  const {fixtures} = await import('./fixtures.mjs');
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({viewport:{width,height:900}});
      const requests = [];
      await page.route('**/*', route => { requests.push(true); return route.abort(); });
      await page.setContent(render(fixtures));
      const cards = page.getByRole('article');
      assert.equal(await cards.count(),2);
      for (const card of await cards.all()) {
        assert.equal(await card.isVisible(),true);
        assert.match(await card.innerText(),/INACTIVE · NOT_ORDERABLE/);
        const badge = card.locator('.badge');
        assert.equal(await badge.isVisible(),true);
        assert.match(await badge.innerText(),/निष्क्रिय · ऑर्डर नहीं लिया जाता/);
      }
      assert.equal(await page.locator('button,a,form,input,script').count(),0);
      const boxes = await Promise.all((await cards.all()).map(card=>card.boundingBox()));
      assert.equal(boxes[0].y===boxes[1].y,width===1440);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.deepEqual(requests,[]);
      console.log(width,'PASS two visible inactive cards, layout and zero requests');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
