// End-to-end check for the rewrite pass: mock model provider -> server.js -> validator.
// Run: node tests/test-server.js
const http = require("http");
const path = require("path");
const { spawn } = require("child_process");

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log("FAIL: " + msg); } }

const CM = require("../files/engine.js");
const { CM_CARDS } = require("../files/cards.js");
const { validateRewrite } = require("../files/validate.js");
const { GOOD: SKY_GOOD } = require("./test-sky-text.js");

/* ---------- context builder ---------- */
const QUESTIONS = {
  love: "Will my partner and I get back on track after this argument?",
  work: "Should I stay in my current role or take the other offer?",
  money: "Should I take out a loan to expand the studio?",
  general: "What should I know about my week?"
};
function ctxFor(tier, category, seed, question) {
  const cards = CM.draw(tier, seed);
  const r = CM.compose({ tier: tier, category: category, question: question || QUESTIONS[category], cards: cards });
  return {
    tier: tier, category: category, cards: cards, result: r,
    ctx: {
      draft: r.text,
      limit: CM.TIER[tier].words,
      confidence: r.confidence,
      cards: cards.map(c => ({ name: c.name, position: c.position, reversed: c.reversed })),
      flags: r.flags,
      positions: CM.POSITIONS[tier]
    }
  };
}

/* ---------- a legitimate rewrite: prose touched, structure untouched ---------- */
function smooth(draft) {
  return draft
    .replace(/In practice:/g, "Which looks like:")
    .replace(/The tension sits between/g, "The pull here sits between")
    .replace(/That is the lever/g, "That is the hinge");
}

/* ---------- property: a real draft must always satisfy its own contract ---------- */
for (const tier of ["quick", "situation", "deep"]) {
  for (const cat of ["love", "work", "money", "general"]) {
    for (let i = 0; i < 25; i++) {
      const { ctx } = ctxFor(tier, cat, "p-" + tier + "-" + cat + "-" + i);
      const v = validateRewrite(ctx.draft, ctx);
      ok(v.ok, "draft passes its own validator (" + tier + "/" + cat + " #" + i + "): " + v.reasons.slice(0, 3).join("; "));

      const s = validateRewrite(smooth(ctx.draft), ctx);
      ok(s.ok, "legitimate rewrite accepted (" + tier + "/" + cat + " #" + i + "): " + s.reasons.slice(0, 3).join("; "));
    }
  }
}

/* ---------- rule violations must be caught ---------- */
const base = ctxFor("situation", "love", "rules", QUESTIONS.love);
const good = base.ctx.draft;
const label = base.ctx.confidence;
const otherLabel = label === "Unclear" ? "Strong indication" : "Unclear";

function reject(mutate, wants, name) {
  const v = validateRewrite(mutate(good), base.ctx);
  ok(!v.ok, "rejected: " + name);
  if (wants) ok(v.reasons.some(r => wants.test(r)), "names the reason for " + name + " (got: " + v.reasons.join("; ") + ")");
}
const inCore = (d, s) => d.replace("**Core Message**", "**Core Message**\n" + s);

reject(d => d.slice(0, d.indexOf("This reading is for guidance")), /footer/, "footer dropped");
reject(d => d.replace("Likely Path (" + label + ")", "Likely Path (" + otherLabel + ")"), /confidence/, "confidence label changed");
reject(d => d.replace("Your Choice Point:", "The decision:"), /choice point/, "choice point heading removed");
reject(d => d.replace(/^-\s+.+$/gm, ""), /shift variables/, "all shift variables removed");
reject(d => inCore(d, "This outcome is guaranteed."), /guaranteed/, "guarantee language added");
reject(d => inCore(d, "The universe has a plan here."), /universe/, "mystical language added");
reject(d => inCore(d, "In 2027 this changes."), /2027/, "invented year added");
reject(d => inCore(d, "The answer is 100 percent certain."), /100 percent/, "certainty claim added");

const drawnNames = base.ctx.cards.map(c => c.name);
const notDrawn = CM_CARDS.map(c => c.name).filter(n => drawnNames.indexOf(n) === -1)[0];
reject(d => inCore(d, "This is " + notDrawn + " all over again."), /not been drawn|not drawn/, "undrawn card inserted (" + notDrawn + ")");

const line = good.match(/^\d+\. .+$/m)[0];
const flipped = line.indexOf("(reversed)") > -1
  ? line.replace("(reversed)", "(Reversed)")
  : line.replace("(upright)", "(Upright)");
