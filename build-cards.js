// Regenerates files/cards.js from files/CM_Align_Tarot_Library.csv
// Run: node build-cards.js
const fs = require("fs");
const path = require("path");

const CSV = path.join(__dirname, "files", "CM_Align_Tarot_Library.csv");
const OUT = path.join(__dirname, "files", "cards.js");
const EXPECTED = ["Arcana", "Card", "Suit", "Core", "Constructive", "Distorted", "Relationships", "Career_Money", "CM_Read"];

function parseCSV(text) {
  const rows = [];
  let row = [], field = "", inQ = false, i = 0;
  text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  while (i < text.length) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQ = false; i++; continue;
      }
      field += ch; i++; continue;
    }
    if (ch === '"') { inQ = true; i++; continue; }
    if (ch === ",") { row.push(field); field = ""; i++; continue; }
    if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
    field += ch; i++;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ""));
}

const rows = parseCSV(fs.readFileSync(CSV, "utf8"));
const header = rows.shift().map(h => h.trim());
if (header.join(",") !== EXPECTED.join(",")) {
  console.error("Header mismatch.\n  expected: " + EXPECTED.join(",") + "\n  found:    " + header.join(","));
  process.exit(1);
}

let bad = 0;
const cards = rows.map((r, n) => {
  if (r.length !== EXPECTED.length) {
    console.error(`Row ${n + 2}: ${r.length} fields, expected ${EXPECTED.length} — ${r[1] || r[0]}`);
    bad++;
  }
  const arcana = (r[0] || "").trim();
  const suitRaw = (r[2] || "").trim();
  const isMajor = /^major$/i.test(arcana);
  if (!isMajor && !/^(wands|cups|swords|pentacles)$/i.test(suitRaw)) {
    console.error(`Row ${n + 2}: bad suit "${suitRaw}" for ${r[1]}`);
    bad++;
  }
  return {
    arcana: isMajor ? "Major" : "Minor",
    name: (r[1] || "").trim(),
    suit: isMajor ? "major" : suitRaw.toLowerCase(),
    core: (r[3] || "").trim(),
    constructive: (r[4] || "").trim(),
    distorted: (r[5] || "").trim(),
    relationships: (r[6] || "").trim(),
    careerMoney: (r[7] || "").trim(),
    cmRead: (r[8] || "").trim()
  };
});

if (cards.length !== 78) { console.error(`Expected 78 cards, parsed ${cards.length}`); bad++; }
const seen = new Set();
cards.forEach(c => {
  if (seen.has(c.name)) { console.error("Duplicate card: " + c.name); bad++; }
  seen.add(c.name);
  Object.keys(c).forEach(k => { if (k !== "suit" && !c[k]) { console.error(`Empty ${k} on ${c.name}`); bad++; } });
});
if (bad) { console.error(`\n${bad} problem(s) — cards.js not written.`); process.exit(1); }

const body = cards.map(c => `  ${JSON.stringify(c)}`).join(",\n");
const file = `/* GENERATED FROM CM_Align_Tarot_Library.csv — do not hand-edit.
   Rebuild with: node build-cards.js
   Columns: Arcana, Card, Suit, Core, Constructive, Distorted, Relationships, Career_Money, CM_Read
   Upright uses Core + Constructive. Reversed uses Distorted.
   Love questions use Relationships. Money and work questions use Career_Money. */

const CM_CARDS = [
${body}
];

if (typeof module !== "undefined" && module.exports) { module.exports = { CM_CARDS }; }
`;
fs.writeFileSync(OUT, file);
console.log(`Wrote ${cards.length} cards to files/cards.js`);
