/* CM Align — card payments through Stripe Checkout.

   No SDK and no dependency: the Stripe REST API over fetch, so the server keeps
   its zero-install shape. Card details are typed into Stripe's own hosted page
   and never reach this app.

   Env:
     STRIPE_SECRET_KEY       sk_test_… / sk_live_…   required to take money
     STRIPE_PUBLISHABLE_KEY  pk_test_… / pk_live_…   optional, reported in /api/config
     STRIPE_WEBHOOK_SECRET   whsec_…                  optional, delivers a paid reading
                                                      even if the buyer closes the tab
     PUBLIC_URL              https://your.domain      where Stripe sends the buyer back
     STRIPE_API_BASE         override, used by the tests
*/
const crypto = require("crypto");
const { formBody } = require("./stripe-form.js");

const SECRET = process.env.STRIPE_SECRET_KEY || "";
const PUBLISHABLE = process.env.STRIPE_PUBLISHABLE_KEY || "";
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "";
const API = (process.env.STRIPE_API_BASE || "https://api.stripe.com").replace(/\/+$/, "");
const TOLERANCE = 300; // seconds of clock drift allowed on a webhook

function configured() { return !!SECRET; }
function webhookConfigured() { return !!WEBHOOK_SECRET; }
function mode() { return /^sk_live_/.test(SECRET) ? "live" : "test"; }

async function call(method, path, payload) {
  const body = payload ? formBody(payload) : undefined;
  const res = await fetch(API + path, {
    method: method,
    headers: Object.assign(
      { Authorization: "Bearer " + SECRET, "Stripe-Version": "2024-06-20" },
      body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}
    ),
    body: body
  });

  let data = {};
  try { data = await res.json(); } catch (e) { data = {}; }

  if (!res.ok) {
    const err = new Error(
      (data && data.error && data.error.message) || "Stripe answered " + res.status
    );
    err.status = res.status;
    err.code = (data && data.error && data.error.code) || "";
    throw err;
  }
  return data;
}

/* One hosted Checkout Session per order. Amount comes from the server's price
   table, never from the browser. */
function createSession(order, origin) {
  return call("POST", "/v1/checkout/sessions", {
    mode: "payment",
    success_url: origin + "/?paid=1&session_id={CHECKOUT_SESSION_ID}",
    cancel_url: origin + "/?canceled=1",
    customer_email: order.client.email,
    client_reference_id: order.id,
    submit_type: "pay",
    allow_promotion_codes: false,
    metadata: { order_id: order.id, tier: order.tier, category: order.category },
    payment_intent_data: { metadata: { order_id: order.id } },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: order.currency || "usd",
        unit_amount: order.amountCents,
        product_data: {
          name: "CM Align — " + order.tierLabel,
          description: order.category + " reading · " + order.cards + " cards"
        }
      }
    }]
  });
}

function retrieveSession(id) {
  return call("GET", "/v1/checkout/sessions/" + encodeURIComponent(id));
}

/* Stripe-Signature: t=<unix>,v1=<hmac of "t.body"> */
function verifyWebhook(raw, header, secretOverride) {
  const secret = secretOverride || WEBHOOK_SECRET;
  if (!secret) return { ok: false, reason: "no webhook secret configured" };

  const text = Buffer.isBuffer(raw) ? raw.toString("utf8") : String(raw || "");
  const parts = String(header || "").split(",").map(s => s.trim()).filter(Boolean);
  let t = null;
  const sigs = [];
  parts.forEach(function (p) {
    const i = p.indexOf("=");
    if (i < 0) return;
    const k = p.slice(0, i);
    const v = p.slice(i + 1);
    if (k === "t") t = Number(v);
    else if (k === "v1") sigs.push(v);
  });

  if (!t || !sigs.length) return { ok: false, reason: "malformed signature header" };
  if (Math.abs(Date.now() / 1000 - t) > TOLERANCE) return { ok: false, reason: "timestamp outside tolerance" };

  const expected = crypto.createHmac("sha256", secret).update(t + "." + text).digest("hex");
  const hit = sigs.some(function (sig) {
    const a = Buffer.from(sig, "utf8");
    const b = Buffer.from(expected, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
  return hit ? { ok: true } : { ok: false, reason: "signature does not match" };
}

function status() {
  return {
    on: configured(),
    mode: mode(),
    publishable: PUBLISHABLE ? "set" : "missing",
    webhook: WEBHOOK_SECRET ? "set" : "missing"
  };
}

module.exports = {
  configured, webhookConfigured, mode, status,
  createSession, retrieveSession, verifyWebhook, formBody
};
