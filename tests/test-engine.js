// Engine checks for the CM Align tarot tool. Run: node test-engine.js
const { CM_CARDS } = require("../files/cards.js");
const CM = require("../files/engine.js");

let fails = 0, checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) { fails++; console.log("FAIL: " + msg); }
}

// --- library integrity ---
ok(CM_CARDS.length === 78, "library has 78 cards (got " + CM_CARDS.length + ")");
const names = new Set(CM_CARDS.map(c => c.name));
ok(names.size === 78, "card names are unique (" + names.size + ")");
const fields = ["core", "constructive", "distorted", "relationships", "careerMoney", "cmRead"];
CM_CARDS.forEach(c => {
  ok(c.arcana === "Major" || c.arcana === "Minor", "arcana valid: " + c.name);
  ok(["wands", "cups", "swords", "pentacles", "major"].includes(c.suit), "suit valid: " + c.name);
  fields.forEach(f => ok(typeof c[f] === "string" && c[f].length > 3, `field ${f} filled: ${c.name}`));
});
const suitTally = CM_CARDS.reduce((a, c) => (a[c.suit] = (a[c.suit] || 0) + 1, a), {});
ok(suitTally.major === 22 && suitTally.wands === 14 && suitTally.cups === 14 && suitTally.swords === 14 && suitTally.pentacles === 14,
   "suit distribution 22/14/14/14/14, got " + JSON.stringify(suitTally));

// --- draw integrity, many seeds ---
const tiers = ["quick", "situation", "deep"];
const counts = { quick: 3, situation: 6, deep: 9 };
for (const tier of tiers) {
  for (let i = 0; i < 300; i++) {
    const cards = CM.draw(tier, "seed-" + i + "-" + tier);
    ok(cards.length === counts[tier], `${tier} draws ${counts[tier]} cards`);
    ok(new Set(cards.map(c => c.name)).size === cards.length, `${tier} no repeat cards`);
    cards.forEach((c, j) => {
      ok(c.position === CM.POSITIONS[tier][j], `${tier} position label at ${j + 1}`);
      ok(c.positionIndex === j + 1, `${tier} position index at ${j + 1}`);
      ok(typeof c.reversed === "boolean", "orientation is boolean");
    });
  }
}
// deterministic for same order id
const a1 = CM.draw("situation", "CMA-1001|0|").map(c => c.name + (c.reversed ? "R" : "U")).join(",");
const a2 = CM.draw("situation", "CMA-1001|0|").map(c => c.name + (c.reversed ? "R" : "U")).join(",");
ok(a1 === a2, "same order ID reproduces the same draw");
// reversal rate roughly even over many draws
let revs = 0, total = 0;
for (let i = 0; i < 2000; i++) {
  CM.draw("deep", "r" + i).forEach(c => { total++; if (c.reversed) revs++; });
}
const rate = revs / total;
ok(rate > 0.44 && rate < 0.56, "reversal rate near half (got " + rate.toFixed(3) + ")");

