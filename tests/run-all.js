/* Runs every tests/test-*.js suite, in name order, from the project root.
   Exits non-zero if any suite fails, and names the ones that did.
   Run: npm test  (or: node tests/run-all.js) */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const DIR = __dirname;
const ROOT = path.join(DIR, "..");

const suites = fs.readdirSync(DIR)
  .filter(function (name) { return /^test-.*\.js$/.test(name); })
  .sort();

if (!suites.length) {
  console.log("no test-*.js suites found in " + DIR);
  process.exit(1);
}

const failed = [];
for (const name of suites) {
  const started = Date.now();
  const result = spawnSync(process.execPath, [path.join(DIR, name)], {
    cwd: ROOT,
    stdio: "inherit"
  });
  const status = result.status === null ? 1 : result.status;
  if (status !== 0) failed.push(name);
  console.log("--- " + name + " exit " + status + " (" + (Date.now() - started) + "ms)\n");
}

if (failed.length) {
  console.log("FAILED " + failed.length + " of " + suites.length + " suites: " + failed.join(", "));
  process.exit(1);
}

console.log("PASSED all " + suites.length + " suites");
