/* CM Align — prices and order assembly.

   The only place an amount is decided. Shared by the Node server and the hosted
   Worker, so the browser can never name a price. */
const ENGINE = require("./files/engine.js");

const PRICE_CENTS = { quick: 1500, situation: 2500, deep: 4500 };
const FOLLOWUP_OFF_CENTS = 700;
const TIER_LABEL = {
  quick: "Quick — 3 cards",
  situation: "Situation — 6 cards",
  deep: "Deep — 9 cards"
};
const CATEGORIES = ["love", "work", "money", "general"];

function centsFor(tier, followup) {
  const base = PRICE_CENTS[tier];
  if (!base) return 0;
  return Math.max(0, base - (followup ? FOLLOWUP_OFF_CENTS : 0));
}

/* id comes from the order log, so a record exists before checkout opens. */
function buildOrder(body, id) {
  const errors = [];
  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim();
  const question = String(body.question || "").trim();
  const tier = String(body.tier || "");
  const category = String(body.category || "general");
  const followup = body.followup === true || body.followup === "true";

  if (name.length < 2) errors.push("A name is needed for the order record.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.push("A working email is needed for the order record.");
  if (question.length < 10) errors.push("The question needs at least a sentence — ten characters or more.");
  if (!PRICE_CENTS[tier]) errors.push("Pick a reading tier.");
  if (CATEGORIES.indexOf(category) === -1) errors.push("Pick a category.");
  if (errors.length) return { ok: false, errors: errors };

  const amountCents = centsFor(tier, followup);
  return {
    ok: true,
    order: {
      id: id,
      at: new Date().toISOString(),
      status: "pending",
      client: { name: name, email: email },
      tier: tier,
      tierLabel: TIER_LABEL[tier],
      cards: ENGINE.TIER[tier].n,
      price: amountCents / 100,
      amountCents: amountCents,
      currency: "usd",
      category: category,
      question: question,
      followup: followup,
      paid: false,
      sessionId: "",
      paymentIntent: "",
      paidAt: "",
      reading: "",
      draft: "",
      rewritten: false,
      flags: {},
      wordCount: 0,
      limit: ENGINE.TIER[tier].words,
      confidence: "",
      stop: false,
      rating: 0
    }
  };
}

/* Only ever called after Stripe says the money arrived. */
function composePaid(order) {
  const cards = ENGINE.draw(order.tier, order.id);
  const result = ENGINE.compose({
    orderId: order.id, tier: order.tier, category: order.category,
    question: order.question, cards: cards
  });
  order.cards = cards.map(c => ({
    name: c.name, position: c.position, positionIndex: c.positionIndex, reversed: c.reversed
  }));
  order.reading = result.text;
  order.draft = result.text;
  order.flags = result.flags || {};
  order.wordCount = result.wordCount;
  order.limit = result.limit;
  order.confidence = result.confidence || "";
  order.stop = !!result.stop;
  return order;
}

const api = {
  PRICE_CENTS, FOLLOWUP_OFF_CENTS, TIER_LABEL, CATEGORIES,
  centsFor, buildOrder, composePaid
};
if (typeof module !== "undefined" && module.exports) module.exports = api;