reject(d => d.replace(line, flipped), /card line changed/, "card orientation rewritten");

const tp = ctxFor("deep", "love", "tp-x", "What is he thinking about me?");
const tpBad = tp.ctx.draft.replace(/You asked what the other person is thinking\.[\s\S]*?actually move\./, "Here is what he is thinking.");
const vTp = validateRewrite(tpBad, tp.ctx);
ok(!vTp.ok, "rejected: third-party reframe replaced");
ok(vTp.reasons.some(r => /third-party/.test(r)), "names the third-party reason");

const hp = ctxFor("situation", "general", "health-x", "Will my illness get better?");
ok(/isn't medical guidance/.test(hp.ctx.draft), "health topic line is in that draft");
const vHp = validateRewrite(
  hp.ctx.draft.replace("This isn't medical guidance. A doctor or licensed professional should handle anything health-related.", ""),
  hp.ctx
);
ok(!vHp.ok, "rejected: health topic line dropped");
ok(vHp.reasons.some(r => /topic line/.test(r)), "names the topic-line reason");

/* ---------- mock model provider ---------- */
let mode = "good";
let providerCalls = 0;
const provider = http.createServer((req, res) => {
  let body = "";
  req.on("data", c => (body += c));
  req.on("end", () => {
    providerCalls++;
    const payload = JSON.parse(body);
    // the first user message always carries the draft; retries append a fix-up instruction
    const firstUser = payload.messages.filter(m => m.role === "user")[0].content;
    if (String(payload.messages[0] && payload.messages[0].content).indexOf("CM Align astrology interpretations") > -1) {
      const out = mode === "always-bad" ? "**Core Message**\nThe universe decides for you." : SKY_GOOD;
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ choices: [{ message: { content: out } }] }));
    }
    const draft = firstUser.split("Draft:\n")[1] || "";
    let out;
    if (mode === "always-bad") out = draft.split("This reading is for guidance")[0];
    else if (mode === "bad-then-good" && providerCalls === 1) out = draft.replace("Your Choice Point:", "Point:");
    else out = smooth(draft);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: out } }] }));
  });
});

function startProvider() {
  return new Promise(resolve => provider.listen(0, "127.0.0.1", () => resolve(provider.address().port)));
}

function startServer(port, env) {
  const child = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    cwd: path.join(__dirname, ".."),
    env: Object.assign({}, process.env, { PORT: String(port) }, env),
    stdio: ["ignore", "pipe", "pipe"]
  });
  return new Promise((resolve, reject) => {
    let out = "";
    const timer = setTimeout(() => reject(new Error("server did not start: " + out)), 8000);
    child.stdout.on("data", d => {
      out += d.toString();
      if (out.indexOf("listening") > -1) { clearTimeout(timer); resolve(child); }
    });
    child.stderr.on("data", () => {});
    child.on("exit", c => { if (c !== 0) { clearTimeout(timer); reject(new Error("server exited " + c + ": " + out)); } });
  });
}

function request(port, path, method, payload) {
  return new Promise((resolve, reject) => {
    const data = payload ? JSON.stringify(payload) : null;
    const req = http.request({
      host: "127.0.0.1", port: port, path: path, method: method,
      headers: data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}
    }, res => {
      let body = "";
      res.on("data", c => (body += c));
      res.on("end", () => {
        let parsed = null;
        try { parsed = JSON.parse(body); } catch (e) { }
        resolve({ status: res.statusCode, body: parsed, raw: body });
      });
    });
    req.on("error", reject);
    req.end(data || undefined);
  });
}
const post = (port, payload) => request(port, "/api/rewrite", "POST", payload);
const skyPost = (port, payload) => request(port, "/api/sky-reading", "POST", payload);

function bodyFor(c) {
  return {
    draft: c.ctx.draft,
    tier: c.tier,
    confidence: c.result.confidence,
    cards: c.ctx.cards,
    flags: c.result.flags
  };
}