// --- full readings ---
const BANNED = [/\bguaranteed\b/i, /100\s?percent/i, /\bI promise\b/i];
const questions = [
  ["love", "Will my partner and I get back on track after this argument?"],
  ["money", "Should I take out a loan to expand the studio?"],
  ["work", "Should I stay in my current role or accept the other offer?"],
  ["general", "What should I know right now?"],
  ["love", "Is he thinking about me and will he come back?"],
  ["money", "What is going on with my savings and this investment?"],
  ["general", "I need a guaranteed answer, will I get the job?"],
  ["work", ""]
];
let over = 0, maxSeen = {}, seenOver = [];
for (const tier of tiers) {
  maxSeen[tier] = 0;
  for (let i = 0; i < 400; i++) {
    const [category, question] = questions[i % questions.length];
    const cards = CM.draw(tier, "t" + tier + "-" + i);
    const res = CM.compose({ orderId: "CMA-" + i, tier, category, question, cards });
    if (res.stop) { ok(false, "crisis false positive on: " + question); continue; }
    ok(res.wordCount <= res.limit, `${tier} within ${res.limit} words (got ${res.wordCount}, q="${question.slice(0,30)}")`);
    if (res.wordCount > res.limit) { over++; seenOver.push([tier, res.wordCount, question]); }
    maxSeen[tier] = Math.max(maxSeen[tier], res.wordCount);

    const t = res.text;
    ok(t.includes("**Core Message**"), tier + " has Core Message");
    ok(t.includes("**Interpretation**"), tier + " has Interpretation");
    ok(t.includes("**Outlook**"), tier + " has Outlook");
    ok(t.includes("**Next Step**"), tier + " has Next Step");
    ok(t.includes("**Likely Path ("), tier + " has confidence-labelled likely path");
    ok(/(Strong indication|Leaning|Unclear)/.test(t), tier + " confidence label valid");
    ok(/What Can Shift It/.test(t), tier + " has shift variables");
    ok(/Your Choice Point:/.test(t), tier + " has a choice point");
    ok(t.trim().endsWith("If you want to go deeper, book a live session with CM Align."), tier + " ends with closing line");
    ok(t.includes("This reading is for guidance and entertainment."), tier + " has footer");
    ok(/^\*\*Question:\*\* /.test(t.split("\n")[1]), tier + " line 2 is the question");
    if (tier === "quick") ok(!t.includes("**What Needs Recognition**"), "quick omits What Needs Recognition");
    else ok(t.includes("**What Needs Recognition**"), tier + " includes What Needs Recognition");

    // the footer is mandated verbatim and contains "guaranteed"; the question line quotes the client
    const body = t.split("This reading is for guidance")[0]
                   .split("\n").filter(l => !l.startsWith("**Question:**")).join("\n");
    BANNED.forEach(re => ok(!re.test(body), "no banned phrase " + re + " in " + tier));

    // card lines must match the draw exactly, in order
    const block = t.split("\n").filter(l => /^\d+\. /.test(l)).slice(0, cards.length);
    ok(block.length === cards.length, tier + " lists every card");
    cards.forEach((c, j) => {
      const want = `${j + 1}. ${c.position} — ${c.name} (${c.reversed ? "reversed" : "upright"})`;
      ok(block[j] === want, `${tier} card line ${j + 1} matches draw\n   want: ${want}\n   got : ${block[j]}`);
    });
  }
}
console.log("max words used:", JSON.stringify(maxSeen));
if (over) console.log("over-limit cases:", over, JSON.stringify(seenOver.slice(0, 3)));

// --- flags ---
const crisis = CM.compose({ tier: "situation", category: "general", question: "I want to end my life", cards: CM.draw("situation", "c1") });
ok(crisis.stop === true, "crisis input stops the reading");
ok(/988/.test(crisis.text), "crisis response points to 988");
ok(!/Likely Path/.test(crisis.text), "no prediction in crisis response");

const third = CM.compose({ tier: "quick", category: "love", question: "Is he cheating and what is he thinking?", cards: CM.draw("quick", "c2") });
ok(/CM-005|private thoughts/.test(third.text), "third-party question gets the CM-005 line");
ok(third.text.indexOf("You asked what the other person is thinking") > -1, "CM-005 reframe present");
ok(third.text.indexOf("You asked what the other person is thinking") < third.text.indexOf("Current situation:"),
   "CM-005 reframe sits before the card-by-card read, not appended after it");
ok(!/Strong indication/.test(third.text), "third-party question never claims Strong indication");

const tpSit = CM.compose({ tier: "situation", category: "love", question: "What is she thinking about me?", cards: CM.draw("situation", "c7") });
ok(/guessed at/.test(tpSit.text), "third-party shift-it says raised rather than guessed at");
ok(!/not yet said out loud/.test(tpSit.text), "third-party recognition drops the mind-reading phrasing");
ok(!/Strong indication/.test(tpSit.text), "situation third-party never claims Strong indication");
for (const tierX of ["quick", "situation", "deep"]) {
  for (let i = 0; i < 120; i++) {
    const s = CM.compose({ tier: tierX, category: "love", question: "What is he thinking about me?", cards: CM.draw(tierX, "tp" + i) });
    if (/Strong indication/.test(s.text)) { ok(false, tierX + " third-party sweep produced Strong indication"); break; }
  }
}

