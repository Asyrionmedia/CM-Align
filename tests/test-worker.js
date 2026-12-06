// The hosted build, tested the way it will run: the real Worker bundle inside
// Cloudflare's workerd (via wrangler dev), with real local D1, WebCrypto webhook
// checks, and a mock Stripe + model endpoint.
// Run: node tests/test-worker.js
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { build } = require("../deploy/build.js");
const { GOOD: SKY_GOOD, NO_TIME: SKY_NO_TIME } = require("./test-sky-text.js");

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log("FAIL: " + msg); } }

const SECRET = "sk_test_mock_secret_value";
const WEBHOOK_SECRET = "whsec_mock_secret";
const PORT = 8799;
const BASE = "http://127.0.0.1:" + PORT;

/* ---------- mock Stripe + model provider ---------- */
const sessions = {};
let sessionCount = 0;
let lastParams = null;
let skyMode = "good";
let skyCalls = 0;
const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", c => (body += c));
  req.on("end", () => {
    const u = new URL(req.url, "http://mock");
    const send = (code, obj) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(obj));
    };

    if (u.pathname === "/control/pay") {
      const s = sessions[u.searchParams.get("id")];
      if (!s) return send(404, { error: "no session" });
      s.payment_status = "paid";
      return send(200, { ok: true });
    }

    if (u.pathname === "/control/sky") {
      skyMode = u.searchParams.get("mode") || "good";
      return send(200, { ok: true, mode: skyMode });
    }

    if (u.pathname === "/llm/chat/completions") {
      let parsed = {};
      try { parsed = JSON.parse(body); } catch (e) { parsed = {}; }
      const sys = parsed.messages && parsed.messages[0] ? String(parsed.messages[0].content) : "";
      if (sys.indexOf("CM Align astrology interpretations") > -1) {
        skyCalls++;
        if (skyMode === "bad") {
          return send(200, { choices: [{ message: { content: "**Core Message**\nThe universe decides for you." } }] });
        }
        const user = parsed.messages[1] ? String(parsed.messages[1].content) : "";
        return send(200, { choices: [{ message: { content: /"rising"/.test(user) ? SKY_GOOD : SKY_NO_TIME } }] });
      }
      return send(200, { choices: [{ message: { content: "too short to pass the checks" } }] });
    }

    if ((req.headers.authorization || "") !== "Bearer " + SECRET) {
      return send(401, { error: { message: "Invalid API Key provided" } });
    }

    if (req.method === "POST" && u.pathname === "/v1/checkout/sessions") {
      const p = new URLSearchParams(body);
      const params = {
        mode: p.get("mode"),
        unit: p.get("line_items[0][price_data][unit_amount]"),
        currency: p.get("line_items[0][price_data][currency]"),
        success: p.get("success_url"),
        email: p.get("customer_email"),
        orderId: p.get("metadata[order_id]"),
        tier: p.get("metadata[tier]")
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
        client_reference_id: params.orderId
      };
      return send(200, Object.assign({ url: "https://checkout.stripe.test/c/pay/" + id }, sessions[id]));
    }

    if (req.method === "GET" && u.pathname.indexOf("/v1/checkout/sessions/") === 0) {
      const id = decodeURIComponent(u.pathname.split("/").pop());
      if (!sessions[id]) return send(404, { error: { message: "No such checkout.session: " + id } });
      return send(200, sessions[id]);
    }

    return send(404, { error: { message: "no such endpoint" } });
  });
});

async function call(method, pathname, payload, headers) {
  const init = { method, headers: Object.assign({}, headers || {}) };
  if (payload !== undefined) {
    init.body = typeof payload === "string" ? payload : JSON.stringify(payload);
    if (!init.headers["Content-Type"]) init.headers["Content-Type"] = "application/json";
  }
  const res = await fetch(BASE + pathname, init);
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch (e) { }
  return { status: res.status, body: parsed, raw: text, type: res.headers.get("content-type") || "" };
}

function sign(raw) {
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", WEBHOOK_SECRET).update(t + "." + raw).digest("hex");
  return "t=" + t + ",v1=" + sig;
}

