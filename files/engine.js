/* CM Align Tarot — reading engine
   Draw, rules (CM-001..CM-008), and output composition. */

const _CARDS = (typeof CM_CARDS !== "undefined") ? CM_CARDS : require("./cards.js").CM_CARDS;

const POSITIONS = {
  quick: ["Current situation", "Underlying pattern", "Direction"],
  situation: ["Current situation", "Underlying pattern", "Hidden factor", "Obstacle", "Advice", "Likely outcome"],
  deep: ["Past influence", "Current situation", "Underlying pattern", "Hidden factor", "Obstacle",
         "Strength you have", "Advice", "Near-term direction", "Longer-term outcome"]
};

const TIER = {
  quick:     { n: 3, words: 350, suits: 3, majors: 2 },
  situation: { n: 6, words: 600, suits: 4, majors: 3 },
  deep:      { n: 9, words: 900, suits: 5, majors: 4 }
};

const THEME = {
  wands: "action and drive",
  cups: "emotion and relationships",
  swords: "thought and conflict",
  pentacles: "money and stability"
};

const ACTION = {
  wands: "pick the one action you have been circling and take it this week",
  cups: "say the honest thing to the person it concerns — plainly, once",
  swords: "write the decision in one sentence, then act on that sentence",
  pentacles: "put one concrete step on the calendar with a date attached",
  major: "name the choice out loud to one person and set a date to act on it"
};

const FOOTER = "This reading is for guidance and entertainment. Outcomes aren't guaranteed, and nothing here replaces advice from a qualified professional. What you do with it is up to you.";
const CLOSING = "If you want to go deeper, book a live session with CM Align.";
const TOPIC_LINE = {
  money: "For big money decisions, get the terms reviewed before you commit.",
  health: "This isn't medical guidance. A doctor or licensed professional should handle anything health-related.",
  legal: "For anything legal, get it checked by an attorney.",
  distress: "If you're going through something heavy, talk to someone you trust or a licensed counselor."
};

