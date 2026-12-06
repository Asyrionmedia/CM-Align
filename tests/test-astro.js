// Verification for the astrology engine against published reference values.
// Run: node tests/test-astro.js
const A = require("../files/astro.js");

let fails = 0, checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) { fails++; console.log("FAIL: " + msg); }
}
const near = (a, b, tol) => Math.abs(((a - b) % 360 + 540) % 360 - 180) <= tol;
const norm = d => ((d % 360) + 360) % 360;

/* ---------- 1. Julian day ---------- */
ok(A.julianDay(Date.UTC(2000, 0, 1, 12, 0)) === 2451545.0,
  "2000-01-01 12:00 UT is JD 2451545.0, got " + A.julianDay(Date.UTC(2000, 0, 1, 12, 0)));
ok(Math.abs(A.julianDay(Date.UTC(1992, 9, 13)) - 2448908.5) < 1e-6,
  "1992-10-13 0h UT is JD 2448908.5");

/* ---------- 2. Sun longitude, Meeus example 25.b ---------- */
{
  const T = (A.julianDay(Date.UTC(1992, 9, 13)) - 2451545) / 36525;
  const lon = A.sunLongitude(T);
  ok(near(lon, 199.90895, 0.01), "1992-10-13 Sun apparent longitude 199.909°, got " + lon.toFixed(4));
}
/* equinox / solstice instants 2026 */
[
  ["2026-03-20T14:46:00Z", 0, "March equinox"],
  ["2026-06-21T08:25:00Z", 90, "June solstice"],
  ["2026-09-23T00:06:00Z", 180, "September equinox"],
  ["2026-12-21T20:50:00Z", 270, "December solstice"]
].forEach(([iso, want, name]) => {
  const T = (A.julianDay(Date.parse(iso)) - 2451545) / 36525;
  const lon = A.sunLongitude(T);
  ok(near(lon, want, 0.12), "2026 " + name + ": Sun at " + want + "°, got " + lon.toFixed(3));
});

/* ---------- 3. Moon longitude, Meeus example 47.a ---------- */
{
  const T = (A.julianDay(Date.UTC(1992, 3, 12)) - 2451545) / 36525;
  const lon = A.moonLongitude(T);
  ok(near(lon, 133.162655, 0.05), "1992-04-12 Moon 133.163°, got " + lon.toFixed(4));
}

/* ---------- 4. Moon phase on known syzygies ---------- */
{
  const newMoon = A.moonPhase(A.julianDay(Date.UTC(2000, 0, 6, 18, 14)));
  ok(Math.min(newMoon.angle, 360 - newMoon.angle) < 3,
    "2000-01-06 18:14 UT is a new moon, elongation " + newMoon.angle.toFixed(2));
  ok(newMoon.illumination < 0.01, "new moon illumination is near zero, got " + newMoon.illumination.toFixed(4));

  const full = A.moonPhase(A.julianDay(Date.UTC(2000, 0, 21, 4, 40)));
  ok(Math.abs(full.angle - 180) < 3, "2000-01-21 04:40 UT is a full moon, elongation " + full.angle.toFixed(2));
  ok(full.illumination > 0.99, "full moon illumination is near one, got " + full.illumination.toFixed(4));
  ok(full.name === "Full moon", "full moon is named, got " + full.name);

  const q = A.moonPhase(A.julianDay(Date.UTC(2000, 0, 14, 5, 34)));
  ok(Math.abs(q.angle - 90) < 8, "2000-01-14 first quarter, elongation " + q.angle.toFixed(2));
}