function waitFor(url, ms) {
  const until = Date.now() + ms;
  return new Promise((resolve, reject) => {
    (function poll() {
      fetch(url).then(r => resolve(r)).catch(() => {
        if (Date.now() > until) return reject(new Error("server did not start"));
        setTimeout(poll, 500);
      });
    })();
  });
}

function logTail(file, lines) {
  try { return fs.readFileSync(file, "utf8").split("\n").slice(-lines).join("\n"); }
  catch (e) { return "(no log)"; }
}

(async function () {
  build();
  await new Promise(r => mock.listen(0, "127.0.0.1", r));
  const mockPort = mock.address().port;

  fs.writeFileSync(path.join(__dirname, "..", "deploy", ".dev.vars"), [
    "STRIPE_SECRET_KEY=" + SECRET,
    "STRIPE_PUBLISHABLE_KEY=pk_test_mock_value",
    "STRIPE_WEBHOOK_SECRET=" + WEBHOOK_SECRET,
    "STRIPE_API_BASE=http://127.0.0.1:" + mockPort,
    "LLM_API_KEY=test-llm-key",
    "LLM_BASE_URL=http://127.0.0.1:" + mockPort + "/llm",
    "LLM_MODEL=mock-model"
  ].join("\n") + "\n");

  const log = path.join(__dirname, "..", "deploy", "wrangler.log");
  const out = fs.openSync(log, "w");
  const wrangler = spawn(
    "npx", ["--yes", "wrangler@4", "dev", "--config", "wrangler.jsonc", "--port", String(PORT), "--ip", "127.0.0.1"],
    { cwd: path.join(__dirname, "..", "deploy"), detached: true, stdio: ["ignore", out, out] }
  );

  function stop() {
    try { process.kill(-wrangler.pid, "SIGTERM"); } catch (e) { }
  }
  process.on("exit", stop);

  try {
    await waitFor(BASE + "/health", 120000);
  } catch (e) {
    console.log("FAIL: the Worker never came up");
    console.log(logTail(log, 40));
    stop();
    process.exit(1);
  }

  try {
    /* ---------- the site itself ---------- */
    const page = await call("GET", "/");
    ok(page.status === 200, "home page answers 200");
    ok(/text\/html/.test(page.type), "home page is HTML");
    ok(page.raw.indexOf("CM Align") !== -1, "home page is the real app");
    ok(page.raw.indexOf("payNote") !== -1, "home page carries the payment note");

    const js = await call("GET", "/app.js");
    ok(js.status === 200 && /javascript/.test(js.type), "app.js is served as JavaScript");

    const missingApi = await call("GET", "/api/nope");
    ok(missingApi.status === 404 && missingApi.body && missingApi.body.error === "not_found", "unknown API path is a JSON 404");

    /* ---------- config ---------- */
    const cfg = await call("GET", "/api/config");
    ok(cfg.status === 200, "config answers 200");
    ok(cfg.body.payments.on === true, "config says payments are on");
    ok(cfg.body.payments.mode === "test", "config reports test mode for a test key");
    ok(cfg.body.payments.webhook === "set", "config reports the webhook secret");
    ok(cfg.body.payments.prices.situation === 25, "config reports the Situation price");
    ok(cfg.raw.indexOf(SECRET) === -1 && cfg.raw.indexOf(WEBHOOK_SECRET) === -1, "config leaks no secret");

    /* ---------- checkout ---------- */
    const bad = await call("POST", "/api/checkout", { name: "A", email: "nope", question: "hi", tier: "deep" });
    ok(bad.status === 400, "invalid order is rejected");
    ok(bad.body.errors.length >= 3, "invalid order lists what is wrong");

    const buy = await call("POST", "/api/checkout", {
      name: "Dana Reed", email: "dana@example.com", tier: "situation", category: "love",
      question: "Does this relationship have a future I can trust?", followup: false,
      amountCents: 1, price: 1
    });
    ok(buy.status === 200, "checkout opens");
    ok(typeof buy.body.url === "string" && buy.body.url.indexOf("checkout.stripe") !== -1, "checkout returns a Stripe URL");
    ok(/^CMA-\d{6}-\d{3}$/.test(buy.body.orderId), "order id has the expected shape");
    ok(buy.body.amountCents === 2500, "the server price is used, not the browser's");
    ok(lastParams.unit === "2500", "Stripe was asked for 2500 cents");
    ok(lastParams.success.indexOf(BASE + "/?paid=1&session_id=") === 0, "Stripe returns the buyer to this origin");
    ok(lastParams.orderId === buy.body.orderId, "the session is tied to the order id");

    const firstSession = "cs_test_1";
    const unpaid = await call("GET", "/api/fulfill?session_id=" + firstSession);
    ok(unpaid.status === 402, "an unpaid checkout delivers no reading");
    ok(!unpaid.body.order, "an unpaid checkout returns no order body");

    /* ---------- paid delivery ---------- */
    await fetch("http://127.0.0.1:" + mockPort + "/control/pay?id=" + firstSession);
    const paid = await call("GET", "/api/fulfill?session_id=" + firstSession);
    ok(paid.status === 200, "a paid checkout delivers the reading");
    ok(paid.body.order.paid === true, "the delivered order is marked paid");
    ok(paid.body.order.paidAmountCents === 2500, "the paid amount is recorded");
    ok(typeof paid.body.order.reading === "string" && paid.body.order.reading.length > 800, "the reading has real text");
    ok(paid.body.order.cards.length === 6, "Situation draws six cards");
    ok(paid.body.order.wordCount > 0 && paid.body.order.wordCount <= 600, "the reading fits the tier word limit");
    ok(paid.body.order.paymentIntent === "pi_1", "the payment intent is recorded");

    const again = await call("GET", "/api/fulfill?session_id=" + firstSession);
    ok(again.status === 200 && again.body.order.id === paid.body.order.id, "reloading does not make a second order");
    ok(again.body.order.reading === paid.body.order.reading, "reloading returns the same reading");

    const unknown = await call("GET", "/api/fulfill?session_id=cs_test_nope");
    ok(unknown.status === 404, "an unknown checkout is a 404");

    /* ---------- webhook ---------- */
    const buy2 = await call("POST", "/api/checkout", {
      name: "Sam Okafor", email: "sam@example.com", tier: "quick", category: "work",
      question: "Should I take the new job offer on the table?", followup: true
    });
    ok(buy2.status === 200 && buy2.body.amountCents === 800, "the follow-up discount is applied server-side");

    const session2 = "cs_test_2";
    await fetch("http://127.0.0.1:" + mockPort + "/control/pay?id=" + session2);
    const event = JSON.stringify({
      id: "evt_1", type: "checkout.session.completed",
      data: { object: { id: session2, object: "checkout.session" } }
    });

    const noSig = await call("POST", "/api/stripe-webhook", event, { "Content-Type": "application/json" });
    ok(noSig.status === 400 && noSig.body.error === "bad_signature", "an unsigned webhook is rejected");

    const badSig = await call("POST", "/api/stripe-webhook", event, {
      "Content-Type": "application/json", "Stripe-Signature": "t=" + Math.floor(Date.now() / 1000) + ",v1=deadbeef"
    });
    ok(badSig.status === 400, "a wrong signature is rejected");

    const staleT = Math.floor(Date.now() / 1000) - 4000;
    const staleSig = "t=" + staleT + ",v1=" +
      crypto.createHmac("sha256", WEBHOOK_SECRET).update(staleT + "." + event).digest("hex");
    const stale = await call("POST", "/api/stripe-webhook", event, {
      "Content-Type": "application/json", "Stripe-Signature": staleSig
    });
    ok(stale.status === 400, "an old signature is rejected");

    const good = await call("POST", "/api/stripe-webhook", event, {
      "Content-Type": "application/json", "Stripe-Signature": sign(event)
    });
    ok(good.status === 200, "a properly signed webhook is accepted");

    const afterHook = await call("GET", "/api/fulfill?session_id=" + session2);
    ok(afterHook.status === 200 && afterHook.body.order.paid === true, "the webhook delivered the paid reading");
    ok(afterHook.body.order.cards.length === 3, "Quick draws three cards");

    /* ---------- rewrite pass ---------- */
    const rewrite = await call("POST", "/api/rewrite", {
      draft: "**The Read:** something", tier: "quick", confidence: "Leaning yes"
    });
    ok(rewrite.status === 200, "the rewrite pass answers");
    ok(rewrite.body.ok === false && rewrite.body.rewritten === false, "a rewrite that fails the checks is thrown away");

    /* ---------- My Sky reading ---------- */
    const skyPlacements = { sun: "Pisces", moon: "Libra", rising: "Capricorn" };
    await fetch("http://127.0.0.1:" + mockPort + "/control/sky?mode=good");
    skyCalls = 0;
    const sky = await call("POST", "/api/sky-reading", { placements: skyPlacements });
    ok(sky.status === 200 && sky.body.ok === true, "the sky reading is generated, got " + sky.status + " " + sky.raw.slice(0, 120));
    ok(sky.body.reading === SKY_GOOD, "the checked reading is returned as written");
    ok(sky.body.tier === "snapshot", "the tier is chosen server-side");
    ok(sky.body.entryIds.length === 3, "the entry ids come back with the reading");
    ok(sky.body.libraryVersions.length > 0, "the library version comes back with the reading");
    ok(sky.body.styleVersion === "1.0.0", "the style version comes back with the reading");
    ok(skyCalls === 1, "the model was called once, got " + skyCalls);

    const saved = await call("GET", "/api/sky-reading/" + sky.body.id);
    ok(saved.status === 200 && saved.body.record.text === SKY_GOOD, "the saved reading comes back by id");
    ok(saved.body.record.placements.planets.sun === "Pisces", "the saved record holds the placements");
    ok(saved.body.record.entryIds.length === 3 && saved.body.record.libraryVersions.length > 0,
      "the saved record holds the entry ids and the library version");
    ok(saved.body.record.status === "ready" && saved.body.record.words > 0, "the saved record is a finished reading");

    const missingReading = await call("GET", "/api/sky-reading/SKR-nope");
    ok(missingReading.status === 404, "an unknown reading id is a 404");

    const skyBadTier = await call("POST", "/api/sky-reading", { placements: skyPlacements, tier: "weekend" });
    ok(skyBadTier.status === 400 && skyBadTier.body.error === "bad_tier", "an unknown sky tier is a 400");

    // no birth time: the angles are never sent, and the reading still comes back
    skyCalls = 0;
    const skyNoTime = await call("POST", "/api/sky-reading", {
      placements: { sun: "Pisces", moon: "Libra", rising: "Capricorn", houses: { sun: 9 }, unknownTime: true }
    });
    ok(skyNoTime.status === 200 && skyNoTime.body.ok === true, "a reading works without a birth time");
    ok(skyNoTime.body.tier === "snapshot", "without a birth time the tier stays at snapshot");
    ok(skyNoTime.body.entryIds.indexOf("natal.rising.capricorn") === -1, "the rising entry is left out");

    // the model keeps breaking the rules: entries come back, the reading does not
    await fetch("http://127.0.0.1:" + mockPort + "/control/sky?mode=bad");
    skyCalls = 0;
    const skyFailed = await call("POST", "/api/sky-reading", { placements: skyPlacements });
    ok(skyFailed.status === 200 && skyFailed.body.ok === false && skyFailed.body.error === "validation",
      "a reading that fails the checks twice is not used");
    ok(skyFailed.body.entries.length === 3, "the placement entries are shown instead");
    ok(!skyFailed.body.reading && skyFailed.body.reasons.length > 0, "no reading text, with reasons");
    ok(skyCalls === 2, "it retried exactly once, got " + skyCalls);
    const failedRecord = await call("GET", "/api/sky-reading/" + skyFailed.body.id);
    ok(failedRecord.body.record.status === "failed" && failedRecord.body.record.text === "",
      "the failure is saved with its reasons");
    await fetch("http://127.0.0.1:" + mockPort + "/control/sky?mode=good");

    const health = await call("GET", "/health");
    ok(health.body.payments === "test", "health reports payment mode");
    ok(health.raw.indexOf(SECRET) === -1, "health leaks no secret");

    const notAllowed = await call("POST", "/");
    ok(notAllowed.status === 405, "a non-GET page request is refused");
  } catch (e) {
    fails++;
    console.log("FAIL: unexpected error — " + e.message);
    console.log(logTail(log, 30));
  }

  stop();
  mock.close();
  console.log(fails ? "\n" + fails + " FAILED of " + checks : "\nALL PASS — " + checks + " checks");
  process.exit(fails ? 1 : 0);
})();
