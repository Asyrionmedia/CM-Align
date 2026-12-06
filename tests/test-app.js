// Smoke test for the shipped UI file: stubs just enough DOM to run files/app.js,
// then exercises post -> card payment -> confirmed reading -> log -> search -> export.
// Run: node tests/test-app.js
const fs = require("fs");

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log("FAIL: " + msg); } }
const flush = () => new Promise(r => setTimeout(r, 40));

/* ---------- minimal DOM ---------- */
const els = {};
function el(id) {
  if (els[id]) return els[id];
  els[id] = {
    id: id, value: "", textContent: "", innerHTML: "", hidden: true, disabled: false,
    options: [], selectedIndex: 0, style: {}, _h: {}, dataset: {},
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener(ev, fn) { this._h[ev] = fn; },
    scrollIntoView() {}, reset() { this.value = ""; }, select() {},
    getAttribute() { return null; }, setAttribute() {},
    appendChild() {}, removeChild() {}, click() {}
  };
  return els[id];
}
el("tier").options = [{ textContent: "Quick — 3 cards" }, { textContent: "Situation — 6 cards" }, { textContent: "Deep — 9 cards" }];
el("tier").selectedIndex = 1;

const store = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};
let lastBlob = null;
global.Blob = function (parts) { lastBlob = parts.join(""); };
global.URL = { createObjectURL: () => "blob:test", revokeObjectURL() {} };
global.navigator = { clipboard: null };
global.window = {
  scrollTo() {},
  alert(m) { global.__alert = m; },
  confirm: () => true,
  location: { search: "", pathname: "/", href: "", assign(u) { global.__nav = u; } },
  history: { replaceState(a, b, url) { global.__replaced = url; global.window.location.search = ""; } }
};
global.document = {
  getElementById: id => el(id),
  querySelectorAll: () => [],
  createElement: () => el("created-" + Math.random()),
  body: { appendChild() {}, removeChild() {} },
  execCommand() {}
};

/* ---------- network stub ---------- */
let configMode = "on";     // on | off
let checkoutMode = "url";  // url | off | error
let fulfilMode = "paid";   // paid | unpaid | mismatch
let rewriteMode = "ok";    // ok | fail | nokey | error
const calls = [];

global.fetch = function (url, opts) {
  const u = String(url);
  let payload = {};
  try { payload = JSON.parse((opts && opts.body) || "{}"); } catch (e) { }
  calls.push({ url: u, body: payload });

  const reply = (status, obj) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(obj) });
  const rewriteCalls = () => calls.filter(c => c.url.indexOf("/api/rewrite") === 0);

  if (u.indexOf("/api/config") === 0) {
    return reply(200, configMode === "on"
      ? { ok: true, payments: { on: true, mode: "test", publishable: "set", webhook: "set" } }
      : { ok: true, payments: { on: false, mode: "test", publishable: "missing", webhook: "missing" } });
  }

  if (u.indexOf("/api/checkout") === 0) {
    if (checkoutMode === "off") return reply(503, { ok: false, error: "payments_off" });
    if (checkoutMode === "error") return Promise.reject(new Error("offline"));
    return reply(200, { ok: true, orderId: paidId, url: "https://checkout.stripe.test/c/pay/cs_test_1", amountCents: 2500 });
  }

  if (u.indexOf("/api/fulfill") === 0) {
    if (fulfilMode === "unpaid") return reply(402, { ok: false, error: "unpaid" });
    if (fulfilMode === "mismatch") return reply(409, { ok: false, error: "amount_mismatch" });
    return reply(200, { ok: true, order: paidOrder() });
  }

  if (rewriteMode === "error") return Promise.reject(new Error("offline"));
  if (rewriteMode === "nokey") {
    return reply(503, { ok: false, error: "no_key" });
  }
  if (rewriteMode === "fail") {
    return reply(200, { ok: false, rewritten: false, reasons: ["footer missing"], words: 0 });
  }
  const text = String(payload.draft || "").replace(/In practice:/g, "Which looks like:");
  return reply(200, { ok: true, rewritten: true, text: text, words: 480 });
};

global.CM = require("../files/engine.js");

