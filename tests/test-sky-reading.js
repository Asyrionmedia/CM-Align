// Tests for the server-side My Sky reading: tiers, approved entries,
// the style-file checks one rule at a time, the retry, and what gets saved.
// Run: node tests/test-sky-reading.js
const fs = require("fs");
const path = require("path");
const SKY = require("../sky-reading.js");
const { GOOD } = require("./test-sky-text.js");

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log("FAIL: " + msg); } }

const LIB_FILES = ["cm_align_astrology_library_v1.json", "cm_align_astrology_library_v2.json",
  "cm_align_astrology_library_v3.json", "cm_align_astrology_library_v4.json",
  "cm_align_astrology_library_v5.json", "cm_align_astrology_library_v6.json",
  "cm_align_astrology_library_v8.json"];

function readFile(name) { return fs.readFileSync(path.join(__dirname, "..", "files", name), "utf8"); }
const STYLE = JSON.parse(readFile("cm_align_astrology_style_v1.json"));
const PROMPT = readFile("cm_align_astrology_system_prompt.txt");
const LIBS = LIB_FILES.map(name => JSON.parse(readFile(name)));
const assets = { style: STYLE, prompt: PROMPT, libraries: LIBS };

/* ---------- the static data ---------- */
{
  ok(STYLE.limits_line === "Placements describe tendencies. They are not predictions or diagnoses.",
    "the style file carries the limits line");
  ok(Object.keys(STYLE.tiers).length === 4 && !!STYLE.tiers.snapshot, "the style file carries three tiers");
  ok(SKY.wordRange(STYLE, "snapshot").min === 200 && SKY.wordRange(STYLE, "snapshot").max === 280,
    "the snapshot word range is read from the style file");
  ok(SKY.wordRange(STYLE, "full").max === 750, "the full word range is read from the style file");
  ok(PROMPT.indexOf("CM Align astrology interpretations") > -1, "the system prompt loads as static data");
}

/* ---------- a reading that passes ---------- */
const PLACEMENTS = { sun: "Pisces", moon: "Libra", rising: "Capricorn" };

const p = SKY.normalise(PLACEMENTS);
const snapshot = SKY.collect({ assets: assets }, p, "snapshot");
const labels = SKY.labelsFor(p, snapshot.items);
function verdict(text) {
  return SKY.validateReading(text, { tier: "snapshot", style: STYLE, placements: p, labels: labels });
}

{
  const v = verdict(GOOD);
  ok(v.ok, "a reading that follows the style file passes: " + v.reasons.join("; "));
  ok(v.words >= 200 && v.words <= 280, "the passing reading is inside the snapshot range, got " + v.words);
}

/* ---------- rule: sections present, in order ---------- */
{
  const missing = GOOD.replace("**Where It Pulls**\n", "");
  const v1 = verdict(missing);
  ok(!v1.ok && v1.reasons.some(r => /section missing: Where It Pulls/.test(r)),
    "a missing section is caught, got " + v1.reasons.join("; "));

  const swapped = GOOD
    .replace("**Where It Works**", "**TMP**")
    .replace("**Try This**", "**Where It Works**")
    .replace("**TMP**", "**Try This**");
  const v2 = verdict(swapped);
  ok(!v2.ok && v2.reasons.some(r => /out of order/.test(r)),
    "sections out of order are caught, got " + v2.reasons.join("; "));
}

/* ---------- rule: banned phrases ---------- */
{
  STYLE.banned_phrases.forEach(function (phrase) {
    const text = GOOD.replace("People meet a composed, serious person first",
      "People meet a composed, serious person first, and " + phrase + " says so");
    const v = verdict(text);
    ok(!v.ok && v.reasons.some(r => r.indexOf("banned phrase: " + phrase) > -1),
      "the banned phrase is caught: " + phrase);
  });
  ok(verdict(GOOD.replace("Placements describe tendencies", "Placement patterns describe tendencies")).ok === false,
    "changing the limits line is caught");
}