(async function () {
  const providerPort = await startProvider();
  const env = { LLM_API_KEY: "test-key", LLM_BASE_URL: "http://127.0.0.1:" + providerPort + "/v1", LLM_MODEL: "mock" };
  const port = 3100;
  const child = await startServer(port, env);

  try {
    mode = "good"; providerCalls = 0;
    const c = ctxFor("situation", "work", "e2e-good");
    let res = await post(port, bodyFor(c));
    ok(res.status === 200, "rewrite request returns 200, got " + res.status);
    ok(res.body && res.body.ok === true && res.body.rewritten === true, "good rewrite accepted");
    ok(res.body && /Which looks like:/.test(res.body.text), "returned text is the model's prose, not the draft");
    ok(res.body && res.body.attempts === 1, "accepted on the first attempt");
    if (res.body && res.body.text) {
      ok(validateRewrite(res.body.text, c.ctx).ok, "returned text independently passes the rules");
      ok(res.body.words <= c.ctx.limit, "returned text is inside the word limit (" + res.body.words + "/" + c.ctx.limit + ")");
    }

    mode = "always-bad"; providerCalls = 0;
    res = await post(port, bodyFor(c));
    ok(res.status === 200, "a rejected rewrite still answers 200");
    ok(res.body.ok === false && res.body.rewritten === false, "bad rewrite is not used");
    ok(res.body.reasons && res.body.reasons.length > 0, "rejection explains why");
    ok(providerCalls === 2, "it retried once before giving up, calls=" + providerCalls);

    mode = "bad-then-good"; providerCalls = 0;
    res = await post(port, bodyFor(c));
    ok(res.body.ok === true && res.body.attempts === 2, "second attempt accepted after the first failed");
    ok(providerCalls === 2, "exactly two model calls were made");

    res = await post(port, { draft: "", tier: "quick" });
    ok(res.status === 400, "empty draft is a 400");
    res = await post(port, { draft: "x", tier: "nope" });
    ok(res.status === 400, "unknown tier is a 400");

    /* ---------- the My Sky reading ---------- */
    const placements = { sun: "Pisces", moon: "Libra", rising: "Capricorn" };
    mode = "good"; providerCalls = 0;
    const sky = await skyPost(port, { placements: placements });
    ok(sky.status === 200 && sky.body.ok === true, "the sky reading is generated, got " + sky.status + " " + sky.raw.slice(0, 120));
    ok(sky.body.reading === SKY_GOOD, "the checked reading is returned as written");
    ok(sky.body.entryIds.length === 3 && sky.body.libraryVersions.length > 0,
      "the entry ids and the library version come back with it");
    const skySaved = await request(port, "/api/sky-reading/" + sky.body.id, "GET");
    ok(skySaved.status === 200 && skySaved.body.record.text === SKY_GOOD, "the reading is saved and can be read back");
    ok(skySaved.body.record.placements.planets.sun === "Pisces" && skySaved.body.record.entryIds.length === 3,
      "the saved record holds the placements and the entry ids");
    ok(skySaved.body.record.libraryVersions.length > 0, "the saved record holds the library version");
    ok((await skyPost(port, { placements: placements, tier: "weekend" })).status === 400,
      "an unknown sky tier is a 400");

    mode = "always-bad"; providerCalls = 0;
    const skyBad = await skyPost(port, { placements: placements });
    ok(skyBad.body.ok === false && skyBad.body.error === "validation", "a reading that fails twice is not used");
    ok(skyBad.body.entries.length === 3, "the placement entries are shown instead");
    ok(providerCalls === 2, "the sky reading retried once, calls=" + providerCalls);

    mode = "good";
    const page = await request(port, "/", "GET");
    ok(page.status === 200 && /CM Align/.test(page.raw), "server serves the app");
    const health = await request(port, "/health", "GET");
    ok(health.body.key === "set", "health reports a configured key without revealing it");
    ok(!JSON.stringify(health.body).includes("test-key"), "health does not leak the key");

    const bare = await startServer(3101, { LLM_API_KEY: "" });
    const noKey = await post(3101, bodyFor(c));
    ok(noKey.status === 503 && noKey.body.error === "no_key", "missing key returns 503 no_key");
    const skyNoKey = await skyPost(3101, { placements: { sun: "Pisces", moon: "Libra", rising: "Capricorn" } });
    ok(skyNoKey.status === 503 && skyNoKey.body.error === "no_key", "the sky reading is off without a key");
    bare.kill();
  } finally {
    child.kill();
    provider.close();
  }

  console.log("\n" + (fails === 0 ? "ALL PASS" : fails + " FAILURES") + " — " + checks + " checks");
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error("TEST ERROR:", e.message); process.exit(1); });
