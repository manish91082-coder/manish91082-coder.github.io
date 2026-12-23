// City P0 offline stock UI rehearsal: loopback only. No hosted RPC, money, or actual POS activation.
import { fixtureEnabled, callFixtureRpc } from "./fixture-api.js";
const flag = "gs_city_pos";
const ns = "__city_pos_fixture__";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const roles = new Set(["OWNER","ADMIN","SELLER_OPERATOR","INVENTORY_OPERATOR"]);
const maxSessionMs = 15 * 60 * 1000;
const epochKey = "gs-city-pos-test-session-revision";
const scopeKey = "gs-city-pos-test-account-scope";
const dbName = "gs-city-pos-disposable-v1";
const lostQueue = "स्थानीय कतार की पुष्टि नहीं हुई। स्टॉक और रसीद का मिलान ज़रूरी है; नई बिक्री बंद है।";
function validId(value) { return typeof value === "string" && uuid.test(value); }
function validQuantity(value) { return Number.isInteger(value) && value >= 1 && value <= 1000; }
function validSession(s) {
  const expiry = Date.parse(s?.expires_at);
  return s?.synthetic === true && validId(s.user_id) && validId(s.device_scope) &&
    validId(s.session_id) && roles.has(s.role) && expiry > Date.now() && expiry <= Date.now()+maxSessionMs &&
    ((validId(s.queue_marker_id) && s.queue_enrollment_allowed === false) ||
      (s.queue_marker_id === null && typeof s.queue_enrollment_allowed === "boolean"));
}
function sessionScope(s) { return s.user_id + ":" + s.device_scope; }
function lookupEpoch() { return localStorage.getItem(epochKey) || ""; }
function invalidateEpoch() { localStorage.setItem(epochKey, crypto.randomUUID()); }
function dbOpen() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open(dbName,2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("receipts"))
        db.createObjectStore("receipts",{keyPath:"id"}).createIndex("scope","scope");
      if (!db.objectStoreNames.contains("queueMarkers"))
        db.createObjectStore("queueMarkers",{keyPath:"scope"});
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("local_queue_reconciliation_required"));
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}
async function withLocalState(scope, write, operation) {
  const db = await dbOpen();
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction(["receipts","queueMarkers"],write ? "readwrite" : "readonly");
      const receipts = tx.objectStore("receipts"), markers = tx.objectStore("queueMarkers");
      const rows = receipts.index("scope").getAll(scope), marker = markers.get(scope);
      let result, ready = 0;
      function readComplete() {
        if (++ready !== 2) return;
        try { result = operation(rows.result, marker.result, receipts, markers); }
        catch(err) { reject(err); tx.abort(); }
      }
      rows.onsuccess=marker.onsuccess=readComplete;
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => reject(tx.error || new Error("local_queue_failed"));
    });
  } finally { db.close(); }
}
async function withRows(scope, expectedMarker, change) {
  return withLocalState(scope,Boolean(change),(rows,marker,receipts,markers)=>{
    // The marker and receipt count share one IndexedDB transaction. An empty new
    // database is NEVER proof that a previously enrolled physical terminal made no sales.
    if (!validId(expectedMarker) || marker?.marker_id !== expectedMarker ||
        !Number.isSafeInteger(marker.receipt_count) || marker.receipt_count !== rows.length)
      throw new Error("local_queue_reconciliation_required");
    return change ? change(rows,receipts,marker,markers) : rows;
  });
}
async function requireEmptyUnenrolled(scope) {
  return withLocalState(scope,false,(rows,marker)=>{
    if (marker || rows.length) throw new Error("local_queue_reconciliation_required");
  });
}
async function recordEnrollment(scope,id) {
  return withLocalState(scope,true,(rows,marker,receipts,markers)=>{
    if (marker || rows.length || !validId(id)) throw new Error("local_queue_reconciliation_required");
    markers.add({scope,marker_id:id,receipt_count:0});
  });
}
function validAllotment(a,s) {
  return validId(a?.id) && validId(a.seller_listing_id) &&
    a.operator_user_id === s.user_id && a.device_scope === s.device_scope &&
    a.category_code === "ART" && a.synthetic === true && validQuantity(a.quantity) &&
    Number.isSafeInteger(a.unit_price_minor) && a.unit_price_minor > 0 &&
    a.unit_price_minor <= Math.floor(Number.MAX_SAFE_INTEGER / 1000) &&
    Array.isArray(a.receipts) && a.receipts.every(r=>validId(r.id)&&validQuantity(r.quantity)) &&
    new Set(a.receipts.map(r=>r.id)).size === a.receipts.length &&
    a.receipts.reduce((sum,r)=>sum+r.quantity,0) <= a.quantity;
}
function usedQuantity(a,rows) {
  const counted = new Map(a.receipts.map(r=>[r.id,r.quantity]));
  for (const row of rows.filter(r=>r.allotment_id===a.id)) {
    if (!validQuantity(row.quantity) || (counted.has(row.id)&&counted.get(row.id)!==row.quantity))
      throw new Error("receipt_conflict");
    counted.set(row.id,row.quantity);
  }
  return [...counted.values()].reduce((sum,n)=>sum+n,0);
}
function validReceipt(value, row, session) {
  return value?.synthetic === true && value.id === row.id &&
    value.allotment_id === row.allotment_id && value.operator_user_id === session.user_id &&
    value.quantity === row.quantity && value.amount_minor === row.amount_minor;
}
export function cityPosFixtureEnabled(role, tab) {
  return role === "seller" && tab === "inventory" && fixtureEnabled(flag);
}
export function mountCityPosFixture(panel) {
  if (!fixtureEnabled(flag)) return;
  panel.innerHTML = `<h3>शहर काउंटर · अलग ऑफलाइन स्टॉक का परीक्षण</h3>
    <p>केवल स्थानीय, गैर-खाद्य नमूना। असली बिक्री, भुगतान या टैक्स बिल नहीं।</p>
    <p role="status" aria-live="polite">अधिकृत परीक्षण खाता जाँच रहे हैं…</p>
    <button type="button" class="gs-action" data-pos-refresh>परीक्षण खाता और आवंटन जाँचें</button>
    <button type="button" class="gs-action primary" data-pos-enroll hidden>नई परीक्षण कतार चालू करें</button>
    <section data-pos-private hidden>
      <p>केवल पहले से आवंटित स्टॉक। ऑनलाइन स्टॉक यहाँ दोबारा नहीं घटेगा।</p>
      <form data-pos-sale><label>परीक्षण आवंटन <select name="allotment" required></select></label>
      <p data-pos-balance></p>
      <label>मात्रा <input type="number" name="quantity" step="1" min="1" max="1000" required value="1"></label>
      <button class="gs-action primary" type="submit">परीक्षण रसीद स्थानीय कतार में रखें</button></form>
      <button type="button" class="gs-action" data-pos-sync>सर्वर से रसीद मिलाएँ</button>
      <button type="button" class="gs-action" data-pos-lock>खाता और कतार लॉक करें</button>
      <ul data-pos-rows></ul>
    </section>`;
  const status = panel.querySelector("[role=status]");
  const privateArea = panel.querySelector("[data-pos-private]");
  const form = panel.querySelector("[data-pos-sale]");
  const enrollButton = panel.querySelector("[data-pos-enroll]");
  const select = form.elements.allotment;
  let session = null, epoch = "", allotments = [], generation = 0, busy = false;
  const signals = new AbortController();
  const rpc = (name,args={}) => callFixtureRpc(flag,ns,name,args);
  const money = minor => new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"}).format(minor/100);
  function assertActive(expected = session) {
    if (!panel.isConnected || session !== expected || !validSession(session) || lookupEpoch() !== epoch)
      throw new Error("session_locked");
  }
  function lock(message) {
    generation++; session = null; allotments = []; epoch = ""; busy = false;
    select.replaceChildren(); form.reset(); privateArea.hidden = true; enrollButton.hidden = true;
    panel.querySelector("[data-pos-rows]").replaceChildren();
    panel.querySelector("[data-pos-balance]").textContent = "";
    status.textContent = message || "खाता लॉक है। ऑनलाइन खाते की पुष्टि करें।";
  }
  async function render() {
    const expected = session;
    assertActive(expected);
    const rows = await withRows(sessionScope(expected),expected.queue_marker_id);
    assertActive(expected);
    const active = allotments.find(a=>a.id===select.value);
    const left = active ? Math.max(0,active.quantity-usedQuantity(active,rows)) : 0;
    panel.querySelector("[data-pos-balance]").textContent = active
      ? `बाकी आवंटित मात्रा: ${left} · प्रति इकाई नमूना भाव: ${money(active.unit_price_minor)}`
      : "कोई पात्र आवंटन नहीं।";
    form.querySelector("button").disabled = left < 1;
    const list = panel.querySelector("[data-pos-rows]");
    list.replaceChildren();
    for (const row of rows.filter(r=>allotments.some(a=>a.id===r.allotment_id))) {
      const item = document.createElement("li");
      item.textContent = `${row.quantity} इकाई · ${money(row.amount_minor)} · ${row.sent ? "परीक्षण सर्वर ने मिलाया" : "स्थानीय कतार; सर्वर पुष्टि बाकी"}`;
      list.append(item);
    }
    privateArea.hidden = false;
  }
  function lockForQueueLoss() {
    lock(lostQueue);
    try { invalidateEpoch(); } catch { /* local storage may also be unavailable */ }
  }
  async function connect() {
    lock("अधिकृत परीक्षण खाता जाँच रहे हैं…");
    const attempt = generation;
    try {
      const revision = lookupEpoch();
      const next = await rpc("session");
      if (attempt !== generation || !panel.isConnected || revision !== lookupEpoch()) return;
      if (!validSession(next)) {
        invalidateEpoch();
        throw Error("invalid_session");
      }
      const previousScope=localStorage.getItem(scopeKey);
      if (previousScope!==sessionScope(next)) {
        // Persist synthetic scope identifiers only, never the session ID or token.
        localStorage.setItem(scopeKey,sessionScope(next));
        if(previousScope) invalidateEpoch();
      }
      session=next; epoch=lookupEpoch();
      if (!validId(next.queue_marker_id)) {
        if (!next.queue_enrollment_allowed) throw Error("local_queue_reconciliation_required");
        await requireEmptyUnenrolled(sessionScope(next));
        assertActive(next);
        enrollButton.hidden=false;
        status.textContent="नया परीक्षण टर्मिनल है। पहली स्थानीय कतार चालू करना बाकी है।";
        return;
      }
      await withRows(sessionScope(next),next.queue_marker_id);
      assertActive(next);
      const records = await rpc("list_my_city_pos_test_allotments");
      assertActive(next);
      if (!Array.isArray(records) || new Set(records.map(a=>a?.id)).size!==records.length ||
        !records.every(a=>validAllotment(a,next))) throw Error("invalid_allotment");
      allotments=records;
      for (const a of records) {
        const option = document.createElement("option");
        option.value=a.id; option.textContent=`नमूना कला आवंटन · ${a.quantity} इकाई · ${a.id.slice(0,8)}`;
        select.append(option);
      }
      await render();
      status.textContent = "स्थानीय परीक्षण खाता और आवंटन मिला।";
    } catch(err) {
      if (attempt===generation) {
        if (err.message==="local_queue_reconciliation_required") lockForQueueLoss();
        else lock("परीक्षण खाते या आवंटन की पुष्टि नहीं हुई। ऑनलाइन फिर जाँचें।");
      }
    }
  }
  async function enroll() {
    if (busy) return;
    busy=true;
    const expected=session;
    try {
      assertActive(expected);
      if (expected.queue_marker_id!==null || !expected.queue_enrollment_allowed) throw Error("local_queue_reconciliation_required");
      await requireEmptyUnenrolled(sessionScope(expected));
      assertActive(expected);
      const created=await rpc("enroll_city_pos_test_terminal");
      assertActive(expected);
      if (created?.synthetic!==true || created.user_id!==expected.user_id ||
          created.device_scope!==expected.device_scope || !validId(created.queue_marker_id))
        throw Error("local_queue_reconciliation_required");
      await recordEnrollment(sessionScope(expected),created.queue_marker_id);
      assertActive(expected);
      await connect();
    } catch(err) {
      // A response loss after successful server enrollment prevents auto-enrollment.
      // Only a fresh server-authenticated session plus an existing local marker can unlock.
      if (session===expected) {
        if (err.message==="local_queue_reconciliation_required") lockForQueueLoss();
        else lock("कतार चालू होने की पुष्टि नहीं हुई। ऑनलाइन खाता दोबारा जाँचें।");
      }
    } finally {busy=false;}
  }
  async function queue(event) {
    event.preventDefault();
    if (busy) return;
    busy=true;
    const expected=session;
    try {
      assertActive(expected);
      const a = allotments.find(a=>a.id===select.value);
      const quantity = Number(form.elements.quantity.value);
      if (!a || !validQuantity(quantity)) throw Error("invalid_quantity");
      const row = {id:crypto.randomUUID(),scope:sessionScope(expected),allotment_id:a.id,quantity,
        amount_minor:a.unit_price_minor*quantity,sent:false};
      await withRows(row.scope,expected.queue_marker_id,(rows,store,marker,markers)=>{
        assertActive(expected);
        if (usedQuantity(a,rows)+quantity>a.quantity) throw Error("quantity_exhausted");
        store.add(row);
        markers.put({...marker,receipt_count:marker.receipt_count+1});
      });
      assertActive(expected);
      await render();
      status.textContent="स्थानीय कतार में रसीद रखी। अभी सर्वर पुष्टि नहीं हुई।";
    } catch(err) {
      if (session===expected && session) {
        if (err.message==="local_queue_reconciliation_required") lockForQueueLoss();
        else status.textContent=err.message==="quantity_exhausted"
          ? "आवंटित स्टॉक पर्याप्त नहीं है।" : "स्थानीय रसीद नहीं बनी।";
      }
    } finally {busy=false;}
  }
  async function sync() {
    if (busy) return;
    busy=true;
    const expected=session;
    try {
      assertActive(expected);
      const fresh=await rpc("session");
      assertActive(expected);
      if (!validSession(fresh) || fresh.user_id!==expected.user_id ||
          fresh.session_id!==expected.session_id || fresh.device_scope!==expected.device_scope || fresh.queue_marker_id!==expected.queue_marker_id) {
        invalidateEpoch(); lock("खाता बदल गया या सत्र समाप्त हुआ। फिर ऑनलाइन जाँचें।"); return;
      }
      const pending=(await withRows(sessionScope(expected),expected.queue_marker_id)).filter(r=>!r.sent&&allotments.some(a=>a.id===r.allotment_id));
      for (const row of pending) {
        assertActive(expected);
        // Backend must derive p_operator from verified session; never send a caller-supplied identity.
        const receipt = await rpc("replay_city_pos_test_receipt",{p_receipt:row.id,p_allotment:row.allotment_id,p_quantity:row.quantity});
        assertActive(expected);
        if (!validReceipt(receipt,row,expected)) throw Error("receipt_mismatch");
        await withRows(row.scope,expected.queue_marker_id,(rows,store)=>{
          assertActive(expected);
          const current=rows.find(r=>r.id===row.id);
          if (!current || current.quantity!==row.quantity || current.allotment_id!==row.allotment_id)
            throw Error("receipt_changed");
          store.put({...current,sent:true});
        });
      }
      await render();
      status.textContent="यहाँ की लंबित परीक्षण रसीदों का सर्वर से मिलान हुआ।";
    } catch(err) {
      if (err.message==="local_queue_reconciliation_required") lockForQueueLoss();
      else if ([401,403].includes(err?.status)) {invalidateEpoch(); lock("परीक्षण खाता अधिकृत नहीं।");}
      else if (session===expected && session) status.textContent="सर्वर पुष्टि बाकी है। वही रसीद दोबारा मिलाएँ।";
    } finally {busy=false;}
  }
  enrollButton.addEventListener("click",enroll);
  form.addEventListener("submit",queue);
  select.addEventListener("change",()=>render().catch(err=>err.message==="local_queue_reconciliation_required" ? lockForQueueLoss() : lock()));
  panel.querySelector("[data-pos-sync]").addEventListener("click",sync);
  panel.querySelector("[data-pos-refresh]").addEventListener("click",connect);
  panel.querySelector("[data-pos-lock]").addEventListener("click",()=>{invalidateEpoch();lock();});
  window.addEventListener("storage",e=>{if(e.key===epochKey || e.key===null) lock();},{signal:signals.signal});
  window.addEventListener("gramsetu:staging-session-changed",()=>{invalidateEpoch();lock();},{signal:signals.signal});
  const timer=setInterval(()=>{
    if (!panel.isConnected) { signals.abort();clearInterval(timer); }
    else if (session && (!validSession(session) || lookupEpoch()!==epoch)) lock();
  },500);
  void connect();
}
