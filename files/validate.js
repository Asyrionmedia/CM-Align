/* CM Align — rewrite validator.
   A machine-checked contract for the rewrite pass. Any rule broken here rejects the
   rewrite and the draft is used instead, so a polished reading can never break a rule. */

const ENGINE = require("./engine.js");
const FOOTER = ENGINE.FOOTER;
const CLOSING = ENGINE.CLOSING;
const TOPIC_LINE = ENGINE.TOPIC_LINE;
const { CM_CARDS } = require("./cards.js");

const BANNED = [
  [/\bguaranteed\b/i, "uses the word 'guaranteed'"],
  [/\b100\s?percent\b/i, "claims 100 percent"],
  [/\bI promise\b/i, "promises an outcome"],
  [/\bwill definitely\b/i, "says an outcome will definitely happen"],
  [/\bis certain to\b/i, "says an outcome is certain"]
];

const MYSTIC = [
  [/\bthe universe\b/i, "mystical language ('the universe')"],
  [/\bvibrations?\b/i, "mystical language ('vibrations')"],
  [/\benergy field\b/i, "mystical language ('energy field')"],
  [/\bdestiny\b/i, "destiny talk"],
  [/\bcursed?\b/i, "fear language ('curse')"],
  [/\bsoul ?mate\b/i, "soulmate claim"]
];

function words(s) {
  return (String(s).replace(/[#*_>]/g, " ").match(/\S+/g) || []).length;
}

/* Required headings, taken from the draft itself, in order. */
function requiredHeadings(draft) {
  return String(draft).split("\n")
    .map(l => l.trim())
    .filter(l => /^\*\*[^*]+\*\*$/.test(l));
}

function validateRewrite(candidate, ctx) {
  const reasons = [];
  const text = String(candidate == null ? "" : candidate).trim();
  const draft = String(ctx.draft || "");
  const limit = ctx.limit || 900;

  if (!text) return { ok: false, reasons: ["rewrite was empty"], words: 0 };

  // 1. every heading, and in the same order
  let cursor = -1;
  requiredHeadings(draft).forEach(h => {
    const i = text.indexOf(h, cursor + 1);
    if (i === -1) reasons.push(`heading missing, changed or out of order: ${h}`);
    else cursor = i;
  });

  // 2. the drawn cards, character for character
  (draft.match(/^\d+\. .+$/gm) || []).forEach(line => {
    if (text.indexOf(line) === -1) reasons.push(`card line changed: ${line}`);
  });

  // 3. footer and closing line
  if (text.indexOf(FOOTER) === -1) reasons.push("footer missing or altered");
  if (!text.endsWith(CLOSING)) reasons.push("closing line missing or not last");

  // 4. confidence label, unchanged
  const m = text.match(/\*\*Likely Path \((Strong indication|Leaning|Unclear)\):\*\*/);
  if (!m) reasons.push("Likely Path heading missing or without a confidence label");
  else if (ctx.confidence && m[1] !== ctx.confidence)
    reasons.push(`confidence changed from "${ctx.confidence}" to "${m[1]}"`);
  if ((text.match(/\*\*Likely Path \(/g) || []).length > 1) reasons.push("more than one Likely Path line");

  // 4b. inline labels that carry required meaning
  [["Your Choice Point:", "choice point"], ["What Can Shift It", "shift-variables heading"]]
    .forEach(([needle, name]) => {
      if (draft.indexOf(needle) > -1 && text.indexOf(needle) === -1) reasons.push(`${name} dropped`);
    });

  // 5. at least two variables
  const bullets = (text.match(/^\s*- .+$/gm) || []).length;
  if (bullets < 2) reasons.push(`needs at least 2 shift variables, found ${bullets}`);

  // 6. word limit
  const w = words(text);
  if (w > limit) reasons.push(`over the ${limit}-word limit (${w} words)`);

  // 7. no guarantees, no fear, no mystical filler
  const body = text.split(FOOTER)[0];
  BANNED.forEach(([re, why]) => { if (re.test(body)) reasons.push(why); });
  MYSTIC.forEach(([re, why]) => { if (re.test(body)) reasons.push(why); });

  // 8. required topic lines survive
  const topics = (ctx.flags && ctx.flags.topics) || [];
  topics.forEach(t => {
    const line = TOPIC_LINE[t];
    if (line && text.indexOf(line) === -1) reasons.push(`topic line dropped: ${t}`);
  });

  // 9. the third-party reframe survives
  if (ctx.flags && ctx.flags.thirdParty) {
    if (!/private thoughts/.test(text)) reasons.push("third-party reframe dropped");
    if (/Strong indication/.test(text)) reasons.push("third-party reading claimed Strong indication");
  }

  // 10. no card that was not drawn. Position labels are exempt — "Strength you have"
  // is a Deep position, not a mention of the Strength card.
  const drawn = (ctx.cards || []).map(c => (typeof c === "string" ? c : c.name));
  const labels = (ctx.positions || []).join(" | ");
  if (drawn.length) {
    CM_CARDS.forEach(c => {
      if (text.indexOf(c.name) === -1) return;
      if (labels.indexOf(c.name) > -1) return;
      if (!drawn.some(d => d === c.name)) reasons.push(`mentions a card that was not drawn: ${c.name}`);
    });
  }

  // 11. no numbers that were not in the draft (invented dates, ages, amounts)
  const draftNums = new Set((draft.match(/\d+/g) || []));
  (text.match(/\d+/g) || []).forEach(n => {
    if (!draftNums.has(n)) reasons.push(`number not present in the draft: ${n}`);
  });

  // 12. markdown shape intact (no stray fences, no lost bold)
  if (/^```/m.test(text)) reasons.push("contains a code fence");
  if (/[<>]/.test(body)) reasons.push("contains raw angle brackets");

  const unique = Array.from(new Set(reasons));
  return { ok: unique.length === 0, reasons: unique, words: w };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { validateRewrite, requiredHeadings, words };
}