/* ---------- rule: word count inside the tier range ---------- */
{
  const short = GOOD.split("**The Pattern**")[0] + "**The Pattern**\nShort.\n\n**Where It Pulls**\nShort.\n\n"
    + "**Where It Works**\nShort.\n\n**Your Choice Point**\nShort?\n\n**Try This**\nShort.\n\n"
    + "**Check-in**\nShort?\n\nPlacements describe tendencies. They are not predictions or diagnoses.";
  const v1 = verdict(short);
  ok(!v1.ok && v1.reasons.some(r => /under 200 words/.test(r)),
    "a reading under the tier range is caught, got " + v1.reasons.join("; "));

  const filler = (" This is one plain sentence about an ordinary day at home.").repeat(8);
  const long = GOOD.replace("**Where It Pulls**", filler + "\n\n**Where It Pulls**");
  const v2 = verdict(long);
  ok(!v2.ok && v2.reasons.some(r => /over 280 words/.test(r)),
    "a reading over the tier range is caught, got " + v2.reasons.join("; "));
}

/* ---------- rule: the limits line ---------- */
{
  const missing = GOOD.replace("\nPlacements describe tendencies. They are not predictions or diagnoses.", "");
  const v1 = verdict(missing);
  ok(!v1.ok && v1.reasons.some(r => /limits line missing/.test(r)),
    "a missing limits line is caught, got " + v1.reasons.join("; "));

  const notLast = GOOD.replace("Placements describe tendencies. They are not predictions or diagnoses.",
    "Placements describe tendencies. They are not predictions or diagnoses.\n\nThank you for reading.");
  const v2 = verdict(notLast);
  ok(!v2.ok && v2.reasons.some(r => /not the last line/.test(r)),
    "a limits line that is not last is caught, got " + v2.reasons.join("; "));
}

/* ---------- rule: every parenthetical basis was supplied ---------- */
{
  const invented = GOOD.replace("(Moon in Libra)", "(Aries Moon)");
  const v1 = verdict(invented);
  ok(!v1.ok && v1.reasons.some(r => /basis not supplied/.test(r)),
    "a parenthetical basis that was not supplied is caught, got " + v1.reasons.join("; "));

  const combo = GOOD.replace("(Capricorn Rising, Pisces Sun, Libra Moon)",
    "(Capricorn Rising, Pisces Sun, Libra Moon, Leo Mars)");
  const v2 = verdict(combo);
  ok(!v2.ok && v2.reasons.some(r => /Leo Mars/.test(r)), "one bad basis in a list is caught");

  const goodCombo = GOOD.replace("(Moon in Libra, Capricorn Rising)",
    "(Libra Moon and Capricorn Rising)");
  ok(verdict(goodCombo).ok, "two supplied bases joined with 'and' pass: " + verdict(goodCombo).reasons.join("; "));
}

/* ---------- rule: no placement named that was not supplied ---------- */
{
  const text = GOOD.replace("You settle when relationships are calm.", "Your Scorpio Moon wants depth.");
  const v = verdict(text);
  ok(!v.ok && v.reasons.some(r => /placement not supplied: Scorpio Moon/.test(r)),
    "a placement in the prose that was not supplied is caught, got " + v.reasons.join("; "));
}

