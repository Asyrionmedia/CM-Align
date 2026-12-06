#!/usr/bin/env node
/* CM Align — local static server, the rewrite pass, and card payment.
   Every key lives here, never in the browser.

   The hosted deployment runs the same logic in worker-main.js; prices, order
   assembly and the rewrite pass live in pricing.js and rewrite.js so both
   runtimes decide things the same way.

   Rewrite pass, works with any OpenAI-compatible endpoint:
     LLM_API_KEY   required
     LLM_BASE_URL  default https://api.openai.com/v1
     LLM_MODEL     default gpt-4o-mini

   Card payment through Stripe Checkout:
     STRIPE_SECRET_KEY      sk_test_… / sk_live_…   required to charge
     STRIPE_PUBLISHABLE_KEY pk_test_… / pk_live_…   optional
     STRIPE_WEBHOOK_SECRET  whsec_…                  optional but recommended
     PUBLIC_URL             where Stripe returns the buyer, e.g. https://cm-align.com

   Run: node server.js        (PORT env, default 3000)
*/
const http = require("http");
const fs = require("fs");
const path = require("path");

const ENGINE = require("./files/engine.js");
const PAY = require("./payments.js");
const STORE = require("./orders-store.js");
const PRICING = require("./pricing.js");
const REWRITE = require("./rewrite.js");
const SKY = require("./sky-reading.js");
const SKY_STORE = require("./sky-store.js");

const PORT = Number(process.env.PORT || 3000);
const ROOT = path.join(__dirname, "files");
const KEY = process.env.LLM_API_KEY || "";
const BASE = (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
const MODEL = process.env.LLM_MODEL || "gpt-4o-mini";
const MAX_BODY = 200 * 1024;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};

function json(res, code, body) {
  const s = JSON.stringify(body);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(s);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0, chunks = [];
    req.on("data", c => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error("body too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); }
      catch (e) { reject(new Error("invalid JSON")); }
    });
    req.on("error", reject);
  });
}