/* ---------- 5. Planets against known sign placements ---------- */
function signOf(dateISO, key) {
  const s = A.skyAt(A.julianDay(Date.parse(dateISO)));
  return s.rows.filter(r => r.key === key)[0].sign.name;
}
{
  // The January 2020 Capricorn line-up is a well-known reference.
  ok(signOf("2020-01-01T00:00:00Z", "jupiter") === "Capricorn", "Jan 2020 Jupiter in Capricorn, got " + signOf("2020-01-01T00:00:00Z", "jupiter"));
  ok(signOf("2020-01-01T00:00:00Z", "saturn") === "Capricorn", "Jan 2020 Saturn in Capricorn, got " + signOf("2020-01-01T00:00:00Z", "saturn"));
  ok(signOf("2020-01-01T00:00:00Z", "pluto") === "Capricorn", "Jan 2020 Pluto in Capricorn, got " + signOf("2020-01-01T00:00:00Z", "pluto"));
  ok(signOf("2020-01-01T00:00:00Z", "uranus") === "Taurus", "Jan 2020 Uranus in Taurus, got " + signOf("2020-01-01T00:00:00Z", "uranus"));
  ok(signOf("2020-01-01T00:00:00Z", "neptune") === "Pisces", "Jan 2020 Neptune in Pisces, got " + signOf("2020-01-01T00:00:00Z", "neptune"));
  ok(signOf("2020-01-01T00:00:00Z", "mars") === "Scorpio", "Jan 2020 Mars in Scorpio, got " + signOf("2020-01-01T00:00:00Z", "mars"));
}
{
  ok(signOf("2026-05-01T00:00:00Z", "jupiter") === "Cancer", "May 2026 Jupiter in Cancer, got " + signOf("2026-05-01T00:00:00Z", "jupiter"));
  ok(signOf("2026-05-01T00:00:00Z", "pluto") === "Aquarius", "May 2026 Pluto in Aquarius, got " + signOf("2026-05-01T00:00:00Z", "pluto"));
  ok(["Pisces", "Aries"].indexOf(signOf("2026-05-01T00:00:00Z", "saturn")) > -1,
    "May 2026 Saturn in Aries/Pisces, got " + signOf("2026-05-01T00:00:00Z", "saturn"));
  ok(["Taurus", "Gemini"].indexOf(signOf("2026-05-01T00:00:00Z", "uranus")) > -1,
    "May 2026 Uranus in Gemini/Taurus, got " + signOf("2026-05-01T00:00:00Z", "uranus"));
  ok(["Pisces", "Aries"].indexOf(signOf("2026-05-01T00:00:00Z", "neptune")) > -1,
    "May 2026 Neptune in Aries/Pisces, got " + signOf("2026-05-01T00:00:00Z", "neptune"));
}

/* ---------- 6. Retrograde detection is self-consistent ---------- */
{
  const jd = A.julianDay(Date.parse("2026-07-05T00:00:00Z"));
  const T = (jd - 2451545) / 36525;
  ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"].forEach(key => {
    const now = A.longitudeOf(key, T);
    const after = A.longitudeOf(key, T + 1.5 / 36525);
    const retro = ((after - now + 540) % 360 - 180) < 0;
    const sky = A.skyAt(jd).rows.filter(r => r.key === key)[0];
    ok(sky.retro === retro, key + " retro flag matches its own motion");
  });
  const anyRetro = ["2026-01-01", "2026-04-01", "2026-08-01", "2026-11-01"]
    .some(d => A.skyAt(A.julianDay(Date.parse(d + "T00:00:00Z"))).retro.length > 0);
  ok(anyRetro, "some planet is retrograde at some point in 2026");
  ok(A.skyAt(A.julianDay(Date.parse("2026-08-01T00:00:00Z"))).retro.length < 8,
    "not everything is retrograde at once");
}

/* ---------- 7. Ascendant / MC geometry ---------- */
function raDec(lon, eps) {
  const e = eps * Math.PI / 180, l = lon * Math.PI / 180;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) * 180 / Math.PI;
  const dec = Math.asin(Math.sin(e) * Math.sin(l)) * 180 / Math.PI;
  return { ra: norm(ra), dec };
}
function altitude(lon, lat, lst, eps) {
  const { ra, dec } = raDec(lon, eps);
  const H = (lst - ra) * Math.PI / 180;
  const phi = lat * Math.PI / 180, d = dec * Math.PI / 180;
  return Math.asin(Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(H)) * 180 / Math.PI;
}
{
  const cases = [
    [51.5074, -0.1278, "1990-05-03T14:20:00Z"],
    [40.7128, -74.006, "1975-11-21T03:05:00Z"],
    [-33.8688, 151.2093, "2001-02-14T22:40:00Z"],
    [0, 0, "2000-01-01T12:00:00Z"],
    [64.1466, -21.9426, "1988-06-30T06:00:00Z"],
    [-54.8, -68.3, "2010-12-21T18:00:00Z"]
  ];
  cases.forEach(([lat, lon, iso]) => {
    const jd = A.julianDay(Date.parse(iso));
    const am = A.ascMc(jd, lat, lon);
    const alt = altitude(am.asc, lat, am.lst, am.obliquity);
    ok(Math.abs(alt) < 0.05, "ascendant " + iso + " at " + lat + "° sits on the horizon (alt " + alt.toFixed(3) + ")");
    // rising point: hour angle negative
    const { ra } = raDec(am.asc, am.obliquity);
    const H = ((am.lst - ra + 540) % 360) - 180;
    ok(H < 0, "ascendant is the rising point, hour angle " + H.toFixed(1));
    // MC culminates
    const mcRa = raDec(am.mc, am.obliquity).ra;
    const Hm = ((am.lst - mcRa + 540) % 360) - 180;
    ok(Math.abs(Hm) < 0.05, "MC " + iso + " sits on the meridian (H " + Hm.toFixed(3) + ")");
  });

  // equator sanity: MC 0° Aries means ascendant 0° Cancer
  const jdEq = (function () {
    let jd = 2451545.0;
    for (let k = 0; k < 200; k++) {
      const am = A.ascMc(jd, 0, 0);
      if (Math.abs(((am.lst + 540) % 360) - 180) > 180) { /* noop */ }
      const diff = ((am.lst + 540) % 360) - 180;
      jd -= diff / 360.98564736629;
      if (Math.abs(diff) < 1e-9) break;
    }
    return jd;
  })();
  const amEq = A.ascMc(jdEq, 0, 0);
  ok(near(amEq.asc, 90, 0.6), "at the equator with 0° Aries culminating, the ascendant is ~0° Cancer, got " + amEq.asc.toFixed(2));
}

