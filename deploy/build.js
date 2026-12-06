/* Builds the hosted site: one Worker module plus the public files.

   No bundler and no dependencies — the reading engine and the server-side rules
   are plain scripts, so they are wrapped in their own scope and concatenated.
   Run: node deploy/build.js */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(__dirname, "out");
const PUBLIC = path.join(OUT, "public");

// What the browser actually loads. The order log, tests and CSV source stay off the web.
const PUBLIC_FILES = ["index.html", "app.js", "astro.js", "astro-ui.js", "cards.js", "engine.js",
  "cm_align_astrology_library_v1.json", "cm_align_astrology_library_v2.json",
  "cm_align_astrology_library_v3.json", "cm_align_astrology_library_v4.json",
  "cm_align_astrology_library_v5.json", "cm_align_astrology_library_v6.json",
  "cm_align_astrology_library_v8.json", "cm_align_astrology_library_v9.json",
  "cm_align_astrology_library_v11.json"];

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

// The style layer, the system prompt and every library, as static data for the
// My Sky reading. Nothing here is fetched at request time.
const SKY_LIBRARIES = ["cm_align_astrology_library_v1.json", "cm_align_astrology_library_v2.json",
  "cm_align_astrology_library_v3.json", "cm_align_astrology_library_v4.json",
  "cm_align_astrology_library_v5.json", "cm_align_astrology_library_v6.json",
  "cm_align_astrology_library_v8.json"];

function skyAssets() {
  const data = {
    style: JSON.parse(read("files/cm_align_astrology_style_v1.json")),
    prompt: read("files/cm_align_astrology_system_prompt.txt"),
    libraries: SKY_LIBRARIES.map(function (name) { return JSON.parse(read("files/" + name)); })
  };
  return "const __skyAssets = " + JSON.stringify(data) + ";\n";
}

function swap(src, from, to, label) {
  if (src.indexOf(from) === -1) throw new Error("build: could not find " + label);
  return src.split(from).join(to);
}

function wrap(name, src, returnExpr) {
  return "const " + name + " = (function () {\n" + src + "\nreturn " + returnExpr + ";\n})();\n";
}

function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(PUBLIC, { recursive: true });

  const cards = wrap("__cards", read("files/cards.js"), "{ CM_CARDS }");

  const engineSrc = swap(
    read("files/engine.js"),
    'const _CARDS = (typeof CM_CARDS !== "undefined") ? CM_CARDS : require("./cards.js").CM_CARDS;',
    "const CM_CARDS = __cards.CM_CARDS;\nconst _CARDS = CM_CARDS;",
    "the card import in files/engine.js"
  );
  const engine = wrap("__engine", engineSrc, "api");

  const stripe = wrap("__stripe", read("stripe-form.js"), "api");

  const pricingSrc = swap(
    read("pricing.js"),
    'const ENGINE = require("./files/engine.js");',
    "const ENGINE = __engine;",
    "the engine import in pricing.js"
  );
  const pricing = wrap("__pricing", pricingSrc, "api");

  const validateSrc = swap(
    swap(
      read("files/validate.js"),
      'const ENGINE = require("./engine.js");',
      "const ENGINE = __engine;",
      "the engine import in files/validate.js"
    ),
    'const { CM_CARDS } = require("./cards.js");',
    "const CM_CARDS = __cards.CM_CARDS;",
    "the card import in files/validate.js"
  );
  const validate = wrap("__validate", validateSrc, "{ validateRewrite, requiredHeadings, words }");

  const rewriteSrc = swap(
    swap(
      read("rewrite.js"),
      'const { validateRewrite } = require("./files/validate.js");',
      "const { validateRewrite } = __validate;",
      "the validator import in rewrite.js"
    ),
    'const ENGINE = require("./files/engine.js");',
    "const ENGINE = __engine;",
    "the engine import in rewrite.js"
  );
  const rewrite = wrap("__rewrite", rewriteSrc, "api");

  const sky = wrap("__sky", read("sky-reading.js"), "api");

  const bundle = [cards, engine, stripe, pricing, validate, rewrite, skyAssets(), sky,
    read("worker-main.js")].join("\n");

  if (/\brequire\s*\(/.test(bundle)) throw new Error("build: the bundle still reaches for require()");
  if (/\bnode:/.test(bundle)) throw new Error("build: the bundle still reaches for a Node built-in");
  if (!/export default/.test(bundle)) throw new Error("build: the Worker entry is missing");

  fs.writeFileSync(path.join(OUT, "worker.js"), bundle);

  PUBLIC_FILES.forEach(function (name) {
    fs.copyFileSync(path.join(ROOT, "files", name), path.join(PUBLIC, name));
  });

  return { worker: path.join(OUT, "worker.js"), public: PUBLIC, bytes: Buffer.byteLength(bundle) };
}

if (require.main === module) {
  const done = build();
  console.log("built " + path.relative(ROOT, done.worker) + " (" + done.bytes + " bytes)");
  console.log("copied " + PUBLIC_FILES.length + " files to " + path.relative(ROOT, done.public));
}

module.exports = { build, PUBLIC_FILES };
