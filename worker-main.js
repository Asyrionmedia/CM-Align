/* CM Align — Cloudflare Worker entry.

   Built into deploy/out/worker.js by deploy/build.js. It answers the same four
   API routes as server.js, with the reading engine, prices, validator and
   rewrite pass concatenated in, so the hosted site charges and delivers exactly
   the way the local server does.

   Bindings:  DB (D1, the order log)   ASSETS (the site)
   Vars:      STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, STRIPE_WEBHOOK_SECRET,
              PUBLIC_URL, LLM_API_KEY, LLM_BASE_URL, LLM_MODEL
              STRIPE_API_BASE (tests only) */

const MAX_BODY = 200 * 1024;

function jsonResponse(code, body) {
  return new Response(JSON.stringify(body), {
    status: code,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

async function readText(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Error("body too large");
  return text;
}

async function readJson(request) {
  const text = await readText(request);
  if (!text) return {};
  try { return JSON.parse(text); } catch (e) { throw new Error("invalid JSON"); }
}

function setting(env, name) { return String((env && env[name]) || ""); }
function configured(env) { return !!setting(env, "STRIPE_SECRET_KEY"); }
function webhookConfigured(env) { return !!setting(env, "STRIPE_WEBHOOK_SECRET"); }
function paymentMode(env) { return /^sk_live_/.test(setting(env, "STRIPE_SECRET_KEY")) ? "live" : "test"; }
function stripeBase(env) { return (setting(env, "STRIPE_API_BASE") || "https://api.stripe.com").replace(/\/+$/, ""); }

function originOf(request, env) {
  const fixed = setting(env, "PUBLIC_URL");
  if (fixed) return fixed.replace(/\/+$/, "");
  return new URL(request.url).origin;
}

/* ---------- Stripe ---------- */

async function stripeCall(env, method, path, payload) {
  const body = payload ? __stripe.formBody(payload) : undefined;
  const res = await fetch(stripeBase(env) + path, {
    method: method,
    headers: Object.assign(
      { Authorization: "Bearer " + setting(env, "STRIPE_SECRET_KEY"), "Stripe-Version": "2024-06-20" },
      body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}
    ),
    body: body
  });

  let data = {};
  try { data = await res.json(); } catch (e) { data = {}; }

  if (!res.ok) {
    const err = new Error((data && data.error && data.error.message) || "Stripe answered " + res.status);
    err.status = res.status;
    err.code = (data && data.error && data.error.code) || "";
    throw err;
  }
  return data;
}

function createSession(env, order, origin) {
  return stripeCall(env, "POST", "/v1/checkout/sessions", {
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

function retrieveSession(env, id) {
  return stripeCall(env, "GET", "/v1/checkout/sessions/" + encodeURIComponent(id));
}

/* ---------- the order log (D1) ---------- */

let schemaReady = null;

function ensureSchema(env) {
  if (!schemaReady) {
    schemaReady = env.DB
      .prepare("CREATE TABLE IF NOT EXISTS orders (" +
        "id TEXT PRIMARY KEY, session_id TEXT, json TEXT NOT NULL, updated_at TEXT NOT NULL)")
      .run()
      .then(function () {
        return env.DB.prepare("CREATE INDEX IF NOT EXISTS orders_session ON orders (session_id)").run();
      })
      .catch(function (err) {
        schemaReady = null;
        throw err;
      });
  }
  return schemaReady;
}

function stamp(d) {
  const x = d || new Date();
  return String(x.getUTCFullYear()).slice(2)
    + String(x.getUTCMonth() + 1).padStart(2, "0")
    + String(x.getUTCDate()).padStart(2, "0");
}

async function putOrder(env, order) {
  await ensureSchema(env);
  await env.DB
    .prepare("INSERT INTO orders (id, session_id, json, updated_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT(id) DO UPDATE SET session_id = excluded.session_id, json = excluded.json, updated_at = excluded.updated_at")
    .bind(order.id, order.sessionId || "", JSON.stringify(order), new Date().toISOString())
    .run();
  return order;
}

async function readRow(row) {
  if (!row) return null;
  const text = row.json !== undefined ? row.json : row.JSON;
  return text ? JSON.parse(text) : null;
}

async function getOrder(env, id) {
  await ensureSchema(env);
  return readRow(await env.DB.prepare("SELECT json FROM orders WHERE id = ?").bind(id).first());
}

async function getBySession(env, sessionId) {
  await ensureSchema(env);
  return readRow(await env.DB.prepare("SELECT json FROM orders WHERE session_id = ? LIMIT 1").bind(sessionId).first());
}

async function nextId(env) {
  await ensureSchema(env);
  const prefix = "CMA-" + stamp() + "-";
  const row = await env.DB
    .prepare("SELECT id FROM orders WHERE id LIKE ? ORDER BY id DESC LIMIT 1")
    .bind(prefix + "%")
    .first();
  const last = row && (row.id || row.ID);
  const n = last ? (parseInt(String(last).slice(prefix.length), 10) || 0) + 1 : 1;
  return prefix + String(n).padStart(3, "0");
}

/* ---------- routes ---------- */

function handleConfig(env) {
  return jsonResponse(200, {
    ok: true,
    payments: {
      on: configured(env),
      mode: paymentMode(env),
      publishable: setting(env, "STRIPE_PUBLISHABLE_KEY") ? "set" : "missing",
      webhook: webhookConfigured(env) ? "set" : "missing",
      currency: "usd",
      prices: {
        quick: __pricing.PRICE_CENTS.quick / 100,
        situation: __pricing.PRICE_CENTS.situation / 100,
        deep: __pricing.PRICE_CENTS.deep / 100
      },
      followupOff: __pricing.FOLLOWUP_OFF_CENTS / 100
    }
  });
}

async function handleCheckout(request, env) {
  if (!configured(env)) {
    return jsonResponse(503, {
      ok: false,
      error: "payments_off",
      message: "Card payments are not configured. Add STRIPE_SECRET_KEY to start charging for readings."
    });
  }

  let body;
  try { body = await readJson(request); }
  catch (e) { return jsonResponse(400, { ok: false, error: "bad_request", message: e.message }); }

  // The record is written before checkout opens, so a paid return always has an order.
  let order = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const built = __pricing.buildOrder(body, await nextId(env));
    if (!built.ok) return jsonResponse(400, { ok: false, error: "bad_request", errors: built.errors });
    try {
      await putOrder(env, built.order);
      order = built.order;
      break;
    } catch (e) {
      if (attempt === 2) throw e;
    }
  }

  try {
    const session = await createSession(env, order, originOf(request, env));
    order.sessionId = session.id;
    order.status = "checkout_open";
    await putOrder(env, order);
    console.log("[pay] " + order.id + " checkout opened for " + order.amountCents + "c (" + session.id + ")");
    return jsonResponse(200, {
      ok: true, orderId: order.id, url: session.url, amountCents: order.amountCents
    });
  } catch (e) {
    order.status = "checkout_failed";
    order.failure = e.message;
    try { await putOrder(env, order); } catch (x) { }
    console.error("[pay] checkout failed for " + order.id + ": " + e.message);
    return jsonResponse(502, { ok: false, error: "stripe", message: e.message });
  }
}

/* Ask Stripe whether this checkout was paid, then — and only then — write the reading. */
async function fulfilSession(env, sessionId) {
  if (!configured(env)) return { status: 503, body: { ok: false, error: "payments_off" } };

  let session;
  try {
    session = await retrieveSession(env, sessionId);
  } catch (e) {
    return {
      status: e.status === 404 ? 404 : 502,
      body: { ok: false, error: "stripe", message: e.message }
    };
  }

  const orderId = (session.metadata && session.metadata.order_id) || session.client_reference_id || "";
  const order = (orderId && await getOrder(env, orderId)) || await getBySession(env, session.id);
  if (!order) {
    return { status: 404, body: { ok: false, error: "unknown_order", message: "No order matches that checkout." } };
  }

  if (session.payment_status !== "paid") {
    await putOrder(env, order);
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
    await putOrder(env, order);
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
    __pricing.composePaid(order);
    order.status = "paid";
    order.paid = true;
    order.paidAt = new Date().toISOString();
    order.sessionId = session.id;
    order.paymentIntent = typeof session.payment_intent === "string" ? session.payment_intent : "";
    order.paidAmountCents = session.amount_total;
    order.paidEmail = (session.customer_details && session.customer_details.email) || "";
    await putOrder(env, order);
    console.log("[pay] " + order.id + " paid " + (session.amount_total / 100) + " " +
      order.currency + " — reading written");
  }

  return { status: 200, body: { ok: true, order: order } };
}

async function handleFulfil(url, env) {
  const sessionId = url.searchParams.get("session_id") || "";
  if (!sessionId) return jsonResponse(400, { ok: false, error: "bad_request", message: "session_id is required" });
  const out = await fulfilSession(env, sessionId);
  return jsonResponse(out.status, out.body);
}

/* ---------- webhook, verified with WebCrypto ---------- */

function toHex(buffer) {
  return Array.prototype.map.call(new Uint8Array(buffer), function (b) {
    return b.toString(16).padStart(2, "0");
  }).join("");
}

async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

function sameHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyWebhook(env, raw, header) {
  const secret = setting(env, "STRIPE_WEBHOOK_SECRET");
  if (!secret) return { ok: false, reason: "no webhook secret configured" };

  const parts = String(header || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);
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
  if (Math.abs(Date.now() / 1000 - t) > 300) return { ok: false, reason: "timestamp outside tolerance" };

  const expected = await hmacHex(secret, t + "." + raw);
  const hit = sigs.some(function (sig) { return sameHex(sig, expected); });
  return hit ? { ok: true } : { ok: false, reason: "signature does not match" };
}

async function handleWebhook(request, env) {
  if (!webhookConfigured(env)) {
    return jsonResponse(503, {
      ok: false, error: "webhook_off",
      message: "Set STRIPE_WEBHOOK_SECRET to accept payment webhooks."
    });
  }

  let raw;
  try { raw = await readText(request); }
  catch (e) { return jsonResponse(400, { ok: false, error: "bad_request", message: e.message }); }

  const verdict = await verifyWebhook(env, raw, request.headers.get("stripe-signature"));
  if (!verdict.ok) return jsonResponse(400, { ok: false, error: "bad_signature", message: verdict.reason });

  let event;
  try { event = JSON.parse(raw || "{}"); }
  catch (e) { return jsonResponse(400, { ok: false, error: "bad_request", message: "invalid JSON" }); }

  const type = String(event.type || "");
  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    const id = event.data && event.data.object && event.data.object.id;
    if (id) {
      const out = await fulfilSession(env, id);
      console.log("[pay] webhook " + type + " -> " + id + " (" + out.status + ")");
      if (out.status >= 500) return jsonResponse(500, { ok: false, error: "fulfil_failed" });
    }
  }
  return jsonResponse(200, { received: true });
}

/* ---------- My Sky readings: generated server-side, kept with their inputs ---------- */

let skySchemaReady = null;

function ensureSkySchema(env) {
  if (!skySchemaReady) {
    skySchemaReady = env.DB
      .prepare("CREATE TABLE IF NOT EXISTS sky_readings (" +
        "id TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at TEXT NOT NULL)")
      .run()
      .catch(function (err) {
        skySchemaReady = null;
        throw err;
      });
  }
  return skySchemaReady;
}

async function putSkyReading(env, record) {
  await ensureSkySchema(env);
  await env.DB
    .prepare("INSERT INTO sky_readings (id, json, updated_at) VALUES (?, ?, ?) " +
      "ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at")
    .bind(record.id, JSON.stringify(record), new Date().toISOString())
    .run();
  return record;
}

async function getSkyReading(env, id) {
  if (!id) return null;
  await ensureSkySchema(env);
  return readRow(await env.DB.prepare("SELECT json FROM sky_readings WHERE id = ?").bind(id).first());
}

async function handleSky(request, env) {
  let body;
  try { body = await readJson(request); }
  catch (e) { return jsonResponse(400, { ok: false, error: "bad_request", message: e.message }); }

  const out = await __sky.runReading({
    key: setting(env, "LLM_API_KEY"),
    base: (setting(env, "LLM_BASE_URL") || "https://api.openai.com/v1").replace(/\/+$/, ""),
    model: setting(env, "LLM_MODEL") || "gpt-4o-mini",
    assets: __skyAssets,
    store: function (record) { return putSkyReading(env, record); }
  }, body);
  return jsonResponse(out.status, out.body);
}

async function handleSkyRead(env, id) {
  const record = await getSkyReading(env, id);
  if (!record) return jsonResponse(404, { ok: false, error: "not_found", message: "No saved reading with that id." });
  return jsonResponse(200, { ok: true, record: record });
}

async function handleRewrite(request, env) {
  let body;
  try { body = await readJson(request); }
  catch (e) { return jsonResponse(400, { ok: false, error: "bad_request", message: e.message }); }

  const out = await __rewrite.runRewrite({
    key: setting(env, "LLM_API_KEY"),
    base: (setting(env, "LLM_BASE_URL") || "https://api.openai.com/v1").replace(/\/+$/, ""),
    model: setting(env, "LLM_MODEL") || "gpt-4o-mini"
  }, body);
  return jsonResponse(out.status, out.body);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === "/api/config") return handleConfig(env);
      if (path === "/api/checkout" && request.method === "POST") return await handleCheckout(request, env);
      if (path === "/api/fulfill" && request.method === "GET") return await handleFulfil(url, env);
      if ((path === "/api/stripe-webhook" || path === "/api/webhook") && request.method === "POST") {
        return await handleWebhook(request, env);
      }
      if (path === "/api/rewrite" && request.method === "POST") return await handleRewrite(request, env);
      if (path === "/api/sky-reading" && request.method === "POST") return await handleSky(request, env);
      if (path.indexOf("/api/sky-reading/") === 0 && request.method === "GET") {
        return await handleSkyRead(env, decodeURIComponent(path.slice("/api/sky-reading/".length)));
      }
      if (path === "/health") {
        return jsonResponse(200, {
          ok: true,
          key: setting(env, "LLM_API_KEY") ? "set" : "missing",
          model: setting(env, "LLM_MODEL") || "gpt-4o-mini",
          payments: configured(env) ? paymentMode(env) : "off",
          webhook: webhookConfigured(env) ? "set" : "missing"
        });
      }
      if (path.indexOf("/api/") === 0) {
        return jsonResponse(404, { ok: false, error: "not_found", message: "No such endpoint." });
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", {
          status: 405,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
      return env.ASSETS.fetch(request);
    } catch (e) {
      console.error("[cm-align] " + (e && e.message));
      return jsonResponse(500, { ok: false, error: "server", message: (e && e.message) || "unknown" });
    }
  }
};