/* ---------- tiers and the factors each one allows ---------- */
{
  const fullP = SKY.normalise({
    sun: "Pisces", moon: "Libra", mercury: "Aquarius", venus: "Aries", mars: "Cancer",
    jupiter: "Leo", saturn: "Aquarius", uranus: "Capricorn", neptune: "Capricorn", pluto: "Scorpio",
    rising: "Capricorn", midheaven: "Scorpio", descendant: "Cancer",
    houses: { sun: 9, moon: 7 }, aspects: [{ a: "sun", b: "moon", aspect: "square", variant: "hard" }],
    patterns: ["natal.pattern.modality_heavy.cardinal", "natal.pattern.house_cluster.house7"]
  });
  ok(SKY.chooseTier(fullP, STYLE, "") === "full", "a full chart chooses the full tier");
  ok(SKY.chooseTier(p, STYLE, "") === "snapshot", "Sun, Moon and Rising choose the snapshot tier");
  const blueP = SKY.normalise({ sun: "Pisces", moon: "Libra", rising: "Capricorn", mercury: "Aquarius",
    venus: "Aries", mars: "Cancer", midheaven: "Scorpio" });
  ok(SKY.chooseTier(blueP, STYLE, "") === "blueprint", "adding Mercury, Venus, Mars and Midheaven chooses blueprint");
  ok(SKY.chooseTier(fullP, STYLE, "snapshot") === "snapshot", "a named tier is used as given");
  ok(SKY.chooseTier(fullP, STYLE, "weekend") === "", "an unknown tier is refused");

  const noTime = SKY.normalise({ sun: "Pisces", moon: "Libra", rising: "Capricorn",
    mercury: "Aquarius", venus: "Aries", mars: "Cancer", midheaven: "Scorpio", unknownTime: true });
  ok(SKY.chooseTier(noTime, STYLE, "") === "snapshot",
    "without a birth time the raised inputs cannot choose a bigger tier");

  const snapshotKeys = SKY.factorKeys("snapshot", p);
  ok(snapshotKeys.join(",") === "sun,moon,rising", "snapshot allows only Sun, Moon and Rising, got " + snapshotKeys);
  const fullKeys = SKY.factorKeys("full", fullP);
  ["jupiter", "saturn", "uranus", "neptune", "pluto", "houses", "aspects", "patterns", "descendant"]
    .forEach(k => ok(fullKeys.indexOf(k) > -1, "full allows " + k));
  const noTimeKeys = SKY.factorKeys("full", SKY.normalise(Object.assign({}, fullP, { unknownTime: true })));
  ["rising", "midheaven", "descendant", "houses"].forEach(k =>
    ok(noTimeKeys.indexOf(k) === -1, "without a birth time full drops " + k));
  ok(noTimeKeys.indexOf("aspects") > -1, "aspects stay without a birth time");
}

/* ---------- entries: approved only, by id, nothing guessed ---------- */
{
  const snap = SKY.collect({ assets: assets }, SKY.normalise(PLACEMENTS), "snapshot");
  ok(snap.items.length === 3, "snapshot collects three entries, got " + snap.items.length);
  ok(snap.items.map(i => i.id).join(",") === "natal.sun.pisces,natal.moon.libra,natal.rising.capricorn",
    "the ids are built from the calculated signs, got " + snap.items.map(i => i.id).join(","));

  const fullP = SKY.normalise({ sun: "Pisces", moon: "Libra", mercury: "Aquarius", venus: "Aries",
    mars: "Cancer", jupiter: "Leo", saturn: "Aquarius", rising: "Capricorn", midheaven: "Scorpio",
    houses: { sun: 9 }, aspects: [{ a: "sun", b: "moon", aspect: "square", variant: "hard" }],
    patterns: ["natal.pattern.modality_heavy.cardinal", "natal.pattern.house_cluster.house7"] });
  const full = SKY.collect({ assets: assets }, fullP, "full");
  ok(full.items.some(i => i.id === "natal.sun.house9"), "a house entry is collected by planet and house");
  ok(full.items.some(i => i.id === "natal.aspect.sun_moon.hard"), "an aspect entry is collected by pair and variant");
  ok(full.items.some(i => i.id === "natal.pattern.modality_heavy.cardinal"), "a pattern entry is collected by id");
  ok(!full.missing.some(id => id === "natal.sun.house9"), "an entry that exists is not listed as missing");
  ok(full.items.every(i => i.entry.status === "approved"), "every collected entry is approved");

  const versions = SKY.libraryVersions(full.items);
  ok(versions.length > 0 && versions.every(v => v.version && v.library), "the library versions travel with the entries");

  // a draft entry is skipped, and its id is reported, never filled in
  const draftLibs = JSON.parse(JSON.stringify(LIBS));
  draftLibs[0].entries.forEach(e => { if (e.id === "natal.sun.pisces") e.status = "draft"; });
  const draft = SKY.collect({ assets: { libraries: draftLibs } }, SKY.normalise(PLACEMENTS), "snapshot");
  ok(draft.items.length === 2, "a draft entry is not collected, got " + draft.items.length);
  ok(draft.missing.indexOf("natal.sun.pisces") > -1, "the skipped id is reported as missing");

  // an unknown sign id resolves to nothing at all
  const odd = SKY.normalise({ sun: "Ophiuchus" });
  ok(Object.keys(odd.planets).length === 0, "a sign the engine never produces is not a placement");
  const oddHit = SKY.collect({ assets: assets }, odd, "snapshot");
  ok(oddHit.items.length === 0, "a sign outside the library collects nothing");
  ok(oddHit.missing.length === 0, "an unknown sign is not turned into a guessed id");

  // patterns that need the birth time are dropped when it is unknown
  const noTimeP = SKY.normalise({ sun: "Pisces", moon: "Libra", unknownTime: true,
    patterns: ["natal.pattern.house_cluster.house7", "natal.pattern.modality_heavy.cardinal"] });
  const noTime = SKY.collect({ assets: assets }, noTimeP, "full");
  ok(!noTime.items.some(i => i.id === "natal.pattern.house_cluster.house7"),
    "a house cluster pattern is left out without a birth time");
  ok(noTime.items.some(i => i.id === "natal.pattern.modality_heavy.cardinal"),
    "a date-only pattern stays");
}

