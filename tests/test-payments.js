// Card payments end-to-end: mock Stripe REST API -> server.js -> order log.
// Checks that nothing is delivered until Stripe says the money arrived, that the
// amount is decided server-side, and that a paid order survives a restart.
// Run: node tests/test-payments.js
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log("FAIL: " + msg); } }

const SECRET = "sk_test_mock_secret_value";
const WEBHOOK_SECRET = "whsec_mock_secret";
const CM = require("../files/engine.js");

/* ---------- mock Stripe ---------- */
const sessions = {};
let sessionCount = 0;
let lastParams = null;

const stripe = http.createServer((req, res) => {
  let body = "";
  req.on("data", c => (body += c));
  req.on("end", () => {
    const u = new URL(req.url, "http://mock");
    const send = (code, obj) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(obj));
    };

    if ((req.headers.authorization || "") !== "Bearer " + SECRET) {
      return send(401, { error: { message: "Invalid API Key provided" } });
    }

    if (req.method === "POST" && u.pathname === "/v1/checkout/sessions") {
      const p = new URLSearchParams(body);
      const params = {
        mode: p.get("mode"),
        unit: p.get("line_items[0][price_data][unit_amount]"),
        currency: p.get("line_items[0][price_data][currency]"),
        name: p.get("line_items[0][price_data][product_data][name]"),
        description: p.get("line_items[0][price_data][product_data][description]"),
        success: p.get("success_url"),
        cancel: p.get("cancel_url"),
        email: p.get("customer_email"),
        orderId: p.get("metadata[order_id]"),
        tier: p.get("metadata[tier]"),
        ref: p.get("client_reference_id")
      };
      if (params.mode !== "payment" || !params.unit || !params.success || !params.email) {
        return send(400, { error: { message: "missing required param" } });
      }
      lastParams = params;
      const id = "cs_test_" + (++sessionCount);
      sessions[id] = {
        id: id,
        object: "checkout.session",
        status: "complete",
        payment_status: "unpaid",
        amount_total: Number(params.unit),
        currency: params.currency,
        customer_email: params.email,
        customer_details: { email: params.email },
        payment_intent: "pi_" + sessionCount,
        metadata: { order_id: params.orderId, tier: params.tier },
        client_reference_id: params.ref
      };
      return send(200, Object.assign({
        url: "https://checkout.stripe.test/c/pay/" + id
      }, sessions[id]));
    }

    if (req.method === "GET" && u.pathname.indexOf("/v1/checkout/sessions/") === 0) {
      const id = decodeURIComponent(u.pathname.split("/").pop());
      if (!sessions[id]) return send(404, { error: { message: "No such checkout.session: " + id } });
      return send(200, sessions[id]);
    }

    return send(404, { error: { message: "no such endpoint" } });
  });
});