/* ---------- the order the server would hand back after payment ---------- */
function stamp() {
  const d = new Date();
  return String(d.getFullYear()).slice(2)
    + String(d.getMonth() + 1).padStart(2, "0")
    + String(d.getDate()).padStart(2, "0");
}
const paidId = "CMA-" + stamp() + "-001";
const PAID = {
  name: "Maya Okafor",
  email: "maya@example.com",
  category: "love",
  question: 'Should I say "yes" to moving in with him?'
};
function paidOrder() {
  const cards = CM.draw("situation", paidId);
  const result = CM.compose({
    orderId: paidId, tier: "situation", category: PAID.category, question: PAID.question, cards: cards
  });
  return {
    id: paidId,
    at: new Date().toISOString(),
    status: "paid",
    paid: true,
    client: { name: PAID.name, email: PAID.email },
    tier: "situation",
    tierLabel: "Situation — 6 cards",
    cards: cards.map(c => ({ name: c.name, position: c.position, positionIndex: c.positionIndex, reversed: c.reversed })),
    price: 25,
    amountCents: 2500,
    category: PAID.category,
    question: PAID.question,
    followup: false,
    sessionId: "cs_test_1",
    paymentIntent: "pi_test_1",
    paidAt: new Date().toISOString(),
    reading: result.text,
    draft: result.text,
    rewritten: false,
    flags: result.flags || {},
    wordCount: result.wordCount,
    limit: result.limit,
    confidence: result.confidence,
    stop: !!result.stop,
    rating: 0
  };
}

function loadApp() {
  delete require.cache[require.resolve("../files/app.js")];
  require("../files/app.js");
}

/* ---------- simulate taking orders ---------- */
function takeOrder(name, email, tier, category, question) {
  el("clientName").value = name;
  el("clientEmail").value = email;
  el("tier").value = tier;
  el("category").value = category;
  el("question").value = question;
  el("orderForm")._h.submit({ preventDefault() {} });
}

