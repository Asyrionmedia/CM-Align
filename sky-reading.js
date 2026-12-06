/* CM Align — the My Sky reading.

   Turns the placements a chart already calculated into approved library entries,
   asks the model for a reading in the house voice, checks the result against the
   style file, and hands back text plus the record that goes with it.

   This module never computes a placement. The caller supplies the calculated
   factors; every id here is built from those factors and looked up in the
   library. A factor with no approved entry is left out, not filled in.

   Shared by the Node server and the hosted Worker. Both pass in:
     cfg.assets  { style, prompt, libraries }  the static data, already parsed
     cfg.key     the model key, from LLM_API_KEY
     cfg.base    an OpenAI-compatible endpoint
     cfg.model   the model name
     cfg.store   async (record) => void, where the finished record is kept
*/

const SECTIONS = [
  "Core Message", "The Pattern", "Where It Pulls", "Where It Works",
  "Your Choice Point", "Try This", "Check-in"
];

const SIGNS = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio",
  "Sagittarius", "Capricorn", "Aquarius", "Pisces"];
const PLANETS = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn",
  "uranus", "neptune", "pluto"];
const ANGLES = ["rising", "midheaven", "descendant"];
const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh",
  "eighth", "ninth", "tenth", "eleventh", "twelfth"];

const TIER_FACTORS = {
  snapshot: ["sun", "moon", "rising"],
  blueprint: ["sun", "moon", "rising", "mercury", "venus", "mars", "midheaven"],
  full: ["sun", "moon", "rising", "mercury", "venus", "mars", "midheaven", "descendant",
    "jupiter", "saturn", "uranus", "neptune", "pluto", "houses", "aspects", "patterns"]
};

// these need a reliable birth time, so they leave with it
const TIME_FACTORS = ["rising", "midheaven", "descendant", "houses"];
const TIME_PATTERNS = ["natal.pattern.house_cluster.", "natal.pattern.chart_ruler."];
const ATTEMPTS = 2;

