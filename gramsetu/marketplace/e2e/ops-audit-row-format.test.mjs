import assert from "node:assert/strict";
import { test } from "node:test";
import { mountPickupFinanceFixture } from "../pickup-finance-fixture.js";

test("audit lookup accepts native events and clears malformed, duplicate or stale responses", async t => {
  const id = "1af1c8aa-0000-4000-8000-000000000001";
  const event = {event_id:id, action:"VERIFY_MATCH", recorded_at:"2024-02-29T12:34:56.123456+00:00"};
  const input = {value:id, addEventListener(_,handler){this.edit=handler;}};
  const form = {elements:{order:input}, addEventListener(_,handler){this.submit=handler;}};
  const list = {items:[], replaceChildren(...items){this.items=items;}}, status = {};
  const panel = {isConnected:true, dataset:{gsPickupFinance:"audit"},
    querySelector(selector){return {form,ol:list,"[role=status]":status}[selector];}};
  globalThis.window = {location:{href:"http://127.0.0.1/?gs_pickup_finance=fixture"}};
  globalThis.document = {createElement:() => ({})};
  let payload;
  globalThis.fetch = async (url,opts) => {
    assert.ok(url.pathname.endsWith("/__pickup_finance_fixture__/list_sandbox_pickup_finance_review_events"));
    assert.deepEqual(JSON.parse(opts.body), {p_order_id:id,p_limit:10});
    return {ok:true,json:async()=>payload};
  };
  mountPickupFinanceFixture(panel);
  const submit = () => form.submit({preventDefault(){}});
  for (const stamp of [event.recorded_at,"2026-01-01T00:00:00+00:00","2026-12-31T23:59:59.1+05:30","2026-06-30T06:30:00Z"]) {
    await t.test(stamp,async()=>{
      payload=[{...event,recorded_at:stamp}];await submit();
      assert.equal(list.items.length,1);assert.match(list.items[0].textContent,/सुधरा मिलान जाँचा गया/);
    });
  }
  payload=[{...event,event_id:id.toUpperCase(),action:"ACKNOWLEDGE_MISMATCH"}];await submit();
  assert.match(list.items[0].textContent,/अंतर देखा गया/);
  const bad = [
    ["array action",[{...event,action:["VERIFY_MATCH"]}]], ["unknown action",[{...event,action:"OTHER"}]],
    ["array UUID",[{...event,event_id:[id]}]], ["short UUID",[{...event,event_id:id.slice(1)}]],
    ["padded UUID",[{...event,event_id:id+" "}]], ["case duplicate",[event,{...event,event_id:id.toUpperCase()}]],
    ...["2026","2026-01-01","2026-01-01T00:00:00","2025-02-29T00:00:00Z","2024-04-31T00:00:00Z",
      "2026-01-01T24:00:00Z","2026-01-01T00:60:00Z","2026-01-01T00:00:60Z","2026-01-01T00:00:00+14:01",
      "2026-01-01T00:00:00+00:60","2026-01-01T00:00:00.1234567Z",event.recorded_at+"\n",[event.recorded_at]]
      .map(stamp=>[JSON.stringify(stamp),[{...event,recorded_at:stamp}]])
  ];
  for(const [label,rows] of bad) await t.test(label,async()=>{
    // Use distinct sibling IDs so duplicate detection cannot mask invalid fields.
    payload=label==="case duplicate" ? rows : [{...event,event_id:"22222222-2222-4222-8222-222222222222"},...rows];
    await submit();assert.equal(list.items.length,0);assert.match(status.textContent,/उपलब्ध नहीं/);
  });
  let resolve;
  payload=new Promise(done=>{resolve=done;});
  const pending=submit();input.edit();resolve([event]);await pending;
  assert.equal(list.items.length,0);assert.equal(status.textContent,"");
});
