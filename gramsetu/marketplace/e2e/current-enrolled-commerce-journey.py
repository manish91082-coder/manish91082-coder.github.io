"""Run the reviewed six-enrolment → one SKU → native pickup and support fixture.
Browser enrolment and catalogue, then signed native calls, no guest bag or returns.
Uses the same closed build and dependency checks as the separate batch test.
"""
import hashlib
import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile

shared = runpy.run_path(str(Path(__file__).with_name("current-signed-batch-journey.py")))
digest, require = shared["digest"], shared["require"]
ROOT = shared["ROOT"]


SUPPORT = """
    # Use the existing signed buyer, support and operations lanes.
    admin()
    db.execute("INSERT INTO marketplace.city_commercial_support_policies(mode,enabled,approval_sha256,effective_at) VALUES('test',true,%s,clock_timestamp())",(digest('synthetic enrolled support'),))
    intake = 'open_my_city_commercial_support'
    read = 'read_my_city_commercial_support_case'
    complaint = dict(p_request_id=uuid4(), p_order_id=order, p_category='PRODUCT',
                     p_message='QA wrong item', p_confirmed=True)
    care(foreign, AB, intake, complaint, denied=True)
    ticket = care(buyer, AB, intake, complaint)
    assert UUID(str(ticket)) and care(buyer, AB, intake, complaint) == ticket
    def reject(route, args, code):
        gid = grant(buyer, AB, route, args, policy=scope)
        rpc(buyer, AB, route, args, gid=gid, error=(code,))
    reject(intake, dict(complaint, p_message='QA changed item'), '22023')
    key = dict(p_ticket_id=ticket)
    assert care(foreign, AB, read, key) is None
    assert care(buyer, AB, read, key)['ticket_status'] == 'OPEN'
    reply = dict(key, p_request_id=uuid4(), p_expected_revision=0, p_action='CUSTOMER_REPLY',
                 p_message='QA packaging detail', p_assignee_id=None, p_confirmed=True)
    action = 'act_my_city_commercial_support'
    care(buyer, AB, action, reply)
    care(buyer, AB, action, reply)
    reject(action, dict(reply, p_request_id=uuid4()), '55000')
    assert care(buyer, AB, read, key)['ticket_status'] == 'OPEN'
    support_lane = 'gs_ops_aftercare_support_rpc'
    operations_lane = 'gs_ops_aftercare_assign_rpc'
    staff, unassigned = n['support_staff']
    roster = care(ops, operations_lane, 'list_city_commercial_support_assignees', key)
    assert any(row['assignee_id'] == str(staff) for row in roster)
    assert care(unassigned, support_lane, read, key) is None

    def transition(revision, operation, message=None, assignee=None):
        return dict(key, p_request_id=uuid4(), p_expected_revision=revision,
                    p_action=operation, p_message=message, p_assignee_id=assignee,
                    p_confirmed=True)

    assignment = transition(1, 'ASSIGN', assignee=staff)
    care(ops, operations_lane, action, assignment)
    assert care(staff, support_lane, read, key)['ticket_status'] == 'ASSIGNED'
    start = transition(2, 'START')
    care(unassigned, support_lane, action, start, denied=True)
    care(staff, support_lane, action, start)
    resolve = transition(3, 'RESOLVE', 'QA reviewed the order')
    care(staff, support_lane, action, resolve)
    care(staff, support_lane, action, resolve)
    assert care(buyer, AB, read, key)['ticket_status'] == 'RESOLVED'
    close = transition(4, 'CLOSE')
    care(foreign, AB, action, close, denied=True)
    reject(action, dict(close, p_confirmed=False), '22023')
    care(buyer, AB, action, close)
    assert care(buyer, AB, read, key)['ticket_status'] == 'CLOSED'
    assert care(unassigned, support_lane, read, key) is None
    assert care(foreign, AB, read, key) is None
    assert care(buyer, AB, 'read_my_city_commercial_customer_receipt', {'p_order':order}) == receipt
    admin()
    assert v("SELECT count(*) FROM marketplace.city_commercial_support_cases") == 1
    assert v("SELECT count(*) FROM marketplace.city_commercial_support_cases WHERE order_id=%s AND owner_user_id=%s AND ticket_id=%s AND mode='test'",order,buyer,ticket) == 1
    assert v("SELECT array_agg(action ORDER BY revision) FROM marketplace.city_commercial_support_events WHERE ticket_id=%s",ticket) == ['OPEN','CUSTOMER_REPLY','ASSIGN','START','RESOLVE','CLOSE']
    assert v('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',order) == 1
    assert v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',dest) == 0
    print('PASS enrolled same order support intake, assignment, resolution, buyer closure and unchanged receipt', flush=True)
"""