function cap(s) { s = String(s == null ? "" : s); return s.charAt(0).toUpperCase() + s.slice(1); }
function words(s) { return (String(s).replace(/[#*_>]/g, " ").match(/\S+/g) || []).length; }
function signName(raw) {
  const want = String(raw == null ? "" : raw).trim().toLowerCase();
  return SIGNS.filter(s => s.toLowerCase() === want)[0] || "";
}
function classOf(entry) { return entry && entry.status === "approved" ? entry : null; }

/* ---------- what the caller sent ---------- */

function normalise(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = { unknownTime: !!src.unknownTime, planets: {}, angles: {}, houses: {}, aspects: [], patterns: [] };

  PLANETS.forEach(function (key) {
    const sign = signName(src[key]);
    if (sign) out.planets[key] = sign;
  });
  // without a reliable birth time the angles and houses are not placements at all
  if (!out.unknownTime) {
    ANGLES.forEach(function (key) {
      const sign = signName(src[key]);
      if (sign) out.angles[key] = sign;
    });
    const houses = src.houses && typeof src.houses === "object" ? src.houses : {};
    PLANETS.forEach(function (key) {
      const n = Number(houses[key]);
      if (Number.isInteger(n) && n >= 1 && n <= 12) out.houses[key] = n;
    });
  }
  (Array.isArray(src.aspects) ? src.aspects : []).forEach(function (a) {
    if (!a) return;
    const one = String(a.a || "").toLowerCase(), two = String(a.b || "").toLowerCase();
    const variant = String(a.variant || "").toLowerCase();
    if (PLANETS.indexOf(one) === -1 || PLANETS.indexOf(two) === -1 || one === two) return;
    if (["conjunction", "hard", "flowing"].indexOf(variant) === -1) return;
    out.aspects.push({ a: one, b: two, aspect: String(a.aspect || variant).toLowerCase(), variant: variant });
  });
  (Array.isArray(src.patterns) ? src.patterns : []).forEach(function (id) {
    const text = String(id || "");
    if (/^natal\.pattern\.[a-z_]+\.[a-z0-9]+$/.test(text)) out.patterns.push(text);
  });
  return out;
}

function chooseTier(p, style, requested) {
  const known = Object.keys(style && style.tiers ? style.tiers : {}).filter(t => t !== "note");
  if (requested) return known.indexOf(requested) > -1 ? requested : "";
  const has = function (key) {
    if (key === "houses") return Object.keys(p.houses).length > 0;
    if (key === "aspects") return p.aspects.length > 0;
    if (key === "patterns") return p.patterns.length > 0;
    return !!(p.planets[key] || p.angles[key]);
  };
  if (known.indexOf("full") > -1 && ["jupiter", "saturn", "rising", "midheaven"].every(has)) return "full";
  if (known.indexOf("blueprint") > -1 && ["mercury", "venus", "mars", "midheaven"].every(has)) return "blueprint";
  return known.indexOf("snapshot") > -1 ? "snapshot" : "";
}

function wordRange(style, tier) {
  const raw = style && style.tiers && style.tiers[tier] ? String(style.tiers[tier].words || "") : "";
  const nums = raw.match(/\d+/g) || [];
  const min = Number(nums[0]);
  const max = Number(nums[1] || nums[0]);
  return { min: isNaN(min) ? 0 : min, max: isNaN(max) ? 0 : max, raw: raw };
}

/* ---------- factors -> entry ids ---------- */

function factorKeys(tier, p) {
  const allowed = (TIER_FACTORS[tier] || []).slice();
  return allowed.filter(function (key) {
    if (p.unknownTime && TIME_FACTORS.indexOf(key) > -1) return false;
    return true;
  });
}

function entryIdFor(factor, p) {
  if (PLANETS.indexOf(factor) > -1) {
    return p.planets[factor] ? "natal." + factor + "." + p.planets[factor].toLowerCase() : "";
  }
  if (ANGLES.indexOf(factor) > -1) {
    return p.angles[factor] ? "natal." + factor + "." + p.angles[factor].toLowerCase() : "";
  }
  return "";
}

function findEntry(libraries, id) {
  for (let i = 0; i < libraries.length; i++) {
    const lib = libraries[i];
    if (!lib || !Array.isArray(lib.entries)) continue;
    const found = lib.entries.filter(e => e && e.id === id && e.status === "approved")[0];
    if (found) return { entry: found, library: lib };
  }
  return null;
}

function labelsFor(p, items) {
  const labels = {};
  const add = function (text) { if (text) labels[text.toLowerCase().replace(/\s+/g, " ").trim()] = true; };
  Object.keys(p.planets).forEach(function (key) {
    add(cap(p.planets[key]) + " " + cap(key));
    add(cap(key) + " in " + p.planets[key]);
  });
  if (p.angles.rising) { add(p.angles.rising + " Rising"); add("Rising in " + p.angles.rising); }
  ["midheaven", "descendant"].forEach(function (key) {
    if (!p.angles[key]) return;
    add(p.angles[key] + " " + cap(key));
    add(cap(key) + " in " + p.angles[key]);
  });
  Object.keys(p.houses).forEach(function (key) {
    const n = p.houses[key];
    add(cap(key) + " in house " + n);
    add(cap(key) + " in the " + ORDINALS[n - 1] + " house");
    add(cap(key) + " in the " + ORDINALS[n - 1]);
  });
  p.aspects.forEach(function (a) {
    add(cap(a.a) + " " + a.aspect + " " + cap(a.b));
  });
  items.forEach(function (item) {
    if (item.entry.title) add(item.entry.title);
  });
  return Object.keys(labels);
}

/* Collect only approved entries for the factors this tier allows. */
function collect(cfg, p, tier) {
  const libraries = cfg.assets.libraries || [];
  const items = [];
  const missing = [];

  factorKeys(tier, p).forEach(function (factor) {
    if (factor === "houses") {
      PLANETS.forEach(function (key) {
        if (!p.houses[key]) return;
        const id = "natal." + key + ".house" + p.houses[key];
        const hit = findEntry(libraries, id);
        if (hit) items.push({ id: id, factor: "house:" + key, entry: hit.entry, library: hit.library });
        else missing.push(id);
      });
      return;
    }
    if (factor === "aspects") {
      p.aspects.forEach(function (a) {
        const id = "natal.aspect." + a.a + "_" + a.b + "." + a.variant;
        const hit = findEntry(libraries, id);
        if (hit) items.push({ id: id, factor: "aspect", entry: hit.entry, library: hit.library });
        else missing.push(id);
      });
      return;
    }
    if (factor === "patterns") {
      p.patterns.forEach(function (id) {
        if (p.unknownTime && TIME_PATTERNS.some(pre => id.indexOf(pre) === 0)) return;
        const hit = findEntry(libraries, id);
        if (hit) items.push({ id: id, factor: "pattern", entry: hit.entry, library: hit.library });
        else missing.push(id);
      });
      return;
    }
    const id = entryIdFor(factor, p);
    if (!id) return;
    const hit = findEntry(libraries, id);
    if (hit) items.push({ id: id, factor: factor, entry: hit.entry, library: hit.library });
    else missing.push(id);
  });

  return { items: items, missing: missing };
}

function libraryVersions(items) {
  const seen = {};
  items.forEach(function (item) {
    const lib = item.library || {};
    const name = lib.library || "CM Align Astrology Library";
    const version = String(lib.version || "");
    const key = name + " " + version;
    seen[key] = { library: name, version: version, section: lib.section || "" };
  });
  return Object.keys(seen).map(k => seen[k]);
}

/* ---------- the message ---------- */

function placementsForMessage(p, tier) {
  const out = { unknownTime: p.unknownTime, planets: p.planets, angles: p.angles, houses: p.houses };
  if (!p.unknownTime) return out;
  return { unknownTime: true, planets: p.planets, angles: {}, houses: {} };
}

function buildUserMessage(cfg, p, tier, items, range) {
  const style = cfg.assets.style;
  const supplied = placementsForMessage(p, tier);
  const entries = items.map(item => item.entry);
  return [
    "Calculated chart factors (JSON). Use only these. A placement that needs a birth time is absent because the birth time is not reliable:",
    JSON.stringify(supplied, null, 2),
    "",
    "Approved library entries for those factors (JSON). This is the only interpretation material you may use:",
    JSON.stringify(entries, null, 2),
    "",
    "Tier: " + tier + ". Length: " + (range.raw || (range.min + " to " + range.max)) + " words.",
    "Sections, in this order, each as a bold heading on its own line: " + SECTIONS.join(", ") + ".",
    "Put the basis for every claim in parentheses, using only these labels:",
    labelsFor(p, items).map(l => "- " + l).join("\n"),
    "",
    "End with this line exactly, as the last line: " + style.limits_line
  ].join("\n");
}

/* ---------- checks, exactly as the style file lists them ---------- */

function normaliseText(s) {
  return String(s == null ? "" : s).toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
}

function sectionPositions(text) {
  const lines = String(text).split("\n");
  const found = {};
  lines.forEach(function (line) {
    const plain = line.replace(/[*#]/g, "").trim().replace(/:$/, "").toLowerCase();
    SECTIONS.forEach(function (name) {
      if (plain === name.toLowerCase() && found[name] === undefined) found[name] = line;
    });
  });
  return found;
}

function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

function bannedHits(text, list) {
  const body = normaliseText(text);
  const hits = [];
  (list || []).forEach(function (phrase) {
    const p = normaliseText(phrase);
    if (!p) return;
    const re = new RegExp("(^|[^a-z0-9])" + escapeRe(p) + "([^a-z0-9]|$)", "i");
    if (re.test(body)) hits.push(phrase);
  });
  return hits;
}

function parentheticals(text) {
  const out = [];
  const re = /\(([^)]*)\)/g;
  let m;
  while ((m = re.exec(String(text)))) out.push(m[1]);
  return out;
}

function basisParts(inner) {
  return String(inner)
    .split(/,|;|\band\b|\bplus\b/i)
    .map(s => normaliseText(s).replace(/\.$/, "").trim())
    .filter(Boolean);
}

/* Any sign/planet pair written outside the parentheses that was never supplied. */
function inventedPairs(text, p) {
  const supplied = {};
  Object.keys(p.planets).forEach(k => { supplied[k + ":" + p.planets[k].toLowerCase()] = true; });
  ["rising", "midheaven", "descendant"].forEach(k => {
    if (p.angles[k]) supplied["angle-" + k + ":" + p.angles[k].toLowerCase()] = true;
  });

  const out = [];
  const names = PLANETS.map(cap).join("|");
  const signs = SIGNS.join("|");
  const reA = new RegExp("\\b(" + signs + ")\\s+(" + names + "|Rising|Midheaven|Descendant)\\b", "g");
  const reB = new RegExp("\\b(" + names + "|Rising|Midheaven|Descendant)\\s+in\\s+(" + signs + ")\\b", "g");
  let m;
  const check = function (sign, body) {
    const key = String(body).toLowerCase();
    const map = key === "rising" || key === "midheaven" || key === "descendant"
      ? "angle-" + key : key;
    if (!supplied[map + ":" + String(sign).toLowerCase()]) out.push(sign + " " + body);
  };
  while ((m = reA.exec(String(text)))) check(m[1], m[2]);
  while ((m = reB.exec(String(text)))) check(m[2], m[1]);
  return Array.from(new Set(out));
}

/*
  ctx: { tier, style, placements, items }
  Returns { ok, reasons, words }.
*/
function validateReading(candidate, ctx) {
  const reasons = [];
  const text = String(candidate == null ? "" : candidate).trim();
  if (!text) return { ok: false, reasons: ["the reading was empty"], words: 0 };

  const style = ctx.style || {};
  const range = wordRange(style, ctx.tier);

  // 1. sections present, in order
  const lines = String(text).split("\n");
  let cursor = -1;
  SECTIONS.forEach(function (name) {
    let at = -1;
    for (let i = 0; i < lines.length; i++) {
      const plain = lines[i].replace(/[*#]/g, "").trim().replace(/:$/, "").toLowerCase();
      if (plain === name.toLowerCase()) { at = i; break; }
    }
    if (at === -1) reasons.push("section missing: " + name);
    else if (at < cursor) reasons.push("section out of order: " + name);
    else cursor = at;
  });

  // 2. banned phrases
  bannedHits(text, style.banned_phrases).forEach(function (phrase) {
    reasons.push("banned phrase: " + phrase);
  });

  // 3. word count inside the tier range
  const w = words(text);
  if (range.min && w < range.min) reasons.push("under " + range.min + " words (" + w + ")");
  if (range.max && w > range.max) reasons.push("over " + range.max + " words (" + w + ")");

  // 4. limits line present
  const limits = String(style.limits_line || "");
  if (!limits) reasons.push("the style file has no limits line");
  else {
    const body = normaliseText(text);
    if (body.indexOf(normaliseText(limits)) === -1) reasons.push("limits line missing or altered");
    else {
      const lastLine = String(text).split("\n").filter(l => l.trim()).pop() || "";
      if (normaliseText(lastLine) !== normaliseText(limits)) reasons.push("limits line is not the last line");
    }
  }

  // 5. every parenthetical basis was supplied
  const labels = {};
  (ctx.labels || []).forEach(function (l) { labels[normaliseText(l)] = true; });
  parentheticals(text).forEach(function (inner) {
    if (!String(inner).trim()) return;
    basisParts(inner).forEach(function (part) {
      const clean = part.replace(/\.$/, "").trim();
      if (!labels[clean]) reasons.push("basis not supplied: (" + inner + ")");
    });
  });

  // 6. no placement named that was not supplied
  inventedPairs(text, ctx.placements || normalise({})).forEach(function (pair) {
    reasons.push("placement not supplied: " + pair);
  });

  const unique = Array.from(new Set(reasons));
  return { ok: unique.length === 0, reasons: unique, words: w };
}

/* ---------- the model ---------- */

async function callModel(cfg, messages, maxTokens) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(cfg.base + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.key },
      body: JSON.stringify({ model: cfg.model, temperature: 0.5, max_tokens: maxTokens, messages: messages }),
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

function newId() {
  return "SKR-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

function publicEntries(items) {
  return items.map(function (item) {
    return { id: item.id, factor: item.factor, entry: item.entry };
  });
}

/* Runs one reading. Returns { status, body } and hands the record to cfg.store. */
async function runReading(cfg, body) {
  if (!cfg.key) {
    return {
      status: 503,
      body: {
        ok: false, error: "no_key",
        message: "No model key set. Start the server with LLM_API_KEY to generate a reading."
      }
    };
  }
  const assets = cfg.assets || {};
  if (!assets.style || !assets.prompt) {
    return { status: 500, body: { ok: false, error: "no_style", message: "The style file and system prompt are not loaded." } };
  }

  const requested = String((body && body.tier) || "").toLowerCase();
  const placements = normalise(body && body.placements);
  const tier = chooseTier(placements, assets.style, requested);
  if (!tier) {
    return {
      status: 400,
      body: {
        ok: false, error: "bad_tier",
        message: requested ? "Unknown tier: " + requested : "The placements do not name a tier.",
        tiers: Object.keys(assets.style.tiers || {}).filter(t => t !== "note")
      }
    };
  }
  if (!Object.keys(placements.planets).length) {
    return { status: 400, body: { ok: false, error: "bad_request", message: "placements must name at least one calculated placement." } };
  }

  const picked = collect(cfg, placements, tier);
  if (!picked.items.length) {
    return {
      status: 422,
      body: {
        ok: false, error: "no_entries",
        message: "No approved library entry matches these placements.",
        tier: tier, entryIds: [], missing: picked.missing
      }
    };
  }

  const range = wordRange(assets.style, tier);
  const labels = labelsFor(placements, picked.items);
  const messages = [
    { role: "system", content: String(assets.prompt) },
    { role: "user", content: buildUserMessage(cfg, placements, tier, picked.items, range) }
  ];
  const maxTokens = tier === "full" ? 1600 : tier === "blueprint" ? 1200 : 900;

  let last = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    let out;
    try {
      out = await callModel(cfg, messages, maxTokens);
    } catch (e) {
      console.error("[sky] provider error:", e.message);
      return { status: 502, body: { ok: false, error: "provider", message: e.message } };
    }

    const verdict = validateReading(out, {
      tier: tier, style: assets.style, placements: placements, labels: labels
    });
    if (verdict.ok) {
      const record = {
        id: newId(),
        at: new Date().toISOString(),
        status: "ready",
        tier: tier,
        placements: placements,
        entryIds: picked.items.map(i => i.id),
        libraryVersions: libraryVersions(picked.items),
        styleVersion: assets.style.version || "",
        text: out,
        words: verdict.words,
        attempts: attempt
      };
      await cfg.store(record);
      return {
        status: 200,
        body: {
          ok: true, id: record.id, reading: out, words: verdict.words, tier: tier,
          placements: placements, entryIds: record.entryIds,
          libraryVersions: record.libraryVersions, styleVersion: record.styleVersion,
          attempts: attempt
        }
      };
    }

    last = verdict;
    console.error("[sky] attempt " + attempt + " rejected: " + verdict.reasons.join("; "));
    messages.push({ role: "assistant", content: out });
    messages.push({
      role: "user",
      content: "That reading failed these checks:\n" + verdict.reasons.map(r => "- " + r).join("\n") +
        "\nWrite the whole reading again and fix only these problems. Change nothing else."
    });
  }

  // Two failed attempts: no reading, the entries are shown instead, and the failure is kept.
  const record = {
    id: newId(),
    at: new Date().toISOString(),
    status: "failed",
    tier: tier,
    placements: placements,
    entryIds: picked.items.map(i => i.id),
    libraryVersions: libraryVersions(picked.items),
    styleVersion: assets.style.version || "",
    text: "",
    words: 0,
    attempts: ATTEMPTS,
    reasons: last ? last.reasons : ["no output"]
  };
  await cfg.store(record);
  console.error("[sky] reading failed after " + ATTEMPTS + " attempts: " +
    (last ? last.reasons.join("; ") : "no output"));

  return {
    status: 200,
    body: {
      ok: false, error: "validation", id: record.id, tier: tier,
      reasons: record.reasons,
      message: "The reading did not pass the checks twice, so the placements are shown without it.",
      placements: placements, entryIds: record.entryIds,
      libraryVersions: record.libraryVersions, entries: publicEntries(picked.items),
      attempts: ATTEMPTS
    }
  };
}

const api = {
  SECTIONS, SIGNS, PLANETS, TIER_FACTORS, ATTEMPTS,
  normalise, chooseTier, wordRange, factorKeys, collect, libraryVersions,
  labelsFor, buildUserMessage, validateReading, callModel, runReading, words
};
if (typeof module !== "undefined" && module.exports) module.exports = api;
