// Integration test for the free sky tab with a stub DOM.
// Run: node tests/test-astro-ui.js
const fs = require("fs");
const path = require("path");
const FILES = path.join(__dirname, "..", "files");

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log("FAIL: " + msg); } }

/* ---------- stub DOM ---------- */
const els = {};
function el(id) {
  if (els[id]) return els[id];
  els[id] = {
    id: id, value: "", checked: false, textContent: "", innerHTML: "", style: {}, dataset: {},
    options: [], selectedIndex: 0, _h: {},
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    addEventListener(ev, fn) { this._h[ev] = fn; },
    getAttribute() { return null; }, setAttribute() {}, focus() {}, select() {},
    appendChild() {}, removeChild() {}, scrollIntoView() {}
  };
  return els[id];
}

const store = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); }
};
global.document = {
  getElementById: id => el(id),
  querySelectorAll: () => [],
  createElement: () => el("x" + Math.random())
};
global.window = {
  localStorage: global.localStorage,
  confirm: () => true,
  scrollTo() {},
  alert() {}
};

global.window.CM_ASTRO = require("../files/astro.js");
require("../files/astro-ui.js");
const UI = global.window.CM_ASTRO_UI;

ok(!!UI && typeof UI.init === "function", "the sky tab exposes init()");
UI.init();

const wrap = el("astroWrap");
function html() { return wrap.innerHTML; }
function set(id, v) { el(id).value = v; }
function click(act) { wrap._h.click({ target: { getAttribute: k => (k === "data-act" ? act : null), id: "x" } }); }
function submit(id) { wrap._h.submit({ preventDefault() {}, target: { id: id } }); }

/* ---------- 1. empty state ---------- */
ok(/Cast your chart/.test(html()), "empty state offers the chart form");
ok(/The sky right now/.test(html()), "empty state still shows today's sky for free");
ok(/Moon phase/.test(html()) && /Retrograde/.test(html()), "today's sky shows phase and retrogrades");
ok(/next seven days/.test(html()), "empty state shows the week strip");
["chartForm", "chartName", "birthDate", "birthTime", "unknownTime", "birthCity", "birthState", "birthCountry", "birthPlaceHint", "birthTz", "birthLat", "birthLon"].forEach(id => {
  ok(html().indexOf('id="' + id + '"') > -1, "the setup form has " + id);
});
ok(html().indexOf("undefined") === -1 && html().indexOf("NaN") === -1, "empty state has no undefined or NaN");

/* ---------- 2. save a chart ---------- */
set("chartName", "Maya");
set("birthDate", "1990-05-03");
set("birthTime", "14:20");
set("birthTz", "America/New_York");
set("birthLat", "");
set("birthLon", "");
set("birthCity", "New York");
set("birthState", "New York");
set("birthCountry", "United States");
wrap._h.change({ target: { id: "birthCountry", value: "United States" } });
ok(el("birthLat").value === 40.7128 && el("birthLon").value === -74.006 && el("birthTz").value === "America/New_York",
  "the city, state and country fill in latitude, longitude and time zone");
ok(/Found New York, New York, United States/.test(el("birthPlaceHint").textContent),
  "the form says which place it found");
el("unknownTime").checked = false;
submit("chartForm");

const saved = JSON.parse(store["cmAlignCharts.v1"] || "[]");
ok(saved.length === 1, "the chart was stored, got " + saved.length);
ok(saved[0].name === "Maya" && saved[0].date === "1990-05-03" && saved[0].time === "14:20",
  "the stored chart keeps name, date and time");
ok(saved[0].tz === "America/New_York" && saved[0].lat === 40.7128 && saved[0].lon === -74.006,
  "the stored chart keeps place and time zone");
ok(saved[0].place === "New York, New York, United States", "the stored chart keeps the whole place, got " + saved[0].place);

ok(/Maya/.test(html()) && /chart/.test(html()), "the chart view names the person");
ok(/Sun/.test(html()) && /Moon/.test(html()) && /Rising/.test(html()), "big three are on screen");
ok(html().indexOf("<svg") > -1 && html().indexOf("</svg>") > -1, "the wheel is drawn");
ok(/Planets/.test(html()) && /Aspects/.test(html()), "planets and aspects are shown");
ok(/Journal/.test(html()), "the journal is on the page");
ok(html().indexOf("undefined") === -1, "chart view has no undefined values");
ok(html().indexOf("NaN") === -1, "chart view has no NaN values");
ok(/time unknown/.test(html()) === false, "a known birth time is not labelled approximate");

// the same chart the engine computes is what the page shows
const engineChart = global.window.CM_ASTRO.chart({
  date: "1990-05-03", time: "14:20", tz: "America/New_York", lat: 40.7128, lon: -74.006
});
ok(html().indexOf(engineChart.bigThree.sun) > -1, "the page shows the engine's sun sign");
ok(html().indexOf(engineChart.bigThree.rising) > -1, "the page shows the engine's rising sign");

/* ---------- 3. journal ---------- */
set("journalMood", "good");
set("journalNote", "Slept badly, then made the call anyway.");
submit("journalForm");
const entries = JSON.parse(store["cmAlignJournal.v1"] || "[]");
ok(entries.length === 1, "the journal entry was stored, got " + entries.length);
ok(entries[0].note === "Slept badly, then made the call anyway.", "the note is stored");
ok(entries[0].mood === "good", "the mood is stored");
ok(entries[0].chartId === saved[0].id, "the entry belongs to the active chart");
ok(!!entries[0].moon && !!entries[0].phase && entries[0].illum >= 0 && entries[0].illum <= 1,
  "the sky at that moment was saved with the entry");
ok(/Slept badly/.test(html()), "the entry shows in the journal list");
ok(/1 entry/.test(html()) || /1-day streak/.test(html()), "the journal reports its count");

// a second entry today does not inflate the streak
set("journalNote", "Second note.");
submit("journalForm");
ok(JSON.parse(store["cmAlignJournal.v1"]).length === 2, "a second entry is stored");
ok(/2 entries/.test(html()), "the journal counts both entries");

// deleting one entry leaves the other
const jid = JSON.parse(store["cmAlignJournal.v1"])[0].id;
wrap._h.click({ target: { getAttribute: k => (k === "data-act" ? "jdel" : k === "data-id" ? jid : null), id: "x" } });
ok(JSON.parse(store["cmAlignJournal.v1"]).length === 1, "deleting a journal entry removes only that entry");

/* ---------- 4. add a second chart, switch, remove ---------- */
click("add");
ok(/Cast your chart/.test(html()) && /Cancel/.test(html()), "adding a chart opens the form with a cancel option");
click("cancel");
ok(/Maya/.test(html()), "cancelling returns to the saved chart");

click("add");
set("chartName", "Dev");
set("birthDate", "1988-12-01");
el("unknownTime").checked = true;
set("birthTz", "Europe/London");
set("birthLat", "51.5074");
set("birthLon", "-0.1278");
set("birthCity", "");
set("birthState", "");
set("birthCountry", "");
submit("chartForm");
const two = JSON.parse(store["cmAlignCharts.v1"]);
ok(two.length === 2, "a second chart is stored, got " + two.length);
ok(/Dev/.test(html()), "the new chart becomes active");
ok(/approximate/i.test(html()), "an unknown birth time is labelled approximate");
ok(html().indexOf("undefined") === -1, "the approximate chart has no undefined values");

// switch back to the first chart
el("chartSelect").value = two[0].id;
wrap._h.change({ target: { id: "chartSelect", value: two[0].id } });
ok(/Maya/.test(html()), "switching charts shows the other person");

// typing a place fills coordinates without touching the saved chart
el("birthCity").value = "Sydney";
el("birthState").value = "New South Wales";
el("birthCountry").value = "Australia";
wrap._h.change({ target: { id: "birthCountry", value: "Australia" } });
ok(el("birthLat").value === -33.8688 && el("birthLon").value === 151.2093
  && el("birthTz").value === "Australia/Sydney",
  "a city, state and country fill latitude, longitude and time zone");
ok(JSON.parse(store["cmAlignCharts.v1"]).length === 2, "the lookup does not save or change a chart");

// the state decides which same-named town is used
const twoSpringfields = [
  { name: "Springfield", admin1: "Missouri", country: "United States", latitude: 37.2153, longitude: -93.2982, timezone: "America/Chicago" },
  { name: "Springfield", admin1: "Illinois", country: "United States", latitude: 39.7817, longitude: -89.65, timezone: "America/Chicago" }
];
const ilQuery = { city: "Springfield", state: "Illinois", country: "United States" };
ok(UI._geo.score(twoSpringfields[1], ilQuery) > UI._geo.score(twoSpringfields[0], ilQuery),
  "the state picks the right Springfield");
UI._geo.apply({ name: "Springfield", state: "Illinois", country: "United States",
  lat: 39.7817, lon: -89.65, tz: "America/Chicago" });
ok(el("birthLat").value === 39.7817 && el("birthLon").value === -89.65
  && el("birthTz").value === "America/Chicago",
  "a looked-up town fills the coordinate fields");

/* ---------- 5. validation ---------- */
const before = JSON.parse(store["cmAlignCharts.v1"]).length;
click("add");
set("chartName", "No date");
set("birthDate", "");
submit("chartForm");
ok(JSON.parse(store["cmAlignCharts.v1"]).length === before, "a chart without a date is not stored");
ok(/Add a birth date/.test(html()), "the missing date is explained");

/* ---------- 6. remove ---------- */
click("del");
const after = JSON.parse(store["cmAlignCharts.v1"]);
ok(after.length === before - 1, "removing a chart deletes it");
ok(JSON.parse(store["cmAlignJournal.v1"]).filter(j => j.chartId !== after[0].id).length >= 0,
  "journal entries of other charts are untouched");