function readRaw(req) {
  return new Promise((resolve, reject) => {
    let size = 0, chunks = [];
    req.on("data", c => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error("body too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function originOf(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, "");
  const host = req.headers["x-forwarded-host"] || req.headers.host || ("localhost:" + PORT);
  const proto = String(req.headers["x-forwarded-proto"] ||
    (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ? "http" : "https")).split(",")[0].trim();
  return proto + "://" + host;
}

function handleConfig(req, res) {
  const p = PAY.status();
  return json(res, 200, {
    ok: true,
    payments: {
      on: p.on, mode: p.mode, publishable: p.publishable, webhook: p.webhook,
      currency: "usd",
      prices: {
        quick: PRICING.PRICE_CENTS.quick / 100,
        situation: PRICING.PRICE_CENTS.situation / 100,
        deep: PRICING.PRICE_CENTS.deep / 100
      },
      followupOff: PRICING.FOLLOWUP_OFF_CENTS / 100
    }
  });
}

async function handleCheckout(req, res) {
  if (!PAY.configured()) {
    return json(res, 503, {
      ok: false,
      error: "payments_off",
      message: "Card payments are not configured. Start the server with STRIPE_SECRET_KEY to charge for readings."
    });
  }

  let body;
  try { body = await readJson(req); }
  catch (e) { return json(res, 400, { ok: false, error: "bad_request", message: e.message }); }

  const built = PRICING.buildOrder(body, STORE.nextId(STORE.all()));
  if (!built.ok) return json(res, 400, { ok: false, error: "bad_request", errors: built.errors });

  const order = built.order;
  STORE.upsert(order);

  try {
    const session = await PAY.createSession(order, originOf(req));
    order.sessionId = session.id;
    order.status = "checkout_open";
    STORE.upsert(order);
    console.log("[pay] " + order.id + " checkout opened for " + order.amountCents + "c (" + session.id + ")");
    return json(res, 200, {
      ok: true, orderId: order.id, url: session.url, amountCents: order.amountCents
    });
  } catch (e) {
    order.status = "checkout_failed";
    order.failure = e.message;
    STORE.upsert(order);
    console.error("[pay] checkout failed for " + order.id + ":", e.message);
    return json(res, 502, { ok: false, error: "stripe", message: e.message });
  }
}

/* Ask Stripe whether this checkout was paid, then — and only then — write the reading. */
async function fulfilSession(sessionId) {
  if (!PAY.configured()) return { status: 503, body: { ok: false, error: "payments_off" } };

  let session;
  try {
    session = await PAY.retrieveSession(sessionId);
  } catch (e) {
    return {
      status: e.status === 404 ? 404 : 502,
      body: { ok: false, error: "stripe", message: e.message }
    };
  }

  const orderId = (session.metadata && session.metadata.order_id) || session.client_reference_id || "";
  const order = (orderId && STORE.byId(orderId)) || STORE.bySession(session.id);
  if (!order) {
    return { status: 404, body: { ok: false, error: "unknown_order", message: "No order matches that checkout." } };
  }

  if (session.payment_status !== "paid") {
    STORE.upsert(order);
    return {
      status: 402,
      body: {
        ok: false, error: "unpaid",
        message: "Stripe has not recorded a completed payment for this checkout, so no reading was delivered."
      }
    };
  }

  if (typeof session.amount_total !== "number" || session.amount_total !== order.amountCents) {
    order.status = "amount_mismatch";
    STORE.upsert(order);
    console.error("[pay] " + order.id + " amount mismatch — Stripe " + session.amount_total +
      "c vs order " + order.amountCents + "c");
    return {
      status: 409,
      body: {
        ok: false, error: "amount_mismatch",
        message: "The amount Stripe recorded does not match this order, so the reading was held back."
      }
    };
  }

  if (!order.reading) {
    PRICING.composePaid(order);
    order.status = "paid";
    order.paid = true;
    order.paidAt = new Date().toISOString();
    order.sessionId = session.id;
    order.paymentIntent = typeof session.payment_intent === "string" ? session.payment_intent : "";
    order.paidAmountCents = session.amount_total;
    order.paidEmail = (session.customer_details && session.customer_details.email) || "";
    STORE.upsert(order);
    console.log("[pay] " + order.id + " paid " + (session.amount_total / 100) + " " +
      order.currency + " — reading written");
  }

  return { status: 200, body: { ok: true, order: order } };
}

async function handleFulfil(req, res, urlObj) {
  const sessionId = urlObj.searchParams.get("session_id") || "";
  if (!sessionId) return json(res, 400, { ok: false, error: "bad_request", message: "session_id is required" });
  const out = await fulfilSession(sessionId);
  return json(res, out.status, out.body);
}

async function handleWebhook(req, res) {
  if (!PAY.webhookConfigured()) {
    return json(res, 503, {
      ok: false, error: "webhook_off",
      message: "Set STRIPE_WEBHOOK_SECRET to accept payment webhooks."
    });
  }

  let raw;
  try { raw = await readRaw(req); }
  catch (e) { return json(res, 400, { ok: false, error: "bad_request", message: e.message }); }

  const verdict = PAY.verifyWebhook(raw, req.headers["stripe-signature"]);
  if (!verdict.ok) return json(res, 400, { ok: false, error: "bad_signature", message: verdict.reason });

  let event;
  try { event = JSON.parse(raw.toString("utf8") || "{}"); }
  catch (e) { return json(res, 400, { ok: false, error: "bad_request", message: "invalid JSON" }); }

  const type = String(event.type || "");
  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    const id = event.data && event.data.object && event.data.object.id;
    if (id) {
      const out = await fulfilSession(id);
      console.log("[pay] webhook " + type + " → " + id + " (" + out.status + ")");
      if (out.status >= 500) return json(res, 500, { ok: false, error: "fulfil_failed" });
    }
  }
  return json(res, 200, { received: true });
}

async function handleRewrite(req, res) {
  let body;
  try { body = await readJson(req); }
  catch (e) { return json(res, 400, { ok: false, error: "bad_request", message: e.message }); }

  const out = await REWRITE.runRewrite({ key: KEY, base: BASE, model: MODEL }, body);
  return json(res, out.status, out.body);
}

/* The style layer, the system prompt and every library, read once and kept. */
const SKY_LIBRARIES = ["cm_align_astrology_library_v1.json", "cm_align_astrology_library_v2.json",
  "cm_align_astrology_library_v3.json", "cm_align_astrology_library_v4.json",
  "cm_align_astrology_library_v5.json", "cm_align_astrology_library_v6.json",
  "cm_align_astrology_library_v8.json"];

let skyAssets = null;

function loadSkyAssets() {
  if (skyAssets) return skyAssets;
  const readFile = name => fs.readFileSync(path.join(ROOT, name), "utf8");
  skyAssets = {
    style: JSON.parse(readFile("cm_align_astrology_style_v1.json")),
    prompt: readFile("cm_align_astrology_system_prompt.txt"),
    libraries: SKY_LIBRARIES.map(name => JSON.parse(readFile(name)))
  };
  return skyAssets;
}

async function handleSky(req, res) {
  let body;
  try { body = await readJson(req); }
  catch (e) { return json(res, 400, { ok: false, error: "bad_request", message: e.message }); }

  const out = await SKY.runReading({
    key: KEY, base: BASE, model: MODEL,
    assets: loadSkyAssets(),
    store: record => SKY_STORE.upsert(record)
  }, body);
  return json(res, out.status, out.body);
}

function handleSkyRead(res, id) {
  const record = SKY_STORE.byId(decodeURIComponent(id || ""));
  if (!record) return json(res, 404, { ok: false, error: "not_found", message: "No saved reading with that id." });
  return json(res, 200, { ok: true, record: record });
}

function serveStatic(req, res) {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  let rel = url === "/" ? "/index.html" : url;
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) return json(res, 403, { error: "forbidden" });

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const parsed = new URL(req.url || "/", "http://localhost");
  const url = parsed.pathname;

  if (url === "/api/config") {
    return handleConfig(req, res);
  }

  if (url === "/api/checkout" && req.method === "POST") {
    handleCheckout(req, res).catch(e => {
      console.error("[pay]", e.message);
      json(res, 500, { ok: false, error: "server", message: e.message });
    });
    return;
  }

  if (url === "/api/fulfill" && req.method === "GET") {
    handleFulfil(req, res, parsed).catch(e => {
      console.error("[pay]", e.message);
      json(res, 500, { ok: false, error: "server", message: e.message });
    });
    return;
  }

  if ((url === "/api/stripe-webhook" || url === "/api/webhook") && req.method === "POST") {
    handleWebhook(req, res).catch(e => {
      console.error("[pay]", e.message);
      json(res, 500, { ok: false, error: "server", message: e.message });
    });
    return;
  }

  if (url === "/api/rewrite" && req.method === "POST") {
    handleRewrite(req, res).catch(e => {
      console.error("[rewrite]", e.message);
      json(res, 500, { ok: false, error: "server", message: e.message });
    });
    return;
  }

  if (url === "/api/sky-reading" && req.method === "POST") {
    handleSky(req, res).catch(e => {
      console.error("[sky]", e.message);
      json(res, 500, { ok: false, error: "server", message: e.message });
    });
    return;
  }

  if (url.indexOf("/api/sky-reading/") === 0 && req.method === "GET") {
    return handleSkyRead(res, url.slice("/api/sky-reading/".length));
  }

  if (url === "/health") {
    return json(res, 200, {
      ok: true,
      key: KEY ? "set" : "missing",
      model: MODEL,
      payments: PAY.configured() ? PAY.mode() : "off",
      webhook: PAY.webhookConfigured() ? "set" : "missing"
    });
  }

  if (req.method !== "GET") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Method not allowed");
  }

  serveStatic(req, res);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("[cm-align] listening on :" + PORT + " — rewrite pass " + (KEY ? "on (" + MODEL + ")" : "off (no LLM_API_KEY)"));
  console.log("[cm-align] card payments " +
    (PAY.configured()
      ? "on in " + PAY.mode() + " mode — returning buyers to " +
        (process.env.PUBLIC_URL || "the request origin")
      : "off (no STRIPE_SECRET_KEY) — readings are delivered as unpaid drafts"));
});

module.exports = server;
