/* CM Align — the free sky tab: today's dispatch, chart book, two-chart read, week strip, journal. */
(function (root) {
  const A = root.CM_ASTRO;
  if (!A) return;

  const $ = id => document.getElementById(id);
  const CH_KEY = "cmAlignCharts.v1";
  const JN_KEY = "cmAlignJournal.v1";
  const AC_KEY = "cmAlignActiveChart.v1";

  const CITIES = [
    { name: "New York", state: "New York", country: "United States", lat: 40.7128, lon: -74.006, tz: "America/New_York" },
    { name: "Los Angeles", state: "California", country: "United States", lat: 34.0522, lon: -118.2437, tz: "America/Los_Angeles" },
    { name: "Chicago", state: "Illinois", country: "United States", lat: 41.8781, lon: -87.6298, tz: "America/Chicago" },
    { name: "Houston", state: "Texas", country: "United States", lat: 29.7604, lon: -95.3698, tz: "America/Chicago" },
    { name: "Toronto", state: "Ontario", country: "Canada", lat: 43.6532, lon: -79.3832, tz: "America/Toronto" },
    { name: "Mexico City", state: "Ciudad de México", country: "Mexico", lat: 19.4326, lon: -99.1332, tz: "America/Mexico_City" },
    { name: "São Paulo", state: "São Paulo", country: "Brazil", lat: -23.5505, lon: -46.6333, tz: "America/Sao_Paulo" },
    { name: "Buenos Aires", state: "Buenos Aires", country: "Argentina", lat: -34.6037, lon: -58.3816, tz: "America/Argentina/Buenos_Aires" },
    { name: "London", state: "England", country: "United Kingdom", lat: 51.5074, lon: -0.1278, tz: "Europe/London" },
    { name: "Paris", state: "Île-de-France", country: "France", lat: 48.8566, lon: 2.3522, tz: "Europe/Paris" },
    { name: "Berlin", state: "Berlin", country: "Germany", lat: 52.52, lon: 13.405, tz: "Europe/Berlin" },
    { name: "Madrid", state: "Community of Madrid", country: "Spain", lat: 40.4168, lon: -3.7038, tz: "Europe/Madrid" },
    { name: "Rome", state: "Lazio", country: "Italy", lat: 41.9028, lon: 12.4964, tz: "Europe/Rome" },
    { name: "Amsterdam", state: "North Holland", country: "Netherlands", lat: 52.3676, lon: 4.9041, tz: "Europe/Amsterdam" },
    { name: "Lagos", state: "Lagos", country: "Nigeria", lat: 6.5244, lon: 3.3792, tz: "Africa/Lagos" },
    { name: "Nairobi", state: "Nairobi", country: "Kenya", lat: -1.2921, lon: 36.8219, tz: "Africa/Nairobi" },
    { name: "Johannesburg", state: "Gauteng", country: "South Africa", lat: -26.2041, lon: 28.0473, tz: "Africa/Johannesburg" },
    { name: "Dubai", state: "Dubai", country: "United Arab Emirates", lat: 25.2048, lon: 55.2708, tz: "Asia/Dubai" },
    { name: "Mumbai", state: "Maharashtra", country: "India", lat: 19.076, lon: 72.8777, tz: "Asia/Kolkata" },
    { name: "Singapore", state: "Singapore", country: "Singapore", lat: 1.3521, lon: 103.8198, tz: "Asia/Singapore" },
    { name: "Hong Kong", state: "Hong Kong", country: "China", lat: 22.3193, lon: 114.1694, tz: "Asia/Hong_Kong" },
    { name: "Tokyo", state: "Tokyo", country: "Japan", lat: 35.6762, lon: 139.6503, tz: "Asia/Tokyo" },
    { name: "Seoul", state: "Seoul", country: "South Korea", lat: 37.5665, lon: 126.978, tz: "Asia/Seoul" },
    { name: "Sydney", state: "New South Wales", country: "Australia", lat: -33.8688, lon: 151.2093, tz: "Australia/Sydney" },
    { name: "Auckland", state: "Auckland", country: "New Zealand", lat: -36.8485, lon: 174.7633, tz: "Pacific/Auckland" }
  ];
  // time zones found by the place lookup but not in the short list above
  const EXTRA_TZ = [];
  const PLACE_HINT = "Latitude, longitude and time zone fill in from the city, state and country. You can still correct them by hand.";

  const TZS = ["UTC", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles",
    "America/Toronto", "America/Mexico_City", "America/Sao_Paulo", "America/Argentina/Buenos_Aires",
    "Europe/London", "Europe/Paris", "Europe/Berlin", "Europe/Madrid", "Europe/Rome",
    "Europe/Amsterdam", "Europe/Stockholm", "Europe/Warsaw", "Europe/Istanbul",
    "Africa/Lagos", "Africa/Nairobi", "Africa/Johannesburg", "Asia/Dubai", "Asia/Kolkata",
    "Asia/Singapore", "Asia/Hong_Kong", "Asia/Shanghai", "Asia/Tokyo", "Asia/Seoul",
    "Australia/Sydney", "Australia/Perth", "Pacific/Auckland"];

  const MOODS = ["steady", "good", "low", "mixed", "wired", "flat"];

  // aspect orbs, in degrees, for the five placements the aspect writing covers
  const ASPECT_ORBS = { conjunction: 6, sextile: 4, square: 6, trine: 6, opposition: 6 };
  const ASPECT_ANGLES = [
    { name: "conjunction", angle: 0, variant: "conjunction" },
    { name: "sextile", angle: 60, variant: "flowing" },
    { name: "square", angle: 90, variant: "hard" },
    { name: "trine", angle: 120, variant: "flowing" },
    { name: "opposition", angle: 180, variant: "hard" }
  ];
  const ASPECT_PAIRS = [
    ["sun", "moon"], ["sun", "mercury"], ["sun", "venus"], ["sun", "mars"],
    ["moon", "mercury"], ["moon", "venus"], ["moon", "mars"],
    ["mercury", "venus"], ["mercury", "mars"], ["venus", "mars"]
  ];
  // the pairs written in library v9, in the order the ids appear in that file
  const ASPECT_PAIRS_V9 = [
    ["jupiter", "sun"], ["jupiter", "moon"], ["jupiter", "mercury"],
    ["jupiter", "venus"], ["jupiter", "mars"],
    ["saturn", "sun"], ["saturn", "moon"], ["saturn", "mercury"],
    ["saturn", "venus"], ["saturn", "mars"],
    ["jupiter", "saturn"],
    ["uranus", "sun"], ["uranus", "moon"], ["uranus", "mercury"],
    ["uranus", "venus"], ["uranus", "mars"],
    ["neptune", "sun"], ["neptune", "moon"], ["neptune", "mercury"],
    ["neptune", "venus"], ["neptune", "mars"],
    ["pluto", "sun"], ["pluto", "moon"], ["pluto", "mercury"],
    ["pluto", "venus"], ["pluto", "mars"]
  ];
  // the bodies library v9 writes conjunctions to the angles for
  const ANGLE_BODIES = ["sun", "moon", "mercury", "venus", "mars", "jupiter",
    "saturn", "uranus", "neptune", "pluto"];
  const ASPECT_CAP = 5;

  // chart patterns: every threshold lives here, nowhere else
  const PATTERN_RULES = {
    elementHeavyMin: 5,
    elementLightMax: 1,
    modalityHeavyMin: 5,
    houseClusterMin: 3,
    maxShown: 4
  };
  const PATTERN_POINTS = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn",
    "uranus", "neptune", "pluto"];
  const RETRO_ORDER = ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"];
  const RETRO_NOTE_LIMIT = 6;
  const ELEMENT_ORDER = ["fire", "earth", "air", "water"];
  const MODE_ORDER = ["cardinal", "fixed", "mutable"];

  let charts = [];
  let journal = [];
  let activeId = "";
  let showSetup = false;
  let errorMsg = "";
  let geoStatus = "";
  let geoTick = 0;
  let pendingSave = false;

  // the approved placement writing, served next to the page and read as-is
  const LIB_URLS = ["cm_align_astrology_library_v1.json", "cm_align_astrology_library_v2.json",
    "cm_align_astrology_library_v3.json", "cm_align_astrology_library_v4.json",
    "cm_align_astrology_library_v5.json", "cm_align_astrology_library_v6.json",
    "cm_align_astrology_library_v8.json", "cm_align_astrology_library_v9.json",
    "cm_align_astrology_library_v11.json"];
  const libraries = [];

  /* ---------- storage ---------- */
  function read(key, fallback) {
    try {
      const raw = root.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { root.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }
  function load() {
    charts = read(CH_KEY, []) || [];
    journal = read(JN_KEY, []) || [];
    activeId = read(AC_KEY, "") || "";
    if (!charts.filter(c => c.id === activeId).length) activeId = charts.length ? charts[0].id : "";
  }
  function saveCharts() { write(CH_KEY, charts); write(AC_KEY, activeId); }
  function saveJournal() { write(JN_KEY, journal); }

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  // browsers draw ☉ ♈ ♄ as purple emoji tiles; the text variation selector
  // keeps them as plain glyphs that sit in the page instead of popping out of it
  function textGlyphs(html) {
    return String(html).replace(/[\u2600-\u27BF\u2B00-\u2BFF]/g, m => m + "\uFE0E");
  }
  function cap(s) {
    s = String(s == null ? "" : s);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function num(v) { return Math.round(v * 100) / 100; }
  function pct(v) { return Math.round(v * 100) + "%"; }
  function activeChart() { return charts.filter(c => c.id === activeId)[0] || charts[0]; }
  function compute(c) {
    return A.chart({
      date: c.date, time: c.time, tz: c.tz, lat: c.lat, lon: c.lon,
      unknownTime: !!c.unknownTime
    });
  }
  function longDate(iso) {
    if (!iso) return "";
    let d;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
    if (m) d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    else d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  function dayKey(d) {
    const x = new Date(d.getTime ? d.getTime() : d);
    return x.getFullYear() + "-" + (x.getMonth() + 1) + "-" + x.getDate();
  }
  function streak() {
    const mine = journal.filter(j => j.chartId === activeId);
    if (!mine.length) return 0;
    const days = {};
    mine.forEach(j => { days[dayKey(j.at)] = true; });
    let n = 0;
    const cursor = new Date();
    if (!days[dayKey(cursor)]) cursor.setDate(cursor.getDate() - 1);
    while (days[dayKey(cursor)]) { n++; cursor.setDate(cursor.getDate() - 1); }
    return n;
  }

  /* ---------- copy: one plain statement a day, no fear ---------- */
  const MOON_BRIEF = {
    Aries: {
      head: "Start the thing you keep moving to tomorrow. Tomorrow is not more ready than today.",
      read: "There is energy in the room and none of it is patient. Put it on one concrete action and it holds; spread it over five and nothing lands.",
      do: "Make the first move on one thing you can finish this week.",
      dont: "Pick a fight just to feel awake."
    },
    Taurus: {
      head: "Slow is the right speed today. Finish what is already in front of you.",
      read: "Nothing here rewards a new plan. It rewards the half-done thing on your desk, the message you keep not sending, the sleep you keep borrowing from.",
      do: "Finish one thing completely, then stop.",
      dont: "Call comfort a strategy."
    },
    Gemini: {
      head: "Say it out loud. It gets clearer in the room than it ever was in your head.",
      read: "The loop you are in is a sentence you have not said to anyone yet. Say it plainly and the loop usually ends faster than you expect.",
      do: "Ask the question you have rewritten four times.",
      dont: "Mistake a good argument for a decision."
    },
    Cancer: {
      head: "Go where the people who make home feel like home are. That is the work today.",
      read: "You can do the day alone, but it will cost more than it needs to. One honest sentence to one person does more than a week of managing it quietly.",
      do: "Tell one person the true version.",
      dont: "Withdraw and call it a boundary."
    },
    Leo: {
      head: "Be seen doing the work, not talking about it.",
      read: "The approval you keep checking for is not coming from the place you are checking. Put the thing out where people can see it and let that be enough.",
      do: "Show the thing you made.",
      dont: "Wait for permission that is not coming."
    },
    Virgo: {
      head: "Fix the small thing that has been quietly costing you all week.",
      read: "It is not the big decision. It is the loose hinge you walk past every day. Repair that one and the rest of the week gets lighter.",
      do: "One repair, done properly.",
      dont: "Turn the repair into a verdict on yourself."
    },
    Libra: {
      head: "You already know which side you are on. Stop collecting more opinions.",
      read: "Another perspective will not settle this. Nothing is missing except a yes or a no from you, said once, out loud.",
      do: "Make the call and say why.",
      dont: "Keep the peace by going quiet."
    },
    Scorpio: {
      head: "Go to the real subject. The polite one is a detour.",
      read: "There is a conversation underneath the conversation. You can keep circling it, or you can name it and find out what is actually there.",
      do: "Ask the direct question, once, then listen.",
      dont: "Test people instead of telling them."
    },
    Sagittarius: {
      head: "Get out of the room. The perspective you want is not in there.",
      read: "Same walls, same loop. A walk, a call, a page of something outside your own head will move this more than another hour of thinking.",
      do: "Change the room before you change the plan.",
      dont: "Promise a future you have not checked."
    },
    Capricorn: {
      head: "Do the unglamorous part. It is the part that decides this.",
      read: "The interesting part is already done. What is left is boring, repeatable, and exactly what makes the thing real.",
      do: "Block the hour and keep it.",
      dont: "Wait for the version of you with more time."
    },
    Aquarius: {
      head: "Step back, look at the pattern, then say the unpopular true thing.",
      read: "You can see the shape of this more clearly than most people in the room. That is only useful if you say it in words they can use.",
      do: "Name the system, not the person.",
      dont: "Go cold and call it clarity."
    },
    Pisces: {
      head: "The feeling is information, not an instruction.",
      read: "You do not have to act on it today. Write it down, let it settle, and answer tomorrow when the shape is clearer.",
      do: "Write it down before you reply to anyone.",
      dont: "Say yes because the silence was awkward."
    }
  };

  const PHASE_LINE = {
    "New moon": "Nothing is decided yet, which is the useful part. Set one intention and leave it alone for a day.",
    "Waxing crescent": "Small visible steps. Momentum is the entire job this week.",
    "First quarter": "The first real resistance shows up here. Push on the specific thing, not the general mood.",
    "Waxing gibbous": "Refine, do not restart. It is closer than it feels.",
    "Full moon": "It is loud and it is finished. Look at what is actually there instead of what you meant.",
    "Waning gibbous": "Say the useful part out loud, then let the rest go.",
    "Last quarter": "Cut the thing that is only costing you.",
    "Waning crescent": "Rest is a decision, not a failure."
  };

  const ELEMENT_READ = {
    "air|fire": "One of you has the idea and the other one has the nerve. Fast together, thin on follow-through unless someone writes it down.",
    "air|earth": "One makes it real, one explains it. Both are needed and neither one is the boss.",
    "air|water": "One of you thinks it, one of you feels it. Say the feeling out loud or it gets argued around.",
    "air|air": "You talk at the same speed. The risk is a beautiful conversation that never becomes a plan.",
    "earth|fire": "One of you builds, one of you pushes. Slow it enough for the builder to finish a sentence.",
    "earth|water": "One of you holds the shape, one of you holds the temperature. This works when both are allowed to lead.",
    "earth|earth": "You agree on what is real. Do not let that turn into agreeing on everything.",
    "fire|fire": "Two engines. Point them at the same thing and it moves; point them at each other and it burns.",
    "fire|water": "Steam. One wants it now, one wants it safe. Neither is wrong and both need saying.",
    "water|water": "You read each other without asking. Ask anyway, out loud, at least once a week."
  };

  const MODE_READ = {
    "cardinal|cardinal": "Two starters and no finisher. Decide who closes before you begin.",
    "cardinal|fixed": "One pushes, one holds. That is a working pair if the holder gets a vote.",
    "cardinal|mutable": "One starts, one adapts. Let the adapter change the plan once, then lock it.",
    "fixed|fixed": "Neither of you moves first. Agree the rule before the argument, not during it.",
    "fixed|mutable": "One holds the line, one redraws it. Say which lines are actually fixed.",
    "mutable|mutable": "Plans change twice before lunch. Keep one thing in the week that does not move."
  };

  /* ---------- pieces ---------- */
  function transitLine(t) {
    const lead = esc(t.from) + " " + esc(t.aspect) + " " + esc(t.to) + ", " + t.orb.toFixed(1) + "° off.";
    if (t.tone === "easy") return lead + " This one is help, not luck. Use it on purpose.";
    if (t.tone === "tense") return lead + " This one is pressure. Name it before it names the day.";
    if (t.aspect === "conjunction") return lead + " Two things are sitting in the same place. Notice which ones matter.";
    return lead + " This one does not fit neatly. Adjust the shape instead of forcing it.";
  }

  function dispatchHTML(ch, name) {
    const jd = A.julianDay(Date.now());
    const sky = A.skyAt(jd);
    const brief = MOON_BRIEF[sky.moon.name] || MOON_BRIEF.Aries;
    const when = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
    const trans = ch ? A.transits(ch, jd) : [];
    const top = trans.length ? trans[0] : null;
    const retro = sky.retro.length
      ? sky.retro.slice(0, 2).join(" and ") + " retrograde: check the dates, and reread the message before you send it."
      : "";

    return '<div class="dispatch">'
      + '<div class="eyebrow"><span>' + esc(when) + "</span><span>"
        + (ch ? "For " + esc(name || "you") : "Moon in " + esc(sky.moon.name)) + "</span></div>"
      + "<h2>" + esc(brief.head) + "</h2>"
      + '<div class="facts">'
        + "<span><b>" + sky.moon.glyph + "</b> Moon in " + esc(sky.moon.name) + "</span>"
        + "<span>" + pct(sky.phase.illumination) + " lit · " + esc(sky.phase.name.toLowerCase()) + "</span>"
        + (sky.retro.length
          ? "<span>" + esc(sky.retro.join(" · ")) + " ℞</span>"
          : "<span>No retrogrades</span>")
      + "</div>"
      + '<p class="read">' + esc(brief.read) + " " + esc(PHASE_LINE[sky.phase.name] || "")
        + (top ? " " + transitLine(top) : "") + (retro ? " " + esc(retro) : "") + "</p>"
      + '<div class="pairs">'
        + '<div class="pair do"><span class="k">Do</span><p>' + esc(brief.do) + "</p></div>"
        + '<div class="pair dont"><span class="k">Not today</span><p>' + esc(brief.dont) + "</p></div>"
      + "</div>"
      + "</div>";
  }

  function skyCardHTML(ch) {
    const sky = A.skyAt(A.julianDay(Date.now()));
    const trans = ch ? A.transits(ch, A.julianDay(Date.now())) : [];
    const transHTML = ch
      ? (trans.length
        ? trans.slice(0, 4).map(t =>
            '<div class="asp ' + esc(t.tone) + '"><span><span class="glyph">' + t.glyph + "</span>"
            + esc(t.from) + " " + esc(t.aspect) + " " + esc(t.to.replace("your ", "")) + '</span><span class="orb">' + t.orb.toFixed(1) + "°</span></div>").join("")
        : '<div class="quiet">Nothing tight to your Sun, Moon or rising sign today. Use the room.</div>')
      : "";

    return '<div class="skycard">'
      + "<h3>The sky right now</h3>"
      + '<div class="skygrid">'
      + '<div><div class="k">Moon phase</div><div class="v">' + esc(sky.phase.name)
        + "<small>" + pct(sky.phase.illumination) + " lit · " + (sky.phase.waxing ? "waxing" : "waning") + "</small></div></div>"
      + '<div><div class="k">Moon in</div><div class="v">' + sky.moon.glyph + " " + esc(sky.moon.name)
        + "<small>" + esc(sky.moon.label) + "</small></div></div>"
      + '<div><div class="k">Sun in</div><div class="v">' + sky.sun.glyph + " " + esc(sky.sun.name)
        + "<small>" + esc(sky.sun.label) + "</small></div></div>"
      + '<div><div class="k">Retrograde</div><div class="v">'
        + (sky.retro.length ? esc(sky.retro.join(", ")) : "None") + "</div></div>"
      + "</div>"
      + (ch ? '<div class="tochart"><div class="k">To your chart</div>'
        + '<div class="aspList">' + transHTML + "</div></div>" : "")
      + "</div>";
  }

  function stripHTML() {
    const days = A.forecast(A.julianDay(Date.now()), 7);
    const dows = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return '<div class="strip">' + days.map(d => {
      const dt = d.date;
      const phaseShort = d.phase.name === "New moon" ? "New moon"
        : d.phase.name.replace("Waxing ", "Wx ").replace("Waning ", "Wn ");
      return '<div class="day"><span class="dow">' + dows[dt.getDay()] + " " + dt.getDate() + "</span>"
        + '<span class="ms"><b class="mg">' + d.moonGlyph + "</b>" + esc(d.moonSign) + "</span>"
        + '<span class="ph">' + pct(d.phase.illumination) + " · " + esc(phaseShort) + "</span></div>";
    }).join("") + "</div>";
  }

  function pairHTML(a, b) {
    const ca = compute(a), cb = compute(b);
    const sa = ca.byKey.sun.sign, sb = cb.byKey.sun.sign;
    const elementLine = ELEMENT_READ[[sa.element, sb.element].sort().join("|")] || "";
    const modeLine = MODE_READ[[sa.mode, sb.mode].sort().join("|")] || "";
    const sameMoon = ca.byKey.moon.sign.element === cb.byKey.moon.sign.element;
    const moonLine = sameMoon
      ? "Your Moons are the same element: you recover the same way. Give the other one the quiet without taking it personally."
      : "Your Moons are different elements: what settles one of you does nothing for the other. Ask what they need instead of guessing.";

    return '<div class="sectionTitle">You two · ' + esc(a.name) + " and " + esc(b.name) + "</div>"
      + '<div class="pairing">'
      + '<div class="side"><span class="k">Sun · Moon · Rising</span><b>' + esc(a.name) + "</b><span>"
        + esc(ca.bigThree.sun) + " · " + esc(ca.bigThree.moon) + " · " + esc(ca.bigThree.rising) + "</span></div>"
      + '<div class="vs">+</div>'
      + '<div class="side"><span class="k">Sun · Moon · Rising</span><b>' + esc(b.name) + "</b><span>"
        + esc(cb.bigThree.sun) + " · " + esc(cb.bigThree.moon) + " · " + esc(cb.bigThree.rising) + "</span></div>"
      + "</div>"
      + '<p class="read">' + esc(elementLine) + "</p>"
      + '<div class="pairs">'
      + '<div class="pair do"><span class="k">Works</span><p>' + esc(modeLine) + "</p></div>"
      + '<div class="pair dont"><span class="k">Watch</span><p>' + esc(moonLine) + "</p></div>"
      + "</div>";
  }

  function setupHTML() {
    const tzOptions = TZS.concat(EXTRA_TZ).map(t =>
      '<option value="' + esc(t) + '"' + (t === "America/New_York" ? " selected" : "") + ">" + esc(t) + "</option>"
    ).join("");

    return '<form class="setup" id="chartForm" novalidate>'
      + "<h2>Cast your chart</h2>"
      + "<p>Date, time and place. The time decides your rising sign, so if you don’t know it, say so and the chart is cast for noon.</p>"
      + (errorMsg ? '<div class="errors show" style="display:block">' + esc(errorMsg) + "</div>" : "")
      + '<div class="field"><label for="chartName">Whose chart?</label>'
      + '<input id="chartName" value="Me" maxlength="40"></div>'
      + '<div class="row3">'
      + '<div class="field"><label for="birthDate">Birth date</label><input id="birthDate" type="date" max="2100-01-01"></div>'
      + '<div class="field"><label for="birthTime">Birth time</label><input id="birthTime" type="time" value="12:00"></div>'
      + '<div class="field"><span class="lbl">Time unknown?</span>'
      + '<div class="check" style="margin:0"><input type="checkbox" id="unknownTime"><span>Use noon</span></div></div>'
      + "</div>"
      + '<div class="row3">'
      + '<div class="field"><label for="birthCity">City</label>'
      + '<input id="birthCity" maxlength="60" placeholder="New York" autocomplete="address-level2"></div>'
      + '<div class="field"><label for="birthState">State / Region</label>'
      + '<input id="birthState" maxlength="60" placeholder="New York" autocomplete="address-level1"></div>'
      + '<div class="field"><label for="birthCountry">Country</label>'
      + '<input id="birthCountry" maxlength="60" placeholder="United States" autocomplete="country-name"></div>'
      + "</div>"
      + '<div class="row3">'
      + '<div class="field"><label for="birthTz">Time zone</label><select id="birthTz">' + tzOptions + "</select></div>"
      + '<div class="field"><label for="birthLat">Latitude</label><input id="birthLat" type="number" step="0.0001" placeholder="40.7128"></div>'
      + '<div class="field"><label for="birthLon">Longitude</label><input id="birthLon" type="number" step="0.0001" placeholder="-74.006"></div>'
      + "</div>"
      + '<div class="hint" id="birthPlaceHint">' + esc(geoStatus || PLACE_HINT) + "</div>"
      + '<button class="primary" type="submit">Save chart</button>'
      + (charts.length ? ' <button class="ghost" type="button" data-act="cancel">Cancel</button>' : "")
      + '<div class="hint">Saved in this browser only. No account, no email, no charge.</div>'
      + "</form>";
  }

  // a library is either a list of entries or a list of retrieval rules (v11)
  function isLibrary(data) {
    return !!data && (Array.isArray(data.entries) || Array.isArray(data.retrieval_rules));
  }
  function setLibrary(data, index) {
    const i = typeof index === "number" ? index : 0;
    if (isLibrary(data)) libraries[i] = data;
    else delete libraries[i];
    render();
    return libraries[i] || null;
  }
  function loadLibrary() {
    if (typeof root.fetch !== "function") return Promise.resolve(libraries);
    return Promise.all(LIB_URLS.map(function (url, i) {
      if (libraries[i]) return null;
      return root.fetch(url)
        .then(r => (r && r.ok ? r.json() : null))
        .then(data => { if (isLibrary(data)) libraries[i] = data; })
        .catch(() => null);
    })).then(function () { render(); return libraries; });
  }
  // only approved entries count, and only by the id the chart itself produced
  function entryById(id) {
    if (!id) return null;
    for (let i = 0; i < libraries.length; i++) {
      const lib = libraries[i];
      if (!lib || !Array.isArray(lib.entries)) continue;
      const found = lib.entries.filter(e => e && e.id === id && e.status === "approved")[0];
      if (found) return found;
    }
    return null;
  }
  function signFacts(signName) {
    for (let i = 0; i < libraries.length; i++) {
      const lib = libraries[i];
      if (!lib || !Array.isArray(lib.signs)) continue;
      const found = lib.signs.filter(s => s && s.sign === signName)[0];
      if (found) return found;
    }
    return null;
  }
  function planetFacts(name) {
    for (let i = 0; i < libraries.length; i++) {
      const lib = libraries[i];
      if (!lib || !Array.isArray(lib.planets)) continue;
      const found = lib.planets.filter(p => p && p.planet === name)[0];
      if (found) return found;
    }
    return null;
  }
  /* ---------- journal prompts (library v11) ---------- */
  const PROMPT_REPEAT_DAYS = 14;
  const TRANSIT_REPEAT_DAYS = 7;
  const DAY_MS = 86400000;

  // the library that carries the prompt lists and the retrieval rules
  function promptRules() {
    for (let i = 0; i < libraries.length; i++) {
      const lib = libraries[i];
      if (lib && Array.isArray(lib.retrieval_rules)) return lib;
    }
    return null;
  }
  // the names the page uses when the field map is not loaded yet
  const DEFAULT_FIELD_MAP = {
    behavior: ["recognizable_behavior"],
    strength: ["constructive_expression"],
    pressure: ["pressure_response"],
    choice: ["choice_point"],
    journal: ["journal_prompt"],
    shows_up: ["where_it_may_show"]
  };
  // every logical field is read by trying its listed names in order
  function fieldNames(logical) {
    const lib = promptRules();
    const map = (lib && lib.field_map) || {};
    const names = map[logical];
    if (Array.isArray(names) && names.length) return names;
    if (DEFAULT_FIELD_MAP[logical]) return DEFAULT_FIELD_MAP[logical];
    return [logical];
  }
  function readField(entry, logical) {
    if (!entry) return "";
    const names = fieldNames(logical);
    for (let i = 0; i < names.length; i++) {
      const value = entry[names[i]];
      if (value !== undefined && value !== null && value !== "") return value;
    }
    return "";
  }
  function promptById(id) {
    const lib = promptRules();
    if (!lib || !id) return null;
    const lists = [lib.house_prompts, lib.aspect_prompts, lib.transit_prompts];
    for (let i = 0; i < lists.length; i++) {
      const list = lists[i];
      if (!Array.isArray(list)) continue;
      const hit = list.filter(p => p && p.id === id)[0];
      if (hit) return { id: hit.id, text: hit.prompt, version: lib.version || "" };
    }
    return null;
  }
  // the prompt an entry gets: its own, or the matching house, aspect or transit one
  function fallbackPromptId(record) {
    if (!record) return "";
    if (record.kind === "house" && record.house) return "journal.house" + record.house;
    if (record.kind === "aspect" && record.variant) return "journal.aspect." + record.variant;
    if (record.kind === "transit") {
      if (record.transitType === "return") return "journal.transit.return";
      if (record.transitType === "eclipse") return "journal.transit.eclipse";
      return record.variant ? "journal.transit.slow." + record.variant : "";
    }
    return "";
  }
  function promptFor(record) {
    const entry = record && record.entry;
    if (!entry) return null;
    const own = readField(entry, "journal");
    if (own) {
      return { promptId: entry.id, entryId: entry.id, text: String(own),
        version: record.version || entry.version || "", source: "entry" };
    }
    const id = fallbackPromptId(record);
    if (!id) return null;
    const found = promptById(id);
    if (!found) return null;
    return { promptId: found.id, entryId: entry.id, text: found.text,
      version: found.version, source: "library" };
  }
  function atTime(value) {
    const t = new Date(value).getTime();
    return isNaN(t) ? null : t;
  }
  function usedWithin(records, field, id, days, nowMs) {
    if (!id) return false;
    return (records || []).some(function (r) {
      if (!r || r[field] !== id) return false;
      const at = atTime(r.at);
      if (at === null) return false;
      const gap = nowMs - at;
      return gap >= 0 && gap < days * DAY_MS;
    });
  }
  function promptAllowed(promptId, records, nowMs) {
    return !usedWithin(records, "promptId", promptId, PROMPT_REPEAT_DAYS, nowMs);
  }
  // a transit entry rests seven days, except on a station day or an eclipse
  function entryRepeatAllowed(entryId, records, nowMs, flags) {
    if (flags && (flags.station || flags.eclipse)) return true;
    return !usedWithin(records, "entryId", entryId, TRANSIT_REPEAT_DAYS, nowMs);
  }
  function promptsFor(records, history, nowMs) {
    const out = [];
    (records || []).forEach(function (record) {
      const prompt = promptFor(record);
      if (!prompt) return;
      if (out.some(p => p.promptId === prompt.promptId)) return;
      if (!promptAllowed(prompt.promptId, history, nowMs)) return;
      if (!entryRepeatAllowed(record.entry.id, history, nowMs, record)) return;
      out.push(prompt);
    });
    return out;
  }
  // entries the page is currently showing, in the order they appear
  let pageEntries = [];
  let activePrompts = [];
  function noteEntry(entry, kind, extra) {
    if (!entry || !entry.id) return entry;
    pageEntries.push(Object.assign({
      entry: entry, kind: kind || "sign", version: entry.version || ""
    }, extra || {}));
    return entry;
  }

  function bpCard(role, signName, entry, retroEntry) {
    const facts = signFacts(signName);
    const planet = planetFacts(role);
    const el = facts ? facts.element : entry.element;
    const mode = facts ? facts.modality : entry.modality;
    const ruler = facts ? facts.ruler : entry.ruler;
    const meta = [el, mode, ruler ? "ruled by " + ruler : ""].filter(Boolean).join(" · ");
    const rows = [
      ["How it shows up", readField(entry, "behavior")],
      ["Strength", readField(entry, "strength")],
      ["Under pressure", readField(entry, "pressure")],
      ["Your Choice Point", readField(entry, "choice")],
      ["Journal prompt", readField(entry, "journal")]
    ].filter(r => r[1]);

    return '<div class="bpcard">'
      + '<div class="bprole"'
        + (planet && planet.function ? ' title="' + esc(planet.function) + '"' : "") + ">" + esc(role) + "</div>"
      + '<div class="bpsign">' + esc(signName) + "</div>"
      + (meta ? '<div class="bpmeta">' + esc(meta) + "</div>" : "")
      + '<div class="bpfields">' + rows.map(r =>
        '<div class="bprow"><div class="bplabel">' + esc(r[0]) + "</div>"
        + '<p class="bptext">' + esc(r[1]) + "</p></div>").join("") + "</div>"
      + retroNoteHTML(retroEntry)
      + "</div>";
  }
  // a planet retrograde at birth gets one short note under its own entry
  function retroNoteHTML(entry) {
    const behavior = readField(entry, "behavior");
    if (!behavior) return "";
    return '<p class="bphelper"><strong>Retrograde at birth.</strong> '
      + esc(behavior) + "</p>";
  }
  // shortest angle between two longitudes, always 0 to 180
  function angularDistance(a, b) {
    const diff = Math.abs(((Number(a) - Number(b)) % 360 + 360) % 360);
    return diff > 180 ? 360 - diff : diff;
  }
  // the tightest aspect the distance falls inside, or null
  function findAspect(lonA, lonB) {
    const dist = angularDistance(lonA, lonB);
    let best = null;
    ASPECT_ANGLES.forEach(function (asp) {
      const orb = Math.abs(dist - asp.angle);
      if (orb <= ASPECT_ORBS[asp.name] && (!best || orb < best.orb)) {
        best = { aspect: asp.name, angle: asp.angle, orb: Math.round(orb * 10) / 10, variant: asp.variant };
      }
    });
    return best;
  }
  function pairAspects(ch) {
    const out = [];
    ASPECT_PAIRS.forEach(function (pair) {
      const a = ch.byKey[pair[0]], b = ch.byKey[pair[1]];
      if (!a || !b) return;
      const hit = findAspect(a.lon, b.lon);
      if (!hit) return;
      out.push(Object.assign({ a: pair[0], b: pair[1], aName: a.name, bName: b.name }, hit));
    });
    return out.sort(function (x, y) { return x.orb - y.orb; });
  }
  // every pair the two aspect libraries write, in the order the ids appear
  function aspectMatches(ch) {
    const out = [];
    const pairs = ASPECT_PAIRS.concat(ASPECT_PAIRS_V9);
    pairs.forEach(function (pair) {
      const a = ch.byKey[pair[0]], b = ch.byKey[pair[1]];
      if (!a || !b) return;
      const hit = findAspect(a.lon, b.lon);
      if (!hit) return;
      out.push({
        kind: "pair", a: pair[0], b: pair[1], aName: a.name, bName: b.name,
        aspect: hit.aspect, variant: hit.variant, orb: hit.orb,
        id: "natal.aspect." + pair[0] + "_" + pair[1] + "." + hit.variant,
        label: a.name + " " + hit.aspect + " " + b.name
      });
    });
    return out;
  }
  // a planet sitting on the Ascendant or Midheaven, which needs the birth time
  function angleConjunctions(ch, c) {
    if (c && c.unknownTime) return [];
    const out = [];
    [["asc", "Ascendant", ch.asc], ["mc", "Midheaven", ch.mc]].forEach(function (row) {
      const key = row[0], label = row[1], angle = row[2];
      if (!angle || angle.lon == null) return;
      ANGLE_BODIES.forEach(function (body) {
        const planet = ch.byKey[body];
        if (!planet) return;
        const orb = Math.round(angularDistance(planet.lon, angle.lon) * 10) / 10;
        if (orb > ASPECT_ORBS.conjunction) return;
        out.push({
          kind: "angle", a: key, b: body, aName: label, bName: planet.name,
          aspect: "conjunction", variant: "conjunction", orb: orb,
          id: "natal.angle." + key + "_" + body + ".conjunction",
          label: planet.name + " conjunct " + label
        });
      });
    });
    return out;
  }
  // personal pairs first, then generational ones, each by smallest orb
  function rankAspects(rows) {
    return rows.slice().sort(function (x, y) {
      const gx = x.entry.generational === true ? 1 : 0;
      const gy = y.entry.generational === true ? 1 : 0;
      if (gx !== gy) return gx - gy;
      return x.asp.orb - y.asp.orb;
    });
  }
  function aspectsSectionHTML(ch, c) {
    if (!libraries.length) return "";
    const matched = aspectMatches(ch).concat(angleConjunctions(ch, c)).map(function (asp) {
      const entry = entryById(asp.id);
      return entry ? { asp: asp, entry: entry } : null;
    }).filter(Boolean);
    const shown = rankAspects(matched).slice(0, ASPECT_CAP);
    shown.forEach(function (row) {
      noteEntry(row.entry, "aspect", { variant: row.asp.variant });
    });

    const cards = shown.map(function (row) {
      const asp = row.asp, entry = row.entry;
      const approx = c && c.unknownTime && (asp.a === "moon" || asp.b === "moon")
        ? '<p class="bpmissing">Approximate. Needs your birth time.</p>' : "";
      const shared = entry.generational === true
        ? '<p class="bphelper">This aspect is shared by many people born in the same years.</p>' : "";
      return '<div class="bpcard">'
        + '<div class="bpaspect">' + esc(asp.label) + "</div>"
        + '<div class="bpmeta">' + esc(asp.orb.toFixed(1)) + "° orb</div>"
        + approx
        + '<div class="bpfields">'
        + '<div class="bprow"><div class="bplabel">How it shows up</div>'
          + '<p class="bptext">' + esc(readField(entry, "behavior")) + "</p></div>"
        + '<div class="bprow"><div class="bplabel">Your Choice Point</div>'
          + '<p class="bptext">' + esc(readField(entry, "choice")) + "</p></div>"
        + "</div>" + shared + "</div>";
    }).join("");

    return '<div class="sectionTitle">Where your chart pulls in two directions</div>'
      + (cards ? '<div class="blueprint">' + cards + "</div>"
        : '<p class="bpmissing">No major aspects between these five placements.</p>')
      + '<p class="bpnote">Aspects describe tension and cooperation between parts of your chart. They do not predict events or diagnose.</p>';
  }

  // Jupiter and Saturn in a sign: two placements everyone born in the same period shares
  function bpSignCard(role, signName, entry, retroEntry) {
    const facts = signFacts(signName);
    const planet = planetFacts(role);
    const el = facts ? facts.element : entry.element;
    const mode = facts ? facts.modality : entry.modality;
    const ruler = facts ? facts.ruler : entry.ruler;
    const meta = [el, mode, ruler ? "ruled by " + ruler : ""].filter(Boolean).join(" · ");
    const rows = [
      ["How it shows up", readField(entry, "behavior")],
      ["Under pressure", readField(entry, "pressure")],
      ["Your Choice Point", readField(entry, "choice")]
    ].filter(r => r[1]);

    return '<div class="bpcard">'
      + '<div class="bprole"'
        + (planet && planet.function ? ' title="' + esc(planet.function) + '"' : "") + ">" + esc(role) + "</div>"
      + '<div class="bpsign">' + esc(signName) + "</div>"
      + (meta ? '<div class="bpmeta">' + esc(meta) + "</div>" : "")
      + '<div class="bpfields">' + rows.map(r =>
        '<div class="bprow"><div class="bplabel">' + esc(r[0]) + "</div>"
        + '<p class="bptext">' + esc(r[1]) + "</p></div>").join("") + "</div>"
      + (entry.cohort_note ? '<p class="bphelper">' + esc(entry.cohort_note) + "</p>" : "")
      + retroNoteHTML(retroEntry)
      + "</div>";
  }
  // the outer planets: a whole generation shares these signs
  function bpGenerationCard(role, signName, entry, retroEntry) {
    const facts = signFacts(signName);
    const planet = planetFacts(role);
    const el = facts ? facts.element : entry.element;
    const mode = facts ? facts.modality : entry.modality;
    const ruler = facts ? facts.ruler : entry.ruler;
    const meta = [el, mode, ruler ? "ruled by " + ruler : ""].filter(Boolean).join(" · ");
    const rows = [
      ["The theme", entry.recognizable_behavior],
      ["Your Choice Point", entry.choice_point]
    ].filter(r => r[1]);

    return '<div class="bpcard">'
      + '<div class="bprole"'
        + (planet && planet.function ? ' title="' + esc(planet.function) + '"' : "") + ">" + esc(role) + "</div>"
      + '<div class="bpsign">' + esc(signName) + "</div>"
      + (meta ? '<div class="bpmeta">' + esc(meta) + "</div>" : "")
      + '<div class="bpfields">' + rows.map(r =>
        '<div class="bprow"><div class="bplabel">' + esc(r[0]) + "</div>"
        + '<p class="bptext">' + esc(r[1]) + "</p></div>").join("") + "</div>"
      + (entry.cohort_note ? '<p class="bphelper">' + esc(entry.cohort_note) + "</p>" : "")
      + retroNoteHTML(retroEntry)
      + "</div>";
  }
  function bpHouseCard(role, house, entry) {
    const n = entry.house || house;
    const label = "House " + n + (entry.house_domain ? " · " + entry.house_domain : "");
    const rows = [
      ["How it shows up", readField(entry, "behavior")],
      ["Your Choice Point", readField(entry, "choice")]
    ].filter(r => r[1]);

    return '<div class="bpcard">'
      + '<div class="bprole">' + esc(role) + "</div>"
      + '<div class="bphouse">' + esc(label) + "</div>"
      + '<div class="bpfields">' + rows.map(r =>
        '<div class="bprow"><div class="bplabel">' + esc(r[0]) + "</div>"
        + '<p class="bptext">' + esc(r[1]) + "</p></div>").join("") + "</div>"
      + "</div>";
  }
  // the library that carries the chart rules; without it these groups stay hidden
  function ruleLibrary() {
    for (let i = 0; i < libraries.length; i++) {
      const lib = libraries[i];
      if (lib && lib.meta && lib.meta.chart_ruler_map_traditional) return lib;
    }
    return null;
  }
  function signMeta(name) {
    const list = (A && A.SIGNS) || [];
    return list.filter(s => s && s.name === name)[0] || null;
  }
  function oppositeSign(name) {
    const list = (A && A.SIGNS) || [];
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].name === name) return list[(i + 6) % list.length].name;
    }
    return "";
  }
  function bpAngleCard(role, signName, entry) {
    const rows = [
      ["How it shows up", readField(entry, "behavior")],
      ["Under pressure", readField(entry, "pressure")],
      ["Your Choice Point", readField(entry, "choice")]
    ].filter(r => r[1]);

    return '<div class="bpcard">'
      + '<div class="bprole">' + esc(role) + "</div>"
      + '<div class="bpsign">' + esc(signName) + "</div>"
      + '<div class="bpfields">' + rows.map(r =>
        '<div class="bprow"><div class="bplabel">' + esc(r[0]) + "</div>"
        + '<p class="bptext">' + esc(r[1]) + "</p></div>").join("") + "</div>"
      + "</div>";
  }
  // Midheaven and Descendant both come from the birth time
  function anglesGroupHTML(ch, c) {
    if (!ruleLibrary()) return "";
    if (c && c.unknownTime) return '<p class="bpmissing">These need your birth time.</p>';

    const cards = [];
    const mcSign = ch.mc ? String(ch.mc.name) : "";
    const mcEntry = entryById("natal.midheaven." + mcSign.toLowerCase());
    if (mcEntry) cards.push(bpAngleCard("Midheaven", mcSign, noteEntry(mcEntry, "angle")));

    const descSign = ch.asc ? oppositeSign(ch.asc.name) : "";
    const descEntry = entryById("natal.descendant." + descSign.toLowerCase());
    if (descEntry) cards.push(bpAngleCard("Descendant", descSign, noteEntry(descEntry, "angle")));

    if (!cards.length) return "";
    return '<div class="bpgroup"><div class="bpgrouptitle">Your public role and what you look for.</div>'
      + '<div class="blueprint">' + cards.join("") + "</div></div>";
  }

  // a retrograde note per planet, in the order the entries appear on the page;
  // the outer planets only get one when the inner notes leave room
  function retroEntries(ch) {
    const out = {};
    let used = 0;
    RETRO_ORDER.forEach(function (key) {
      if (used >= RETRO_NOTE_LIMIT) return;
      const planet = ch.byKey[key];
      if (!planet || !planet.retro) return;
      const entry = entryById("natal.retrograde." + key);
      if (!entry) return;
      out[key] = entry;
      used++;
    });
    return out;
  }

  /* ---------- chart patterns, computed from the engine's chart ---------- */
  function patternSigns(ch) {
    const out = [];
    PATTERN_POINTS.forEach(function (key) {
      const planet = ch.byKey[key];
      if (planet && planet.sign) out.push(planet.sign.name);
    });
    if (ch.asc) out.push(ch.asc.name);
    return out;
  }
  function countSigns(names, field) {
    const counts = {};
    names.forEach(function (name) {
      const facts = signMeta(name);
      if (!facts) return;
      const key = facts[field];
      if (!key) return;
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }
  function countHouses(ch) {
    const counts = {};
    PATTERN_POINTS.forEach(function (key) {
      const planet = ch.byKey[key];
      if (!planet || !planet.house) return;
      counts[planet.house] = (counts[planet.house] || 0) + 1;
    });
    return counts;
  }
  // traditional ruler of the rising sign, and the house it sits in
  function chartRuler(ch) {
    const lib = ruleLibrary();
    if (!lib || !ch.asc) return null;
    const ruler = lib.meta.chart_ruler_map_traditional[String(ch.asc.name).toLowerCase()];
    if (!ruler) return null;
    const planet = ch.byKey[String(ruler).toLowerCase()];
    if (!planet || !planet.house) return null;
    return { ruler: ruler, house: planet.house };
  }
  // ids in priority order: house cluster, chart ruler, emphasis, then element light
  function patternIds(ch, c) {
    const out = [];
    if (!(c && c.unknownTime)) {
      const houses = countHouses(ch);
      Object.keys(houses).map(Number).sort((a, b) => a - b).forEach(function (house) {
        if (houses[house] >= PATTERN_RULES.houseClusterMin) {
          out.push({ tier: 0, id: "natal.pattern.house_cluster.house" + house });
        }
      });
      const ruler = chartRuler(ch);
      if (ruler) out.push({ tier: 1, id: "natal.pattern.chart_ruler.house" + ruler.house });
    }

    const elements = countSigns(patternSigns(ch), "element");
    const modes = countSigns(patternSigns(ch), "mode");
    ELEMENT_ORDER.forEach(function (element) {
      if ((elements[element] || 0) >= PATTERN_RULES.elementHeavyMin) {
        out.push({ tier: 2, id: "natal.pattern.element_heavy." + element });
      }
    });
    MODE_ORDER.forEach(function (mode) {
      if ((modes[mode] || 0) >= PATTERN_RULES.modalityHeavyMin) {
        out.push({ tier: 2, id: "natal.pattern.modality_heavy." + mode });
      }
    });
    ELEMENT_ORDER.forEach(function (element) {
      if ((elements[element] || 0) <= PATTERN_RULES.elementLightMax) {
        out.push({ tier: 3, id: "natal.pattern.element_light." + element });
      }
    });
    return out.sort((a, b) => a.tier - b.tier).map(r => r.id);
  }
  function bpPatternCard(entry) {
    const rows = [
      ["How it shows up", readField(entry, "behavior")],
      ["Under pressure", readField(entry, "pressure")],
      ["Your Choice Point", readField(entry, "choice")]
    ].filter(r => r[1]);

    return '<div class="bpcard">'
      + '<div class="bpsign">' + esc(entry.title) + "</div>"
      + (entry.house_domain ? '<div class="bpmeta">' + esc(entry.house_domain) + "</div>" : "")
      + '<div class="bpfields">' + rows.map(r =>
        '<div class="bprow"><div class="bplabel">' + esc(r[0]) + "</div>"
        + '<p class="bptext">' + esc(r[1]) + "</p></div>").join("") + "</div>"
      + "</div>";
  }
  function patternsGroupHTML(ch, c) {
    if (!ruleLibrary()) return "";
    const shown = patternIds(ch, c).map(function (id) {
      const entry = entryById(id);
      return entry ? { id: id, entry: entry } : null;
    }).filter(Boolean).slice(0, PATTERN_RULES.maxShown);
    const cards = shown.map(function (row) {
      return bpPatternCard(noteEntry(row.entry, "pattern"));
    });

    if (!cards.length) return "";
    return '<div class="bpgroup"><div class="bpgrouptitle">The shape of your chart.</div>'
      + '<div class="blueprint">' + cards.join("") + "</div>"
      + '<p class="bpnote">Patterns describe emphasis, not fate.</p></div>';
  }

  function blueprintHTML(ch, c) {
    if (!libraries.length) return "";
    pageEntries = [];
    const cards = [];
    const retro = retroEntries(ch);
    const sun = ch.byKey.sun.sign.name, moon = ch.byKey.moon.sign.name;
    const sunEntry = entryById("natal.sun." + String(sun).toLowerCase());
    if (sunEntry) cards.push(bpCard("Sun", sun, noteEntry(sunEntry, "sign"), retro.sun));
    const moonEntry = entryById("natal.moon." + String(moon).toLowerCase());
    if (moonEntry) cards.push(bpCard("Moon", moon, noteEntry(moonEntry, "sign"), retro.moon));

    let risingNote = "";
    if (c && c.unknownTime) {
      risingNote = '<p class="bpmissing">Rising needs your birth time.</p>';
    } else {
      const rising = ch.asc.name;
      const risingEntry = entryById("natal.rising." + String(rising).toLowerCase());
      if (risingEntry) cards.push(bpCard("Rising", rising, noteEntry(risingEntry, "sign"), retro.rising));
    }

    // these need only the birth date, so they show even when the time is unknown
    const fastGroup = ["Mercury", "Venus", "Mars"].map(function (role) {
      const planet = ch.byKey[role.toLowerCase()];
      if (!planet) return "";
      const entry = entryById("natal." + role.toLowerCase() + "." + String(planet.sign.name).toLowerCase());
      return entry ? bpCard(role, planet.sign.name, noteEntry(entry, "sign"), retro[role.toLowerCase()]) : "";
    }).filter(Boolean);

    // Jupiter and Saturn keep the same sign for everyone born in a given period
    const growGroup = ["Jupiter", "Saturn"].map(function (role) {
      const planet = ch.byKey[role.toLowerCase()];
      if (!planet) return "";
      const entry = entryById("natal." + role.toLowerCase() + "." + String(planet.sign.name).toLowerCase());
      return entry ? bpSignCard(role, planet.sign.name, noteEntry(entry, "sign"), retro[role.toLowerCase()]) : "";
    }).filter(Boolean);

    // the outer planets share a sign across a birth cohort; a sign outside the
    // library simply shows nothing for that planet
    const generationGroup = ["Uranus", "Neptune", "Pluto"].map(function (role) {
      const planet = ch.byKey[role.toLowerCase()];
      if (!planet) return "";
      const entry = entryById("natal." + role.toLowerCase() + "." + String(planet.sign.name).toLowerCase());
      return entry ? bpGenerationCard(role, planet.sign.name, noteEntry(entry, "sign"), retro[role.toLowerCase()]) : "";
    }).filter(Boolean);

    // houses come from the birth time, so they are asked for when it is missing
    let housesBlock = "";
    if (c && c.unknownTime) {
      housesBlock = '<p class="bpmissing">Houses need your birth time.</p>';
    } else {
      const houseCards = ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn",
        "Uranus", "Neptune", "Pluto"].map(function (role) {
        const planet = ch.byKey[role.toLowerCase()];
        if (!planet || !planet.house) return "";
        const entry = entryById("natal." + role.toLowerCase() + ".house" + planet.house);
        return entry ? bpHouseCard(role, planet.house, noteEntry(entry, "house", { house: planet.house })) : "";
      }).filter(Boolean);
      if (houseCards.length) {
        housesBlock = '<div class="bpgroup"><div class="bpgrouptitle">Where it plays out</div>'
          + '<div class="blueprint">' + houseCards.join("") + "</div></div>";
      }
    }

    const anglesBlock = anglesGroupHTML(ch, c);
    const patternsBlock = patternsGroupHTML(ch, c);

    if (!cards.length && !risingNote && !fastGroup.length && !growGroup.length
      && !generationGroup.length && !housesBlock && !anglesBlock && !patternsBlock) return "";
    return '<div class="sectionTitle">Your Blueprint</div>'
      + (cards.length ? '<div class="blueprint">' + cards.join("") + "</div>" : "")
      + risingNote
      + (fastGroup.length
        ? '<div class="bpgroup"><div class="bpgrouptitle">How you think, love, and act</div>'
          + '<div class="blueprint">' + fastGroup.join("") + "</div></div>"
        : "")
      + (growGroup.length
        ? '<div class="bpgroup"><div class="bpgrouptitle">Where you grow and where you carry weight</div>'
          + '<div class="blueprint">' + growGroup.join("") + "</div></div>"
        : "")
      + (generationGroup.length
        ? '<div class="bpgroup"><div class="bpgrouptitle">The generation you were born into</div>'
          + '<div class="blueprint">' + generationGroup.join("") + "</div></div>"
        : "")
      + anglesBlock
      + patternsBlock
      + housesBlock
      + '<p class="bpnote">Placements explain tendencies. They do not predict or diagnose.</p>';
  }

  function bigThreeHTML(ch) {
    const roles = [
      { key: "sun", role: "Sun", note: A.PLANET_NOTES.sun, sign: ch.byKey.sun.sign },
      { key: "moon", role: "Moon", note: A.PLANET_NOTES.moon, sign: ch.byKey.moon.sign },
      { key: "asc", role: "Rising", note: "how you come across before people know you", sign: ch.asc }
    ];
    return '<div class="bigthree">' + roles.map(r =>
      '<div class="bgcard"><div class="role">' + r.role + "</div>"
      + '<div class="sign"><span class="glyph">' + r.sign.glyph + "</span>" + esc(r.sign.name) + "</div>"
      + '<div class="deg">' + r.sign.deg + "° " + String(r.sign.min).padStart(2, "0") + "′</div>"
      + '<div class="note">' + esc(r.sign.name) + " " + esc(r.sign.note) + ". Your " + r.role
      + " is " + esc(r.note) + ".</div></div>"
    ).join("") + "</div>";
  }

  function planetsHTML(ch) {
    return '<table class="ptable"><thead><tr><th></th><th>Planet</th><th>Sign</th><th>House</th></tr></thead><tbody>'
      + ch.planets.map(p =>
        '<tr><td class="g">' + p.glyph + "</td><td>" + esc(p.name) + "</td>"
        + "<td>" + esc(p.sign.label) + (p.retro ? ' <span class="rx">℞</span>' : "") + "</td>"
        + "<td>" + p.house + "</td></tr>"
      ).join("") + "</tbody></table>";
  }

  function aspectsHTML(ch) {
    if (!ch.aspects.length) return '<p class="empty">No aspects inside orb in this chart.</p>';
    return '<div class="aspList">' + ch.aspects.slice(0, 8).map(a => {
      const an = ch.byKey[a.a] ? ch.byKey[a.a].name : a.a;
      const bn = ch.byKey[a.b] ? ch.byKey[a.b].name : a.b;
      return '<div class="asp ' + esc(a.tone) + '"><span><span class="glyph">' + a.glyph + "</span>"
        + esc(an) + " " + esc(a.name) + " " + esc(bn) + '</span>'
        + '<span class="orb">' + a.orb.toFixed(1) + "°</span></div>";
    }).join("") + "</div>";
  }

  function journalHTML() {
    const mine = journal.filter(j => j.chartId === activeId);
    // a prompt already used in the last 14 days is not offered again
    activePrompts = promptsFor(pageEntries, mine, Date.now());
    const promptOptions = activePrompts.map(p =>
      '<option value="' + esc(p.promptId + "|" + p.entryId) + '">' + esc(p.text) + "</option>").join("");
    const moodOptions = MOODS.map(m => '<option value="' + m + '">' + m.charAt(0).toUpperCase() + m.slice(1) + "</option>").join("");
    const rows = mine.map(j =>
      '<div class="entry"><button class="del" type="button" data-act="jdel" data-id="' + esc(j.id) + '">delete</button>'
      + '<div class="meta">' + esc(longDate(j.at)) + " · Moon in " + esc(j.moon) + " · " + esc(j.phase)
      + " · " + pct(j.illum) + " lit</div>"
      + '<span class="mood">' + esc(j.mood) + "</span>"
      + (j.note ? " — " + esc(j.note) : "")
      + (j.prompt ? '<div class="meta">' + esc(j.prompt) + "</div>" : "")
      + "</div>"
    ).join("");

    return '<div class="sectionTitle">Journal</div>'
      + '<p class="hint">Write down how the day felt. The sky at that moment is saved with it, so after a few weeks you can see your own patterns instead of guessing at them.</p>'
      + '<form id="journalForm" class="journalForm">'
      + (promptOptions
        ? '<div><label for="journalPrompt">Prompt</label><select id="journalPrompt">'
          + '<option value="">No prompt</option>' + promptOptions + "</select></div>"
        : "")
      + '<div><label for="journalMood">Mood</label><select id="journalMood">' + moodOptions + "</select></div>"
      + '<div><label for="journalNote">What happened, or what you noticed</label>'
      + '<input id="journalNote" maxlength="400" placeholder="One honest line is enough."></div>'
      + '<button class="primary" type="submit">Save entry</button>'
      + "</form>"
      + '<div class="noteBox">' + (mine.length
        ? mine.length + (mine.length === 1 ? " entry" : " entries") + " on this chart · " + streak() + "-day streak."
        : "No entries yet. One line a day is enough for the pattern to show up.")
      + "</div>"
      + (rows ? '<div class="entries">' + rows + "</div>" : "");
  }

  function profileHTML(c) {
    const ch = compute(c);
    const memberOptions = charts.map(x =>
      '<option value="' + esc(x.id) + '"' + (x.id === activeId ? " selected" : "") + ">" + esc(x.name) + "</option>"
    ).join("");

    const others = charts.filter(x => x.id !== activeId);

    return dispatchHTML(ch, c.name)
      + '<div class="astroHead"><div>'
      + '<div class="eyebrow2">Your chart</div>'
      + "<h2>" + esc(c.name) + "</h2>"
      + '<div class="sub">' + esc(longDate(c.date)) + (c.unknownTime ? " · time unknown" : " · " + esc(c.time))
      + " · " + esc(c.place || "a place you entered") + " · " + esc(c.tz) + "</div>"
      + "</div>"
      + '<div class="bookbar">'
      + '<select id="chartSelect">' + memberOptions + "</select>"
      + '<button class="ghost" type="button" data-act="add">Add a chart</button>'
      + '<button class="ghost" type="button" data-act="del">Remove</button>'
      + "</div></div>"
      + (c.unknownTime
        ? '<div class="approx">Birth time unknown: cast for noon, so the rising sign and house numbers are approximate. The Sun, Moon and planets are right.</div>'
        : "")
      + '<div class="sectionTitle">Sun · Moon · Rising</div>'
      + bigThreeHTML(ch)
      + blueprintHTML(ch, c)
      + aspectsSectionHTML(ch, c)
      + '<div class="sectionTitle">The chart</div>'
      + '<div class="chartGrid"><div class="wheelBox">' + A.wheelSVG(ch, { size: 420 }) + "</div>"
      + "<div>" + '<div class="sectionTitle">Planets</div>' + planetsHTML(ch) + "</div></div>"
      + '<div class="sectionTitle">Aspects</div>' + aspectsHTML(ch)
      + skyCardHTML(ch)
      + others.map(o => pairHTML(c, o)).join("")
      + '<div class="sectionTitle">The next seven days</div>'
      + stripHTML()
      + journalHTML();
  }

  /* ---------- render ---------- */
  function render() {
    const wrap = $("astroWrap");
    if (!wrap) return;
    if (!charts.length) {
      wrap.innerHTML = textGlyphs(dispatchHTML(null)
        + '<div class="sectionTitle">Your chart</div>'
        + setupHTML()
        + skyCardHTML(null)
        + '<div class="sectionTitle">The next seven days</div>'
        + stripHTML());
      return;
    }
    const c = activeChart();
    activeId = c.id;
    if (showSetup) {
      wrap.innerHTML = textGlyphs(setupHTML());
      return;
    }
    wrap.innerHTML = textGlyphs(profileHTML(c));
  }

  /* ---------- actions ---------- */
  function fail(msg) {
    errorMsg = msg;
    render();
  }

  function saveChart() {
    const name = ($("chartName") && $("chartName").value || "Me").trim() || "Me";
    const date = $("birthDate") ? $("birthDate").value : "";
    const time = $("birthTime") ? $("birthTime").value : "";
    const unknownTime = !!($("unknownTime") && $("unknownTime").checked);
    const tz = $("birthTz") ? $("birthTz").value : "UTC";
    const rawLat = $("birthLat") ? String($("birthLat").value).trim() : "";
    const rawLon = $("birthLon") ? String($("birthLon").value).trim() : "";
    const lat = Number(rawLat);
    const lon = Number(rawLon);
    const q = placeQuery();
    const place = placeLabel(q);

    if (!date) return fail("Add a birth date.");
    if (!unknownTime && !time) return fail("Add a birth time, or tick that it’s unknown.");
    // no coordinates yet: look them up from the place, then come back here
    if (!rawLat || !rawLon) {
      if (!q.city) return fail("Add the city you were born in, or type the latitude and longitude yourself.");
      pendingSave = true;
      geocodePlace();
      return;
    }
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 89 || Math.abs(lon) > 180) {
      return fail("Latitude must be between -89 and 89 and longitude between -180 and 180.");
    }

    const chart = {
      id: "c" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36),
      name: name,
      date: date,
      time: time || "12:00",
      unknownTime: unknownTime,
      tz: tz,
      lat: lat,
      lon: lon,
      place: place,
      created: new Date().toISOString()
    };

    // refuse to save something the engine cannot read
    try {
      const test = A.chart({ date: chart.date, time: chart.time, tz: chart.tz, lat: chart.lat, lon: chart.lon, unknownTime: chart.unknownTime });
      if (!test.bigThree || !test.bigThree.sun) throw new Error("no chart");
    } catch (e) {
      return fail("That date, time and place didn’t produce a chart. Check the values and try again.");
    }

    charts.push(chart);
    activeId = chart.id;
    errorMsg = "";
    showSetup = false;
    saveCharts();
    render();
  }

  function removeChart() {
    const c = activeChart();
    if (!c) return;
    if (!root.confirm("Remove " + c.name + "’s chart and its journal entries?")) return;
    charts = charts.filter(x => x.id !== c.id);
    journal = journal.filter(j => j.chartId !== c.id);
    activeId = charts.length ? charts[0].id : "";
    saveCharts();
    saveJournal();
    render();
  }

  function addEntry() {
    if (!activeId) return;
    const mood = $("journalMood") ? $("journalMood").value : "steady";
    const note = ($("journalNote") ? $("journalNote").value : "").trim();
    if (!note && !mood) return;
    const pick = $("journalPrompt") ? $("journalPrompt").value : "";
    const chosen = pick ? activePrompts.filter(p => p.promptId + "|" + p.entryId === pick)[0] : null;
    const sky = A.skyAt(A.julianDay(Date.now()));
    journal.unshift({
      id: "j" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36),
      chartId: activeId,
      at: new Date().toISOString(),
      mood: mood,
      note: note.slice(0, 400),
      moon: sky.moon.name,
      phase: sky.phase.name,
      illum: sky.phase.illumination,
      promptId: chosen ? chosen.promptId : "",
      entryId: chosen ? chosen.entryId : "",
      prompt: chosen ? chosen.text : "",
      libraryVersion: chosen ? chosen.version : "",
      date: dayKey(new Date())
    });
    saveJournal();
    render();
  }

  /* ---------- place lookup ---------- */
  function placeQuery() {
    return {
      city: ($("birthCity") && $("birthCity").value || "").trim(),
      state: ($("birthState") && $("birthState").value || "").trim(),
      country: ($("birthCountry") && $("birthCountry").value || "").trim()
    };
  }

  function placeLabel(q) {
    const bits = [q.city, q.state, q.country].filter(Boolean);
    return bits.length ? bits.join(", ") : "a place you entered";
  }

  function paintGeoStatus() {
    const node = $("birthPlaceHint");
    if (node) node.textContent = geoStatus || PLACE_HINT;
  }

  // how well one lookup result matches what was typed; the state and country
  // are what separate Springfield, Illinois from Springfield, Missouri
  function scorePlace(r, q) {
    const low = s => String(s == null ? "" : s).toLowerCase().trim();
    const city = low(q.city), state = low(q.state), country = low(q.country);
    let score = 0;
    if (city) {
      const n = low(r.name);
      if (n === city) score += 6;
      else if (n && (n.indexOf(city) === 0 || city.indexOf(n) === 0)) score += 3;
      else if (n.indexOf(city) > -1) score += 1;
    }
    if (state) {
      const a = low(r.admin1 || r.state);
      if (a === state) score += 4;
      else if (a && (a.indexOf(state) > -1 || state.indexOf(a) > -1)) score += 2;
    }
    if (country) {
      const c = low(r.country), cc = low(r.country_code);
      if (c === country || cc === country) score += 4;
      else if (c && (c.indexOf(country) > -1 || country.indexOf(c) > -1)) score += 2;
    }
    return score;
  }

  function setTimezone(tz) {
    const sel = $("birthTz");
    if (!sel) return;
    if (TZS.indexOf(tz) === -1) {
      if (EXTRA_TZ.indexOf(tz) === -1) EXTRA_TZ.push(tz);
      try {
        const opt = document.createElement("option");
        opt.value = tz;
        opt.textContent = tz;
        sel.appendChild(opt);
      } catch (e) { /* no DOM to grow */ }
    }
    sel.value = tz;
  }

  function applyPlace(p) {
    const lat = Math.round(p.lat * 10000) / 10000;
    const lon = Math.round(p.lon * 10000) / 10000;
    if ($("birthLat")) $("birthLat").value = lat;
    if ($("birthLon")) $("birthLon").value = lon;
    if (p.tz) setTimezone(p.tz);
    const where = [p.name, p.state, p.country].filter(Boolean).join(", ");
    geoStatus = "Found " + (where || "that place") + " · " + lat + ", " + lon
      + (p.tz ? " · " + p.tz : "") + (p.offline ? " (from the built-in list)" : "")
      + ". You can change any of it.";
    paintGeoStatus();
    if (pendingSave) { pendingSave = false; saveChart(); }
  }

  function knownPlace(q) {
    const city = q.city.toLowerCase();
    if (!city) return null;
    const hit = CITIES.filter(c => c.name.toLowerCase() === city)[0];
    if (!hit) return null;
    const state = q.state.toLowerCase(), country = q.country.toLowerCase();
    if (state && hit.state.toLowerCase() !== state) return null;
    if (country && hit.country.toLowerCase() !== country) return null;
    return hit;
  }

  function lookupFailed(q) {
    pendingSave = false;
    geoStatus = "Couldn’t find " + [q.city, q.state, q.country].filter(Boolean).join(", ")
      + ". Check the spelling, or type the latitude and longitude in yourself.";
    paintGeoStatus();
    return false;
  }

  function geocodePlace() {
    const q = placeQuery();
    const tick = ++geoTick;
    if (!q.city) {
      geoStatus = "";
      paintGeoStatus();
      return false;
    }
    // big cities resolve instantly, with no request at all
    const hit = knownPlace(q);
    if (hit) {
      applyPlace({ name: hit.name, state: hit.state, country: hit.country,
        lat: hit.lat, lon: hit.lon, tz: hit.tz, offline: true });
      return true;
    }

    geoStatus = "Looking up " + [q.city, q.state, q.country].filter(Boolean).join(", ") + "…";
    paintGeoStatus();

    const fetcher = typeof root.fetch === "function" ? root.fetch : (typeof fetch === "function" ? fetch : null);
    if (!fetcher) return lookupFailed(q);
    const url = "https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(q.city)
      + "&count=10&language=en&format=json";
    let request;
    try { request = fetcher(url, { headers: { accept: "application/json" } }); }
    catch (e) { return lookupFailed(q); }
    if (!request || typeof request.then !== "function") return lookupFailed(q);

    request
      .then(res => (res && typeof res.json === "function" ? res.json() : null))
      .then(data => {
        if (tick !== geoTick) return;
        const list = (data && data.results) || [];
        if (!list.length) { lookupFailed(q); return; }
        let best = null, bestScore = -1;
        list.forEach(r => {
          const s = scorePlace(r, q);
          if (s > bestScore) { bestScore = s; best = r; }
        });
        if (!best) { lookupFailed(q); return; }
        applyPlace({ name: best.name, state: best.admin1, country: best.country,
          lat: best.latitude, lon: best.longitude, tz: best.timezone });
      })
      .catch(() => { if (tick === geoTick) lookupFailed(q); });
    return true;
  }

  /* ---------- wiring ---------- */

  function init() {
    load();
    const wrap = $("astroWrap");
    if (!wrap) return;

    wrap.addEventListener("click", function (e) {
      const el = e.target;
      const act = el && el.getAttribute && el.getAttribute("data-act");
      if (!act) return;
      if (act === "add") { showSetup = true; errorMsg = ""; geoStatus = ""; pendingSave = false; render(); }
      else if (act === "cancel") { showSetup = false; geoStatus = ""; pendingSave = false; render(); }
      else if (act === "del") removeChart();
      else if (act === "jdel") {
        const id = el.getAttribute("data-id");
        journal = journal.filter(j => j.id !== id);
        saveJournal();
        render();
      }
    });

    wrap.addEventListener("submit", function (e) {
      e.preventDefault();
      if (e.target && e.target.id === "chartForm") saveChart();
      else if (e.target && e.target.id === "journalForm") addEntry();
    });

    wrap.addEventListener("change", function (e) {
      const el = e.target;
      if (!el) return;
      if (el.id === "birthCity" || el.id === "birthState" || el.id === "birthCountry") geocodePlace();
      if (el.id === "chartSelect") {
        activeId = el.value;
        saveCharts();
        render();
      }
    });

    render();
    loadLibrary();
  }

  root.CM_ASTRO_UI = {
    init: init,
    render: render,
    _state: function () { return { charts: charts, journal: journal, activeId: activeId }; },
    _geo: { score: scorePlace, apply: applyPlace, query: placeQuery },
    _library: { urls: LIB_URLS, set: setLibrary, entry: entryById },
    _aspects: { distance: angularDistance, find: findAspect, pairs: pairAspects,
      orbs: ASPECT_ORBS, angles: ASPECT_ANGLES, pairsV9: ASPECT_PAIRS_V9,
      matches: aspectMatches, angleConjunctions: angleConjunctions, rank: rankAspects,
      cap: ASPECT_CAP },
    _patterns: { rules: PATTERN_RULES, ids: patternIds, points: patternSigns,
      count: countSigns, houses: countHouses, ruler: chartRuler,
      retro: retroEntries, opposite: oppositeSign },
    _journal: { field: readField, fields: fieldNames, prompt: promptFor, promptById: promptById,
      prompts: promptsFor, promptAllowed: promptAllowed, entryAllowed: entryRepeatAllowed,
      entries: function () { return pageEntries.slice(); }, active: function () { return activePrompts.slice(); },
      repeatDays: { prompt: PROMPT_REPEAT_DAYS, transit: TRANSIT_REPEAT_DAYS } }
  };
})(typeof window !== "undefined" ? window : globalThis);