def producer_orders_review(browser):
    """Only a disposable, enrolled producer synthetic read-only phase."""
    def replace(old, new):
        nonlocal browser
        require(browser.count(old) == 1, "producer orders fixture anchor changed")
        browser = browser.replace(old, new)
    replace(
        " let verified=true,admission=true,admitted=false,controlled=false,errs=[],nativeCount=0,cat=null,actionRole=null;",
        """ let verified=true,admission=true,admitted=false,controlled=false,errs=[],nativeCount=0,cat=null,actionRole=null;
 const producerOrdersReads=Object.freeze(['read_my_city_commercial_actor_activations','read_my_city_commercial_enrollments','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions']);
 let producerOrdersPhase=false;
""")
    replace(
        "const actor={actor:m.actor,session:m.session,generation:m.generation};",
        "const actor={actor:m.actor,session:m.session,generation:m.generation};if(producerOrdersPhase&&(m.actor!==f.actors.PRODUCER||!u.pathname.startsWith('/api/gramsetu/ops/private/')))return json({error:'CLOSED'},403);")
    replace(
        "const method=u.pathname.split('/').at(-1),payload=JSON.parse(body);if(!methods.includes(method)",
        "const method=u.pathname.split('/').at(-1),payload=JSON.parse(body);if(producerOrdersPhase&&(m.actor!==f.actors.PRODUCER||!producerOrdersReads.includes(method)))return json({error:'CLOSED'},403);if(!methods.includes(method)")
    replace(
        "operations:controlled?[]:(cat?methods:enrollmentMethods)",
        "operations:controlled?[]:(producerOrdersPhase?producerOrdersReads:(cat?methods:enrollmentMethods))")
    replace(
        "groups:['applicant','staffReview','membership','deliveryRead','deliveryEnrollment','deliveryDocuments','deliveryReview','deliveryApprove']",
        "groups:producerOrdersPhase?['dashboardRead']:['applicant','staffReview','membership','deliveryRead','deliveryEnrollment','deliveryDocuments','deliveryReview','deliveryApprove']")
    replace(
        "RICH_CITY_CATALOGUE_STOCK_BUILD:cat&&admitted&&!controlled?catalogue:null",
        "RICH_CITY_CATALOGUE_STOCK_BUILD:cat&&admitted&&!controlled&&!producerOrdersPhase?catalogue:null")
    marker="console.error('PASS joined same enrolled producer consent browser');actionRole=null;"
    addition="""
  // Synthetic TEST-only observation after the already reviewed consent write.
  // No approval or catalogue action is added to the native contract.
  {
    assert.equal(actionRole,null);
    assert.equal(admitted,true);
    assert.equal(controlled,false);
    assert.ok(cat?.draft);
    assert.equal((await raw('/api/gramsetu/auth/session')).value.userId,f.actors.PRODUCER);
    const route='/workspace/producer/orders',originalViewport=page.viewportSize();
    const requests=[];
    const watch=req=>{const p=new URL(req.url()).pathname;if(p.startsWith('/api/gramsetu/ops/private/'))requests.push(p.split('/').at(-1));};
    const permissionRead=()=>page.waitForResponse(res=>{
      const req=res.request();
      return res.ok()&&req.method()==='POST'&&new URL(res.url()).pathname==='/api/gramsetu/ops/private/read_my_city_commercial_catalogue_permissions'&&req.postDataJSON()?.p_draft===cat.draft;
    });
    const catalogueRead=()=>page.waitForResponse(res=>{
      const req=res.request();
      return res.ok()&&req.method()==='POST'&&new URL(res.url()).pathname==='/api/gramsetu/ops/private/list_my_city_commercial_catalogue_work'&&req.postDataJSON()?.p_limit===30;
    });
    const verify=async trigger=>{
      const [permission,listing]=await Promise.all([permissionRead(),catalogueRead(),trigger()]);
      const p=(await permission.json()).value,rows=(await listing.json()).value;
      assert.equal(p.draft_id,cat.draft);
      assert.equal(p.can_producer_confirm,true);
      const own=rows.filter(x=>x.draft_id===cat.draft);
      assert.equal(rows.length,1);
      assert.equal(own.length,1);
      assert.equal(own[0].producer_confirmed,true);
      {
        await panel.getByRole('heading',{name:'उत्पादक ऑर्डर · आपूर्ति सहमति',exact:true}).waitFor();
        await panel.getByText('इस खाते की उत्पादक भूमिका के नियंत्रित रीड-ओनली रिकॉर्ड।',{exact:true}).waitFor();
        const supply=panel.locator('section.gs-card').filter({has:page.getByRole('heading',{name:'आज का आपूर्ति / उत्पाद सहमति कार्य',exact:true})});
        const row=supply.getByRole('row').filter({has:page.getByText('QA woven item',{exact:true})});
        await row.waitFor();
        assert.equal(await row.count(),1);
        assert.deepEqual(await row.getByRole('cell').allTextContents(),['QA woven item','blue','दर्ज','अभी पुष्टि नहीं']);
        await supply.getByText('इस सूची में कोई सहमति बाकी नहीं है।',{exact:true}).waitFor();
        await panel.getByText('अपने उत्पादों की आपूर्ति सहमति और कैटलॉग की स्थिति देखें। खरीदार ऑर्डर की सूची अभी उपलब्ध नहीं है।',{exact:true}).waitFor();
        assert.equal(await panel.locator('form').count(),0);
      }
    };
    producerOrdersPhase=true;
    page.on('request',watch);
    try {
      for(const width of [390,1440]){
        await page.setViewportSize({width,height:900});
        await go('/workspaces');
        const link=panel.locator('a[href="#'+route+'"]');
        await link.waitFor({state:'visible'});
        assert.equal(await link.count(),1);
        await verify(()=>link.click());
        assert.equal(new URL(page.url()).hash,'#'+route);
        await verify(()=>page.reload());
        assert.equal(await page.evaluate(()=>innerWidth),width);
        assert.equal(new URL(page.url()).hash,'#'+route);
        assert.ok(requests.every(name=>producerOrdersReads.includes(name)));
        console.error('PASS original producer supply consent readback '+width);
      }
      // Exercise an actual independent synthetic OUTSIDER session, not just a mismatched header.
      await login('OUTSIDER');
      assert.equal((await raw('/api/gramsetu/auth/session')).value.userId,f.actors.OUTSIDER);
      await go(route);
      const closed=panel.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है',exact:true});
      const notAdmitted=panel.getByText('अधिकृत रिकॉर्ड की वर्तमान जाँच बाकी है।',{exact:true});
      await closed.or(notAdmitted).first().waitFor({state:'visible'});
      assert.equal(await panel.getByText('QA woven item',{exact:true}).count(),0);
      const beforeForeign=nativeCount;
      assert.equal((await raw('/api/gramsetu/ops/private/read_my_city_commercial_catalogue_permissions',{p_draft:cat.draft},f.actors.OUTSIDER)).status,403);
      assert.equal(nativeCount,beforeForeign);
      await raw('/api/gramsetu/auth/logout');
      assert.equal((await raw('/api/gramsetu/auth/session')).status,401);
      await go(route);
      await closed.waitFor({state:'visible'});
      assert.equal(await panel.getByText('QA woven item',{exact:true}).count(),0);
      const beforeSignedOut=nativeCount;
      assert.equal((await raw('/api/gramsetu/ops/private/read_my_city_commercial_catalogue_permissions',{p_draft:cat.draft},f.actors.PRODUCER)).status,403);
      assert.equal(nativeCount,beforeSignedOut);
      assert.ok(requests.every(name=>producerOrdersReads.includes(name)));
      console.error('PASS original producer supply consent foreign and signed-out boundary');
    } finally {
      producerOrdersPhase=false;
      page.off('request',watch);
      await page.setViewportSize(originalViewport);
    }
  }
"""
    replace(marker,marker+"\n"+addition)
    return browser