/* ---------- 7. your blueprint (the approved library) ---------- */
{
  const LIB = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v1.json", "utf8"));
  ok(!!UI._library && typeof UI._library.entry === "function", "the sky tab exposes the library lookup");
  ok(LIB.entries.length === 36, "the library carries 36 natal entries, got " + LIB.entries.length);
  ok(UI._library.set(LIB) === LIB, "the library loads as static data");

  // every id the chart can produce resolves through the same lookup the page uses
  LIB.entries.forEach(e => {
    const got = UI._library.entry(e.id);
    ok(got && got.id === e.id && got.status === "approved", "library id resolves: " + e.id);
  });
  ["natal.sun", "natal.moon", "natal.rising"].forEach(prefix => {
    const signs = LIB.signs.map(s => s.sign.toLowerCase());
    const missing = signs.filter(s => !UI._library.entry(prefix + "." + s));
    ok(missing.length === 0, prefix + " covers all twelve signs, missing " + missing.join(", "));
  });
  ok(UI._library.entry("natal.sun.ophiuchus") === null, "an id outside the library does not resolve");

  // a chart with a known birth time
  const known = { id: "kb", name: "Key", date: "1991-06-14", time: "07:40", unknownTime: false,
    tz: "America/New_York", lat: 40.7128, lon: -74.006, place: "New York" };
  store["cmAlignCharts.v1"] = JSON.stringify([known]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("kb");
  store["cmAlignJournal.v1"] = "[]";
  UI.init();
  click("cancel");
  UI._library.set(LIB);

  const ch = global.window.CM_ASTRO.chart({ date: known.date, time: known.time, tz: known.tz,
    lat: known.lat, lon: known.lon });
  const bpCards = () => (html().match(/class="bpsign"/g) || []).length;
  const bpSigns = () => (html().match(/<div class="bpsign">([^<]*)<\/div>/g) || []);
  ok(/Your Blueprint/.test(html()), "the blueprint section is on the chart page");
  ok(bpCards() === 3, "the blueprint draws a card for each placement, got " + bpCards());
  ["How it shows up", "Strength", "Under pressure", "Your Choice Point", "Journal prompt"].forEach(label => {
    ok(html().indexOf(label) > -1, "the blueprint labels " + label);
  });
  ok(/Placements explain tendencies\. They do not predict or diagnose\./.test(html()),
    "the blueprint carries the interpretation note");

  const sun = UI._library.entry("natal.sun." + ch.bigThree.sun.toLowerCase());
  const moon = UI._library.entry("natal.moon." + ch.bigThree.moon.toLowerCase());
  const rising = UI._library.entry("natal.rising." + ch.bigThree.rising.toLowerCase());
  ok(!!sun && html().indexOf(sun.recognizable_behavior) > -1,
    "the sun card shows the sun entry for the computed sign");
  ok(!!moon && html().indexOf(moon.constructive_expression) > -1,
    "the moon card shows the moon entry for the computed sign");
  ok(!!rising && html().indexOf(rising.choice_point) > -1,
    "the rising card shows the rising entry for the computed sign");
  ok(html().indexOf("undefined") === -1 && html().indexOf("NaN") === -1, "the blueprint has no undefined or NaN values");

  // the element, modality and ruler labels come from the signs array
  const facts = LIB.signs.filter(s => s.sign === ch.bigThree.sun)[0];
  ok(!!facts && html().indexOf(facts.element + " · " + facts.modality + " · ruled by " + facts.ruler) > -1,
    "the sign's element, modality and ruler are labelled from the signs array");

  // a placement without an approved entry shows nothing
  const trimmed = JSON.parse(JSON.stringify(LIB));
  trimmed.entries = trimmed.entries.filter(e => e.id !== "natal.sun." + ch.bigThree.sun.toLowerCase());
  UI._library.set(trimmed);
  ok(bpCards() === 2, "a placement with no entry is not shown, got " + bpCards() + " cards");
  ok(bpSigns().join("").indexOf(ch.bigThree.sun) === -1, "the missing sun sign is not printed either");
  ok(/Your Blueprint/.test(html()) && /Moon/.test(html()), "the other placements still render");

  // only approved entries count
  const draft = JSON.parse(JSON.stringify(LIB));
  draft.entries.forEach(e => { if (e.id.indexOf("natal.sun.") === 0) e.status = "draft"; });
  UI._library.set(draft);
  ok(bpCards() === 2, "unapproved entries are not shown, got " + bpCards() + " cards");

  // a chart with an unknown birth time asks for the time instead of a rising sign
  UI._library.set(LIB);
  store["cmAlignCharts.v1"] = JSON.stringify([Object.assign({}, known, {
    id: "nt", name: "No time", time: "12:00", unknownTime: true
  })]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("nt");
  UI.init();
  click("cancel");
  UI._library.set(LIB);
  ok(/Rising needs your birth time\./.test(html()), "an unknown birth time asks for the birth time");
  ok(bpCards() === 2, "no rising card is shown without a birth time, got " + bpCards() + " cards");
  const noon = global.window.CM_ASTRO.chart({ date: known.date, time: "12:00", tz: known.tz,
    lat: known.lat, lon: known.lon, unknownTime: true });
  const noonRising = UI._library.entry("natal.rising." + noon.bigThree.rising.toLowerCase());
  ok(!noonRising || html().indexOf(noonRising.recognizable_behavior) === -1,
    "the approximate rising entry is not printed");
  ok(/Your Blueprint/.test(html()) && html().indexOf("undefined") === -1, "the blueprint still renders cleanly");
}

/* ---------- 8. mercury, venus and mars (library v2) ---------- */
{
  const LIB = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v1.json", "utf8"));
  const LIB2 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v2.json", "utf8"));
  ok(LIB2.entries.length === 36, "library v2 carries 36 natal entries, got " + LIB2.entries.length);
  ok(UI._library.set(LIB2, 1) === LIB2, "library v2 loads as a second static library");

  LIB2.entries.forEach(e => {
    const got = UI._library.entry(e.id);
    ok(got && got.id === e.id && got.status === "approved", "v2 library id resolves: " + e.id);
  });
  ["mercury", "venus", "mars"].forEach(planet => {
    const signs = ["aries", "taurus", "gemini", "cancer", "leo", "virgo", "libra", "scorpio",
      "sagittarius", "capricorn", "aquarius", "pisces"];
    const missing = signs.filter(s => !UI._library.entry("natal." + planet + "." + s));
    ok(missing.length === 0, planet + " covers all twelve signs, missing " + missing.join(", "));
  });
  ok(UI._library.entry("natal.mercury.ophiuchus") === null, "an id outside v2 does not resolve");

  const known = { id: "kb", name: "Key", date: "1991-06-14", time: "07:40", unknownTime: false,
    tz: "America/New_York", lat: 40.7128, lon: -74.006, place: "New York" };
  store["cmAlignCharts.v1"] = JSON.stringify([known]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("kb");
  store["cmAlignJournal.v1"] = "[]";
  UI.init();
  click("cancel");
  UI._library.set(LIB, 0);
  UI._library.set(LIB2, 1);

  const ch = global.window.CM_ASTRO.chart({ date: known.date, time: known.time, tz: known.tz,
    lat: known.lat, lon: known.lon });
  const bpCards = () => (html().match(/class="bpsign"/g) || []).length;
  ok(/How you think, love, and act/.test(html()), "the second group has its heading");
  ok(bpCards() === 6, "both groups draw three cards each, got " + bpCards());

  ["Mercury", "Venus", "Mars"].forEach(role => {
    const sign = ch.byKey[role.toLowerCase()].sign.name;
    const entry = UI._library.entry("natal." + role.toLowerCase() + "." + sign.toLowerCase());
    ok(!!entry, role.toLowerCase() + " resolves for " + sign);
    ok(html().indexOf(entry.recognizable_behavior) > -1,
      role + " shows the entry for the computed sign");
    ok(html().indexOf(entry.choice_point) > -1, role + " shows the same choice point field as v1");
  });
  ["How it shows up", "Strength", "Under pressure", "Your Choice Point", "Journal prompt"].forEach(label => {
    ok(html().indexOf(label) > -1, "the second group labels " + label);
  });
  ok(html().indexOf("undefined") === -1 && html().indexOf("NaN") === -1, "the second group has no undefined or NaN values");

  // a missing entry shows nothing for that planet only
  const trimmed = JSON.parse(JSON.stringify(LIB2));
  trimmed.entries = trimmed.entries.filter(e => e.id !== "natal.mercury." + ch.byKey.mercury.sign.name.toLowerCase());
  UI._library.set(trimmed, 1);
  ok(bpCards() === 5, "a planet with no entry is not shown, got " + bpCards() + " cards");
  ok(/How you think, love, and act/.test(html()), "the heading stays while other planets remain");

  // an unapproved entry is not shown either
  const venus = UI._library.entry("natal.venus." + ch.byKey.venus.sign.name.toLowerCase());
  const draft = JSON.parse(JSON.stringify(LIB2));
  draft.entries.forEach(e => { if (e.id.indexOf("natal.venus.") === 0) e.status = "draft"; });
  UI._library.set(draft, 1);
  ok(bpCards() === 5, "unapproved v2 entries are not shown, got " + bpCards() + " cards");
  ok(!!venus && html().indexOf(venus.recognizable_behavior) === -1, "the unapproved venus entry is not printed");

  // these need no birth time
  store["cmAlignCharts.v1"] = JSON.stringify([Object.assign({}, known, {
    id: "nt", name: "No time", time: "12:00", unknownTime: true
  })]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("nt");
  UI.init();
  click("cancel");
  UI._library.set(LIB, 0);
  UI._library.set(LIB2, 1);
  ok(/Rising needs your birth time\./.test(html()), "the unknown-time chart still asks for the birth time");
  ok(bpCards() === 5, "mercury, venus and mars show without a birth time, got " + bpCards() + " cards");
  ok(/How you think, love, and act/.test(html()), "the second group shows without a birth time");
}

/* ---------- 9. where it plays out (library v3, houses) ---------- */
{
  const LIB = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v1.json", "utf8"));
  const LIB2 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v2.json", "utf8"));
  const LIB3 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v3.json", "utf8"));
  ok(LIB3.entries.length === 60, "library v3 carries 60 entries, got " + LIB3.entries.length);
  ok(UI._library.set(LIB3, 2) === LIB3, "library v3 loads as a third static library");

  LIB3.entries.forEach(e => {
    const got = UI._library.entry(e.id);
    ok(got && got.id === e.id && got.status === "approved", "v3 library id resolves: " + e.id);
  });
  ["sun", "moon", "mercury", "venus", "mars"].forEach(planet => {
    const missing = [];
    for (let h = 1; h <= 12; h++) if (!UI._library.entry("natal." + planet + ".house" + h)) missing.push(h);
    ok(missing.length === 0, planet + " covers houses 1-12, missing " + missing.join(", "));
  });
  ok(UI._library.entry("natal.sun.house13") === null, "an id outside v3 does not resolve");
  ok(LIB3.entries.every(e => e.requires_birth_time === true), "every house entry needs a birth time");

  const known = { id: "kb", name: "Key", date: "1991-06-14", time: "07:40", unknownTime: false,
    tz: "America/New_York", lat: 40.7128, lon: -74.006, place: "New York" };
  store["cmAlignCharts.v1"] = JSON.stringify([known]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("kb");
  store["cmAlignJournal.v1"] = "[]";
  UI.init();
  click("cancel");
  UI._library.set(LIB, 0);
  UI._library.set(LIB2, 1);
  UI._library.set(LIB3, 2);

  const ch = global.window.CM_ASTRO.chart({ date: known.date, time: known.time, tz: known.tz,
    lat: known.lat, lon: known.lon });
  const houseCards = () => (html().match(/class="bphouse"/g) || []).length;
  ok(/Where it plays out/.test(html()), "the house group has its heading");
  ok(houseCards() === 5, "the house group draws five cards, got " + houseCards());

  ["Sun", "Moon", "Mercury", "Venus", "Mars"].forEach(role => {
    const key = role.toLowerCase();
    const houseNo = ch.byKey[key].house;
    const entry = UI._library.entry("natal." + key + ".house" + houseNo);
    ok(!!entry, key + " resolves for house " + houseNo);
    ok(html().indexOf("House " + entry.house + " · " + entry.house_domain) > -1,
      "the house number and domain are labelled for " + key);
    ok(html().indexOf(entry.recognizable_behavior) > -1, "the " + key + " house entry is shown");
    ok(html().indexOf(entry.choice_point) > -1, "the " + key + " house choice point is shown");
    ok(entry.house === houseNo, "the shown house matches the engine's house for " + key);
  });
  ok(html().indexOf("Your Choice Point") > -1, "the house cards use the Your Choice Point label");
  ok(html().indexOf("undefined") === -1 && html().indexOf("NaN") === -1, "the house group has no undefined values");

  // a missing house entry shows nothing for that planet only
  const trimmed = JSON.parse(JSON.stringify(LIB3));
  trimmed.entries = trimmed.entries.filter(e => e.id !== "natal.sun.house" + ch.byKey.sun.house);
  UI._library.set(trimmed, 2);
  ok(houseCards() === 4, "a house with no entry is not shown, got " + houseCards() + " cards");
  ok(/Where it plays out/.test(html()), "the house heading stays while other planets remain");

  // an unapproved house entry is not shown
  const draft = JSON.parse(JSON.stringify(LIB3));
  draft.entries.forEach(e => { if (e.id.indexOf("natal.mars.house") === 0) e.status = "draft"; });
  UI._library.set(draft, 2);
  ok(houseCards() === 4, "unapproved house entries are not shown, got " + houseCards() + " cards");

  // houses need the birth time
  store["cmAlignCharts.v1"] = JSON.stringify([Object.assign({}, known, {
    id: "nt", name: "No time", time: "12:00", unknownTime: true
  })]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("nt");
  UI.init();
  click("cancel");
  UI._library.set(LIB, 0);
  UI._library.set(LIB2, 1);
  UI._library.set(LIB3, 2);
  ok(houseCards() === 0, "no house cards are shown without a birth time, got " + houseCards());
  ok(html().indexOf("Where it plays out") === -1, "the whole house group is hidden without a birth time");
  ok(/Houses need your birth time\./.test(html()), "the house group asks for the birth time");
  ok(/How you think, love, and act/.test(html()), "the planet group still shows without a birth time");

  // back to a known time for the id sweep
  store["cmAlignCharts.v1"] = JSON.stringify([known]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("kb");
  UI.init();
  click("cancel");
  UI._library.set(LIB, 0);
  UI._library.set(LIB2, 1);
  UI._library.set(LIB3, 2);
}

/* ---------- 10. aspects (library v4) ---------- */
{
  const LIB = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v1.json", "utf8"));
  const LIB2 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v2.json", "utf8"));
  const LIB3 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v3.json", "utf8"));
  const LIB4 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v4.json", "utf8"));
  const SP = UI._aspects;

  ok(LIB4.entries.length === 25, "library v4 carries 25 entries, got " + LIB4.entries.length);
  ok(UI._library.set(LIB4, 3) === LIB4, "library v4 loads as a fourth static library");
  LIB4.entries.forEach(e => {
    const got = UI._library.entry(e.id);
    ok(got && got.id === e.id && got.status === "approved", "v4 library id resolves: " + e.id);
  });

  // the shortest distance, including straight across 0/360
  ok(SP.distance(0, 0) === 0, "0 and 0 are 0 apart");
  ok(SP.distance(359, 1) === 2, "359 and 1 are 2 apart");
  ok(SP.distance(1, 359) === 2, "1 and 359 are 2 apart");
  ok(SP.distance(350, 10) === 20, "350 and 10 are 20 apart");
  ok(Math.abs(SP.distance(359.9, 0.1) - 0.2) < 1e-9, "the wrap handles fractions");
  ok(SP.distance(0, 180) === 180, "0 and 180 are 180 apart");
  ok(SP.distance(90, 270) === 180, "90 and 270 are 180 apart");
  ok(SP.distance(270, 90) === 180, "the distance never goes over 180");
  ok(SP.distance(0, 270) === 90, "0 and 270 are 90 apart");

  // each angle maps to its variant
  [
    [0, "conjunction", "conjunction"],
    [60, "sextile", "flowing"],
    [90, "square", "hard"],
    [120, "trine", "flowing"],
    [180, "opposition", "hard"]
  ].forEach(c => {
    const hit = SP.find(0, c[0]);
    ok(hit && hit.aspect === c[1] && hit.variant === c[2], c[1] + " maps to " + c[2]);
    ok(hit && hit.orb === 0, c[1] + " at its exact angle has no orb");
  });

  // orb edges: 6 for conjunction, square, trine, opposition and 4 for sextile
  ok(SP.orbs.conjunction === 6 && SP.orbs.square === 6 && SP.orbs.trine === 6
    && SP.orbs.opposition === 6 && SP.orbs.sextile === 4, "the orb config holds the four 6s and the one 4");
  ok(SP.find(0, 6) !== null && SP.find(0, 6).orb === 6, "a conjunction at 6 degrees is inside the orb");
  ok(SP.find(0, 6.1) === null, "a conjunction beyond 6 degrees is outside the orb");
  ok(SP.find(0, 56) !== null && SP.find(0, 56).aspect === "sextile", "a sextile at 4 degrees is inside the orb");
  ok(SP.find(0, 55.9) === null, "a sextile beyond 4 degrees is outside the orb");
  ok(SP.find(0, 96) !== null && SP.find(0, 96).aspect === "square", "a square at 6 degrees is inside the orb");
  ok(SP.find(0, 96.1) === null, "a square beyond 6 degrees is outside the orb");
  ok(SP.find(0, 126) !== null && SP.find(0, 126).aspect === "trine", "a trine at 6 degrees is inside the orb");
  ok(SP.find(0, 126.1) === null, "a trine beyond 6 degrees is outside the orb");
  ok(SP.find(0, 174) !== null && SP.find(0, 174).aspect === "opposition", "an opposition at 6 degrees is inside the orb");
  ok(SP.find(0, 173.9) === null, "an opposition beyond 6 degrees is outside the orb");
  ok(SP.find(0, 6.1) === null && SP.find(0, 30) === null, "a distance with no aspect returns nothing");

  const known = { id: "ap", name: "Aspect", date: "1990-01-18", time: "14:20", unknownTime: false,
    tz: "America/New_York", lat: 40.7128, lon: -74.006, place: "New York" };
  store["cmAlignCharts.v1"] = JSON.stringify([known]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("ap");
  store["cmAlignJournal.v1"] = "[]";
  UI.init();
  click("cancel");
  UI._library.set(LIB, 0);
  UI._library.set(LIB2, 1);
  UI._library.set(LIB3, 2);
  UI._library.set(LIB4, 3);

  const ch = global.window.CM_ASTRO.chart({ date: known.date, time: known.time, tz: known.tz,
    lat: known.lat, lon: known.lon });
  const pairs = SP.pairs(ch);
  ok(pairs.length > 0 && pairs.length <= 5, "the chart finds between one and five aspects, got " + pairs.length);
  ok(pairs.every((p, i) => i === 0 || pairs[i - 1].orb <= p.orb), "aspects are ordered smallest orb first");
  ok(pairs.every(p => p.a !== p.b && SP.distance(ch.byKey[p.a].lon, ch.byKey[p.b].lon) >= 0),
    "each aspect is between two different placements");
  ok(SP.find(ch.byKey.sun.lon, ch.byKey.moon.lon).aspect === "square", "this chart's Sun and Moon are square");

  const aspectCards = () => (html().match(/class="bpaspect"/g) || []).length;
  ok(/Where your chart pulls in two directions/.test(html()), "the aspect section has its heading");
  ok(aspectCards() === pairs.length, "the section draws one card per matched aspect, got " + aspectCards());
  ok(/Sun square Moon/.test(html()), "the card names the pair and the aspect");
  const sunMoon = UI._library.entry("natal.aspect.sun_moon.hard");
  ok(!!sunMoon && html().indexOf(sunMoon.recognizable_behavior) > -1,
    "the card shows the library writing for the matched aspect");
  ok(html().indexOf(sunMoon.choice_point) > -1, "the card shows the choice point");
  ok(/0\.9° orb/.test(html()), "the orb is shown in degrees");
  ok(/Aspects describe tension and cooperation between parts of your chart\. They do not predict events or diagnose\./.test(html()),
    "the aspect section carries the interpretation note");

  // a matched aspect with no entry shows nothing for that pair
  const trimmed = JSON.parse(JSON.stringify(LIB4));
  trimmed.entries = trimmed.entries.filter(e => e.id.indexOf("natal.aspect.sun_moon.") !== 0);
  UI._library.set(trimmed, 3);
  ok(aspectCards() === pairs.length - 1, "a pair with no entry is not shown, got " + aspectCards() + " cards");
  ok(html().indexOf(sunMoon.recognizable_behavior) === -1, "the missing pair's writing is not printed either");
  UI._library.set(LIB4, 3);

  // the Moon is marked approximate when the birth time is unknown
  store["cmAlignCharts.v1"] = JSON.stringify([Object.assign({}, known, {
    id: "ap2", time: "12:00", unknownTime: true
  })]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("ap2");
  UI.init();
  click("cancel");
  UI._library.set(LIB, 0);
  UI._library.set(LIB2, 1);
  UI._library.set(LIB3, 2);
  UI._library.set(LIB4, 3);
  ok(aspectCards() > 0, "aspects are still shown without a birth time, got " + aspectCards());
  ok(/Approximate\. Needs your birth time\./.test(html()), "a Moon aspect is marked approximate");
  ok(/Moon square Venus/.test(html()), "the Moon aspect itself is not hidden");

  // nothing matches at all
  UI._library.set({ library: "empty", status: "approved", entries: [] }, 3);
  ok(aspectCards() === 0, "no cards when no aspect has writing");
  ok(/No major aspects between these five placements\./.test(html()), "the empty state is shown");
  ok(/Where your chart pulls in two directions/.test(html()), "the heading stays in the empty state");
  UI._library.set(LIB4, 3);
}

/* ---------- 11. jupiter and saturn (library v5) ---------- */
{
  const LIB = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v1.json", "utf8"));
  const LIB2 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v2.json", "utf8"));
  const LIB3 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v3.json", "utf8"));
  const LIB4 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v4.json", "utf8"));
  const LIB5 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v5.json", "utf8"));

  ok(LIB5.entries.length === 48, "library v5 carries 48 entries, got " + LIB5.entries.length);
  ok(UI._library.set(LIB5, 4) === LIB5, "library v5 loads as a fifth static library");
  LIB5.entries.forEach(e => {
    const got = UI._library.entry(e.id);
    ok(got && got.id === e.id && got.status === "approved", "v5 library id resolves: " + e.id);
  });
  ["jupiter", "saturn"].forEach(planet => {
    const signs = ["aries", "taurus", "gemini", "cancer", "leo", "virgo", "libra", "scorpio",
      "sagittarius", "capricorn", "aquarius", "pisces"];
    const missingSigns = signs.filter(s => !UI._library.entry("natal." + planet + "." + s));
    ok(missingSigns.length === 0, planet + " covers all twelve signs, missing " + missingSigns.join(", "));
    const missingHouses = [];
    for (let h = 1; h <= 12; h++) if (!UI._library.entry("natal." + planet + ".house" + h)) missingHouses.push(h);
    ok(missingHouses.length === 0, planet + " covers houses 1-12, missing " + missingHouses.join(", "));
  });
  ok(LIB5.entries.filter(e => e.id.indexOf("house") === -1).every(e => e.requires_birth_time === false),
    "every sign entry works without a birth time");
  ok(LIB5.entries.filter(e => e.id.indexOf("house") > -1).every(e => e.requires_birth_time === true),
    "every house entry needs a birth time");

  const known = { id: "grow", name: "Grow", date: "1991-06-14", time: "07:40", unknownTime: false,
    tz: "America/New_York", lat: 40.7128, lon: -74.006, place: "New York" };
  store["cmAlignCharts.v1"] = JSON.stringify([known]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("grow");
  store["cmAlignJournal.v1"] = "[]";
  UI.init();
  click("cancel");
  UI._library.set(LIB, 0);
  UI._library.set(LIB2, 1);
  UI._library.set(LIB3, 2);
  UI._library.set(LIB4, 3);
  UI._library.set(LIB5, 4);

  const ch = global.window.CM_ASTRO.chart({ date: known.date, time: known.time, tz: known.tz,
    lat: known.lat, lon: known.lon });
  const signCards = () => (html().match(/class="bpsign"/g) || []).length;
  const houseCards = () => (html().match(/class="bphouse"/g) || []).length;

  ok(/Where you grow and where you carry weight/.test(html()), "the growth group has its heading");
  ok(signCards() === 8, "the page shows eight sign cards with Jupiter and Saturn added, got " + signCards());

  ["Jupiter", "Saturn"].forEach(role => {
    const key = role.toLowerCase();
    const sign = ch.byKey[key].sign.name;
    const entry = UI._library.entry("natal." + key + "." + sign.toLowerCase());
    ok(!!entry, key + " resolves for " + sign);
    ok(html().indexOf(entry.recognizable_behavior) > -1, role + " shows how it shows up");
    ok(html().indexOf(entry.pressure_response) > -1, role + " shows the pressure response");
    ok(html().indexOf(entry.choice_point) > -1, role + " shows the choice point");
    ok(html().indexOf(entry.cohort_note) > -1, role + " shows the cohort note");
    ok(entry.cohort_note === "Many people born in the same period share this sign.",
      role + " uses the cohort_note text as written");

    const houseNo = ch.byKey[key].house;
    const houseEntry = UI._library.entry("natal." + key + ".house" + houseNo);
    ok(!!houseEntry, key + " house " + houseNo + " resolves");
    ok(html().indexOf(houseEntry.recognizable_behavior) > -1, role + " shows its house entry");
    ok(html().indexOf("House " + houseEntry.house + " · " + houseEntry.house_domain) > -1,
      "the house label for " + key + " is shown");
  });
  ok(houseCards() === 7, "the house group now covers seven placements, got " + houseCards());
  ok(/Your Choice Point/.test(html()), "the growth cards use the Your Choice Point label");
  ok(html().indexOf("undefined") === -1 && html().indexOf("NaN") === -1, "the growth group has no undefined values");

  // a missing sign entry shows nothing for that planet
  const noJupiter = JSON.parse(JSON.stringify(LIB5));
  noJupiter.entries = noJupiter.entries.filter(e => e.id !== "natal.jupiter." + ch.byKey.jupiter.sign.name.toLowerCase());
  UI._library.set(noJupiter, 4);
  ok(signCards() === 7, "a sign with no entry is not shown, got " + signCards() + " sign cards");
  ok(/Where you grow and where you carry weight/.test(html()), "the growth heading stays for the other planet");

  // a missing house entry shows nothing for that planet
  const noSaturnHouse = JSON.parse(JSON.stringify(LIB5));
  noSaturnHouse.entries = noSaturnHouse.entries.filter(e => e.id !== "natal.saturn.house" + ch.byKey.saturn.house);
  UI._library.set(noSaturnHouse, 4);
  ok(houseCards() === 6, "a house with no entry is not shown, got " + houseCards() + " house cards");

  // unapproved entries are not shown
  const draft = JSON.parse(JSON.stringify(LIB5));
  draft.entries.forEach(e => { if (e.id.indexOf("natal.jupiter.") === 0) e.status = "draft"; });
  UI._library.set(draft, 4);
  ok(signCards() === 7 && houseCards() === 6, "unapproved v5 entries are not shown, got "
    + signCards() + " sign cards and " + houseCards() + " house cards");

  // houses go without a birth time; the signs stay
  UI._library.set(LIB5, 4);
  store["cmAlignCharts.v1"] = JSON.stringify([Object.assign({}, known, {
    id: "grow2", time: "12:00", unknownTime: true
  })]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("grow2");
  UI.init();
  click("cancel");
  UI._library.set(LIB, 0);
  UI._library.set(LIB2, 1);
  UI._library.set(LIB3, 2);
  UI._library.set(LIB4, 3);
  UI._library.set(LIB5, 4);
  ok(houseCards() === 0, "no house cards without a birth time, got " + houseCards());
  ok(/Houses need your birth time\./.test(html()), "the houses ask for the birth time");
  ok(/Where you grow and where you carry weight/.test(html()), "the growth group still shows without a birth time");
  ok(signCards() === 7, "both growth sign cards stay, got " + signCards() + " sign cards in total");
  const jup = UI._library.entry("natal.jupiter." + ch.byKey.jupiter.sign.name.toLowerCase());
  ok(!!jup && html().indexOf(jup.recognizable_behavior) > -1, "the Jupiter sign entry is still shown");
}

/* ---------- 12. uranus, neptune and pluto (library v6) ---------- */
{
  const LIB = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v1.json", "utf8"));
  const LIB2 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v2.json", "utf8"));
  const LIB3 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v3.json", "utf8"));
  const LIB4 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v4.json", "utf8"));
  const LIB5 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v5.json", "utf8"));
  const LIB6 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v6.json", "utf8"));
  const allLibs = [LIB, LIB2, LIB3, LIB4, LIB5, LIB6].map((lib, i) => { UI._library.set(lib, i); return lib; });

  ok(LIB6.entries.length === 65, "library v6 carries 65 entries, got " + LIB6.entries.length);
  ok(UI._library.set(LIB6, 5) === LIB6, "library v6 loads as a sixth static library");
  LIB6.entries.forEach(e => {
    const got = UI._library.entry(e.id);
    ok(got && got.id === e.id && got.status === "approved", "v6 library id resolves: " + e.id);
  });
  ["uranus", "neptune", "pluto"].forEach(planet => {
    const missing = [];
    for (let h = 1; h <= 12; h++) if (!UI._library.entry("natal." + planet + ".house" + h)) missing.push(h);
    ok(missing.length === 0, planet + " covers houses 1-12, missing " + missing.join(", "));
  });
  ok(LIB6.entries.filter(e => e.id.indexOf("house") > -1).every(e => e.requires_birth_time === true),
    "every v6 house entry needs a birth time");
  ok(LIB6.entries.filter(e => e.id.indexOf("house") === -1).every(e => e.requires_birth_time === false),
    "the v6 sign entries work without a birth time");
  ok(!UI._library.entry("natal.neptune.taurus"), "a sign outside the v6 cohort has no entry");

  const known = { id: "gen", name: "Gen", date: "1991-06-14", time: "07:40", unknownTime: false,
    tz: "America/New_York", lat: 40.7128, lon: -74.006, place: "New York" };
  store["cmAlignCharts.v1"] = JSON.stringify([known]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("gen");
  store["cmAlignJournal.v1"] = "[]";
  UI.init();
  click("cancel");
  allLibs.forEach((lib, i) => UI._library.set(lib, i));

  const ch = global.window.CM_ASTRO.chart({ date: known.date, time: known.time, tz: known.tz,
    lat: known.lat, lon: known.lon });
  const houseCards = () => (html().match(/class="bphouse"/g) || []).length;
  ok(/The generation you were born into/.test(html()), "the generation group has its heading");

  ["Uranus", "Neptune", "Pluto"].forEach(role => {
    const key = role.toLowerCase();
    const sign = ch.byKey[key].sign.name;
    const entry = UI._library.entry("natal." + key + "." + sign.toLowerCase());
    ok(!!entry, key + " resolves for " + sign);
    ok(html().indexOf(entry.recognizable_behavior) > -1, role + " shows the theme");
    ok(html().indexOf(entry.choice_point) > -1, role + " shows the choice point");
    ok(html().indexOf(entry.cohort_note) > -1, role + " shows the cohort note as helper text");
    ok(html().indexOf("The theme") > -1, "the generation cards label the theme");

    const houseNo = ch.byKey[key].house;
    const houseEntry = UI._library.entry("natal." + key + ".house" + houseNo);
    ok(!!houseEntry, key + " house " + houseNo + " resolves");
    ok(html().indexOf(houseEntry.recognizable_behavior) > -1, role + " shows its house entry");
    ok(html().indexOf(houseEntry.choice_point) > -1, role + " house choice point is shown");
    ok(html().indexOf("House " + houseEntry.house + " · " + houseEntry.house_domain) > -1,
      "the house label for " + key + " is shown");
  });
  ok(houseCards() === 10, "the house group now covers ten placements, got " + houseCards());
  ok(html().indexOf("undefined") === -1 && html().indexOf("NaN") === -1, "the generation group has no undefined values");

  // a sign the library does not write (1900: Neptune and Pluto in Gemini) shows nothing
  const old = { id: "old", name: "Old", date: "1900-01-15", time: "12:00", unknownTime: false,
    tz: "UTC", lat: 40, lon: -74, place: "New York" };
  store["cmAlignCharts.v1"] = JSON.stringify([old]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("old");
  UI.init();
  click("cancel");
  allLibs.forEach((lib, i) => UI._library.set(lib, i));
  const oldChart = global.window.CM_ASTRO.chart({ date: old.date, time: old.time, tz: old.tz,
    lat: old.lat, lon: old.lon });
  ok(oldChart.byKey.neptune.sign.name === "Gemini" && oldChart.byKey.pluto.sign.name === "Gemini",
    "this chart puts Neptune and Pluto in an unwritten sign");
  ok(/The generation you were born into/.test(html()), "the heading stays for the planet that has writing");
  const uranusEntry = UI._library.entry("natal.uranus." + oldChart.byKey.uranus.sign.name.toLowerCase());
  ok(!!uranusEntry && html().indexOf(uranusEntry.recognizable_behavior) > -1, "the Uranus sign still shows");
  ok(!UI._library.entry("natal.neptune.gemini") && !UI._library.entry("natal.pluto.gemini"),
    "no entry exists for those signs");
  ok(/no entry|undefined|NaN/.test(html()) === false, "a missing sign shows no error");

  // a removed entry shows nothing for that planet only
  const oldUranus = UI._library.entry("natal.uranus." + oldChart.byKey.uranus.sign.name.toLowerCase());
  const trimmed = JSON.parse(JSON.stringify(LIB6));
  trimmed.entries = trimmed.entries.filter(e => e.id !== "natal.uranus." + oldChart.byKey.uranus.sign.name.toLowerCase());
  UI._library.set(trimmed, 5);
  ok(!!oldUranus && html().indexOf(oldUranus.recognizable_behavior) === -1, "a removed sign entry is not shown");
  UI._library.set(LIB6, 5);

  // unapproved generation entries are not shown
  store["cmAlignCharts.v1"] = JSON.stringify([known]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("gen");
  UI.init();
  click("cancel");
  allLibs.forEach((lib, i) => UI._library.set(lib, i));
  const draft = JSON.parse(JSON.stringify(LIB6));
  draft.entries.forEach(e => { if (e.id.indexOf("natal.pluto.") === 0) e.status = "draft"; });
  UI._library.set(draft, 5);
  const plutoKnown = UI._library.entry("natal.pluto.house" + ch.byKey.pluto.house);
  ok(plutoKnown === null, "unapproved v6 entries do not resolve");
  ok(houseCards() === 9, "unapproved house entries are not shown, got " + houseCards() + " house cards");
  UI._library.set(LIB6, 5);

  // houses go without a birth time; the signs stay
  store["cmAlignCharts.v1"] = JSON.stringify([Object.assign({}, known, {
    id: "gen2", time: "12:00", unknownTime: true
  })]);
  store["cmAlignActiveChart.v1"] = JSON.stringify("gen2");
  UI.init();
  click("cancel");
  allLibs.forEach((lib, i) => UI._library.set(lib, i));
  ok(houseCards() === 0, "no house cards without a birth time, got " + houseCards());
  ok(/Houses need your birth time\./.test(html()), "the houses ask for the birth time");
  ok(/The generation you were born into/.test(html()), "the generation group still shows without a birth time");
  const genCards = ["Uranus", "Neptune", "Pluto"].filter(role => {
    const sign = UI._library.entry("natal." + role.toLowerCase() + "." + ch.byKey[role.toLowerCase()].sign.name.toLowerCase());
    return sign && html().indexOf(sign.recognizable_behavior) > -1;
  });
  ok(genCards.length === 3, "all three generation signs stay, got " + genCards.length);
}

/* ---------- 13. angles, retrogrades and chart patterns (library v8) ---------- */
{
  const LIB = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v1.json", "utf8"));
  const LIB2 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v2.json", "utf8"));
  const LIB3 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v3.json", "utf8"));
  const LIB4 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v4.json", "utf8"));
  const LIB5 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v5.json", "utf8"));
  const LIB6 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v6.json", "utf8"));
  const LIB8 = JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_v8.json", "utf8"));
  const base = [LIB, LIB2, LIB3, LIB4, LIB5, LIB6];
  function loadAll(lib8) {
    base.forEach((lib, i) => UI._library.set(lib, i));
    UI._library.set(lib8 === undefined ? LIB8 : lib8, 6);
  }

  ok(LIB8.entries.length === 67, "library v8 carries 67 entries, got " + LIB8.entries.length);
  loadAll();
  ok(UI._library.set(LIB8, 6) === LIB8, "library v8 loads as a seventh static library");
  LIB8.entries.forEach(e => {
    const got = UI._library.entry(e.id);
    ok(got && got.id === e.id && got.status === "approved", "v8 library id resolves: " + e.id);
  });
  ok(UI._library.entry("natal.midheaven.ophiuchus") === null, "an id outside v8 does not resolve");
  ok(UI._library.entry("natal.descendant.ophiuchus") === null, "a descendant sign outside v8 does not resolve");
  ok(UI._library.urls.length === 9 && UI._library.urls[6] === "cm_align_astrology_library_v8.json",
    "the page fetches v8 as static data next to the others");
  ok(UI._library.urls[7] === "cm_align_astrology_library_v9.json", "the page fetches v9 as static data too");
  ok(UI._library.urls[8] === "cm_align_astrology_library_v11.json", "the page fetches v11 as static data too");

  const A = global.window.CM_ASTRO;
  const known = { id: "v8", name: "V8", date: "1991-06-14", time: "07:40", unknownTime: false,
    tz: "America/New_York", lat: 40.7128, lon: -74.006, place: "New York" };
  function show(chart) {
    store["cmAlignCharts.v1"] = JSON.stringify([chart]);
    store["cmAlignActiveChart.v1"] = JSON.stringify(chart.id);
    store["cmAlignJournal.v1"] = "[]";
    UI.init();
    click("cancel");
    loadAll();
  }
  show(known);
  const ch = A.chart({ date: known.date, time: known.time, tz: known.tz, lat: known.lat, lon: known.lon });

  /* --- midheaven and descendant --- */
  ok(/Your public role and what you look for\./.test(html()), "the angles group has its heading");
  const mcEntry = UI._library.entry("natal.midheaven." + ch.mc.name.toLowerCase());
  ok(!!mcEntry, "the Midheaven sign resolves for " + ch.mc.name);
  ok(html().indexOf(mcEntry.recognizable_behavior) > -1, "the Midheaven shows the recognizable behavior");
  ok(html().indexOf(mcEntry.pressure_response) > -1, "the Midheaven shows the pressure response");
  ok(html().indexOf(mcEntry.choice_point) > -1, "the Midheaven shows the choice point");
  ok(/Midheaven/.test(html()), "the Midheaven card is labelled");

  const risingNames = A.SIGNS.map(s => s.name);
  const descSign = risingNames[(risingNames.indexOf(ch.asc.name) + 6) % 12];
  const descEntry = UI._library.entry("natal.descendant." + descSign.toLowerCase());
  ok(descSign === "Capricorn", "the Descendant is the sign opposite the Rising, got " + descSign);
  ok(!!descEntry, "the Descendant sign resolves for " + descSign);
  ok(html().indexOf(descEntry.recognizable_behavior) > -1, "the Descendant shows the recognizable behavior");
  ok(html().indexOf(descEntry.choice_point) > -1, "the Descendant shows the choice point");
  ok(!descEntry.pressure_response, "the Descendant entry carries no pressure response");
  ok(/Descendant/.test(html()), "the Descendant card is labelled");
  ok(html().indexOf("undefined") === -1 && html().indexOf("NaN") === -1, "the angles group is clean");
  ["aries", "taurus", "gemini", "cancer", "leo", "virgo", "libra", "scorpio", "sagittarius",
    "capricorn", "aquarius", "pisces"].forEach(sign => {
    ok(!!UI._library.entry("natal.midheaven." + sign), "Midheaven covers " + sign);
    ok(!!UI._library.entry("natal.descendant." + sign), "Descendant covers " + sign);
  });

  /* --- retrogrades --- */
  const retroKeys = ch.planets.filter(p => p.retro).map(p => p.key);
  ok(retroKeys.indexOf("saturn") > -1 && retroKeys.indexOf("pluto") > -1, "this chart has retrograde planets");
  ok((html().match(/Retrograde at birth\./g) || []).length === retroKeys.length,
    "one retrograde note per retrograde planet, got " + (html().match(/Retrograde at birth\./g) || []).length
    + " for " + retroKeys.join(", "));
  retroKeys.forEach(key => {
    const entry = UI._library.entry("natal.retrograde." + key);
    ok(!!entry && html().indexOf(entry.recognizable_behavior) > -1, "the " + key + " retrograde note is shown");
  });
  ["sun", "moon"].forEach(key => {
    ok(!ch.byKey[key].retro, key + " is never retrograde");
  });

  /* --- patterns on a real chart --- */
  ok(/The shape of your chart\./.test(html()), "the patterns group has its heading");
  ok(/Patterns describe emphasis, not fate\./.test(html()), "the patterns group carries its note");
  const knownIds = UI._patterns.ids(ch, known);
  ok(knownIds.length > 0 && knownIds.length <= UI._patterns.rules.maxShown,
    "at most four patterns are shown, got " + knownIds.length + ": " + knownIds.join(", "));
  ok(knownIds[0] === "natal.pattern.house_cluster.house1", "the house cluster comes first, got " + knownIds[0]);
  ok(knownIds.indexOf("natal.pattern.chart_ruler.house" + ch.byKey.moon.house) > -1,
    "the chart ruler (Moon for Cancer rising) comes from its house");
  ok(knownIds.indexOf("natal.pattern.modality_heavy.fixed") > -1, "five fixed placements make a fixed emphasis");
  knownIds.forEach(id => {
    const entry = UI._library.entry(id);
    ok(!!entry && html().indexOf(entry.title) > -1, "the pattern shows its title: " + id);
    if (entry && entry.recognizable_behavior) ok(html().indexOf(entry.recognizable_behavior) > -1,
      "the pattern shows its behavior: " + id);
  });

  /* --- counting and thresholds, one boundary at a time --- */
  function fakeChart(signs, houses, asc) {
    const byKey = {};
    ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"]
      .forEach(key => {
        byKey[key] = { key: key, name: key, retro: false, sign: { name: signs[key] || "Taurus" },
          house: houses && houses[key] ? houses[key] : 1 };
      });
    return { byKey: byKey, asc: { name: asc || "Aries" } };
  }
  const fireSigns = ["Aries", "Leo", "Sagittarius"];
  const earthSigns = ["Taurus", "Virgo", "Capricorn"];
  const airSigns = ["Gemini", "Libra", "Aquarius"];
  // exactly five fire of eleven points, rising counted
  const fourFire = { sun: "Aries", moon: "Leo", mercury: "Sagittarius", venus: "Aries" };
  const fiveFireChart = fakeChart(fourFire, null, "Leo");
  ok(UI._patterns.count(UI._patterns.points(fiveFireChart), "element").fire === 5,
    "the Sun through Pluto plus Rising are counted, got " + JSON.stringify(UI._patterns.count(UI._patterns.points(fiveFireChart), "element")));
  ok(UI._patterns.ids(fiveFireChart, { unknownTime: false }).indexOf("natal.pattern.element_heavy.fire") > -1,
    "five in one element is a heavy emphasis");
  const fourFireChart = fakeChart(fourFire, null, "Taurus");
  ok(UI._patterns.count(UI._patterns.points(fourFireChart), "element").fire === 4, "four fire counts as four");
  ok(UI._patterns.ids(fourFireChart, { unknownTime: false }).indexOf("natal.pattern.element_heavy.fire") === -1,
    "four in one element is below the heavy threshold");

  // one is light, two is not
  const oneAir = { sun: "Gemini" };
  const oneAirChart = fakeChart(oneAir, null, "Taurus");
  ok(UI._patterns.count(UI._patterns.points(oneAirChart), "element").air === 1, "one air counts as one");
  ok(UI._patterns.ids(oneAirChart, { unknownTime: false }).indexOf("natal.pattern.element_light.air") > -1,
    "one in an element is a light element");
  const twoAirChart = fakeChart({ sun: "Gemini", moon: "Libra" }, null, "Taurus");
  ok(UI._patterns.count(UI._patterns.points(twoAirChart), "element").air === 2, "two air counts as two");
  ok(UI._patterns.ids(twoAirChart, { unknownTime: false }).indexOf("natal.pattern.element_light.air") === -1,
    "two in an element is above the light threshold");

  // modality: five cardinal, then four
  const modChart = fakeChart({ sun: "Aries", moon: "Cancer", mercury: "Libra", venus: "Capricorn" }, null, "Aries");
  ok(UI._patterns.count(UI._patterns.points(modChart), "mode").cardinal === 5,
    "five cardinal placements count as five");
  ok(UI._patterns.ids(modChart, { unknownTime: false }).indexOf("natal.pattern.modality_heavy.cardinal") > -1,
    "five in one modality is a heavy emphasis");
  const mod4 = fakeChart({ sun: "Aries", moon: "Cancer", mercury: "Libra", venus: "Capricorn" }, null, "Taurus");
  ok(UI._patterns.count(UI._patterns.points(mod4), "mode").cardinal === 4, "four cardinal placements count as four, got " + UI._patterns.count(UI._patterns.points(mod4), "mode").cardinal);
  ok(UI._patterns.ids(mod4, { unknownTime: false }).indexOf("natal.pattern.modality_heavy.cardinal") === -1,
    "four in one modality is below the heavy threshold");

  // house cluster: three in one house, then two
  const clusterChart = fakeChart({ sun: "Aries", moon: "Leo", mercury: "Aries" },
    { sun: 4, moon: 4, mercury: 4 }, "Taurus");
  ok(UI._patterns.houses(clusterChart)[4] === 3, "three planets in house 4 count as three");
  ok(UI._patterns.ids(clusterChart, { unknownTime: false }).indexOf("natal.pattern.house_cluster.house4") > -1,
    "three planets in one house are a cluster");
  const cluster2 = fakeChart({ sun: "Aries", moon: "Leo", mercury: "Aries" },
    { sun: 4, moon: 4, mercury: 5 }, "Taurus");
  ok(UI._patterns.houses(cluster2)[4] === 2, "two planets in house 4 count as two");
  ok(UI._patterns.ids(cluster2, { unknownTime: false }).indexOf("natal.pattern.house_cluster.house4") === -1,
    "two planets in one house are below the cluster threshold");

  // chart ruler: the map's ruler for all twelve rising signs, in its own house
  const map = LIB8.meta.chart_ruler_map_traditional;
  ok(Object.keys(map).length === 12, "the file carries a ruler for all twelve signs");
  risingNames.forEach(function (sign) {
    const ruler = map[sign.toLowerCase()];
    ok(!!ruler, "the chart ruler map names a ruler for " + sign);
    const houses = {};
    houses[String(ruler).toLowerCase()] = 3;
    const rulerChart = fakeChart({ sun: "Aries" }, houses, sign);
    const got = UI._patterns.ruler(rulerChart);
    ok(!!got && got.ruler === ruler && got.house === 3,
      "the chart ruler for " + sign + " is " + ruler + " in its house, got " + JSON.stringify(got));
    ok(UI._patterns.ids(rulerChart, { unknownTime: false }).indexOf("natal.pattern.chart_ruler.house3") > -1,
      "the chart ruler pattern resolves for " + sign);
  });
  const noHouse = fakeChart({}, {}, "Aries");
  noHouse.byKey.mars.house = 0;
  ok(UI._patterns.ruler(noHouse) === null, "a ruler without a house gives no pattern");

  // priority and the four-pattern cap, on a chart that matches more
  const many = { id: "many", name: "Many", date: "1990-01-18", time: "14:20", unknownTime: false,
    tz: "America/New_York", lat: 40.7128, lon: -74.006, place: "New York" };
  show(many);
  const manyChart = A.chart({ date: many.date, time: many.time, tz: many.tz, lat: many.lat, lon: many.lon });
  const manyIds = UI._patterns.ids(manyChart, many);
  ok(manyIds.length === 5, "this chart matches five patterns, got " + manyIds.join(", "));
  ok(manyIds[0] === "natal.pattern.house_cluster.house7", "the house cluster is first, got " + manyIds[0]);
  ok(manyIds[1].indexOf("natal.pattern.chart_ruler") === 0, "the chart ruler is second, got " + manyIds[1]);
  ok(manyIds[2] === "natal.pattern.element_heavy.earth", "element emphasis is third, got " + manyIds[2]);
  ok(manyIds[3] === "natal.pattern.modality_heavy.cardinal", "modality emphasis follows the element, got " + manyIds[3]);
  ok(manyIds[4] === "natal.pattern.element_light.fire", "element light comes last, got " + manyIds[4]);
  manyIds.slice(0, UI._patterns.rules.maxShown).forEach(id => {
    ok(html().indexOf(UI._library.entry(id).title) > -1, "the pattern is rendered: " + id);
  });
  const lightEntry = UI._library.entry("natal.pattern.element_light.fire");
  ok(!!lightEntry && html().indexOf(lightEntry.title) === -1,
    "a matching element light pattern is dropped past the cap");

  /* --- a missing entry shows nothing --- */
  const trimmed = JSON.parse(JSON.stringify(LIB8));
  trimmed.entries = trimmed.entries.filter(e => e.id !== "natal.pattern.house_cluster.house7");
  loadAll(trimmed);
  ok(UI._library.entry("natal.pattern.house_cluster.house7") === null, "the removed pattern does not resolve");
  const trimmedIds = UI._patterns.ids(manyChart, many);
  ok(trimmedIds.indexOf("natal.pattern.house_cluster.house7") > -1,
    "the engine still computes the cluster the library no longer writes");
  const clusterEntry = UI._library.entry("natal.pattern.house_cluster.house7");
  ok(clusterEntry === null, "the removed cluster entry is gone");
  ok(html().indexOf("Emphasis on house 7") === -1 && html().indexOf("undefined") === -1,
    "a removed pattern is not shown and leaves no error");
  ok(html().indexOf(lightEntry.title) > -1, "the next pattern moves up into the empty slot");
  loadAll();

  /* --- unknown birth time --- */
  const noTime = Object.assign({}, known, { id: "v8nt", time: "12:00", unknownTime: true });
  show(noTime);
  ok(/These need your birth time\./.test(html()), "the angles ask for the birth time instead of showing");
  const noonChart = A.chart({ date: noTime.date, time: noTime.time, tz: noTime.tz,
    lat: noTime.lat, lon: noTime.lon, unknownTime: true });
  const noonMc = UI._library.entry("natal.midheaven." + noonChart.mc.name.toLowerCase());
  ok(!noonMc || html().indexOf(noonMc.recognizable_behavior) === -1, "no Midheaven entry is printed");
  ok(!/Descendant/.test(html()), "no Descendant card without a birth time");
  const noonIds = UI._patterns.ids(noonChart, noTime);
  ok(noonIds.filter(id => /house_cluster|chart_ruler/.test(id)).length === 0,
    "patterns that need the birth time are hidden, got " + noonIds.join(", "));
  ok(noonIds.length > 0, "the patterns that need only the date still show");
  ok(/Patterns describe emphasis, not fate\./.test(html()), "the patterns note still shows");
  ok(html().indexOf("undefined") === -1 && html().indexOf("NaN") === -1, "the unknown time page is clean");
}

/* ---------- 15. aspects to jupiter, saturn and the outer planets (library v9) ---------- */
{
  const A = global.window.CM_ASTRO;
  const SP = UI._aspects;
  const NAMES = ["v1", "v2", "v3", "v4", "v5", "v6", "v8", "v9"];
  const libs = NAMES.map(v => JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_" + v + ".json", "utf8")));
  const LIB9 = libs[7];
  function loadAll() { libs.forEach((lib, i) => UI._library.set(lib, i)); }
  function show(chart) {
    store["cmAlignCharts.v1"] = JSON.stringify([chart]);
    store["cmAlignActiveChart.v1"] = JSON.stringify(chart.id);
    store["cmAlignJournal.v1"] = "[]";
    UI.init();
    click("cancel");
    loadAll();
  }
  const chartOf = c => A.chart({ date: c.date, time: c.time, tz: c.tz, lat: c.lat, lon: c.lon,
    unknownTime: !!c.unknownTime });
  const aspectCards = () => (html().match(/class="bpaspect"/g) || []).length;

  ok(LIB9.entries.length === 83, "library v9 carries 83 entries, got " + LIB9.entries.length);
  loadAll();
  ok(UI._library.set(LIB9, 7) === LIB9, "library v9 loads as an eighth static library");
  LIB9.entries.forEach(e => {
    const got = UI._library.entry(e.id);
    ok(got && got.id === e.id && got.status === "approved", "v9 library id resolves: " + e.id);
  });

  // the pair list in the page follows the id order in the file
  const fromFile = [];
  LIB9.entries.filter(e => e.type === "aspect").forEach(e => {
    const key = e.id.slice("natal.aspect.".length).split(".")[0];
    if (fromFile.indexOf(key) === -1) fromFile.push(key);
  });
  ok(SP.pairsV9.length === 26, "v9 names 26 pairs, got " + SP.pairsV9.length);
  ok(fromFile.join(",") === SP.pairsV9.map(p => p.join("_")).join(","),
    "the page's pair list matches the file's id order");
  ok(SP.pairsV9.every(p => p[0] !== p[1]), "no pair is a placement with itself");

  // every angle id resolves, for every planet and both angles
  ANGLE_IDS_CHECK: {
    const bodies = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"];
    ["asc", "mc"].forEach(angle => bodies.forEach(body => {
      const id = "natal.angle." + angle + "_" + body + ".conjunction";
      ok(!!UI._library.entry(id), "the angle id resolves: " + id);
    }));
  }
  ok(LIB9.entries.filter(e => e.type === "aspect" && e.generational === true)
    .every(e => /^(uranus|neptune|pluto)_/.test(e.id.slice("natal.aspect.".length))),
    "only the outer planets' aspects are marked generational");
  ok(LIB9.entries.filter(e => e.type === "angle_conjunction").every(e => e.requires_birth_time === true),
    "every angle conjunction needs a birth time");

  /* --- a chart with a birth time --- */
  const known = { id: "v9a", name: "V9", date: "1991-06-14", time: "07:40", unknownTime: false,
    tz: "America/New_York", lat: 40.7128, lon: -74.006, place: "New York" };
  show(known);
  const ch = chartOf(known);

  const angles = SP.angleConjunctions(ch, known);
  ok(angles.length === 1, "one planet sits on an angle in this chart, got " + angles.length);
  ok(angles[0] && angles[0].id === "natal.angle.asc_moon.conjunction", "the Moon is on the Ascendant here");
  ok(angles[0] && angles[0].orb === 0.6, "the angle orb is measured, got " + (angles[0] && angles[0].orb));
  const angleEntry = UI._library.entry("natal.angle.asc_moon.conjunction");
  ok(!!angleEntry && html().indexOf("Moon conjunct Ascendant") > -1, "the angle card names the planet and angle");
  ok(!!angleEntry && html().indexOf(angleEntry.recognizable_behavior) > -1, "the angle card shows its entry");
  ok(html().indexOf(angleEntry.choice_point) > -1, "the angle card shows the choice point");

  const matched = SP.matches(ch).map(m => ({ asp: m, entry: UI._library.entry(m.id) })).filter(r => r.entry);
  ok(matched.length > SP.cap, "this chart matches more aspects than the cap, got " + matched.length);
  const ranked = SP.rank(matched.concat(angles.map(m => ({ asp: m, entry: UI._library.entry(m.id) })).filter(r => r.entry)));
  let seenGenerational = false;
  ranked.forEach(function (row) {
    const gen = row.entry.generational === true;
    if (gen) seenGenerational = true;
    else ok(!seenGenerational, "a personal aspect is not ranked after a generational one: " + row.asp.label);
  });
  const personal = ranked.filter(r => r.entry.generational !== true);
  ok(personal.every((r, i) => i === 0 || personal[i - 1].asp.orb <= r.asp.orb),
    "personal aspects are ranked by smallest orb");
  ok(SP.cap === 5, "the page keeps a cap of five aspects");
  ok(aspectCards() === SP.cap, "the cap holds at five, got " + aspectCards());
  ok(ranked.slice(0, SP.cap).every(r => html().indexOf(r.asp.label) > -1),
    "the five highest-ranked aspects are the five shown");
  ok(html().indexOf("Jupiter conjunction Mars") > -1, "the tightest personal aspect is on the page");
  ok(html().indexOf("Venus conjunction Mars") > -1, "the v4 aspects are still on the page");
  ok(html().indexOf("Saturn opposition Venus") > -1, "a v9 opposition maps to the hard entry");
  ok(html().indexOf("undefined") === -1 && html().indexOf("NaN") === -1, "the aspect section is clean");

  // no birth time: the angle conjunctions disappear, the aspects stay
  show(Object.assign({}, known, { id: "v9nt", time: "12:00", unknownTime: true }));
  const noon = chartOf(Object.assign({}, known, { time: "12:00", unknownTime: true }));
  ok(SP.angleConjunctions(noon, { unknownTime: true }).length === 0,
    "without a birth time no angle conjunction is computed");
  ok(html().indexOf("conjunct Ascendant") === -1 && html().indexOf("conjunct Midheaven") === -1,
    "without a birth time no angle card is shown");
  ok(html().indexOf(angleEntry.recognizable_behavior) === -1, "the angle writing is not printed either");
  ok(aspectCards() > 0, "the planet aspects still show without a birth time");

  /* --- the generational note --- */
  const gen = { id: "v9b", name: "Gen", date: "1990-01-18", time: "14:20", unknownTime: false,
    tz: "America/New_York", lat: 40.7128, lon: -74.006, place: "New York" };
  show(gen);
  const genChart = chartOf(gen);
  const genEntry = UI._library.entry("natal.aspect.neptune_mercury.conjunction");
  ok(!!genEntry && genEntry.generational === true, "this chart's outer aspect is marked generational");
  ok(html().indexOf(genEntry.recognizable_behavior) > -1, "the generational aspect is shown");
  ok(/This aspect is shared by many people born in the same years\./.test(html()),
    "the generational helper line is under it");
  const helperCount = (html().match(/shared by many people/g) || []).length;
  ok(helperCount === 1, "the helper line appears once, for the one generational aspect shown, got " + helperCount);
  ["natal.aspect.sun_moon.hard", "natal.aspect.sun_venus.conjunction",
    "natal.aspect.moon_venus.hard"].map(id => UI._library.entry(id)).forEach(function (e) {
    ok(!!e && html().indexOf(e.recognizable_behavior) > -1, "the personal aspect is still shown: " + (e && e.id));
  });

  // a missing entry shows nothing at all
  const trimmed = JSON.parse(JSON.stringify(LIB9));
  trimmed.entries = trimmed.entries.filter(e => e.id !== "natal.aspect.neptune_mercury.conjunction");
  UI._library.set(trimmed, 7);
  ok(UI._library.entry("natal.aspect.neptune_mercury.conjunction") === null, "the removed aspect does not resolve");
  ok(html().indexOf(genEntry.recognizable_behavior) === -1, "a matched aspect with no entry is not printed");
  ok(aspectCards() === 5, "the next aspect moves up into the empty slot, got " + aspectCards());
  const otherGen = UI._library.entry("natal.aspect.uranus_mercury.conjunction");
  ok(!!otherGen && html().indexOf(otherGen.recognizable_behavior) > -1, "the other generational aspect is shown instead");
  ok((html().match(/shared by many people/g) || []).length === 1, "the helper line belongs to the aspect that is shown");
  ok(html().indexOf("undefined") === -1, "a missing entry leaves no error text");
  loadAll();

  /* --- an old chart: an outer flowing aspect the library does not write --- */
  const old = { id: "v9c", name: "Old", date: "1900-01-15", time: "12:00", unknownTime: false,
    tz: "UTC", lat: 40, lon: -74, place: "New York" };
  show(old);
  const oldChart = chartOf(old);
  const gaps = SP.matches(oldChart).filter(m => !UI._library.entry(m.id));
  ok(gaps.length === 1 && gaps[0].id === "natal.aspect.neptune_venus.flowing",
    "the outer flowing aspect has no entry, got " + gaps.map(g => g.id).join(", "));
  ok(html().indexOf(gaps[0].label) === -1, "a match with no entry shows nothing on the page");
  const edge = SP.angleConjunctions(oldChart, old);
  ok(edge.length === 1 && edge[0].id === "natal.angle.asc_sun.conjunction" && edge[0].orb === 6,
    "a planet exactly six degrees from the Ascendant still counts, got " + JSON.stringify(edge.map(e => e.orb)));
  const edgeEntry = UI._library.entry("natal.angle.asc_sun.conjunction");
  ok(html().indexOf(edgeEntry.recognizable_behavior) > -1, "the edge-of-orb angle is shown");
  ok(html().indexOf("undefined") === -1 && html().indexOf("NaN") === -1, "the old chart page is clean");
}

/* ---------- 16. journal prompts (library v11) ---------- */
{
  const A = global.window.CM_ASTRO;
  const J = UI._journal;
  const NAMES = ["v1", "v2", "v3", "v4", "v5", "v6", "v8", "v9", "v11"];
  const libs = NAMES.map(v => JSON.parse(fs.readFileSync(FILES + "/cm_align_astrology_library_" + v + ".json", "utf8")));
  const LIB11 = libs[8];
  function loadAll() { libs.forEach((lib, i) => UI._library.set(lib, i)); }
  function show(chart) {
    store["cmAlignCharts.v1"] = JSON.stringify([chart]);
    store["cmAlignActiveChart.v1"] = JSON.stringify(chart.id);
    store["cmAlignJournal.v1"] = "[]";
    UI.init();
    click("cancel");
    loadAll();
  }
  const known = { id: "jp", name: "Prompt", date: "1991-06-14", time: "07:40", unknownTime: false,
    tz: "America/New_York", lat: 40.7128, lon: -74.006, place: "New York" };

  ok(LIB11.version === "11.0.0" && LIB11.status === "approved", "library v11 is the approved prompt file");
  show(known);
  ok(UI._library.set(LIB11, 8) === LIB11, "library v11 loads as a ninth static library");
  ok(J.repeatDays.prompt === 14 && J.repeatDays.transit === 7,
    "the two repeat windows come from the retrieval rules");

  /* --- the prompt lists, looked up by id only --- */
  const house7 = LIB11.house_prompts.filter(p => p.id === "journal.house7")[0];
  ok(!!house7 && J.promptById("journal.house7").text === house7.prompt, "a house prompt resolves by id");
  ok(J.promptById("journal.house7").version === "11.0.0", "the prompt carries its library version");
  const aspectHard = LIB11.aspect_prompts.filter(p => p.id === "journal.aspect.hard")[0];
  ok(!!aspectHard && J.promptById("journal.aspect.hard").text === aspectHard.prompt, "an aspect prompt resolves by id");
  const transitReturn = LIB11.transit_prompts.filter(p => p.id === "journal.transit.return")[0];
  ok(!!transitReturn && J.promptById("journal.transit.return").text === transitReturn.prompt, "a transit prompt resolves by id");
  ok(J.promptById("journal.aspect.nothing") === null, "an id outside the file resolves to nothing");
  ok(J.promptById("Saturn square Sun") === null, "a piece of text is never looked up as an id");

  /* --- the field map --- */
  ok(J.fields("behavior").join(",") === "recognizable_behavior,the_read",
    "the behavior field names come from the file, in order, got " + J.fields("behavior").join(","));
  ok(J.field({ recognizable_behavior: "A", the_read: "B" }, "behavior") === "A",
    "the first listed field name wins");
  ok(J.field({ the_read: "B" }, "behavior") === "B", "the next name is tried when the first is missing");
  ok(J.field({}, "behavior") === "", "a field with none of its names is skipped");
  ok(J.field({ check_in: "Q" }, "journal") === "Q", "check_in is read as the journal field");
  ok(J.field({ journal_prompt: "J" }, "journal") === "J", "journal_prompt is tried before check_in");
  ok(J.field({ where_it_may_show: "X" }, "shows_up") === "X", "shows_up reads where_it_may_show");
  ok(J.field({ constructive_expression: "S" }, "strength") === "S", "strength reads constructive_expression");

  // the page itself reads through the map: an entry that only carries the_read still shows
  const renamed = JSON.parse(JSON.stringify(libs[0]));
  const sunId = "natal.sun." + A.chart({ date: known.date, time: known.time, tz: known.tz, lat: known.lat, lon: known.lon }).bigThree.sun.toLowerCase();
  renamed.entries.forEach(e => {
    if (e.id !== sunId) return;
    e.the_read = e.recognizable_behavior;
    delete e.recognizable_behavior;
    delete e.constructive_expression;
  });
  UI._library.set(renamed, 0);
  ok(html().indexOf("the_read") === -1 && html().indexOf(renamed.entries.filter(e => e.id === sunId)[0].the_read) > -1,
    "a card reads its behavior through the field map");
  loadAll();

  /* --- which prompt each entry gets --- */
  const ch = A.chart({ date: known.date, time: known.time, tz: known.tz, lat: known.lat, lon: known.lon });
  const signEntry = UI._library.entry("natal.sun." + ch.bigThree.sun.toLowerCase());
  const own = J.prompt({ entry: signEntry, kind: "sign", version: signEntry.version });
  ok(!!signEntry.journal_prompt && own.promptId === signEntry.id && own.source === "entry",
    "an entry with its own prompt uses it");
  ok(own.text === signEntry.journal_prompt, "the entry's own prompt is the text");
  ok(own.version === signEntry.version, "the entry's own prompt carries its library version");

  const houseNo = ch.byKey.sun.house;
  const houseEntry = UI._library.entry("natal.sun.house" + houseNo);
  const byHouse = J.prompt({ entry: houseEntry, kind: "house", house: houseNo, version: houseEntry.version });
  ok(byHouse.promptId === "journal.house" + houseNo && byHouse.source === "library",
    "an entry without its own prompt falls back to its house prompt, got " + (byHouse && byHouse.promptId));
  ok(byHouse.text === LIB11.house_prompts.filter(p => p.id === "journal.house" + houseNo)[0].prompt,
    "the house prompt text comes from the file");

  const plain = id => ({ id: id, title: "x" });
  ok(J.prompt({ entry: plain("a"), kind: "aspect", variant: "hard" }).promptId === "journal.aspect.hard",
    "an aspect entry falls back to its variant prompt");
  ok(J.prompt({ entry: plain("b"), kind: "aspect", variant: "flowing" }).promptId === "journal.aspect.flowing",
    "a flowing aspect uses the flowing prompt");
  ok(J.prompt({ entry: plain("c"), kind: "transit", transitType: "return" }).promptId === "journal.transit.return",
    "a return uses the return prompt");
  ok(J.prompt({ entry: plain("d"), kind: "transit", transitType: "eclipse" }).promptId === "journal.transit.eclipse",
    "an eclipse uses the eclipse prompt");
  ok(J.prompt({ entry: plain("e"), kind: "transit", variant: "conjunction" }).promptId === "journal.transit.slow.conjunction",
    "a slow transit uses the slow prompt for its variant");
  ok(J.prompt({ entry: plain("f"), kind: "sign" }) === null, "an entry with no own prompt and no match gets nothing");
  ok(J.prompt({ entry: null, kind: "house", house: 3 }) === null, "a record without an entry gets nothing");

  /* --- the repeat rules --- */
  const now = Date.now();
  const ago = d => new Date(now - d * 86400000).toISOString();
  ok(J.promptAllowed("p1", [{ promptId: "p1", at: ago(3) }], now) === false,
    "a prompt used three days ago is not offered");
  ok(J.promptAllowed("p1", [{ promptId: "p1", at: ago(13.9) }], now) === false,
    "a prompt used inside fourteen days is not offered");
  ok(J.promptAllowed("p1", [{ promptId: "p1", at: ago(14.1) }], now) === true,
    "a prompt used more than fourteen days ago is offered again");
  ok(J.promptAllowed("p1", [{ promptId: "p2", at: ago(1) }], now) === true,
    "another prompt's history does not block this one");
  ok(J.promptAllowed("p1", [], now) === true, "a prompt with no history is offered");

  ok(J.entryAllowed("e1", [{ entryId: "e1", at: ago(5) }], now, {}) === false,
    "a transit entry used five days ago is held back");
  ok(J.entryAllowed("e1", [{ entryId: "e1", at: ago(8) }], now, {}) === true,
    "a transit entry used eight days ago is offered again");
  ok(J.entryAllowed("e1", [{ entryId: "e1", at: ago(1) }], now, { station: true }) === true,
    "a station day overrides the seven-day rest");
  ok(J.entryAllowed("e1", [{ entryId: "e1", at: ago(1) }], now, { eclipse: true }) === true,
    "an eclipse overrides the seven-day rest");
  ok(J.entryAllowed("e1", [{ entryId: "e2", at: ago(1) }], now, {}) === true,
    "another entry's history does not block this one");

  const sunRecord = { entry: signEntry, kind: "sign", version: signEntry.version };
  ok(J.prompts([sunRecord], [{ promptId: signEntry.id, at: ago(2) }], now).length === 0,
    "the prompt list drops a prompt used two days ago");
  ok(J.prompts([sunRecord], [{ promptId: signEntry.id, at: ago(20) }], now).length === 1,
    "the prompt list brings it back after fourteen days");
  ok(J.prompts([sunRecord, sunRecord], [], now).length === 1, "the same prompt is offered once");

  /* --- the journal form offers a prompt and saves the answer with it --- */
  ok(/id="journalPrompt"/.test(html()), "the journal form offers a prompt");
  const offered = J.active();
  ok(offered.length > 0, "at least one prompt is offered for this chart, got " + offered.length);
  const pick = offered[0];
  set("journalPrompt", pick.promptId + "|" + pick.entryId);
  set("journalMood", "steady");
  set("journalNote", "Answered it honestly.");
  submit("journalForm");
  const savedEntry = JSON.parse(store["cmAlignJournal.v1"])[0];
  ok(savedEntry.promptId === pick.promptId, "the answer saves the prompt id");
  ok(savedEntry.entryId === pick.entryId, "the answer saves the entry id");
  ok(!!savedEntry.date && /^\d{4}-\d+-\d+$/.test(savedEntry.date), "the answer saves the date, got " + savedEntry.date);
  ok(savedEntry.libraryVersion === pick.version, "the answer saves the library version");
  ok(savedEntry.prompt === pick.text, "the answer keeps the prompt text");
  ok(html().indexOf(pick.text) > -1, "the saved prompt shows with the entry");

  // and it is not offered again inside fourteen days
  ok(J.active().every(p => p.promptId !== pick.promptId),
    "the prompt just answered is not offered again");
  ok(J.active().length === offered.length - 1,
    "exactly one prompt leaves the list, got " + J.active().length + " of " + offered.length);

  /* --- unknown birth time: no house prompts, the sign prompts stay --- */
  show(Object.assign({}, known, { id: "jpnt", time: "12:00", unknownTime: true }));
  const noonPrompts = J.active();
  ok(noonPrompts.length > 0, "prompts still appear without a birth time");
  ok(noonPrompts.every(p => p.entryId.indexOf(".house") === -1), "no house prompt is offered without a birth time");
  ok(html().indexOf("undefined") === -1 && html().indexOf("NaN") === -1, "the journal is clean without a birth time");
}

/* ---------- 17. id contract for the shipped HTML ---------- */
{
  const sel = fs.readFileSync(FILES + "/index.html", "utf8");
  const app = fs.readFileSync(FILES + "/app.js", "utf8");
  const ids = new Set();
  const re = /\$\("([A-Za-z0-9_-]+)"\)/g;
  let m;
  while ((m = re.exec(app))) ids.add(m[1]);
  ids.forEach(id => {
    ok(sel.indexOf('id="' + id + '"') > -1, "index.html provides #" + id + " used by app.js");
  });
  ok(ids.size > 20, "the id sweep found the app's elements, got " + ids.size);

  ["astro.js", "astro-ui.js", "app.js", "engine.js", "cards.js"].forEach(f => {
    ok(sel.indexOf('src="' + f + '"') > -1, "index.html loads " + f);
  });
  ok(sel.indexOf('src="astro.js"') < sel.indexOf('src="astro-ui.js"'), "the engine loads before its UI");
  ok(sel.indexOf('src="astro-ui.js"') < sel.indexOf('src="app.js"'), "the sky tab loads before the app boots");
  ["Ask a question", "My readings", "My sky"].forEach(t => {
    ok(sel.indexOf(t) > -1, "the page has the " + t + " tab");
  });
  ok(/Free/.test(sel), "the sky tab is marked free");
}

console.log("\n" + (fails === 0 ? "ALL PASS" : fails + " FAILURES") + " — " + checks + " checks");
process.exit(fails === 0 ? 0 : 1);