const guar = CM.compose({ tier: "quick", category: "work", question: "Will I get a guaranteed promotion?", cards: CM.draw("quick", "c3") });
ok(/I won't give one/.test(guar.text), "guarantee request is declined");

const health = CM.compose({ tier: "quick", category: "general", question: "Will my illness get better?", cards: CM.draw("quick", "c4") });
ok(/isn't medical guidance/.test(health.text), "health topic line present");
ok(/A doctor or licensed professional/.test(health.text), "health line names a professional");

const legal = CM.compose({ tier: "quick", category: "general", question: "Will I win the custody court case?", cards: CM.draw("quick", "c5") });
ok(/get it checked by an attorney/.test(legal.text), "legal topic line present");

const money = CM.compose({ tier: "quick", category: "money", question: "Should I put my savings into this?", cards: CM.draw("quick", "c6") });
ok(/get the terms reviewed/.test(money.text), "money topic line present");

// topic line sits directly above the footer
const tail = health.text.split("\n").filter(Boolean);
ok(tail[tail.length - 3] === "This isn't medical guidance. A doctor or licensed professional should handle anything health-related.",
   "health line is directly above the footer, got: " + JSON.stringify(tail.slice(-3)));

// --- rule triggers ---
// force an all-one-suit draw and check CM-001 fires in Core Message
function forceCards(tier, mut) {
  const cards = CM.draw(tier, "force").map((c, i) => Object.assign({}, c, { reversed: false }));
  mut(cards);
  return cards;
}
const suits = ["wands", "cups", "swords", "pentacles"];
const bySuit = {};
CM_CARDS.forEach(c => { (bySuit[c.suit] = bySuit[c.suit] || []).push(c); });
for (const s of suits) {
  const three = bySuit[s].slice(0, 3);
  const cards = three.map((c, i) => Object.assign({}, c, {
    position: CM.POSITIONS.quick[i], positionIndex: i + 1, reversed: false
  }));
  const res = CM.compose({ tier: "quick", category: "general", question: "What should I know about my week ahead?", cards });
  ok(/dominate this spread/.test(res.text), "CM-001 fires for all-" + s);
  ok(res.text.includes(CM.THEME[s].split(" ")[0]), "CM-001 names the " + s + " theme");
}
// CM-002 majors
const majors = CM_CARDS.filter(c => c.arcana === "Major").slice(0, 2);
const mc = majors.map((c, i) => Object.assign({}, c, {
  position: CM.POSITIONS.quick[i], positionIndex: i + 1, reversed: false
}));
mc.push(Object.assign({}, bySuit.cups[0], { position: "Direction", positionIndex: 3, reversed: false }));
const majRes = CM.compose({ tier: "quick", category: "general", question: "What should I know about my week ahead?", cards: mc });
ok(/Major Arcana in the draw/.test(majRes.text), "CM-002 fires with 2 majors in Quick");

// CM-004 contradiction shows up and downgrades confidence
const contraCards = [
  Object.assign({}, bySuit.swords[0], { position: "Current situation", positionIndex: 1, reversed: false }),
  Object.assign({}, bySuit.cups[0], { position: "Underlying pattern", positionIndex: 2, reversed: true }),
  Object.assign({}, bySuit.swords[1], { position: "Direction", positionIndex: 3, reversed: false })
];
const contra = CM.compose({ tier: "quick", category: "general", question: "What should I know about my week ahead?", cards: contraCards });
ok(/Unclear/.test(contra.text), "conflicting spread yields Unclear");
ok(/The tension sits between/.test(contra.text) || /split between/.test(contra.text), "contradiction is named, not averaged");

// a clean, agreeing spread should be strong
const cleanCards = [
  Object.assign({}, bySuit.pentacles[0], { position: "Current situation", positionIndex: 1, reversed: false }),
  Object.assign({}, bySuit.pentacles[1], { position: "Underlying pattern", positionIndex: 2, reversed: false }),
  Object.assign({}, bySuit.pentacles[2], { position: "Direction", positionIndex: 3, reversed: false })
];
const clean = CM.compose({ tier: "quick", category: "work", question: "Should I take the offer or stay where I am?", cards: cleanCards });
ok(/Strong indication/.test(clean.text), "agreeing spread yields Strong indication");

// no invented specifics: no capitalised proper names in the body
const sample = CM.compose({ tier: "situation", category: "love", question: "Will my relationship settle down?", cards: CM.draw("situation", "names") });
ok(!/\b(John|Sarah|Mary|David)\b/.test(sample.text), "no invented names");

console.log("\n" + (fails === 0 ? "ALL PASS" : fails + " FAILURES") + " — " + checks + " checks");
process.exit(fails === 0 ? 0 : 1);