def replay(work, sha):
    shared["prepare"](work, sha)
    source = work / "source"
    market = work / "closed" / shared["MARKET"]
    actor = source / shared["ACTOR"]
    fixture = actor / "review-joined-e02-e09-c13-portable-v2"
    require(digest(fixture / "SOURCE-SHA256SUMS") ==
            "abe9b08b0e8922c226e040ef3d12c13a13c7ec71cbe6eb26ded7071a52706d25",
            "unexpected six-role fixture")
    require(digest(actor / "review-0247/run.mjs") ==
            "e91caff50548c6ae93e56c8263bb5a4d918f4cb4442f9759eaf30d5b49554d22",
            "unexpected native runner")
    subprocess.run(["sha256sum", "--check", "SOURCE-SHA256SUMS"], cwd=fixture, check=True)
    subprocess.run(["patch", "--batch", "--fuzz=0", "-p0"], cwd=actor,
                   input=(fixture / "runner.patch").read_bytes(), check=True)
    target = actor / "review-six-enroll"
    target.mkdir()
    archive = digest(work / "closed.zip")
    manifest = digest(market / "review-manifest.json")
    files = {p.name: p.read_text() for p in [*fixture.glob("*.py"), fixture / "browser.cjs"]}
    # Apply the reviewed franchise assertion to the disposable driver before substituting build pins.
    browser = files["browser.cjs"]
    require(hashlib.sha256(browser.encode()).hexdigest() == "0f188fea7986e9f418c06a4dbd242e532cd57ba4cfebbff3da103076222d941d", "unexpected franchise fixture source")
    marker = '    await go(docpath(role));await ready();assert.equal(await docs.locator'
    require(browser.count(marker) == 1, "franchise fixture anchor changed")
    addition = """    let franchiseReference;
    if (role === 'FRANCHISE') {
      const reference = panel.locator('[data-enrollment-reference]');
      await reference.waitFor({state:'visible'});
      franchiseReference = await reference.innerText();
      assert.match(franchiseReference,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
    }
"""
    browser = browser.replace(marker, addition + marker)
    marker = "    console.error('PASS actual V8 enrollment+documents '+role);"
    require(browser.count(marker) == 1, "franchise fixture anchor changed")
    addition = """    if (role === 'FRANCHISE') {
      let submits = 0;
      const countSubmit = request => {
        if (new URL(request.url()).pathname.endsWith('/submit_city_commercial_enrollment')) submits++;
      };
      page.on('request',countSubmit);
      try {
        for (const width of [390,1440]) {
          await page.setViewportSize({width,height:900});
          await go('/workspaces');
          const link = panel.locator('a[href="#/workspace/franchise/application"]');
          await link.waitFor({state:'visible'});
          assert.equal(await link.count(),1);
          await link.click();
          assert.equal(new URL(page.url()).hash,'#/workspace/franchise/application');
          for (const reload of [false,true]) {
            if (reload) await page.reload();
            const reference = panel.locator('[data-enrollment-reference]');
            await reference.waitFor({state:'visible'});
            assert.equal(await reference.count(),1);
            assert.equal(await reference.innerText(),franchiseReference);
            assert.match(await reference.locator('..').innerText(),/आवेदन संदर्भ/);
          }
          assert.equal(submits,0);
          console.error('PASS original franchise application readback '+width);
        }
      } finally { page.off('request',countSubmit); }
    }
"""
    browser = browser.replace(marker, addition + marker)
    require(hashlib.sha256(browser.encode()).hexdigest() == "05395460dfd567eb472adb5ebf99ef601e352f6bd2da08e6f40a343a481bc16b", "unexpected composed franchise driver")
    marker = '    await go(docpath(role));await ready();assert.equal(await docs.locator'
    require(browser.count(marker) == 1, "catalogue application anchor changed")
    addition = """    const catalogueApplicant = {
      PRODUCER: {path:'/workspace/producer/application', title:'उत्पादक'},
      SELLER: {path:'/workspace/seller/application', title:'विक्रेता'}
    }[role];
    let catalogueApplicationReference;
    if (catalogueApplicant) {
      const original = panel.locator('[data-city-commercial-enrollment] [data-enrollment-reference]');
      await original.waitFor({state:'visible'});
      assert.equal(await original.count(),1);
      catalogueApplicationReference = await original.innerText();
      assert.match(catalogueApplicationReference,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
    }
"""
    browser = browser.replace(marker, addition + marker)
    marker = "    console.error('PASS actual V8 enrollment+documents '+role);"
    require(browser.count(marker) == 1, "catalogue application anchor changed")
    addition = """    if (catalogueApplicant) {
      let additionalSubmits = 0;
      const observe = request => {
        if (new URL(request.url()).pathname.endsWith('/submit_city_commercial_enrollment')) additionalSubmits++;
      };
      page.on('request',observe);
      try {
        for (const width of [390,1440]) {
          await page.setViewportSize({width,height:900});
          await go('/workspaces');
          const route = catalogueApplicant.path;
          const entry = panel.locator('a[href="#'+route+'"]');
          await entry.waitFor({state:'visible'});
          assert.equal(await entry.count(),1);
          await entry.click();
          assert.equal(new URL(page.url()).hash,'#'+route);
          for (const reload of [false,true]) {
            if (reload) await page.reload();
            const formView = panel.locator('[data-city-commercial-enrollment]');
            const ownReference = formView.locator('[data-enrollment-reference]');
            await ownReference.waitFor({state:'visible'});
            assert.equal(await ownReference.count(),1);
            assert.equal(await ownReference.innerText(),catalogueApplicationReference);
            assert.match(await ownReference.locator('..').innerText(),/आवेदन संदर्भ/);
            await formView.getByText('इस खाते की '+catalogueApplicant.title+' क्षमता की वर्तमान जाँच पास।',{exact:false}).waitFor();
          }
          assert.equal(additionalSubmits,0);
          console.error('PASS catalogue actor application readback '+route+' '+width);
        }
      } finally { page.off('request',observe); }
    }
"""
    browser = browser.replace(marker, addition + marker)
    require(hashlib.sha256(browser.encode()).hexdigest() == "b636a3179804c677791d9804fb23faa35760ae7e63008b97d316bb5023e7bdc8", "unexpected catalogue application driver")
    ops_context = "       const assignment=stage.value;\n       await login('VERIFIER');const ar={p_assignment:assignment,p_request_id:await uuid(),p_action:'ATTEST',p_confirmed:true};assert.equal((await rpc('VERIFIER','act_my_city_commercial_enrollment_review',ar)).status,'ATTESTED');\n       await login('OPS');assert.equal((await rpc('OPS','act_my_city_commercial_enrollment_review',{...ar,p_request_id:await uuid(),p_action:'BIND_PENDING'})).status,'PENDING_ROLE');\n       assert.equal((await cb('fixture',{role,stage:'SITE'})).status,200);\n       if(role==='DELIVERY')assert.equal((await rpc('OPS','approve_my_city_commercial_delivery_assignment',{p_assignment:assignment,p_request_id:await uuid(),p_confirmed:true})).home_delivery_active,false);\n       else assert.equal((await rpc('OPS','act_my_city_commercial_enrollment_review',{...ar,p_request_id:await uuid(),p_action:'ACTIVATE'})).status,'VERIFIED_CAPABILITY');\n"
    require(browser.count(ops_context) == 1, 'operations readback anchor changed')
    browser = browser.replace(ops_context, '       const assignment=stage.value;\n       await login(\'VERIFIER\');const ar={p_assignment:assignment,p_request_id:await uuid(),p_action:\'ATTEST\',p_confirmed:true};assert.equal((await rpc(\'VERIFIER\',\'act_my_city_commercial_enrollment_review\',ar)).status,\'ATTESTED\');\n       await login(\'OPS\');assert.equal((await rpc(\'OPS\',\'act_my_city_commercial_enrollment_review\',{...ar,p_request_id:await uuid(),p_action:\'BIND_PENDING\'})).status,\'PENDING_ROLE\');\n       if (role === \'FRANCHISE\') {\n         const originalPath = new URL(page.url()).hash.slice(1);\n         const originalViewport = page.viewportSize();\n         let reviewWrites = 0;\n         const observeWrite = request => {\n           if (new URL(request.url()).pathname.endsWith(\'/act_my_city_commercial_enrollment_review\')) reviewWrites++;\n         };\n         page.on(\'request\',observeWrite);\n         try {\n           for (const option of [\'verification\',\'partners\']) {\n             const route = \'/workspace/ops/\'+option;\n             for (const width of [390,1440]) {\n               await page.setViewportSize({width,height:900});\n               await go(\'/workspaces\');\n               const link = panel.locator(\'a[href="#\'+route+\'"]\');\n               await link.waitFor({state:\'visible\'});\n               assert.equal(await link.count(),1);\n               await link.click();\n               assert.equal(new URL(page.url()).hash,\'#\'+route);\n               for (const reload of [false,true]) {\n                 if (reload) await page.reload();\n                 const heading = page.getByRole(\'heading\',{name:\'फ़्रेंचाइज़ · QA synthetic FRANCHISE\',exact:true});\n                 const own = panel.locator(\'article\').filter({has:heading});\n                 await own.waitFor({state:\'visible\'});\n                 assert.equal(await own.count(),1);\n                 await own.getByText(\'Ujjain · 456001\',{exact:true}).waitFor();\n                 if (option === \'partners\') {\n                   await own.getByText(\'स्वतंत्र समीक्षा दर्ज\',{exact:true}).waitFor();\n                   await own.getByText(\'प्रारंभिक संस्था दर्ज\',{exact:true}).waitFor();\n                 } else {\n                   await own.getByText(\'प्रारंभिक संस्था लंबित; स्थल/पहचान की अलग जाँच।\',{exact:true}).waitFor();\n                 }\n               }\n               assert.equal(reviewWrites,0);\n               console.error(\'PASS original operations readback \'+route+\' \'+width);\n             }\n           }\n         } finally { page.off(\'request\',observeWrite); }\n         await page.setViewportSize(originalViewport);\n         await go(originalPath);\n       }\n       assert.equal((await cb(\'fixture\',{role,stage:\'SITE\'})).status,200);\n       if(role===\'DELIVERY\')assert.equal((await rpc(\'OPS\',\'approve_my_city_commercial_delivery_assignment\',{p_assignment:assignment,p_request_id:await uuid(),p_confirmed:true})).home_delivery_active,false);\n       else assert.equal((await rpc(\'OPS\',\'act_my_city_commercial_enrollment_review\',{...ar,p_request_id:await uuid(),p_action:\'ACTIVATE\'})).status,\'VERIFIED_CAPABILITY\');\n')
    require(hashlib.sha256(browser.encode()).hexdigest() == '774d0e99c5bed1863faf3a41cb23662baae49bba616e4fd268abd7c0bade578b', 'unexpected operations driver')
    files["browser.cjs"] = browser
    for old, new, count in [
        ("c13e0adec6e2424a416834f6f28167cd5285134e", sha, 3),
        ("153b927689c407a3fabd667b8652e53d8cdd8e2f1526947d2577b1a27c81934a", archive, 2),
        ("d35f6b486cb67308526496aa7883f709ac8eead2da3d7a320153e97c48967ad4", manifest, 1),
    ]:
        require(sum(s.count(old) for s in files.values()) == count, "unexpected pin count")
        files = {name: s.replace(old, new) for name, s in files.items()}
    # Extend the disposable browser copy after the existing seller stock assertion.
    # The native setup inspected four units and accepted three into this exact lot.
    browser = files["browser.cjs"]
    marker = "  await login('OUTSIDER');await go('/workspace/seller/catalogue');"
    require(browser.count(marker) == 1, "seller inventory fixture changed")
    stock_readback = """
  async function verifyAcceptedSellerLot() {
    assert.equal(new URL(page.url()).hash, '#/workspace/seller/inventory');
    await stock.waitFor();
    assert.equal(await stock.count(), 1);
    for (const [label, value] of [
      ['रिकॉर्ड में शेष (बिक्री का वादा नहीं)', '3'],
      ['जिम्मेदारी', 'अपने मालिकाना रिकॉर्ड'],
      ['बिक्री जाँच', 'बिक्री की पुष्टि बाकी — सिर्फ़ स्टॉक रिकॉर्ड']
    ]) {
      const term = stock.getByText(label, {exact:true});
      assert.equal(await term.count(), 1);
      assert.equal(await term.locator('xpath=following-sibling::*[1][self::dd]').innerText(), value);
    }
  }
  await verifyAcceptedSellerLot();
  await page.reload();
  await verifyAcceptedSellerLot();
"""
    files["browser.cjs"] = browser.replace(marker, stock_readback + marker)
    # Insert read-only reload checks into the disposable copy of the reviewed driver.
    helper = """
  async function checkCatalogueReload(path, state, mutation) {
    const original = page.viewportSize();
    const attempts = [];
    const watch = req => {
      if (new URL(req.url()).pathname.endsWith('/' + mutation)) attempts.push(true);
    };
    page.on('request', watch);
    try {
      if (new URL(page.url()).hash !== '#' + path) {
        await go(path);
        await current();
      }
      for (const width of [390, 1440]) {
        await page.setViewportSize({width, height:900});
        const sameDraftRead = page.waitForResponse(response => {
          const req = response.request();
          return response.ok() && req.method() === 'POST' &&
            new URL(response.url()).pathname === '/api/gramsetu/ops/private/read_my_city_commercial_catalogue_permissions' &&
            req.postDataJSON()?.p_draft === cat.draft;
        });
        await Promise.all([sameDraftRead, page.reload()]);
        await current();
        assert.equal(new URL(page.url()).hash, '#' + path);
        assert.equal(await page.evaluate(() => innerWidth), width);
        const card = panel.locator('article').filter({has:page.getByRole('heading', {name:'QA woven item · blue', exact:true})});
        assert.equal(await card.count(), 1);
        assert.equal(await card.getByText('पैक: 1 piece · ₹25', {exact:true}).count(), 1);
        assert.equal(await card.getByText(state, {exact:true}).count(), 1);
        if (path === '/workspace/producer/products') {
          assert.equal(await card.getByRole('button', {name:'स्वीकृत आपूर्ति शर्तें पढ़ें'}).count(), 0);
        }
        assert.deepEqual(attempts, []);
        console.error('PASS grouped catalogue readback ' + path + ' ' + width);
      }
    } finally {
      page.off('request', watch);
      await page.setViewportSize(original);
    }
  }
"""
    seller = "await checkCatalogueReload('/workspace/seller/add-product', 'उत्पादक की पुष्टि बाकी।', 'submit_city_commercial_catalogue_draft');"
    seller_products = "await checkCatalogueReload('/workspace/seller/products', 'उत्पादक की पुष्टि बाकी।', 'submit_city_commercial_catalogue_draft');"
    producer = "await checkCatalogueReload('/workspace/producer/products', 'उत्पादक की पुष्टि दर्ज। प्रमाण की स्वतंत्र जाँच बाकी।', 'confirm_city_commercial_catalogue_producer');"
    for marker, addition in [
        ("console.error('PASS joined same enrolled seller author browser');", helper + seller + seller_products),
        ("console.error('PASS joined same enrolled producer consent browser');", producer),
    ]:
        require(files["browser.cjs"].count(marker) == 1, "catalogue stage anchor changed")
        files["browser.cjs"] = files["browser.cjs"].replace(marker, addition + marker)
    files["browser.cjs"] = producer_orders_review(files["browser.cjs"])
    marker = "console.error('PASS joined independent ops publication browser');"
    require(files['browser.cjs'].count(marker) == 1, 'Ops catalogue publication marker changed')
    files['browser.cjs'] = files['browser.cjs'].replace(marker, marker + '\n  // Observe the existing publication only, after the fixture clears actionRole.\n  {\n    const originalViewport = page.viewportSize();\n    let publicationRequests = 0;\n    const countPublication = req => {\n      if (new URL(req.url()).pathname === \'/api/gramsetu/ops/private/publish_city_commercial_catalogue\') publicationRequests++;\n    };\n    const route = \'/workspace/ops/catalogue\';\n    const observeDraft = () => page.waitForResponse(response => {\n      const req = response.request();\n      return req.method() === \'POST\' && response.ok() &&\n        new URL(req.url()).pathname === \'/api/gramsetu/ops/private/read_my_city_commercial_catalogue_permissions\' &&\n        req.postDataJSON()?.p_draft === cat.draft;\n    });\n    page.on(\'request\', countPublication);\n    try {\n      assert.equal(actionRole, null);\n      for (const width of [390, 1440]) {\n        await page.setViewportSize({width, height:900});\n        await go(\'/workspaces\');\n        const link = panel.locator(\'a[href="#\'+route+\'"]\');\n        await link.waitFor();\n        assert.equal(await link.count(), 1);\n        assert.equal(await link.innerText(), \'कैटलॉग · नियंत्रित टेस्ट\');\n        for (const reload of [false, true]) {\n          const [response] = await Promise.all([observeDraft(), reload ? page.reload() : link.click()]);\n          assert.equal((await response.json()).value.draft_id, cat.draft);\n          assert.equal(new URL(page.url()).hash, \'#\'+route);\n          assert.equal(await page.evaluate(() => innerWidth), width);\n          const card = panel.locator(\'article\').filter({has:page.getByRole(\'heading\',{name:\'QA woven item · blue\',exact:true})});\n          await card.getByText(\'पैक: 1 piece · ₹25\',{exact:true}).waitFor();\n          await card.getByText(\'सूची तैयार है। स्टॉक, मार्ग, ऑफ़र और बिक्री की अलग मंज़ूरी बाकी।\',{exact:true}).waitFor();\n          assert.equal(await card.count(), 1);\n          assert.equal(await card.getByRole(\'button\',{name:\'संचालन सूची मंज़ूर करें\'}).count(), 0);\n        }\n        assert.equal(publicationRequests, 0);\n        console.error(\'PASS original Ops published catalogue readback \'+route+\' \'+width);\n      }\n    } finally {\n      page.off(\'request\', countPublication);\n      await page.setViewportSize(originalViewport);\n    }\n  }\n')
    files["commerce_stage.py"] += SUPPORT
    anchor = "('commercial_payment_intents',"
    require(files["native_all.py"].count(anchor) == 1, "missing rollback check")
    files["native_all.py"] = files["native_all.py"].replace(
        anchor, anchor + "'city_commercial_support_cases','city_commercial_support_events','city_commercial_support_policies',")
    native = files["native_all.py"]
    staff_lane = "gs_ops_aftercare_support_rpc"
    operations_lane = "gs_ops_aftercare_assign_rpc"
    # Extend only the disposable profile with actors for the existing scoped lanes.
    # These properties enter the existing dual-signed fixture manifest.
    replacements = [
        ("contract.update(json.loads((D.parent/'0210-operational-external-routes.json').read_text()))",
         "support_staff = (uuid4(), uuid4())\ncontract.update(json.loads((D.parent/'0210-operational-external-routes.json').read_text()))"),
        ("*applicants.values(),outsider,verifier,ops,independent_v,independent_o):",
         "*applicants.values(),*support_staff,outsider,verifier,ops,independent_v,independent_o):"),
        ("[APP,VER,OPS,S,P,V,O,R,I,DSP,RCV,AB,AS,AC]:",
         f"[APP,VER,OPS,S,P,V,O,R,I,DSP,RCV,AB,AS,AC,\"{staff_lane}\",\"{operations_lane}\"]:"),
        ("AC:[applicants['FRANCHISE']],PAY:", f"AC:[applicants['FRANCHISE']],'{staff_lane}':list(support_staff),'{operations_lane}':[ops],PAY:"),
        ("'gs_ops_aftercare_counter_rpc','gs_payment_buyer_preflight')}",
         f"'gs_ops_aftercare_counter_rpc','{staff_lane}','{operations_lane}','gs_payment_buyer_preflight')}}"),
        (" exercise(globals())",
         """ for staff_user in support_staff:
  db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPPORT')",(staff_user,))
 exercise(globals())"""),
        (" assert val('SELECT count(*) FROM marketplace.orders')==0",
         """ assert val("SELECT count(*) FROM marketplace.platform_roles WHERE platform_role='SUPPORT'")==0
 assert val('SELECT count(*) FROM marketplace.orders')==0"""),
    ]
    for before, after in replacements:
        require(native.count(before) == 1, "unexpected isolated support fixture anchor")
        native = native.replace(before, after)
    files["native_all.py"] = native
    # Report only uncaught SQLSTATE. Never forward SQL text, arguments or session logs.
    files["native_all.py"] = """import sys
def report_error(kind, error, trace):
    state = getattr(error, 'sqlstate', '')
    if isinstance(state, str) and len(state) == 5 and state.isalnum():
        print('SQLSTATE=' + state, flush=True)
    sys.__excepthook__(kind, error, trace)
sys.excepthook = report_error
""" + files["native_all.py"]
    for name, body in files.items():
        if name.endswith(".py"):
            compile(body, name, "exec")
        (target / name).write_text(body)
    tmp = work / "tmp"
    tmp.mkdir()
    env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG", "PLAYWRIGHT_BROWSERS_PATH")
           if k in os.environ}
    env.update(GS_REPO_ROOT=str(source), GS_MARKET_ROOT=str(market), TMPDIR=str(tmp))
    if os.getenv("GRAMSETU_TEST_CHROMIUM_EXECUTABLE"):
        env["GS_CHROMIUM_EXECUTABLE"] = os.environ["GRAMSETU_TEST_CHROMIUM_EXECUTABLE"]
    # The pinned runner owns the child deadline. Do not echo session-bearing logs.
    result = subprocess.run(["node", "review-0247/run.mjs"], cwd=actor, env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    lines = result.stdout.decode(errors="replace").splitlines()
    if result.returncode:
        import re
        print(re.findall(r'(?:commerce_stage|catalogue_stage|transport_native|actual-delivery)\.py", line [0-9]+|SQLSTATE=[A-Z0-9]{5}|[A-Za-z]+Error:', str(lines))[-10:])
    phases = ["actual signed browser enrollment ", "actual V8 enrollment+documents ",
              "actual native six enrollments", "joined same accepted SKU transferred",
              "joined same browser-enrolled buyer ordered", "joined actual signed TEST preflight",
              "joined same browser-enrolled franchise independently handed over",
              "enrolled same order support",
              "joined six-role browser enrollment, catalogue/stock fixture rolled back",
              "exact joined source fixture rollback"]
    expected_readbacks = ["PASS grouped catalogue readback /workspace/" + route + " " + str(width)
                          for route in ("seller/add-product", "seller/products", "producer/products")
                          for width in (390, 1440)]
    require([line for line in lines if line.startswith("PASS grouped catalogue readback ")] == expected_readbacks,
            "grouped catalogue readback receipts incomplete")
    counts = [sum(s.startswith("PASS " + p) for s in lines) for p in phases]
    require(result.returncode == 0 and counts == [6, 6] + [1] * 8,
            f"six-role exit={result.returncode} phase counts={counts}")
    franchise = [line for line in lines if line.startswith("PASS original franchise application readback ")]
    require(franchise == [f"PASS original franchise application readback {width}" for width in (390, 1440)],
            "franchise application readback receipts incomplete")
    application_prefix = "PASS catalogue actor application readback "
    applications = [line for line in lines if line.startswith(application_prefix)]
    expected_applications = [f"{application_prefix}/workspace/{role}/application {width}"
                             for role in ("producer", "seller") for width in (390, 1440)]
    require(applications == expected_applications, "catalogue application readback receipts incomplete")
    ops_prefix = "PASS original operations readback "
    operations = [line for line in lines if line.startswith(ops_prefix)]
    require(operations == [f"{ops_prefix}/workspace/ops/{route} {width}"
                           for route in ("verification", "partners") for width in (390, 1440)],
            "operations readback receipts incomplete")
    prefix = "PASS original Ops published catalogue readback "
    published = [line for line in lines if line.startswith(prefix)]
    require(published == [prefix + "/workspace/ops/catalogue " + str(width) for width in (390, 1440)],
            "Ops catalogue readback receipts incomplete")
    producer_orders = [line for line in lines if line.startswith("PASS original producer supply consent ")]
    require(producer_orders == ["PASS original producer supply consent readback 390",
                                "PASS original producer supply consent readback 1440",
                                "PASS original producer supply consent foreign and signed-out boundary"],
            "producer supply consent readback receipts incomplete")
    print(json.dumps(dict(producer_orders=producer_orders, ops_published=published, operations=operations, catalogue_applications=applications, franchise_application=franchise, source=sha, archive=archive, manifest=manifest, phases=counts,
                          catalogue_readbacks=expected_readbacks, enrolled=6, scoped_documents=18, native_pickup=1, rollback=True,
                          support_events=6, staff_resolution=True, guest_bag=False, returns=False, hosted=False)))


if __name__ == "__main__":
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    with tempfile.TemporaryDirectory(prefix="gs-enrolled-") as folder:
        replay(Path(folder).resolve(), head)