/* ---------- 8. Houses, signs, aspects on a real chart ---------- */
{
  const ch = A.chart({ date: "1990-05-03", time: "14:20", tz: "America/New_York", lat: 40.7128, lon: -74.006 });
  ok(ch.planets.length === 10, "chart has ten bodies, got " + ch.planets.length);
  ok(ch.houses.length === 12, "chart has twelve houses");
  ch.houses.forEach((c, k) => {
    ok(near(c, norm(ch.asc.lon + k * 30), 1e-9), "house " + (k + 1) + " cusp is 30° on from the ascendant");
  });
  ch.planets.forEach(p => {
    ok(p.house >= 1 && p.house <= 12, p.name + " landed in house " + p.house);
    ok(p.sign.deg >= 0 && p.sign.deg <= 29, p.name + " degree inside its sign, got " + p.sign.deg);
    ok(p.sign.label.indexOf(p.sign.name) === 0, p.name + " label starts with the sign name");
  });
  ok(ch.bigThree.sun && ch.bigThree.moon && ch.bigThree.rising, "big three resolved");
  ok(ch.aspects.length > 0, "a real chart has aspects");
  ch.aspects.forEach(a => {
    ok(["conjunction", "opposition", "trine", "square", "sextile", "quincunx"].indexOf(a.name) > -1, "aspect name valid: " + a.name);
    ok(a.orb >= 0 && a.orb <= 10, "aspect orb inside limits, got " + a.orb);
  });

  // a chart with unknown birth time still resolves, and says so
  const blind = A.chart({ date: "1994-08-09", tz: "Europe/London", lat: 51.5074, lon: -0.1278, unknownTime: true });
  ok(blind.approxTime === true, "unknown time is flagged");
  ok(blind.bigThree.rising, "unknown time still gives a rising sign to show as approximate");
}

/* ---------- 9. Time zones ---------- */
{
  const ny = A.chart({ date: "1990-07-04", time: "12:00", tz: "America/New_York", lat: 40.7, lon: -74 });
  ok(ny.utcMs === Date.UTC(1990, 6, 4, 16, 0), "July 4 1990 New York noon is 16:00 UTC (EDT), got " + new Date(ny.utcMs).toISOString());
  const lon = A.chart({ date: "1990-01-15", time: "12:00", tz: "Europe/London", lat: 51.5, lon: -0.1 });
  ok(lon.utcMs === Date.UTC(1990, 0, 15, 12, 0), "January London noon is 12:00 UTC (GMT), got " + new Date(lon.utcMs).toISOString());
  const syd = A.chart({ date: "2026-01-10", time: "09:30", tz: "Australia/Sydney", lat: -33.87, lon: 151.21 });
  ok(syd.utcMs === Date.UTC(2026, 0, 9, 22, 30), "Sydney January 09:30 is 22:30 UTC the day before, got " + new Date(syd.utcMs).toISOString());
}

/* ---------- 10. Sign boundaries ---------- */
{
  ok(A.signAt(0).name === "Aries" && A.signAt(0).deg === 0, "0° is Aries 0°");
  ok(A.signAt(359.99).name === "Pisces" && A.signAt(359.99).deg === 29, "359.99° is Pisces 29°");
  ok(A.signAt(30).name === "Taurus", "30° is Taurus 0°");
  ok(A.signAt(360).name === "Aries", "360° wraps to Aries");
  ok(A.signAt(-1).name === "Pisces", "-1° wraps to Pisces");
  ok(A.signAt(133.5).name === "Leo" && A.signAt(133.5).deg === 13, "133.5° is Leo 13°");
  const lab = A.signAt(200.25).label;
  ok(/^Libra 20°15′$/.test(lab), "label formats degrees and minutes, got " + lab);
}

