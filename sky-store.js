/* CM Align — the server's My Sky reading log.

   A JSON file next to the order log, so the generated text, the placements it
   was built from, the entry ids and the library version stay together.
*/
const fs = require("fs");
const path = require("path");

function dir() { return process.env.CM_DATA_DIR || path.join(__dirname, "data"); }
function file() { return path.join(dir(), "sky-readings.json"); }

let cache = null;

function load() {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(fs.readFileSync(file(), "utf8"));
    cache = Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    cache = [];
  }
  return cache;
}

function write(list) {
  cache = list;
  try {
    fs.mkdirSync(dir(), { recursive: true });
    const tmp = file() + "." + process.pid + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
    fs.renameSync(tmp, file());
  } catch (e) {
    console.error("[store] could not write the reading log:", e.message);
  }
}

function all() { return load().slice(); }
function byId(id) { return load().filter(r => r.id === id)[0] || null; }

function upsert(record) {
  const list = load();
  const i = list.findIndex(r => r.id === record.id);
  if (i === -1) list.push(record);
  else list[i] = record;
  write(list);
  return record;
}

module.exports = { all, byId, upsert, dir, file };