/* ---------- the model call itself ---------- */
const realFetch = global.fetch;
let sent = [];
function model(script) {
  let i = 0;
  sent = [];
  global.fetch = async function (url, init) {
    sent.push({ url: url, body: JSON.parse(init.body) });
    const step = script[Math.min(i, script.length - 1)];
    i++;
    if (step && step.error) {
      return { ok: false, status: step.status || 500, text: async () => "{\"error\":\"boom\"}" };
    }
    return { ok: true, json: async () => ({ choices: [{ message: { content: step } }] }) };
  };
}

(async function () {
  const records = [];
  const store = async record => { records.push(record); return record; };
  const cfg = { key: "test-key", base: "http://model.test/v1", model: "mock", assets: assets, store: store };

  {
    const out = await SKY.runReading(Object.assign({}, cfg, { key: "" }), { placements: PLACEMENTS });
    ok(out.status === 503 && out.body.error === "no_key", "no key answers 503 and sends no reading");
  }
  {
    const out = await SKY.runReading(cfg, { placements: { sun: "Pisces" }, tier: "weekend" });
    ok(out.status === 400 && out.body.error === "bad_tier", "an unknown tier is a 400");
  }
  {
    const out = await SKY.runReading(cfg, { placements: { sun: "Ophiuchus" } });
    ok(out.status === 400, "placements with no usable factor are a 400");
  }
  {
    const emptyCfg = Object.assign({}, cfg, { assets: { style: STYLE, prompt: PROMPT, libraries: [] } });
    const out = await SKY.runReading(emptyCfg, { placements: { sun: "Aries", moon: "Taurus" } });
    ok(out.status === 422 && out.body.error === "no_entries", "no approved entry answers 422");
    ok(out.body.missing.length === 2, "the missing ids are named");
    ok(!out.body.reading, "no reading is made without entries");
  }

  /* a good first answer: the message, the save, the answer */
  {
    model([GOOD]);
    records.length = 0;
    const out = await SKY.runReading(cfg, { placements: PLACEMENTS });
    ok(out.status === 200 && out.body.ok === true, "a passing reading comes back ok");
    ok(out.body.reading === GOOD, "the text is returned as written");
    ok(out.body.tier === "snapshot", "the tier is chosen and returned");
    ok(out.body.entryIds.length === 3, "the entry ids are returned");
    ok(out.body.libraryVersions.length > 0, "the library version is returned");
    ok(out.body.attempts === 1, "one attempt was enough");
    ok(/^SKR-/.test(out.body.id), "the reading has an id");

    ok(sent.length === 1, "the model was called once");
    ok(sent[0].url === "http://model.test/v1/chat/completions", "the model is called at the configured base");
    ok(sent[0].body.messages[0].role === "system" && sent[0].body.messages[0].content === PROMPT,
      "the system prompt is the system message");
    const user = sent[0].body.messages[1].content;
    ["natal.sun.pisces", "natal.moon.libra", "natal.rising.capricorn"].forEach(id =>
      ok(user.indexOf(id) > -1, "the user message carries " + id));
    ok(user.indexOf("Placements describe tendencies") > -1, "the user message carries the limits line");
    ok(user.indexOf("Snapshot") === -1 && /Length: 200 to 280 words/.test(user),
      "the user message carries the tier length");

    ok(records.length === 1, "the reading was saved once");
    const rec = records[0];
    ok(rec.text === GOOD, "the saved record holds the text");
    ok(rec.placements.planets.sun === "Pisces" && rec.placements.planets.rising === undefined,
      "the saved record holds the input placements");
    ok(rec.entryIds.join(",") === out.body.entryIds.join(","), "the saved record holds the entry ids");
    ok(rec.libraryVersions.length > 0 && rec.styleVersion === STYLE.version,
      "the saved record holds the library and style versions");
    ok(rec.status === "ready" && rec.tier === "snapshot", "the saved record says what it is");
  }

  /* first answer fails, the second passes */
  {
    model(["**Core Message**\nToo short.", GOOD]);
    records.length = 0;
    const out = await SKY.runReading(cfg, { placements: PLACEMENTS });
    ok(out.status === 200 && out.body.ok === true, "a retry that passes returns a reading");
    ok(out.body.attempts === 2, "the retry is counted, got " + out.body.attempts);
    ok(sent.length === 2, "the model was called twice");
    ok(sent[1].body.messages.length === 4, "the retry carries the failed answer and the reasons");
    ok(/failed these checks/.test(sent[1].body.messages[3].content), "the retry names the failed checks");
    ok(records.length === 1 && records[0].status === "ready" && records[0].attempts === 2,
      "the saved record is the one that passed");
  }

  /* both answers fail: entries without a reading, and the failure is kept */
  {
    model(["**Core Message**\nToo short and the universe says so."]);
    records.length = 0;
    const out = await SKY.runReading(cfg, { placements: PLACEMENTS });
    ok(out.status === 200 && out.body.ok === false && out.body.error === "validation",
      "two failed answers return the entries without a reading");
    ok(!out.body.reading, "no reading text is returned");
    ok(out.body.reasons.length > 0, "the reasons are returned");
    ok(out.body.entries.length === 3, "the placement entries are returned instead");
    ok(out.body.entries[0].entry.status === "approved", "the fallback entries are the approved ones");
    ok(out.body.attempts === 2, "it tried twice");
    ok(sent.length === 2, "the model was called twice before giving up");
    ok(records.length === 1 && records[0].status === "failed", "the failure was saved");
    ok(records[0].text === "" && records[0].reasons.length > 0, "the saved failure has reasons and no text");
    ok(records[0].entryIds.length === 3 && records[0].placements.planets.moon === "Libra",
      "the saved failure still holds the inputs and ids");
  }

  /* the provider itself failing is reported, not retried into a fake reading */
  {
    model([{ error: true, status: 500 }]);
    records.length = 0;
    const out = await SKY.runReading(cfg, { placements: PLACEMENTS });
    ok(out.status === 502 && out.body.error === "provider", "a provider failure is a 502");
    ok(sent.length === 1, "a provider failure is not retried");
    ok(records.length === 0, "nothing is saved for a provider failure");
  }

  /* unknown birth time: no time-based entries in the message, no time patterns */
  {
    model([GOOD.replace("(Capricorn Rising, Pisces Sun, Libra Moon)", "(Pisces Sun, Libra Moon)")
      .replace(" (Capricorn Rising)", " (Pisces Sun)")]);
    records.length = 0;
    const noTime = { sun: "Pisces", moon: "Libra", unknownTime: true,
      patterns: ["natal.pattern.house_cluster.house7", "natal.pattern.modality_heavy.cardinal"] };
    const out = await SKY.runReading(cfg, { placements: noTime, tier: "full" });
    const user = sent[0].body.messages[1].content;
    ok(user.indexOf("natal.pattern.house_cluster") === -1, "a time-based pattern never reaches the model");
    ok(user.indexOf("natal.pattern.modality_heavy.cardinal") > -1, "a date-only pattern does reach the model");
    ok(user.indexOf("\"angles\": {}") > -1, "the model is told there are no angles");
    ok(out.body.tier === "full", "the named tier is kept when the birth time is unknown, got " + out.body.tier);
  }

  global.fetch = realFetch;
  console.log("\n" + (fails === 0 ? "ALL PASS" : fails + " FAILURES") + " — " + checks + " checks");
  process.exit(fails === 0 ? 0 : 1);
})();
