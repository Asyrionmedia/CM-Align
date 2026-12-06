/* CM Align — the rewrite pass.

   Any OpenAI-compatible endpoint. A rewrite is machine-checked and thrown away
   if it breaks a rule, so the draft always survives. Shared by the Node server
   and the hosted Worker. */
const { validateRewrite } = require("./files/validate.js");
const ENGINE = require("./files/engine.js");

const ATTEMPTS = 2;

const SYSTEM = [
  "You are the prose editor for CM Align, a tarot reading service.",
  "You receive a draft reading assembled from a fixed card library. The facts in it are final.",
  "Your only job is to make the prose read like a skilled human reader wrote it, keeping every",
  "rule, heading, label and fact exactly where it is.",
  "",
  "Voice: plain, direct, grounded, specific. Short sentences mixed with longer ones.",
  "Second person, present tense. No filler, no mystical language, no fear, no flattery,",
  "no rhetorical questions, no 'remember that', no 'it is important to', no emoji.",
  "Never invent a name, date, number, card, position, or detail that is not in the draft.",
  "Never soften a hard read and never add hope the draft does not contain."
].join("\n");

function buildPrompt(body, limit) {
  const target = Math.round(limit * 0.9);
  return [
    "Rewrite the draft below. The text is machine-checked against the requirements, and a rewrite",
    "that breaks any of them is thrown away, so follow them exactly.",
    "",
    "Requirements:",
    "1. Keep every **bold** heading exactly as written, in the same order. Do not add, rename, remove or reorder a section.",
    "2. Copy the numbered card lines under **Cards:** character for character. Do not reword, reorder, add or drop one.",
    "3. Keep the **Likely Path (...):** line and its confidence label exactly.",
    "4. Keep at least two \"- \" bullets under **What Can Shift It**.",
    "5. Copy the footer and the closing line verbatim. The closing line must be the last line.",
    "6. Introduce no fact, name, number, card or position that is not already in the draft.",
    "7. Keep it to " + limit + " words or fewer, aiming for about " + target + ".",
    "8. Do not drop or dilute: the confidence label, any topic warning line, the third-party",
    "   reframe (the part saying this is not someone else's private thoughts), or the refusal to guarantee.",
    "9. Vary sentence openings. Do not start several consecutive sentences the same way.",
    "10. Output only the rewritten reading. No preamble, no commentary, no code fences.",
    "",
    "Draft:",
    String(body.draft || "")
  ].join("\n");
}

async function callModel(cfg, messages) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(cfg.base + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.key },
      body: JSON.stringify({ model: cfg.model, temperature: 0.4, max_tokens: 2200, messages }),
      signal: ctrl.signal
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      throw new Error("provider " + res.status + ": " + detail);
    }
    const data = await res.json();
    const choice = data.choices && data.choices[0];
    const out = choice && (choice.message ? choice.message.content : choice.text);
    if (!out) throw new Error("provider returned no text");
    return String(out).replace(/^\s*```[a-z]*\s*/i, "").replace(/\s*```\s*$/, "").trim();
  } finally {
    clearTimeout(timer);
  }
}

/* Returns { status, body } so a caller in any runtime answers the same way. */
async function runRewrite(cfg, body) {
  if (!cfg.key) {
    return {
      status: 503,
      body: {
        ok: false,
        error: "no_key",
        message: "No model key set. Start the server with LLM_API_KEY to enable the rewrite pass."
      }
    };
  }

  const draft = String(body.draft || "");
  const tier = String(body.tier || "");
  if (!draft) return { status: 400, body: { ok: false, error: "bad_request", message: "draft is required" } };
  if (!ENGINE.TIER[tier]) return { status: 400, body: { ok: false, error: "bad_request", message: "unknown tier" } };

  const ctx = {
    draft: draft,
    limit: ENGINE.TIER[tier].words,
    confidence: body.confidence || "",
    cards: (body.cards || []).map(c => (typeof c === "string" ? { name: c } : c)),
    flags: body.flags || {},
    positions: ENGINE.POSITIONS[tier] || []
  };

  let messages = [
    { role: "system", content: SYSTEM },
    { role: "user", content: buildPrompt(body, ctx.limit) }
  ];

  let last = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    let out;
    try {
      out = await callModel(cfg, messages);
    } catch (e) {
      console.error("[rewrite] provider error:", e.message);
      return { status: 502, body: { ok: false, error: "provider", message: e.message } };
    }

    const verdict = validateRewrite(out, ctx);
    if (verdict.ok) {
      return {
        status: 200,
        body: { ok: true, rewritten: true, text: out, words: verdict.words, attempts: attempt }
      };
    }

    last = verdict;
    console.error("[rewrite] attempt " + attempt + " rejected:", verdict.reasons.join("; "));
    messages = messages.concat([
      { role: "assistant", content: out },
      { role: "user", content:
        "That rewrite failed these checks:\n" + verdict.reasons.map(r => "- " + r).join("\n") +
        "\nRewrite the whole reading again and fix only these problems. Change nothing else." }
    ]);
  }

  return {
    status: 200,
    body: {
      ok: false, rewritten: false, reasons: last ? last.reasons : ["no output"],
      message: "Rewrite did not pass the rule checks, so the draft was kept.",
      words: last ? last.words : 0
    }
  };
}

const api = { SYSTEM, buildPrompt, callModel, runRewrite };
if (typeof module !== "undefined" && module.exports) module.exports = api;
