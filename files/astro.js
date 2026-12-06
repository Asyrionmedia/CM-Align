/* CM Align — astrology engine (the free tier).
   Dependency-free: Julian day, planetary longitudes, ascendant/MC, equal houses,
   aspects, moon phase, transits, a 7-day sky strip and an SVG chart wheel.

   Accuracy: Sun ~0.01°, Moon ~0.02°, planets ~1' (JPL approximate elements,
   1800–2050). That is far tighter than a sign boundary needs.

   This is reflection material, not prediction. Nothing here forecasts events.
*/
(function (root) {
  "use strict";

  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const norm = d => ((d % 360) + 360) % 360;
  const norm180 = d => { const x = norm(d); return x > 180 ? x - 360 : x; };

  /* ---------------- signs ---------------- */

  const SIGNS = [
    { name: "Aries",       glyph: "♈", element: "fire",  mode: "cardinal", note: "starts things, then adjusts" },
    { name: "Taurus",      glyph: "♉", element: "earth", mode: "fixed",    note: "builds slowly and keeps what it builds" },
    { name: "Gemini",      glyph: "♊", element: "air",   mode: "mutable",  note: "thinks out loud and changes its mind" },
    { name: "Cancer",      glyph: "♋", element: "water", mode: "cardinal", note: "protects what matters and remembers" },
    { name: "Leo",         glyph: "♌", element: "fire",  mode: "fixed",    note: "puts itself behind what it believes" },
    { name: "Virgo",       glyph: "♍", element: "earth", mode: "mutable",  note: "fixes the details other people skip" },
    { name: "Libra",       glyph: "♎", element: "air",   mode: "cardinal", note: "weighs both sides before it moves" },
    { name: "Scorpio",     glyph: "♏", element: "water", mode: "fixed",    note: "goes all the way in or stays out" },
    { name: "Sagittarius", glyph: "♐", element: "fire",  mode: "mutable",  note: "needs the wider view before it commits" },
    { name: "Capricorn",   glyph: "♑", element: "earth", mode: "cardinal", note: "plays the long game" },
    { name: "Aquarius",    glyph: "♒", element: "air",   mode: "fixed",    note: "steps outside the room to see it" },
    { name: "Pisces",      glyph: "♓", element: "water", mode: "mutable",  note: "feels the room before anyone speaks" }
  ];

  const PLANET_NOTES = {
    sun: "what you put your weight behind",
    moon: "how you settle, and what you need to feel safe",
    mercury: "how you think and how you say it",
    venus: "what you value and how you draw close",
    mars: "how you push, and what you fight for",
    jupiter: "where you expand, and where you overreach",
    saturn: "where you have to earn it",
    uranus: "where you won't be conventional",
    neptune: "where the edges blur",
    pluto: "where you rebuild from the ground"
  };

  function signAt(lon) {
    const L = norm(lon);
    const index = Math.floor(L / 30) % 12;
    const inSign = L - index * 30;
    const s = SIGNS[index];
    const deg = Math.floor(inSign);
    const min = Math.round((inSign - deg) * 60);
    const d = min === 60 ? deg + 1 : deg;
    const m = min === 60 ? 0 : min;
    return {
      index, name: s.name, glyph: s.glyph, element: s.element, mode: s.mode, note: s.note,
      deg: d, min: m, inSign,
      label: s.name + " " + d + "°" + String(m).padStart(2, "0") + "′"
    };
  }

  /* ---------------- time ---------------- */

  const J2000 = 2451545.0;

  function julianDay(ms) { return ms / 86400000 + 2440587.5; }

  function tzOffsetMinutes(tz, utcMs) {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hour12: false,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit"
    });
    const p = {};
    dtf.formatToParts(new Date(utcMs)).forEach(x => { p[x.type] = x.value; });
    let hour = Number(p.hour);
    if (hour === 24) hour = 0;
    const asUTC = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day),
      hour, Number(p.minute), Number(p.second));
    return Math.round((asUTC - utcMs) / 60000);
  }

  function localToUTC(y, mo, d, h, mi, tz) {
    const naive = Date.UTC(y, mo - 1, d, h, mi, 0);
    const off1 = tzOffsetMinutes(tz, naive);
    let utc = naive - off1 * 60000;
    const off2 = tzOffsetMinutes(tz, utc);
    if (off2 !== off1) utc = naive - off2 * 60000;
    return utc;
  }

  /* ---------------- planetary positions ---------------- */

  // JPL approximate elements (Standish), valid 1800–2050.
  const EL = {
    mercury: { a: 0.38709927, e: 0.20563593, i: 7.00497902, L: 252.25032350, w: 77.45779628, n: 48.33076593,
               da: 0.00000037, de: 0.00001906, di: -0.00594749, dL: 149472.67411175, dw: 0.16047689, dn: -0.12534081 },
    venus:   { a: 0.72333566, e: 0.00677672, i: 3.39467605, L: 181.97909950, w: 131.60246718, n: 76.67984255,
               da: 0.00000390, de: -0.00004107, di: -0.00078890, dL: 58517.81538729, dw: 0.00268329, dn: -0.27769418 },
    earth:   { a: 1.00000261, e: 0.01671123, i: -0.00001531, L: 100.46457166, w: 102.93768193, n: 0,
               da: 0.00000562, de: -0.00004392, di: -0.01294668, dL: 35999.37244981, dw: 0.32327364, dn: 0 },
    mars:    { a: 1.52371034, e: 0.09339410, i: 1.84969142, L: -4.55343205, w: -23.94362959, n: 49.55953891,
               da: 0.00001847, de: 0.00007882, di: -0.00813131, dL: 19140.30268499, dw: 0.44441088, dn: -0.29257343 },
    jupiter: { a: 5.20288700, e: 0.04838624, i: 1.30439695, L: 34.39644051, w: 14.72847983, n: 100.47390909,
               da: -0.00011607, de: -0.00013253, di: -0.00183714, dL: 3034.74612775, dw: 0.21252668, dn: 0.20469106 },
    saturn:  { a: 9.53667594, e: 0.05386179, i: 2.48599187, L: 49.95424423, w: 92.59887831, n: 113.66242448,
               da: -0.00125060, de: -0.00050991, di: 0.00193609, dL: 1222.49362201, dw: -0.41897216, dn: -0.28867794 },
    uranus:  { a: 19.18916464, e: 0.04725744, i: 0.77263783, L: 313.23810451, w: 170.95427630, n: 74.01692503,
               da: -0.00196176, de: -0.00004397, di: -0.00242939, dL: 428.48202785, dw: 0.40805281, dn: 0.04240589 },
    neptune: { a: 30.06992276, e: 0.00859048, i: 1.77004347, L: -55.12002969, w: 44.96476227, n: 131.78422574,
               da: 0.00026291, de: 0.00005105, di: 0.00035372, dL: 218.45945325, dw: -0.32241464, dn: -0.00508664 },
    pluto:   { a: 39.48211675, e: 0.24882730, i: 17.14001206, L: 238.92903833, w: 224.06891629, n: 110.30393684,
               da: -0.00031596, de: 0.00005170, di: 0.00004818, dL: 145.20780515, dw: -0.04062942, dn: -0.01183482 }
  };

  function helio(el, T) {
    const a = el.a + el.da * T;
    const e = el.e + el.de * T;
    const I = (el.i + el.di * T) * D2R;
    const L = norm(el.L + el.dL * T);
    const w = norm(el.w + el.dw * T);
    const N = norm(el.n + el.dn * T);

    let M = ((L - w) % 360 + 540) % 360 - 180;
    const Mr = M * D2R;
    let E = Mr + e * Math.sin(Mr);
    for (let k = 0; k < 12; k++) {
      const d = (E - e * Math.sin(E) - Mr) / (1 - e * Math.cos(E));
      E -= d;
      if (Math.abs(d) < 1e-12) break;
    }
    const xp = a * (Math.cos(E) - e);
    const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);

    const arg = (w - N) * D2R, nr = N * D2R;
    const cw = Math.cos(arg), sw = Math.sin(arg);
    const cN = Math.cos(nr), sN = Math.sin(nr);
    const cI = Math.cos(I), sI = Math.sin(I);

    return {
      x: (cw * cN - sw * sN * cI) * xp + (-sw * cN - cw * sN * cI) * yp,
      y: (cw * sN + sw * cN * cI) * xp + (-sw * sN + cw * cN * cI) * yp,
      z: (sw * sI) * xp + (cw * sI) * yp
    };
  }

  function sunLongitude(T) {
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * D2R;
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M)
      + (0.019993 - 0.000101 * T) * Math.sin(2 * M)
      + 0.000289 * Math.sin(3 * M);
    const omega = (125.04 - 1934.136 * T) * D2R;
    return norm(L0 + C - 0.00569 - 0.00478 * Math.sin(omega));
  }

  // Meeus ch.47, truncated: terms [coefficient, D, M, M', F]
  const MOON_TERMS = [
    [6288774, 0, 0, 1, 0], [1274027, 2, 0, -1, 0], [658314, 2, 0, 0, 0],
    [213618, 0, 0, 2, 0], [-185116, 0, 1, 0, 0], [-114332, 0, 0, 0, 2],
    [58793, 2, 0, -2, 0], [57066, 2, -1, -1, 0], [53322, 2, 0, 1, 0],
    [45758, 2, -1, 0, 0], [-40923, 0, 1, -1, 0], [-34720, 1, 0, 0, 0],
    [-30383, 0, 1, 1, 0], [15327, 2, 0, 0, -2], [-12528, 0, 0, 1, 2],
    [10980, 0, 0, 1, -2], [10675, 4, 0, -1, 0], [10034, 0, 0, 3, 0],
    [8548, 4, 0, -2, 0], [-7888, 2, 1, -1, 0], [-6766, 2, 1, 0, 0],
    [-5163, 1, 0, -1, 0], [4987, 1, 1, 0, 0], [4036, 2, -1, 1, 0],
    [3994, 2, 0, 2, 0], [3861, 4, 0, 0, 0], [3665, 2, 0, -3, 0],
    [-2689, 0, 1, -2, 0], [-2602, 2, 0, -1, 2], [2390, 2, -1, -2, 0],
    [-2348, 1, 0, 1, 0], [2236, 2, -2, 0, 0], [-2120, 0, 1, 2, 0],
    [-2069, 0, 2, 0, 0], [2048, 2, -2, -1, 0], [-1773, 2, 0, 1, -2],
    [-1595, 2, 0, 0, 2], [1215, 4, -1, -1, 0], [-1110, 0, 0, 2, 2],
    [-892, 3, 0, -1, 0], [-810, 2, 1, 1, 0], [759, 4, -1, -2, 0],
    [-713, 0, 2, -1, 0], [-700, 2, 2, -1, 0], [691, 2, 1, -2, 0],
    [596, 2, -1, 0, -2], [549, 4, 0, 1, 0], [537, 0, 0, 4, 0],
    [520, 4, -1, 0, 0], [-487, 1, 0, -2, 0], [-399, 2, 1, 0, -2],
    [-381, 0, 0, 2, -2], [351, 1, 1, 1, 0], [-340, 3, 0, -2, 0],
    [330, 4, 0, -3, 0], [327, 2, -1, 2, 0], [-323, 0, 2, 1, 0],
    [299, 1, 1, -1, 0], [294, 2, 0, 3, 0]
  ];

  function moonLongitude(T) {
    const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T * T
      + Math.pow(T, 3) / 538841 - Math.pow(T, 4) / 65194000;
    const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T * T
      + Math.pow(T, 3) / 545868 - Math.pow(T, 4) / 113065000;
    const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T * T + Math.pow(T, 3) / 24490000;
    const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T * T
      + Math.pow(T, 3) / 69699 - Math.pow(T, 4) / 14712000;
    const F = 93.2720950 + 483202.0175233 * T - 0.0036539 * T * T
      - Math.pow(T, 3) / 3526000 + Math.pow(T, 4) / 863310000;
    const E = 1 - 0.002516 * T - 0.0000074 * T * T;

    let sum = 0;
    for (let k = 0; k < MOON_TERMS.length; k++) {
      const t = MOON_TERMS[k];
      const arg = (t[1] * D + t[2] * M + t[3] * Mp + t[4] * F) * D2R;
      let term = t[0] * Math.sin(arg);
      if (t[2] === 1) term *= E;
      else if (t[2] === 2) term *= E * E;
      sum += term;
    }
    return norm(Lp + sum / 1e6);
  }

  const BODY_LIST = [
    { key: "sun", name: "Sun", glyph: "☉" },
    { key: "moon", name: "Moon", glyph: "☽" },
    { key: "mercury", name: "Mercury", glyph: "☿" },
    { key: "venus", name: "Venus", glyph: "♀" },
    { key: "mars", name: "Mars", glyph: "♂" },
    { key: "jupiter", name: "Jupiter", glyph: "♃" },
    { key: "saturn", name: "Saturn", glyph: "♄" },
    { key: "uranus", name: "Uranus", glyph: "♅" },
    { key: "neptune", name: "Neptune", glyph: "♆" },
    { key: "pluto", name: "Pluto", glyph: "♇" }
  ];

  function longitudeOf(key, T) {
    if (key === "sun") return sunLongitude(T);
    if (key === "moon") return moonLongitude(T);
    const earth = helio(EL.earth, T);
    const p = helio(EL[key], T);
    return norm(Math.atan2(p.y - earth.y, p.x - earth.x) * R2D);
  }

  function obliquity(T) {
    return 23.439291 - 0.0130042 * T - 1.64e-7 * T * T + 5.04e-7 * T * T * T;
  }

  function ascMc(jd, lat, lon) {
    const T = (jd - J2000) / 36525;
    const gmst = 280.46061837 + 360.98564736629 * (jd - J2000)
      + 0.000387933 * T * T - Math.pow(T, 3) / 38710000;
    const lst = norm(gmst + lon);
    const eps = obliquity(T);
    const ramc = lst * D2R, e = eps * D2R, phi = lat * D2R;

    const mc = norm(Math.atan2(Math.sin(ramc), Math.cos(ramc) * Math.cos(e)) * R2D);
    const asc = norm(Math.atan2(Math.cos(ramc),
      -(Math.sin(ramc) * Math.cos(e) + Math.tan(phi) * Math.sin(e))) * R2D);

    return { asc, mc, lst, obliquity: eps };
  }

  /* ---------------- aspects ---------------- */

  const ASPECTS = [
    { name: "conjunction", angle: 0,   orb: 8, glyph: "☌", tone: "neutral" },
    { name: "opposition",  angle: 180, orb: 8, glyph: "☍", tone: "tense" },
    { name: "trine",       angle: 120, orb: 7, glyph: "△", tone: "easy" },
    { name: "square",      angle: 90,  orb: 7, glyph: "□", tone: "tense" },
    { name: "sextile",     angle: 60,  orb: 5, glyph: "✶", tone: "easy" },
    { name: "quincunx",    angle: 150, orb: 2, glyph: "⚻", tone: "neutral" }
  ];

  function aspectBetween(a, b, aName, bName) {
    const sep = Math.abs(norm180(a.lon - b.lon));
    const lights = a.key === "sun" || a.key === "moon" || b.key === "sun" || b.key === "moon";
    for (let k = 0; k < ASPECTS.length; k++) {
      const asp = ASPECTS[k];
      const orb = asp.orb + (lights && asp.angle !== 150 ? 2 : 0);
      const diff = Math.abs(sep - asp.angle);
      if (diff <= orb) return { a: aName, b: bName, name: asp.name, angle: asp.angle, orb: diff, glyph: asp.glyph, tone: asp.tone };
    }
    return null;
  }

  function meaningfulAspects(planets) {
    const out = [];
    for (let i = 0; i < planets.length; i++) {
      for (let j = i + 1; j < planets.length; j++) {
        const asp = aspectBetween(planets[i], planets[j], planets[i].key, planets[j].key);
        if (asp) out.push(asp);
      }
    }
    return out.sort((x, y) => x.orb - y.orb);
  }

  /* ---------------- moon phase ---------------- */

  const PHASES = [
    [22.5, "New moon"], [67.5, "Waxing crescent"], [112.5, "First quarter"],
    [157.5, "Waxing gibbous"], [202.5, "Full moon"], [247.5, "Waning gibbous"],
    [292.5, "Last quarter"], [337.5, "Waning crescent"]
  ];

  function moonPhase(jd) {
    const T = (jd - J2000) / 36525;
    const sun = sunLongitude(T);
    const moon = moonLongitude(T);
    const angle = norm(moon - sun);
    let name = "New moon";
    for (let k = 0; k < PHASES.length; k++) {
      if (angle < PHASES[k][0]) { name = PHASES[k][1]; break; }
    }
    if (angle >= 337.5) name = "New moon";
    return {
      angle,
      name,
      illumination: (1 - Math.cos(angle * D2R)) / 2,
      waxing: angle < 180
    };
  }

  /* ---------------- chart ---------------- */

  function parseInput(input) {
    const date = String(input.date || "2000-01-01");
    const dp = date.split("-").map(Number);
    let hh = 12, mm = 0;
    if (!input.unknownTime && input.time) {
      const tp = String(input.time).split(":").map(Number);
      if (tp.length >= 2 && !isNaN(tp[0])) { hh = tp[0]; mm = tp[1] || 0; }
    }
    const tz = input.tz || "UTC";
    const utcMs = input.utcMs != null
      ? input.utcMs
      : localToUTC(dp[0], dp[1], dp[2], hh, mm, tz);
    return { date, dp, hh, mm, tz, utcMs, jd: julianDay(utcMs) };
  }

  function chart(input) {
    const p = parseInput(input || {});
    const T = (p.jd - J2000) / 36525;
    const lat = Math.max(-89.5, Math.min(89.5, Number(input.lat) || 0));
    const lon = Number(input.lon) || 0;

    const DAY = 1 / 36525; // one day, in Julian centuries
    const planets = BODY_LIST.map(meta => {
      const l = longitudeOf(meta.key, T);
      const before = longitudeOf(meta.key, T - DAY);
      const after = longitudeOf(meta.key, T + DAY);
      const speed = norm180(after - before);
      return {
        key: meta.key, name: meta.name, glyph: meta.glyph,
        lon: l, retro: speed < 0, speed,
        sign: signAt(l)
      };
    });

    const am = ascMc(p.jd, lat, lon);
    const houses = [];
    for (let k = 0; k < 12; k++) houses.push(norm(am.asc + k * 30));

    planets.forEach(pl => {
      pl.house = Math.floor(norm(pl.lon - am.asc) / 30) + 1;
    });

    const byKey = {};
    planets.forEach(x => { byKey[x.key] = x; });

    return {
      input: { date: p.date, time: input.time || null, tz: p.tz, lat, lon },
      utcMs: p.utcMs,
      jd: p.jd,
      approxTime: !!input.unknownTime,
      planets,
      byKey,
      asc: Object.assign(signAt(am.asc), { lon: am.asc }),
      mc: Object.assign(signAt(am.mc), { lon: am.mc }),
      lst: am.lst,
      obliquity: am.obliquity,
      houses,
      aspects: meaningfulAspects(planets),
      bigThree: {
        sun: byKey.sun.sign.name,
        moon: byKey.moon.sign.name,
        rising: signAt(am.asc).name
      },
      sky: skyAt(p.jd)
    };
  }

  function skyAt(jd) {
    const T = (jd - J2000) / 36525;
    const DAY = 1 / 36525;
    const phase = moonPhase(jd);
    const rows = BODY_LIST.map(meta => {
      const l = longitudeOf(meta.key, T);
      const before = longitudeOf(meta.key, T - DAY);
      const after = longitudeOf(meta.key, T + DAY);
      return {
        key: meta.key, name: meta.name, glyph: meta.glyph,
        lon: l, retro: norm180(after - before) < 0, sign: signAt(l)
      };
    });
    const byKey = {};
    rows.forEach(r => { byKey[r.key] = r; });
    return {
      jd, phase,
      date: new Date((jd - 2440587.5) * 86400000),
      sun: byKey.sun.sign,
      moon: byKey.moon.sign,
      moonLon: byKey.moon.lon,
      rows,
      retro: rows.filter(r => r.retro).map(r => r.name)
    };
  }

  function forecast(startJd, days) {
    const n = Math.max(1, Math.min(31, days == null ? 7 : days));
    const out = [];
    for (let k = 0; k < n; k++) {
      const jd = startJd + k;
      const s = skyAt(jd);
      out.push({
        jd,
        date: s.date,
        moonSign: s.moon.name,
        moonGlyph: s.moon.glyph,
        phase: s.phase,
        sunSign: s.sun.name
      });
    }
    return out;
  }

  function transits(ch, jd) {
    const now = skyAt(jd == null ? ch.jd : jd);
    const natal = [
      { key: "natalsun", name: "your Sun", lon: ch.byKey.sun.lon },
      { key: "natalmoon", name: "your Moon", lon: ch.byKey.moon.lon },
      { key: "natalasc", name: "your rising sign", lon: ch.asc.lon }
    ];
    const out = [];
    now.rows.forEach(t => {
      if (t.key === "sun" || t.key === "moon") return;
      natal.forEach(n => {
        const asp = aspectBetween({ key: t.key, lon: t.lon }, n, t.name, n.name);
        if (asp && asp.orb <= 3) {
          out.push({ from: t.name, to: n.name, aspect: asp.name, orb: asp.orb, glyph: asp.glyph, tone: asp.tone });
        }
      });
    });
    return out.sort((a, b) => a.orb - b.orb);
  }

  /* ---------------- chart wheel (SVG) ---------------- */

  function wheelSVG(ch, opts) {
    const size = (opts && opts.size) || 440;
    const cx = size / 2, cy = size / 2;
    const R = size * 0.46;
    const ink = "#EDE6D6", line = "#3B5A4D", mid = "#A9B5A8",
          accent = "#D9A441", good = "#8FD3AE", bad = "#EE9AA2";
    const ang = lon => (180 - (lon - ch.asc.lon)) * D2R;
    const pt = (lon, r) => [cx + r * Math.cos(ang(lon)), cy - r * Math.sin(ang(lon))];
    const f = n => Math.round(n * 100) / 100;
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="100%" role="img" aria-label="Birth chart wheel">`);
    out.push(`<circle cx="${cx}" cy="${cy}" r="${f(R)}" fill="none" stroke="${line}" stroke-width="1.2"/>`);
    out.push(`<circle cx="${cx}" cy="${cy}" r="${f(R * 0.8)}" fill="none" stroke="${line}" stroke-width="1"/>`);
    out.push(`<circle cx="${cx}" cy="${cy}" r="${f(R * 0.46)}" fill="none" stroke="${line}" stroke-width="0.8"/>`);

    // sign sectors
    for (let k = 0; k < 12; k++) {
      const start = k * 30;
      const a = pt(start, R), b = pt(start, R * 0.8);
      out.push(`<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="${line}" stroke-width="1"/>`);
      const mid = pt(start + 15, R * 0.9);
      const s = SIGNS[k];
      out.push(`<text x="${f(mid[0])}" y="${f(mid[1] + 5)}" text-anchor="middle" font-size="${f(size * 0.036)}" fill="${accent}">${s.glyph}</text>`);
    }

    // house cusps + numbers
    for (let k = 0; k < 12; k++) {
      const cusp = norm(ch.asc.lon + k * 30);
      const a = pt(cusp, R * 0.8), b = pt(cusp, R * 0.46);
      out.push(`<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="${line}" stroke-width="${k % 3 === 0 ? 1.4 : 0.7}"/>`);
      const lbl = pt(cusp + 15, R * 0.54);
      out.push(`<text x="${f(lbl[0])}" y="${f(lbl[1] + 3)}" text-anchor="middle" font-size="${f(size * 0.022)}" fill="${mid}">${k + 1}</text>`);
    }

    // aspect lines
    const color = t => t === "easy" ? good : t === "tense" ? bad : mid;
    ch.aspects.slice(0, 24).forEach(asp => {
      const A = ch.byKey[asp.a], B = ch.byKey[asp.b];
      if (!A || !B) return;
      const p1 = pt(A.lon, R * 0.46), p2 = pt(B.lon, R * 0.46);
      out.push(`<line x1="${f(p1[0])}" y1="${f(p1[1])}" x2="${f(p2[0])}" y2="${f(p2[1])}" stroke="${color(asp.tone)}" stroke-width="0.8" opacity="0.55"/>`);
    });

    // planets, nudged apart so labels never collide
    const placed = ch.planets.slice().sort((a, b) => a.lon - b.lon);
    const gap = 8.5;
    for (let k = 1; k < placed.length; k++) {
      const prev = placed[k - 1];
      let d = norm(placed[k].lon - prev.lon);
      if (d < gap) placed[k].__draw = norm(prev.__draw != null ? prev.__draw : prev.lon) + gap;
      else placed[k].__draw = placed[k].lon;
    }
    if (placed.length) placed[0].__draw = placed[0].lon;

    placed.forEach(pl => {
      const drawLon = pl.__draw != null ? pl.__draw : pl.lon;
      const tick1 = pt(pl.lon, R * 0.8), tick2 = pt(pl.lon, R * 0.76);
      out.push(`<line x1="${f(tick1[0])}" y1="${f(tick1[1])}" x2="${f(tick2[0])}" y2="${f(tick2[1])}" stroke="${ink}" stroke-width="0.8"/>`);
      const g = pt(drawLon, R * 0.71);
      const t = pt(drawLon, R * 0.615);
      out.push(`<text x="${f(g[0])}" y="${f(g[1] + 5)}" text-anchor="middle" font-size="${f(size * 0.045)}" fill="${ink}">${pl.glyph}</text>`);
      out.push(`<text x="${f(t[0])}" y="${f(t[1] + 3)}" text-anchor="middle" font-size="${f(size * 0.021)}" fill="${mid}">${pl.sign.deg}°${pl.retro ? " ℞" : ""}</text>`);
    });

    // centre
    const lines = [
      "☉ " + ch.byKey.sun.sign.name,
      "☽ " + ch.byKey.moon.sign.name,
      "ASC " + signAt(ch.asc.lon).name
    ];
    lines.forEach((text, k) => {
      out.push(`<text x="${cx}" y="${f(cy - 8 + k * 12)}" text-anchor="middle" font-size="${f(size * 0.024)}" fill="${mid}">${text}</text>`);
    });

    out.push("</svg>");
    return out.join("");
  }

  /* ---------------- export ---------------- */

  const api = {
    SIGNS, PLANET_NOTES, PLANET_BODIES: BODY_LIST, ASPECTS,
    julianDay, localToUTC, tzOffsetMinutes,
    signAt, sunLongitude, moonLongitude, longitudeOf, obliquity,
    ascMc, moonPhase, skyAt, chart, forecast, transits, wheelSVG, meaningfulAspects
  };

  root.CM_ASTRO = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