function post(port, pathname, payload, headers) {
  return new Promise((resolve, reject) => {
    const data = typeof payload === "string" ? payload : JSON.stringify(payload);
    const req = http.request({
      host: "127.0.0.1", port: port, path: pathname, method: "POST",
      headers: Object.assign({ "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) }, headers || {})
    }, res => {
      let body = "";
      res.on("data", c => (body += c));
      res.on("end", () => {
        let parsed = null;
        try { parsed = JSON.parse(body); } catch (e) { }
        resolve({ status: res.statusCode, body: parsed, raw: body });
      });
    });
    req.on("error", reject);
    req.end(data);
  });
}

function get(port, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: port, path: pathname, method: "GET" }, res => {
      let body = "";
      res.on("data", c => (body += c));
      res.on("end", () => {
        let parsed = null;
        try { parsed = JSON.parse(body); } catch (e) { }
        resolve({ status: res.statusCode, body: parsed, raw: body });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

function startServer(port, env) {
  const child = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    cwd: path.join(__dirname, ".."),
    env: Object.assign({}, process.env, { PORT: String(port) }, env),
    stdio: ["ignore", "pipe", "pipe"]
  });
  return new Promise((resolve, reject) => {
    let out = "";
    const timer = setTimeout(() => reject(new Error("server did not start: " + out)), 8000);
    child.stdout.on("data", d => {
      out += d.toString();
      if (out.indexOf("listening") > -1) { clearTimeout(timer); resolve(child); }
    });
    child.stderr.on("data", d => { out += d.toString(); });
    child.on("exit", c => { if (c !== 0) { clearTimeout(timer); reject(new Error("server exited " + c + ": " + out)); } });
  });
}

function sign(payload, secret, t) {
  const stamp = t || Math.floor(Date.now() / 1000);
  const h = crypto.createHmac("sha256", secret).update(stamp + "." + payload).digest("hex");
  return "t=" + stamp + ",v1=" + h;
}

const ORDER = {
  name: "Maya Okafor",
  email: "maya@example.com",
  question: "Should I say yes to moving in with him?",
  tier: "situation",
  category: "love"
};

(async function () {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cm-align-pay-"));
  const stripePort = await new Promise(r => stripe.listen(0, "127.0.0.1", () => r(stripe.address().port)));

  const env = {
    STRIPE_SECRET_KEY: SECRET,
    STRIPE_PUBLISHABLE_KEY: "pk_test_mock",
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_API_BASE: "http://127.0.0.1:" + stripePort,
    PUBLIC_URL: "https://cm-align.test",
    CM_DATA_DIR: dataDir,
    LLM_API_KEY: ""
  };
  const port = 3210;
  let child = await startServer(port, env);

  try {
    /* ---------- what the browser is told ---------- */
    let cfg = await get(port, "/api/config");
    ok(cfg.status === 200, "config answers 200");
    ok(cfg.body && cfg.body.payments && cfg.body.payments.on === true, "config says card payments are on");
    ok(cfg.body.payments.mode === "test", "config knows this is test mode");
    ok(cfg.body.payments.publishable === "set", "config reports the publishable key is set");
    ok(cfg.body.payments.prices.situation === 25, "config carries the tier prices");
    ok(cfg.raw.indexOf(SECRET) === -1 && cfg.raw.indexOf("sk_test") === -1, "config never exposes the secret key");

    let health = await get(port, "/health");
    ok(health.body.payments === "test", "health reports payments test mode");
    ok(health.raw.indexOf(SECRET) === -1, "health never exposes the secret key");

    /* ---------- opening a checkout ---------- */
    let res = await post(port, "/api/checkout", ORDER);
    ok(res.status === 200, "checkout opens, got " + res.status);
    ok(res.body && res.body.ok === true && typeof res.body.url === "string", "checkout returns a hosted page URL");
    ok(res.body.url.indexOf("checkout.stripe.test") > -1, "checkout URL is Stripe's own page");
    ok(res.body.amountCents === 2500, "situation costs 2500 cents, got " + res.body.amountCents);
    ok(/^CMA-\d{6}-\d{3}$/.test(res.body.orderId), "the server assigns the order ID, got " + res.body.orderId);

    ok(lastParams.unit === "2500", "the amount sent to Stripe is the server's price");
    ok(lastParams.currency === "usd", "it charges in usd");
    ok(lastParams.mode === "payment", "it is a one-off payment, not a subscription");
    ok(lastParams.success === "https://cm-align.test/?paid=1&session_id={CHECKOUT_SESSION_ID}",
      "Stripe is told where to return the buyer, with the session placeholder intact: " + lastParams.success);
    ok(lastParams.cancel === "https://cm-align.test/?canceled=1", "cancelling comes back to the app");
    ok(lastParams.email === "maya@example.com", "the receipt email is the client's");
    ok(lastParams.orderId === res.body.orderId, "the order ID is attached to the payment");
    ok(/Situation — 6 cards/.test(lastParams.name), "the line item names the tier, got " + lastParams.name);

    const orderId = res.body.orderId;
    const sessionId = Object.keys(sessions)[0];

    /* the browser cannot choose its own price */
    res = await post(port, "/api/checkout", Object.assign({}, ORDER, { price: 1, amountCents: 1, tier: "deep" }));
    ok(res.status === 200 && res.body.amountCents === 4500,
      "a price sent by the browser is ignored; deep is 4500 cents, got " + res.body.amountCents);
    ok(lastParams.unit === "4500", "Stripe is asked for the server price, not the browser's");
    const deepSession = Object.keys(sessions)[1];

    /* follow-up discount comes off the server's price too */
    res = await post(port, "/api/checkout", Object.assign({}, ORDER, { tier: "quick", followup: true }));
    ok(res.body.amountCents === 800, "follow-up Quick is 800 cents, got " + res.body.amountCents);
    const quickSession = Object.keys(sessions)[2];

    /* validation stays server-side */
    res = await post(port, "/api/checkout", Object.assign({}, ORDER, { email: "nope" }));
    ok(res.status === 400 && res.body.errors.length > 0, "a bad email is rejected before Stripe is called");
    res = await post(port, "/api/checkout", Object.assign({}, ORDER, { tier: "legendary" }));
    ok(res.status === 400, "an unknown tier is rejected");
    res = await post(port, "/api/checkout", Object.assign({}, ORDER, { question: "hi" }));
    ok(res.status === 400, "a question that is too short is rejected");

    /* ---------- nothing is delivered before payment ---------- */
    res = await get(port, "/api/fulfill?session_id=" + sessionId);
    ok(res.status === 402, "an unpaid checkout is refused with 402, got " + res.status);
    ok(!(res.body && res.body.order), "an unpaid checkout returns no reading");

    res = await get(port, "/api/fulfill?session_id=cs_test_does_not_exist");
    ok(res.status === 404, "an unknown checkout is a 404, got " + res.status);
    ok(!(res.body && res.body.order), "an unknown checkout returns no reading");

    res = await get(port, "/api/fulfill");
    ok(res.status === 400, "fulfil without a session id is a 400");

    /* ---------- paid: the reading is written and returned ---------- */
    sessions[sessionId].payment_status = "paid";
    res = await get(port, "/api/fulfill?session_id=" + sessionId);
    ok(res.status === 200, "a paid checkout is fulfilled, got " + res.status);
    const order = res.body && res.body.order;
    ok(!!order, "a paid checkout returns the order");
    ok(order.id === orderId, "it is the same order that was opened at checkout");
    ok(order.status === "paid", "the order is marked paid");
    ok(order.paid === true, "the order carries the paid flag the receipt reads");
    ok(order.paidAt && order.paidAt.length > 10, "the payment time is recorded");
    ok(order.sessionId === sessionId, "the Stripe session is recorded on the order");
    ok(order.paymentIntent === sessions[sessionId].payment_intent, "the payment intent is recorded on the order");
    ok(order.price === 25, "the order keeps its price");
    ok(typeof order.reading === "string" && order.reading.length > 400, "the reading text is written");
    ok(order.reading.indexOf("**Core Message**") > -1, "the reading has the required sections");
    ok(order.reading.indexOf(ORDER.question) > -1, "the reading answers the question that was asked");
    ok(order.cards.length === 6, "six cards were drawn, got " + (order.cards ? order.cards.length : "none"));
    ok(order.cards.every(c => c.name && c.position && typeof c.reversed === "boolean"),
      "every card keeps its name, position and orientation");
    ok(order.wordCount > 0 && order.wordCount <= order.limit, "the reading is inside the tier word limit");
    ok(order.stop === false, "an ordinary question is not routed to crisis protocol");

    const replay = CM.draw("situation", order.id).map(c => c.name + (c.reversed ? "R" : "U")).join(",");
    ok(replay === order.cards.map(c => c.name + (c.reversed ? "R" : "U")).join(","),
      "the cards are reproducible from the order ID");

    /* idempotent: reloading after payment must not charge or rewrite again */
    const again = await get(port, "/api/fulfill?session_id=" + sessionId);
    ok(again.status === 200 && again.body.order.reading === order.reading, "reloading returns the same reading");
    ok(again.body.order.paidAt === order.paidAt, "reloading does not create a second payment");

    /* ---------- an amount that does not match is held back ---------- */
    sessions[deepSession].payment_status = "paid";
    sessions[deepSession].amount_total = 100;
    res = await get(port, "/api/fulfill?session_id=" + deepSession);
    ok(res.status === 409, "an amount that does not match the order is refused, got " + res.status);
    ok(!(res.body && res.body.order), "an amount mismatch delivers no reading");

    res = await get(port, "/api/fulfill?session_id=" + quickSession);
    ok(res.status === 402, "the third checkout is still unpaid and stays locked");

    /* ---------- the webhook delivers when the tab never comes back ---------- */
    sessions[quickSession].payment_status = "paid";
    const event = JSON.stringify({
      id: "evt_1", type: "checkout.session.completed",
      data: { object: { id: quickSession, object: "checkout.session" } }
    });

    res = await post(port, "/api/stripe-webhook", event, {
      "Content-Type": "application/json",
      "Stripe-Signature": sign(event, WEBHOOK_SECRET)
    });
    ok(res.status === 200 && res.body.received === true, "a signed webhook is accepted, got " + res.status);

    res = await get(port, "/api/fulfill?session_id=" + quickSession);
    ok(res.status === 200 && res.body.order.status === "paid", "the webhook wrote the reading without the buyer returning");
    ok(res.body.order.price === 8, "the webhook keeps the discounted follow-up price");
    const webhookReading = res.body.order.reading;

    res = await post(port, "/api/stripe-webhook", event, {
      "Content-Type": "application/json",
      "Stripe-Signature": sign(event, WEBHOOK_SECRET)
    });
    ok(res.status === 200, "a repeated webhook is accepted and ignored");
    res = await get(port, "/api/fulfill?session_id=" + quickSession);
    ok(res.body.order.reading === webhookReading, "a repeated webhook does not rewrite the reading");

    /* ---------- a forged webhook is refused ---------- */
    res = await post(port, "/api/stripe-webhook", event, {
      "Content-Type": "application/json",
      "Stripe-Signature": sign(event, "whsec_wrong")
    });
    ok(res.status === 400 && res.body.error === "bad_signature", "a webhook signed with the wrong secret is refused");

    const stale = JSON.stringify({ id: "evt_2", type: "checkout.session.completed", data: { object: { id: sessionId } } });
    res = await post(port, "/api/stripe-webhook", stale, {
      "Content-Type": "application/json",
      "Stripe-Signature": sign(stale, WEBHOOK_SECRET, Math.floor(Date.now() / 1000) - 4000)
    });
    ok(res.status === 400, "an old webhook outside the tolerance is refused");

    res = await post(port, "/api/stripe-webhook", event, { "Content-Type": "application/json" });
    ok(res.status === 400, "a webhook with no signature is refused");

    /* ---------- the paid order survives a restart ---------- */
    child.kill();
    await new Promise(r => setTimeout(r, 250));
    child = await startServer(port, env);
    res = await get(port, "/api/fulfill?session_id=" + sessionId);
    ok(res.status === 200 && res.body.order.id === orderId, "a paid order survives a server restart");
    ok(res.body.order.reading.length === order.reading.length, "the stored reading is unchanged after a restart");

    const cfgAgain = await get(port, "/api/config");
    ok(cfgAgain.body.payments.on === true, "the restarted server still knows payments are on");

    /* ---------- without a key, nothing can be charged ---------- */
    const bareEnv = Object.assign({}, env, { STRIPE_SECRET_KEY: "", STRIPE_WEBHOOK_SECRET: "" });
    const bare = await startServer(3211, bareEnv);
    try {
      const noKey = await get(3211, "/api/config");
      ok(noKey.body.payments.on === false, "with no key, config says payments are off");

      const blocked = await post(3211, "/api/checkout", ORDER);
      ok(blocked.status === 503 && blocked.body.error === "payments_off", "with no key, checkout refuses with 503");
      ok(!blocked.body.url, "with no key, no payment link is handed out");

      const locked = await get(3211, "/api/fulfill?session_id=" + sessionId);
      ok(locked.status === 503, "with no key, fulfilment refuses too");

      const hook = await post(3211, "/api/stripe-webhook", event, { "Content-Type": "application/json" });
      ok(hook.status === 503 && hook.body.error === "webhook_off", "with no webhook secret, webhooks are refused");

      const page = await get(3211, "/");
      ok(page.status === 200 && /CM Align/.test(page.raw), "the app still serves with payments off");
    } finally {
      bare.kill();
    }

    /* ---------- the store never leaks the secret ---------- */
    const stored = fs.readFileSync(path.join(dataDir, "orders.json"), "utf8");
    ok(stored.indexOf(SECRET) === -1, "the order log holds no secret key");
    ok(stored.indexOf(ORDER.question) > -1, "the order log keeps the question");
    ok(JSON.parse(stored).filter(o => o.status === "paid").length === 2, "two orders are recorded as paid");
  } finally {
    child.kill();
    stripe.close();
  }

  console.log("\n" + (fails === 0 ? "ALL PASS" : fails + " FAILURES") + " — " + checks + " checks");
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error("TEST ERROR:", e.message); process.exit(1); });