/* ---------- 11. Forecast strip ---------- */
{
  const jd = A.julianDay(Date.parse("2026-06-01T00:00:00Z"));
  const week = A.forecast(jd, 7);
  ok(week.length === 7, "seven-day strip has seven days, got " + week.length);
  week.forEach(d => {
    ok(d.moonSign && d.moonGlyph && d.phase && d.phase.name, "each strip day has a moon sign and phase");
    ok(d.phase.illumination >= 0 && d.phase.illumination <= 1, "illumination between 0 and 1");
  });
  // the moon moves roughly 13.2° a day, so it changes sign every 2–3 days
  const distinct = new Set(week.map(d => d.moonSign));
  ok(distinct.size >= 2 && distinct.size <= 4, "the moon changes sign 2–4 times in a week, got " + distinct.size);
  ok(A.forecast(jd, 0).length === 1, "days are clamped to at least one");
  ok(A.forecast(jd, 99).length === 31, "days are clamped to at most 31");
}

/* ---------- 12. Transits ---------- */
{
  const ch = A.chart({ date: "1990-05-03", time: "14:20", tz: "America/New_York", lat: 40.7128, lon: -74.006 });
  const now = A.transits(ch, A.julianDay(Date.parse("2026-06-01T00:00:00Z")));
  ok(Array.isArray(now), "transits return a list");
  now.forEach(t => {
    ok(t.orb >= 0 && t.orb <= 3, "transit orb within 3°, got " + t.orb);
    ok(/your (Sun|Moon|rising sign)/.test(t.to), "transit names the natal point: " + t.to);
  });
  ok(now.length <= 40, "transit list stays a readable size, got " + now.length);
}

/* ---------- 13. Wheel SVG ---------- */
{
  const ch = A.chart({ date: "1990-05-03", time: "14:20", tz: "America/New_York", lat: 40.7128, lon: -74.006 });
  const svg = A.wheelSVG(ch, { size: 440 });
  ok(svg.indexOf("<svg") === 0, "wheel starts with an svg element");
  ok(svg.slice(-6) === "</svg>", "wheel is closed");
  ok(svg.indexOf("NaN") === -1, "wheel has no NaN coordinates");
  ok(svg.indexOf("undefined") === -1, "wheel has no undefined values");
  A.SIGNS.forEach(s => {
    ok(svg.split(s.glyph).length > 1, "wheel draws the " + s.name + " glyph");
  });
  ch.planets.forEach(p => {
    ok(svg.split(p.glyph).length > 1, "wheel draws " + p.name);
  });
  const open = (svg.match(/<text/g) || []).length;
  const close = (svg.match(/<\/text>/g) || []).length;
  ok(open === close, "every text element is closed");
  const svgSmall = A.wheelSVG(ch, { size: 280 });
  ok(svgSmall.indexOf("NaN") === -1 && svgSmall.indexOf("<svg") === 0, "wheel renders at a small size too");
}

/* ---------- 14. Input handling ---------- */
{
  const ch = A.chart({ date: "1988-12-01", tz: "UTC", lat: 0, lon: 0, unknownTime: true });
  ok(ch.utcMs === Date.UTC(1988, 11, 1, 12, 0), "unknown time defaults to noon, got " + new Date(ch.utcMs).toISOString());

  const clamped = A.chart({ date: "1988-12-01", time: "12:00", tz: "UTC", lat: 95, lon: 0 });
  ok(Math.abs(clamped.input.lat) <= 89.5, "latitude is clamped to a computable range, got " + clamped.input.lat);

  const missingTz = A.chart({ date: "1988-12-01", time: "12:00", lat: 0, lon: 0 });
  ok(missingTz.utcMs === Date.UTC(1988, 11, 1, 12, 0), "a missing timezone falls back to UTC");
}

/* ---------- 15. Determinism ---------- */
{
  const a = A.chart({ date: "1990-05-03", time: "14:20", tz: "America/New_York", lat: 40.7128, lon: -74.006 });
  const b = A.chart({ date: "1990-05-03", time: "14:20", tz: "America/New_York", lat: 40.7128, lon: -74.006 });
  ok(JSON.stringify(a.planets.map(p => p.lon)) === JSON.stringify(b.planets.map(p => p.lon)),
    "the same birth data always gives the same chart");
  ok(a.bigThree.sun === b.bigThree.sun && a.asc.lon === b.asc.lon, "rising and sun are stable across runs");
}

/* ---------- 16. No prediction vocabulary in the engine's copy ---------- */
{
  const copy = JSON.stringify({ signs: A.SIGNS, notes: A.PLANET_NOTES });
  [/guarantee/i, /predict/i, /destiny/i, /the universe/i, /cursed/i, /death/i, /illness/i].forEach(re => {
    ok(!re.test(copy), "engine copy avoids " + re);
  });
}

console.log("\n" + (fails === 0 ? "ALL PASS" : fails + " FAILURES") + " — " + checks + " checks");
process.exit(fails === 0 ? 0 : 1);