/* ---------- helpers ---------- */
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const lower = s => s ? s.charAt(0).toLowerCase() + s.slice(1) : s;
const nodot = s => String(s || "").replace(/[.\s]+$/, "");
const fin = s => /[.!?]\s*$/.test(String(s || "")) ? String(s).trim() : String(s || "").trim() + ".";
const tidy = s => s.replace(/\s+/g, " ").trim();
const words = s => (s.replace(/[#*_>]/g, " ").match(/\S+/g) || []).length;

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function rngFrom(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* ---------- draw ---------- */
function draw(tier, seedText) {
  const t = TIER[tier];
  if (!t) throw new Error("Unknown tier: " + tier);
  const rnd = rngFrom(hashSeed(String(seedText || "cm-align")));
  const deck = _CARDS.map(c => c);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
  }
  const picks = deck.slice(0, t.n);
  return picks.map((card, i) => ({
    position: POSITIONS[tier][i],
    positionIndex: i + 1,
    arcana: card.arcana,
    name: card.name,
    suit: card.suit,
    reversed: rnd() < 0.5,
    core: card.core,
    constructive: card.constructive,
    distorted: card.distorted,
    relationships: card.relationships,
    careerMoney: card.careerMoney,
    cmRead: card.cmRead
  }));
}

/* ---------- rules ---------- */
function suitCounts(cards) {
  const c = { wands: 0, cups: 0, swords: 0, pentacles: 0, major: 0 };
  cards.forEach(x => { if (x.arcana === "Major") c.major++; else c[x.suit]++; });
  return c;
}

function analyse(cards, tier) {
  const t = TIER[tier];
  const n = cards.length;
  const counts = suitCounts(cards);
  const suits = ["wands", "cups", "swords", "pentacles"];
  const topSuit = suits.slice().sort((a, b) => counts[b] - counts[a])[0];

  // CM-001
  const suitTrigger = counts[topSuit] >= t.suits;
  // CM-002
  const majorTrigger = counts.major >= t.majors;
  // CM-003
  const reversed = cards.filter(c => c.reversed);
  // CM-004
  const contrad = [];
  [["swords", "cups", "head against heart"], ["wands", "pentacles", "drive against stability"]]
    .forEach(([a, b, label]) => {
      const min = tier === "quick" ? 1 : 2;
      if (counts[a] >= min && counts[b] >= min) contrad.push(label);
    });
  const outcome = cards[n - 1];
  const adviceIdx = { quick: null, situation: 4, deep: 6 }[tier];
  const advice = adviceIdx === null ? null : cards[adviceIdx];
  if (advice && advice.reversed !== outcome.reversed) contrad.push("the advice and the outcome");
  if (tier === "quick" && reversed.length && cards[2].reversed !== cards[0].reversed)
    contrad.push("the opening card and the direction");

  // confidence
  let confidence = "Leaning";
  if (contrad.length) confidence = "Unclear";
  else if (reversed.length >= Math.ceil(n * 0.75)) confidence = "Unclear";
  else if (reversed.length === 0) confidence = "Strong indication";
  else if (!outcome.reversed) confidence = "Strong indication";

  return { counts, topSuit, suitTrigger, majorTrigger, reversed, contrad, confidence, outcome, advice };
}

/* ---------- input screening (CM-005..CM-008) ---------- */
const CRISIS = /(kill myself|suicid|self[- ]harm|end my life|hurt myself|don'?t want to live|no reason to live)/i;
const THIRD_PARTY = /(\b(is|does|will|did|has|was|can)\s+(he|she|they)\b|what (is|does) (he|she|they)\b|my ex\b|\b(him|her) back\b|come back\b|still (love|care)s? (me|about me)|talking about me|behind my back|cheat)/i;
const GUARANTEE = /(guarantee|100\s?%|percent sure|promise me|definitely going to)/i;
const SENSITIVE = [
  ["health", /(health|illness|sick|doctor|diagnos|surgery|pregnan|mental health|therap|symptom|condition)/i],
  ["legal", /(legal|lawyer|attorney|court|lawsuit|\bsue\b|custody|immigration|visa|eviction)/i],
  ["money", /(invest|mortgage|\bloan\b|\bdebt\b|savings|retirement|deposit|big purchase|property|business loan)/i],
  ["distress", /(depress|grief|grieving|panic|anxiety|breakdown|abusive|trauma|lonely)/i]
];
const VAGUE = /^(general|anything|what should i know|tell me|a reading|general reading|what do i need to know)[.?!\s]*$/i;

function screen(question, category) {
  const q = String(question || "");
  const flags = {
    crisis: CRISIS.test(q),
    thirdParty: THIRD_PARTY.test(q),
    guarantee: GUARANTEE.test(q),
    topics: SENSITIVE.filter(([, re]) => re.test(q)).map(([k]) => k),
    vague: VAGUE.test(q.trim()) || words(q) < 4
  };
  if (flags.topics.length === 0 && category === "money") flags.topics.push("money");
  return flags;
}

/* ---------- composition ---------- */
function cardsBlock(order, cards) {
  return cards.map(c => `${c.positionIndex}. ${c.position} — ${c.name} (${c.reversed ? "reversed" : "upright"})`).join("\n");
}

function cardParagraph(card, category, level) {
  const head = `**${card.position}: ${card.name} — ${card.reversed ? "Reversed" : "Upright"}.**`;
  let body;
  if (card.reversed) {
    const v = (card.positionIndex || 1) % 3;
    const tail = v === 0
      ? `Reversed, that is the block: ${lower(nodot(card.core))} is still the subject, just stuck.`
      : v === 1 ? `Turned inward and delayed, not gone.`
                : `The subject — ${lower(nodot(card.core))} — has not landed yet.`;
    body = level >= 2 ? `${fin(cap(card.distorted))}` : `${fin(cap(card.distorted))} ${tail}`;
  } else {
    body = level >= 2
      ? `${fin(cap(card.core))}`
      : `${fin(cap(card.core))} In practice: ${lower(nodot(card.constructive))}.`;
  }
  if (level === 0) {
    if (category === "love") body += ` In relationship terms: ${lower(nodot(card.relationships))}.`;
    else if (category === "money" || category === "work") body += ` On money and work: ${lower(nodot(card.careerMoney))}.`;
    else body += ` ${fin(card.cmRead)}`;
  }
  return `${head} ${body}`;
}

function interaction(cards, a, tier, level) {
  if (level >= 2) return "";
  const bits = [];
  what: {
    if (a.contrad.length) bits.push(`The tension sits between ${a.contrad[0]}. The cards are not averaging it out — the spread holds both sides, and which one wins depends on what moves next.`);
    if (a.reversed.length >= Math.ceil(cards.length / 2))
      bits.push(`${a.reversed.length} of the ${cards.length} cards are reversed, so the block here is internal before it is external: something is held back or delayed before anything outside changes.`);
    const c = a.counts;
    if (c.swords && c.pentacles) bits.push("Swords with Pentacles means decisions that carry money consequences — the thinking and the cost are joined here.");
    if (c.cups && c.swords) bits.push("Cups with Swords is heart against head; both are speaking in this spread.");
    if (c.wands && c.cups) bits.push("Wands with Cups is passion that needs a direction to go in.");
    if (!bits.length) bits.push("The cards agree with each other, which raises confidence in the read rather than changing it.");
  }
  return bits.slice(0, level === 1 ? 1 : 3).join(" ");
}

function buildReading(order) {
  const tier = order.tier;
  const t = TIER[tier];
  const cards = order.cards;
  const category = order.category || "general";
  const flags = order.flags || screen(order.question, category);
  const a = analyse(cards, tier);

  if (flags.crisis) {
    return {
      stop: true,
      text: [
        "**I'm stopping the reading here.**",
        "",
        "What you've described matters more than any card. Please reach out right now: call or text **988** (US Suicide & Crisis Lifeline), or your local emergency number if you are in immediate danger. If there is someone nearby you trust, tell them plainly what's going on and stay with them.",
        "",
        "A reading isn't the right tool for this moment. When you're safe and steady, come back and I'll read for you."
      ].join("\n"),
      wordCount: 0, cards
    };
  }

  const idx = {
    quick: { outcome: 2, advice: 2 },
    situation: { hidden: 2, obstacle: 3, advice: 4, outcome: 5 },
    deep: { hidden: 3, obstacle: 4, advice: 6, near: 7, outcome: 8 }
  }[tier];

  const outcome = cards[idx.outcome];
  const advice = cards[idx.advice];
  const hidden = idx.hidden !== undefined ? cards[idx.hidden] : null;
  const obstacle = idx.obstacle !== undefined ? cards[idx.obstacle] : null;
  const near = idx.near !== undefined ? cards[idx.near] : null;
  const current = cards[tier === "deep" ? 1 : 0];
  // a question about someone else's head never earns the top label
  const conf = flags.thirdParty && a.confidence === "Strong indication" ? "Leaning" : a.confidence;

  let level = order.level;
  if (level === undefined) level = tier === "quick" ? 1 : 0;

  const out = [];
  out.push(`**${cap(tier)} Reading**`);
  out.push(`**Question:** ${tidy(order.question)}`);
  out.push(`**Cards:**`);
  out.push(cardsBlock(order, cards));
  if (flags.vague) out.push(`_Assumption: read around ${category === "general" ? "the strongest theme in the spread" : category}, since the question was open-ended._`);
  out.push("");

  // Core Message
  const f = [];
  if (a.suitTrigger) f.push(`${cap(a.topSuit)} dominate this spread — ${THEME[a.topSuit]} is the thread running through all of it`);
  if (a.majorTrigger) f.push(`${a.counts.major} Major Arcana in the draw put this at a turning point rather than a passing mood`);
  let core = "";
  if (f.length === 2) core += `${cap(f[0])} — and ${f[1]}. `;
  else if (f.length === 1) core += `${cap(f[0])}. `;
  core += `${fin(current.cmRead)}`;
  if (!f.length) {
    core += outcome.reversed
      ? ` Where this is heading on the current path: ${lower(nodot(outcome.distorted))}.`
      : ` On the current path this resolves toward ${lower(nodot(outcome.constructive))}.`;
  }
  out.push("**Core Message**");
  out.push(core);
  out.push("");

  // Interpretation
  out.push("**Interpretation**");
  if (flags.thirdParty) {
    out.push(tier === "quick"
      ? "You asked what the other person is thinking. I won't guess at that: the cards show the situation between you, not someone's private thoughts. Read what they do, and read your own side — that is the half you can move."
      : "You asked what the other person is thinking. I won't answer that, and I won't dress a guess up as a card. The spread describes the situation and the pattern it is running on, not another person's private thoughts. What it can tell you is the shape of what is happening between you and what your next move does to it. Read what they do; read your own side, because that is the half you can actually move.");
    out.push("");
  }
  cards.forEach(c => out.push(cardParagraph(c, category, level)));
  const inter = interaction(cards, a, tier, level);
  if (inter) out.push("", inter);
  out.push("");

  // What Needs Recognition
  if (tier !== "quick" && hidden && obstacle) {
    out.push("**What Needs Recognition**");
    const ob = obstacle.reversed
      ? lower(nodot(obstacle.core))
      : `${lower(nodot(obstacle.core))}, showing up as ${lower(nodot(obstacle.distorted))}`;
    const hp = flags.thirdParty
      ? `${lower(nodot(hidden.core))} — the part not being dealt with between you`
      : `${lower(nodot(hidden.core))} — the part not yet said out loud`;
    out.push(`What is in the way: ${ob}. Underneath it sits ${hp}. None of this is a character flaw: it is a pattern, and a pattern keeps its grip mainly while it stays invisible.`);
    out.push("");
  }

  // Outlook
  out.push("**Outlook**");
  if (flags.guarantee) out.push("You asked for a guarantee. I won't give one — no honest reading can. Here is the strongest read the cards support.");
  let path = "";
  if (near) path += `Near term: ${lower(nodot(near.core))}. ${fin(near.cmRead)} `;
  if (outcome.reversed) {
    path += `On the current path this arrives late or stays internal: ${lower(nodot(outcome.distorted))}. The direction holds; the timing and the visibility are what change.`;
  } else {
    path += `On the current path this lands as ${lower(nodot(outcome.constructive))}. ` +
      (a.contrad.length
        ? "The spread is split, so treat that as the most likely line rather than the only one."
        : "Nothing in the spread points to that reversing on its own.");
  }
  out.push(`**Likely Path (${conf}):** ${path}`);
  out.push("");

  const vars = [];
  if (obstacle) {
    const od = obstacle.reversed
      ? lower(nodot(obstacle.core))
      : `${lower(nodot(obstacle.core))}, showing up as ${lower(nodot(obstacle.distorted))}`;
    vars.push(`The obstacle — ${od}. Handled directly, the timeline moves.`);
  }
  if (hidden) vars.push(flags.thirdParty
    ? `The hidden factor — ${lower(nodot(hidden.core))}. Raised directly instead of guessed at, it stops steering from underneath.`
    : `The hidden factor — ${lower(nodot(hidden.core))}. Said out loud to whoever needs to hear it, it stops steering from underneath.`);
  if (a.reversed.length) vars.push(`The reversed cards — ${a.reversed.map(c => c.name).join(", ")}. That is the internal block, and internal blocks release faster than external ones.`);
  if (a.contrad.length) vars.push(`The split between ${a.contrad[0]} — watch which side you are acting from.`);
  const fallbacks = [
    `Your own read of the situation — card one puts it at ${lower(nodot(current.core))}. Treat that as evidence, not mood.`,
    `The pattern card: ${lower(nodot(cards[tier === "deep" ? 2 : 1].core))}. Unless something interrupts it, that is what keeps running.`
  ];
  let fi = 0;
  while (vars.length < 2) { vars.push(fallbacks[fi % 2]); fi++; }
  out.push("**What Can Shift It**");
  vars.slice(0, 3).forEach(v => out.push(`- ${v}`));
  out.push("");
  out.push(`**Your Choice Point:** ${fin(advice.cmRead)} That is the lever — everything else is downstream of it.`);
  out.push("");

  // Next Step
  out.push("**Next Step**");
  out.push(`${cap(ACTION[advice.suit] || ACTION.major)}. Anchored on ${advice.name} — ${lower(nodot(advice.core))}.`);
  out.push("");

  if (flags.topics.length) {
    flags.topics.slice(0, 2).forEach(tp => out.push(TOPIC_LINE[tp]));
    out.push("");
  }
  out.push(FOOTER);
  out.push("");
  out.push(CLOSING);

  const text = out.join("\n");
  return { stop: false, text, wordCount: words(text), limit: t.words, over: words(text) > t.words, cards, flags, confidence: conf };
}

// progressive tightening to stay inside the tier word limit
function compose(order) {
  const t = TIER[order.tier];
  const flags = screen(order.question, order.category || "general");
  const full = Object.assign({}, order, { flags });
  let level = order.tier === "quick" ? 1 : 0;
  let res = buildReading(Object.assign({}, full, { level }));
  while (!res.stop && res.wordCount > t.words && level < 2) {
    level += 1;
    res = buildReading(Object.assign({}, full, { level }));
  }
  res.level = level;
  return res;
}

const api = { POSITIONS, TIER, THEME, FOOTER, CLOSING, TOPIC_LINE, ACTION, draw, analyse, screen, compose, buildReading, cardsBlock, words };
if (typeof module !== "undefined" && module.exports) module.exports = api;
if (typeof globalThis !== "undefined") globalThis.CM = api;
