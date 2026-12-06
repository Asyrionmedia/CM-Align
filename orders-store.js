/* CM Align — the server's order log.

   A JSON file, so there is nothing to install and nothing to migrate. Every
   order is written before checkout opens, so a returned payment always has a
   record to land on, and a charged order is never lost with the browser.
*/
const fs = require("fs");
const path = require("path");

function dir() { return process.env.CM_DATA_DIR || path.join(__dirname, "data"); }
function file() { return path.join(dir(), "orders.json"); }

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
    console.error("[store] could not write the order log:", e.message);
  }
}

function all() { return load().slice(); }

function stamp(d) {
  const x = d || new Date();
  return String(x.getFullYear()).slice(2)
    + String(x.getMonth() + 1).padStart(2, "0")
    + String(x.getDate()).padStart(2, "0");
}

function nextId(list) {
  const prefix = "CMA-" + stamp() + "-";
  const used = list.filter(o => String(o.id).indexOf(prefix) === 0)
    .map(o => parseInt(String(o.id).slice(prefix.length), 10) || 0);
  const n = used.length ? Math.max.apply(null, used) + 1 : 1;
  return prefix + String(n).padStart(3, "0");
}

function byId(id) { return load().filter(o => o.id === id)[0] || null; }
function bySession(id) { return load().filter(o => o.sessionId === id)[0] || null; }

function upsert(order) {
  const list = load();
  const i = list.findIndex(o => o.id === order.id);
  if (i === -1) list.push(order);
  else list[i] = order;
  write(list);
  return order;
}

module.exports = { all, byId, bySession, nextId, upsert, stamp, dir, file };