(async function () {
  /* ---------- 1. posting a question hands the buyer to Stripe ---------- */
  rewriteMode = "ok";
  loadApp();
  await flush();

  ok(el("payNote").innerHTML.indexOf("Stripe") > -1, "the paid flow says who takes the card");
  ok(el("postBtn").textContent.indexOf("Pay $25") > -1,
     "the button names the amount, got: " + el("postBtn").textContent);

  takeOrder(PAID.name, PAID.email, "situation", "love", PAID.question);
  await flush();

  ok(global.__nav === "https://checkout.stripe.test/c/pay/cs_test_1",
     "posting sends the buyer to the hosted checkout page, got " + global.__nav);
  ok(JSON.parse(store["cmAlignOrders.v1"] || "[]").length === 0,
     "nothing is logged before the card is charged");
  ok(calls.filter(c => c.url.indexOf("/api/rewrite") === 0).length === 0,
     "no reading is written before payment");
  ok(el("payBanner").hidden === true, "a normal checkout shows no warning");

  const checkout = calls.filter(c => c.url.indexOf("/api/checkout") === 0)[0];
  ok(!!checkout, "the browser asked the server to open a checkout");
  ok(checkout.body.tier === "situation" && checkout.body.category === "love", "it sends the tier and category");
  ok(checkout.body.name === PAID.name && checkout.body.email === PAID.email, "it sends the client details");
  ok(checkout.body.question === PAID.question, "it sends the question exactly as typed");
  ok(!("price" in checkout.body) && !("amountCents" in checkout.body),
     "the browser never sends a price the server would trust");

  /* ---------- 2. coming back unpaid gets no reading ---------- */
  fulfilMode = "unpaid";
  el("payBanner").hidden = true;
  global.window.location.search = "?paid=1&session_id=cs_test_9";
  loadApp();
  await flush();
  ok(el("payBanner").innerHTML.indexOf("has not recorded a completed payment") > -1,
     "an unpaid return explains itself, got: " + el("payBanner").innerHTML);
  ok(e2Count() === 0, "an unpaid return logs no reading");

  /* ---------- 3. coming back paid delivers the reading ---------- */
  fulfilMode = "paid";
  global.window.location.search = "?paid=1&session_id=cs_test_1";
  loadApp();
  await flush();

  const saved = JSON.parse(store["cmAlignOrders.v1"] || "[]");
  ok(saved.length === 1, "the paid reading is logged (got " + saved.length + ")");

  const first = saved[0];
  ok(/^CMA-\d{6}-001$/.test(first.id), "order ID format CMA-YYMMDD-001, got " + first.id);
  ok(first.id === paidId, "the reading keeps the ID the server assigned at checkout");
  ok(first.paid === true && first.status === "paid", "the reading is marked paid");
  ok(first.paymentIntent === "pi_test_1", "the payment is recorded against the reading");
  ok(first.client.name === "Maya Okafor" && first.client.email === "maya@example.com",
     "client details are stored on the record");
  ok(first.cards.length === 6, "the paid reading stored 6 cards (got " + first.cards.length + ")");
  ok(first.cards.every(c => c.name && c.position && typeof c.reversed === "boolean"),
     "each logged card keeps name, position and orientation");
  ok(typeof first.reading === "string" && first.reading.length > 200, "full reading text is stored");
  ok(first.reading.indexOf("**Core Message**") > -1, "stored text is the whole reading, not a summary");
  ok(first.reading.indexOf(first.cards[0].name) > -1, "stored text contains the drawn cards");
  ok(first.reading.indexOf(first.question) > -1, "stored text carries the question");
  ok(el("receipt").innerHTML.indexOf("card") > -1, "the receipt shows the card payment");
  ok(global.__replaced === "/", "the payment parameters are cleared out of the address bar");

  /* the draw must still be reproducible from the logged order ID */
  const replay = CM.draw(first.tier, first.id).map(c => c.name + (c.reversed ? "R" : "U")).join(",");
  const logged = first.cards.map(c => c.name + (c.reversed ? "R" : "U")).join(",");
  ok(replay === logged, "the logged cards are exactly what the order ID redraws");
  ok(first.reading.indexOf("1. Current situation — " + first.cards[0].name) > -1, "card list matches position 1");

  /* ---------- the paid reading is polished like any other ---------- */
  ok(calls.filter(c => c.url.indexOf("/api/rewrite") === 0).length === 1, "the paid reading asked for the polish pass");
  const polishBody = calls.filter(c => c.url.indexOf("/api/rewrite") === 0)[0].body;
  ok(polishBody.tier === "situation", "the polish request carries the tier");
  ok(polishBody.cards.length === 6, "the polish request carries the drawn cards");
  ok(polishBody.flags && typeof polishBody.flags.thirdParty === "boolean", "the polish request carries the detected flags");
  ok(first.rewritten === true, "a valid rewrite is flagged as rewritten");
  ok(first.reading.indexOf("Which looks like:") > -1, "the stored reading is the polished text");
  ok(first.draft.indexOf("Which looks like:") === -1, "the original draft is kept separately");

  /* ---------- 4. no payment provider: clearly marked unpaid drafts ---------- */
  configMode = "off";
  global.window.location.search = "";
  loadApp();
  await flush();
  ok(el("payNote").innerHTML.indexOf("not set up") > -1, "with payments off the page says nothing is charged");
  ok(el("postBtn").textContent.indexOf("Post question · $25") > -1,
     "with payments off the button goes back to posting, got: " + el("postBtn").textContent);

  const checkoutCallsBefore = calls.filter(c => c.url.indexOf("/api/checkout") === 0).length;
  takeOrder("Dev Rao", "dev@example.com", "quick", "work", "Should I stay in my current role or take the other offer?");
  await flush();

  let list = JSON.parse(store["cmAlignOrders.v1"] || "[]");
  ok(list.length === 2, "the unpaid path still logs the reading (got " + list.length + ")");
  ok(list[1].paid === false, "the unpaid reading is marked unpaid");
  ok(calls.filter(c => c.url.indexOf("/api/checkout") === 0).length === checkoutCallsBefore,
     "no checkout is opened when payments are off");
  ok(list[1].id.endsWith("-002"), "second order increments the sequence, got " + list[1].id);
  ok(first.id !== list[1].id, "order IDs are unique");
  ok(list[1].cards.length === 3, "quick order stored 3 cards");

  /* ---------- a rewrite that fails the rules falls back to the draft ---------- */
  rewriteMode = "fail";
  takeOrder("Sam Ito", "sam@example.com", "quick", "general", "What should I focus on this month?");
  await flush();
  list = JSON.parse(store["cmAlignOrders.v1"]);
  const third = list[2];
  ok(third.rewritten === false, "a rejected rewrite is not marked as rewritten");
  ok(third.reading === third.draft, "the draft is used when the rewrite fails the checks");
  ok(el("polishState").textContent.indexOf("Draft kept") > -1,
     "the UI says the draft was kept, got: " + el("polishState").textContent);

  /* ---------- no key configured ---------- */
  rewriteMode = "nokey";
  takeOrder("Lee Park", "lee@example.com", "quick", "love", "Is this a good time to raise a hard subject?");
  await flush();
  list = JSON.parse(store["cmAlignOrders.v1"]);
  const fourth = list[3];
  ok(fourth.reading === fourth.draft, "no key means the draft is used");
  ok(el("polishState").textContent.indexOf("not running") > -1,
     "the UI says the pass is not running, got: " + el("polishState").textContent);

  /* ---------- offline ---------- */
  rewriteMode = "error";
  takeOrder("Nia Bell", "nia@example.com", "quick", "money", "Should I hold off on a purchase until spring?");
  await flush();
  list = JSON.parse(store["cmAlignOrders.v1"]);
  const fifth = list[4];
  ok(fifth.reading === fifth.draft, "a network failure keeps the draft");
  ok(el("polishState").textContent.indexOf("not running") > -1 || el("polishState").textContent === "",
     "the UI does not claim a polish that did not happen");

  /* ---------- search ---------- */
  function search(term) {
    el("orderSearch").value = term;
    el("orderSearch")._h.input.call(el("orderSearch"));
  }
  search("maya");
  ok(el("ordersWrap").innerHTML.indexOf("Dev Rao") === -1, "search excludes non-matching orders");
  ok(el("ordersWrap").innerHTML.indexOf("Maya Okafor") > -1, "search finds by client name");

  search(first.id);
  ok(el("ordersWrap").innerHTML.indexOf("Maya Okafor") > -1, "search finds by order ID");

  search(first.cards[0].name.toLowerCase());
  ok(el("ordersWrap").innerHTML.indexOf("Maya Okafor") > -1, "search finds by card name");

  search("offer");
  ok(el("ordersWrap").innerHTML.indexOf("Dev Rao") > -1, "search finds by question text");

  search("nothingmatchesthis");
  ok(/No reading matches/.test(el("ordersWrap").innerHTML), "no-match state explains itself");

  search("");
  ok(el("ordersWrap").innerHTML.indexOf("Maya Okafor") > -1 && el("ordersWrap").innerHTML.indexOf("Dev Rao") > -1,
     "clearing the search restores the full log");
  ok(/5 readings logged/.test(el("orderSummary").textContent), "summary reports the count, got " + el("orderSummary").textContent);

  /* ---------- export ---------- */
  el("exportLog")._h.click();
  ok(lastBlob !== null, "export produced a file");
  ok(lastBlob.charCodeAt(0) === 0xFEFF, "CSV starts with a BOM so Excel reads it as UTF-8");
  ok(lastBlob.indexOf('"Order ID","Date","Client","Email","Tier","Price","Category","Question","Cards","Words","Confidence","Reading"') > -1,
     "CSV header is complete");
  ok(lastBlob.indexOf('"Paid","Payment ID"') > -1, "CSV carries the payment record");
  ok(lastBlob.indexOf('""yes""') > -1, "quotes inside a question are escaped for CSV");
  ok(lastBlob.indexOf("Maya Okafor") > -1 && lastBlob.indexOf("Dev Rao") > -1, "every order is in the export");
  ok(lastBlob.indexOf(first.cards[0].name) > -1, "export includes the cards");
  ok(lastBlob.indexOf("Which looks like:") > -1, "export carries the polished text, not the draft");
  ok(lastBlob.indexOf("pi_test_1") > -1, "export carries the payment ID");
  ok(lastBlob.split("\r\n").length === 6, "CSV has a header plus one line per order");
  ok(lastBlob.indexOf("**Core Message**") > -1, "export includes the full reading text");

  /* ---------- delete keeps the rest ---------- */
  el("ordersWrap")._h.click({ target: { getAttribute: k => (k === "data-del" ? first.id : null) } });
  const after = JSON.parse(store["cmAlignOrders.v1"] || "[]");
  ok(after.length === 4 && after.map(o => o.id).indexOf(first.id) === -1, "deleting one order leaves the rest");

  /* ---------- manual rewrite button ---------- */
  const before = calls.filter(c => c.url.indexOf("/api/rewrite") === 0).length;
  rewriteMode = "ok";
  el("rewriteBtn")._h.click();
  await flush();
  ok(calls.filter(c => c.url.indexOf("/api/rewrite") === 0).length === before + 1, "the Rewrite button re-runs the pass");

  /* ---------- 5. checkout configured off on the server falls back, marked unpaid ---------- */
  configMode = "on";
  checkoutMode = "off";
  global.window.location.search = "";
  loadApp();
  await flush();
  takeOrder("Ada Cole", "ada@example.com", "situation", "money", "Is now a fair time to raise my rate?");
  await flush();

  list = JSON.parse(store["cmAlignOrders.v1"] || "[]");
  const last = list[list.length - 1];
  ok(list.length === 5, "a refused checkout still logs the reading (got " + list.length + ")");
  ok(last.paid === false, "a refused checkout is never marked paid");
  ok(el("payBanner").hidden === false && el("payBanner").innerHTML.indexOf("nothing was charged") > -1,
     "the page says plainly that nothing was charged, got: " + el("payBanner").innerHTML);
  ok(el("receipt").innerHTML.indexOf("unpaid draft") > -1, "the receipt says the reading is unpaid");

  console.log("\n" + (fails === 0 ? "ALL PASS" : fails + " FAILURES") + " — " + checks + " checks");
  process.exit(fails === 0 ? 0 : 1);
})();

function e2Count() {
  return JSON.parse(store["cmAlignOrders.v1"] || "[]").length;
}
