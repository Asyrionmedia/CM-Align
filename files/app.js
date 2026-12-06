/* CM Align — ask a question, deliver a reading, keep the log, rate it, follow up. */
(function () {
  const $ = id => document.getElementById(id);
  const PRICE = { quick: 15, situation: 25, deep: 45 };
  const TIER_LABEL = {
    quick: "Quick — 3 cards",
    situation: "Situation — 6 cards",
    deep: "Deep — 9 cards"
  };
  const FOLLOWUP_OFF = 7;
  const KEY = "cmAlignOrders.v1";

  let memory = [];
  let current = null;
  let searchTerm = "";
  let payments = { on: false, known: false, publishable: false };

  /* ---------- storage ---------- */
  function loadOrders() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return memory;
    }
  }
  function saveOrders(list) {
    memory = list;
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* private mode: keep in memory */ }
  }

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function money(n) { return "$" + n; }
  function when(iso) {
    const d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  function drawnAt(iso) {
    const d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleString(undefined, {
      day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit"
    });
  }
  function nextOrderId(list) {
    const d = new Date();
    const stamp = String(d.getFullYear()).slice(2)
      + String(d.getMonth() + 1).padStart(2, "0")
      + String(d.getDate()).padStart(2, "0");
    const prefix = "CMA-" + stamp + "-";
    const used = list.filter(o => o.id.indexOf(prefix) === 0)
      .map(o => parseInt(o.id.slice(prefix.length), 10) || 0);
    const n = used.length ? Math.max.apply(null, used) + 1 : 1;
    return prefix + String(n).padStart(3, "0");
  }

  function qs(name) {
    const search = (window.location && window.location.search) || "";
    const hit = new RegExp("[?&]" + name + "=([^&]*)").exec(search);
    if (!hit) return "";
    try { return decodeURIComponent(hit[1]); } catch (e) { return hit[1]; }
  }

  /* ---------- payment notice ---------- */
  function notice(msg, kind) {
    const box = $("payBanner");
    if (!box) return;
    if (!msg) {
      box.hidden = true;
      box.innerHTML = "";
      box.className = "banner";
      return;
    }
    box.hidden = false;
    box.className = "banner" + (kind ? " " + kind : "");
    box.innerHTML = msg;
  }

  function paintPayNote() {
    const el = $("payNote");
    if (!el) return;
    if (payments.on) {
      el.innerHTML = "Card payment is taken on Stripe's secure page before anything is written. Card details never touch this site.";
    } else if (payments.known) {
      el.innerHTML = "Card payments are not set up on this server yet, so nothing is charged. The reading comes back as a draft, marked unpaid.";
    } else {
      el.innerHTML = "";
    }
  }

  function recordOrder(order) {
    const list = loadOrders();
    const i = list.findIndex(o => o.id === order.id);
    if (i === -1) list.push(order);
    else list[i] = order;
    saveOrders(list);
    refreshCount();
    return order;
  }

  function stripQuery() {
    try {
      if (window.history && typeof window.history.replaceState === "function") {
        window.history.replaceState({}, "", window.location.pathname || "/");
      }
    } catch (e) { /* leave the URL alone */ }
  }

  function priceNow() {
    const tier = $("tier").value;
    const base = PRICE[tier] || PRICE.situation;
    const off = ($("followup") && $("followup").checked) ? FOLLOWUP_OFF : 0;
    return Math.max(0, base - off);
  }

  /* ---------- views ---------- */
  function showView(name) {
    ["ask", "reading", "readings", "astro"].forEach(v => {
      const el = $("view-" + v);
      if (el) el.classList.toggle("active", v === name);
    });
    document.querySelectorAll(".tab").forEach(t => {
      const target = name === "reading" ? "readings" : name;
      t.classList.toggle("active", t.getAttribute("data-view") === target);
    });
    if (typeof window.scrollTo === "function") window.scrollTo(0, 0);
  }

  function refreshCount() {
    const n = loadOrders().length;
    $("orderCount").textContent = n ? "(" + n + ")" : "";
  }

  /* ---------- reading renderer ---------- */
  function inline(s) {
    return esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/_([^_]+)_/g, '<span class="assump">$1</span>');
  }

  function renderReading(text) {
    const html = [];
    let listOpen = false;
    let inCards = false;
    const closeList = () => { if (listOpen) { html.push("</ul>"); listOpen = false; } };
    text.split("\n").forEach(line => {
      const t = line.trim();
      if (!t) { closeList(); inCards = false; return; }
      if (/^\*\*[^*]+ Reading\*\*$/.test(t)) { closeList(); return; }
      if (/^\*\*Question:\*\*/.test(t)) { closeList(); return; }
      if (/^\*\*Cards:\*\*/.test(t)) { closeList(); inCards = true; return; }
      if (inCards && /^\d+\.\s/.test(t)) return;
      inCards = false;
      const choice = /^\*\*Your Choice Point:\*\*\s*(.+)$/.exec(t);
      if (choice) {
        closeList();
        html.push('<div class="choice"><span class="ck">Your Choice Point</span><p>'
          + inline(choice[1]) + "</p></div>");
        return;
      }
      if (/^\*\*(Core Message|Interpretation|What Needs Recognition|Outlook|Next Step)\*\*$/.test(t)) {
        closeList();
        html.push("<h2>" + inline(t.replace(/\*\*/g, "")) + "</h2>");
        return;
      }
      if (t.indexOf("- ") === 0) {
        if (!listOpen) { html.push("<ul>"); listOpen = true; }
        html.push("<li>" + inline(t.slice(2)) + "</li>");
        return;
      }
      closeList();
      if (/^This reading is for guidance/.test(t)) { html.push('<p class="footer">' + inline(t) + "</p>"); return; }
      if (/^If you want to go deeper/.test(t)) { html.push('<p class="closing">' + inline(t) + "</p>"); return; }
      html.push("<p>" + inline(t) + "</p>");
    });
    closeList();
    return html.join("");
  }

  /* ---------- stars ---------- */
  function renderStars(order) {
    const rating = order.rating || 0;
    document.querySelectorAll(".star").forEach(s => {
      s.classList.toggle("on", Number(s.getAttribute("data-rate")) <= rating);
    });
    const note = $("rateNote");
    if (note) note.textContent = rating ? "Saved." : "";
  }

  /* ---------- receipt + reading ---------- */
  function paint(order) {
    const qEl = $("readingQuestion");
    if (qEl) qEl.textContent = order.question;

    const pay = order.paid ? money(order.price) + " · card" : "unpaid draft";
    $("receipt").innerHTML =
      '<div class="rcpt-l"><span>Order</span><strong>'
        + esc(order.id) + " · " + esc(order.tierLabel) + "</strong></div>"
      + '<div class="rcpt-r"><span>Drawn</span><strong>'
        + esc(drawnAt(order.at)) + "</strong></div>"
      + '<p class="rcpt-sub">' + esc(order.client.name) + " · " + esc(order.client.email)
        + " · " + esc(order.category) + " · <b>" + esc(pay) + "</b></p>";

    const cardBox = $("readingCards");
    if (cardBox) {
      const drawn = order.stop ? [] : (order.cards || []);
      cardBox.innerHTML = drawn.map(function (c) {
        return '<div class="rcard"><span class="rpos">' + esc(c.position) + "</span>"
          + '<span class="rname">' + esc(c.name) + "</span>"
          + '<span class="rori">' + (c.reversed ? "reversed" : "upright") + "</span></div>";
      }).join("");
      cardBox.hidden = !drawn.length;
    }

    const tags = [];
    if (order.paid) tags.push('<span class="tag paid">Paid</span>');
    else tags.push('<span class="tag">Unpaid</span>');
    if (order.stop) {
      tags.push('<span class="tag" style="color:#EE9AA2;border-color:rgba(238,154,162,.32)">Stopped — crisis protocol</span>');
    } else {
      tags.push('<span class="tag">' + esc(order.cards.length) + " cards</span>");
      if (order.confidence) tags.push('<span class="tag">Confidence: ' + esc(order.confidence) + "</span>");
      tags.push('<span class="tag">' + esc(order.wordCount) + " / " + esc(order.limit) + " words</span>");
      if (order.followup) tags.push('<span class="tag">Follow-up</span>');
    }
    $("readingTags").innerHTML = tags.join("");

    $("readingBody").innerHTML = renderReading(order.reading);
    $("readingBody").classList.toggle("stop", !!order.stop);
    renderStars(order);
  }

  function playDelivery() {
    const box = $("delivery");
    if (!box || !box.classList || typeof box.querySelectorAll !== "function") return;
    const steps = box.querySelectorAll("[data-step]");
    box.classList.add("on");
    $("readingBody").classList.add("veiled");
    [0, 1, 2].forEach(i => {
      setTimeout(function () { if (steps[i]) steps[i].classList.add("done"); }, 320 + i * 420);
    });
    setTimeout(function () {
      box.classList.remove("on");
      $("readingBody").classList.remove("veiled");
    }, 1700);
  }

  function showOrder(order, fresh) {
    current = order;
    paint(order);
    setPolish(order.stop ? "idle" : order.rewritten ? "done" : "idle");
    showView("reading");
    if (fresh) playDelivery();
  }

  /* ---------- rewrite pass ---------- */
  const POLISH_TEXT = {
    idle: "",
    working: "Polishing…",
    done: "Polished",
    kept: "Draft kept — rewrite failed the rule checks",
    unavailable: "Draft — rewrite pass not running"
  };

  function setPolish(state) {
    const el = $("polishState");
    el.textContent = POLISH_TEXT[state] || "";
    el.style.color = state === "kept" ? "#E3B583"
      : state === "done" ? "#8FD3AE"
      : state === "working" ? "#D9A441" : "#A9B5A8";
    el.setAttribute("data-state", state);
  }

  function persist(order) {
    const list = loadOrders();
    const i = list.findIndex(o => o.id === order.id);
    if (i === -1) return;
    list[i] = order;
    saveOrders(list);
  }

  function polish(order) {
    if (!order || order.stop) { setPolish("idle"); return Promise.resolve(); }
    if (typeof fetch !== "function") { setPolish("unavailable"); return Promise.resolve(); }

    setPolish("working");
    $("rewriteBtn").disabled = true;

    return fetch("/api/rewrite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        draft: order.draft || order.reading,
        tier: order.tier,
        confidence: order.confidence || "",
        cards: (order.cards || []).map(c => ({ name: c.name, position: c.position, reversed: c.reversed })),
        flags: order.flags || {}
      })
    }).then(function (res) {
      if (!res.ok) { setPolish(res.status === 503 ? "unavailable" : "kept"); return; }
      return res.json().then(function (data) {
        if (data && data.ok && data.rewritten && data.text) {
          order.reading = data.text;
          order.rewritten = true;
          order.wordCount = data.words || order.wordCount;
          persist(order);
          if (current && current.id === order.id) paint(order);
          setPolish("done");
        } else {
          order.rewritten = false;
          persist(order);
          setPolish("kept");
        }
      });
    }).catch(function () {
      setPolish("unavailable");
    }).then(function () {
      $("rewriteBtn").disabled = false;
    });
  }

  /* ---------- orders table ---------- */
  function matches(order, term) {
    if (!term) return true;
    const hay = [
      order.id, order.client.name, order.client.email, order.question,
      order.tierLabel, order.category, order.confidence || "",
      (order.cards || []).map(c => c.name + " " + c.position).join(" ")
    ].join(" ").toLowerCase();
    return hay.indexOf(term) > -1;
  }

  function outlookLine(o) {
    if (o.stop) return "Crisis protocol — the reading stops here.";
    const m = /^\*\*Likely Path \((.+?)\):\*\* (.+)$/m.exec(o.reading || "");
    if (!m) return o.tierLabel + " · confidence " + (o.confidence || "—");
    const cut = m[2].indexOf(". ");
    return cut > -1 ? m[2].slice(0, cut + 1) : m[2];
  }

  function renderOrders() {
    const all = loadOrders();
    const term = searchTerm.trim().toLowerCase();
    const list = all.filter(o => matches(o, term));

    const rated = all.filter(o => o.rating);
    const avg = rated.length ? (rated.reduce((s, o) => s + o.rating, 0) / rated.length) : 0;
    const repeats = {};
    all.forEach(o => { const k = (o.client.email || "").toLowerCase(); repeats[k] = (repeats[k] || 0) + 1; });
    const returning = Object.keys(repeats).filter(k => repeats[k] > 1).length;

    $("orderSummary").textContent = !all.length ? ""
      : term ? list.length + " of " + all.length + " readings"
      : all.length + (all.length === 1 ? " reading logged" : " readings logged")
        + (rated.length ? " · " + avg.toFixed(1) + "★" : "")
        + (returning ? " · " + returning + " returning" : "");

    if (!all.length) {
      $("ordersWrap").innerHTML = '<p class="empty">No readings yet. Ask a question on the first tab and it will be listed here, cards and all.</p>';
      return;
    }
    if (!list.length) {
      $("ordersWrap").innerHTML = '<p class="empty">No reading matches “' + esc(searchTerm.trim())
        + '”. The rest of the log is still there — clear the search to see it.</p>';
      return;
    }

    const rows = list.slice().reverse().map(o => {
      const q = o.question.length > 140 ? o.question.slice(0, 140) + "…" : o.question;
      return '<article class="rd">'
        + '<div class="rd-top"><span class="rd-meta">' + esc(String(o.tierLabel || "").split(" — ")[0]) + " · " + esc(when(o.at)) + "</span>"
        + '<span class="rd-rating">' + esc(o.client.name) + "</span></div>"
        + '<p class="rd-q">' + esc(q) + "</p>"
        + '<p class="rd-out">' + esc(outlookLine(o))
        + (o.rating ? " · Rated " + esc(o.rating) + "/5" : "") + "</p>"
        + '<div class="rd-actions">'
        + '<button class="ghost" data-open="' + esc(o.id) + '" type="button">Open</button>'
        + '<button class="ghost" data-del="' + esc(o.id) + '" type="button">Delete</button>'
        + "</div></article>";
    }).join("");
    $("ordersWrap").innerHTML = '<div class="rdList">' + rows + "</div>";
  }

  /* ---------- export ---------- */
  function csvCell(v) {
    return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  }

  function cardsOneLine(order) {
    return (order.cards || []).map(c =>
      c.positionIndex + ". " + c.position + " — " + c.name + " (" + (c.reversed ? "reversed" : "upright") + ")"
    ).join("; ");
  }

  function exportLog() {
    const list = loadOrders();
    if (!list.length) { window.alert("There are no readings in the log yet."); return; }
    const head = ["Order ID", "Date", "Client", "Email", "Tier", "Price", "Category",
                  "Question", "Cards", "Words", "Confidence", "Reading", "Rating", "Follow-up",
                  "Paid", "Payment ID"];
    const rows = list.map(o => [
      o.id, o.at, o.client.name, o.client.email, o.tierLabel, o.price, o.category,
      o.question, cardsOneLine(o), o.wordCount, o.confidence || "", o.reading,
      o.rating || "", o.followup ? "yes" : "", o.paid ? "yes" : "no", o.paymentIntent || ""
    ]);
    const csv = [head].concat(rows).map(r => r.map(csvCell).join(",")).join("\r\n");

    const d = new Date();
    const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cm-align-log-" + stamp + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------- validation ---------- */
  function validate(values) {
    const errs = [];
    if (values.name.length < 2) errs.push("A name is needed for the order record.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email)) errs.push("A working email is needed for the order record.");
    if (values.question.length < 10) errs.push("The question needs at least a sentence — ten characters or more.");
    return errs;
  }

  function showErrors(errs) {
    const box = $("errors");
    if (!errs.length) { box.className = "errors"; box.innerHTML = ""; return; }
    box.className = "errors show";
    box.innerHTML = "Check these before the question is posted:<ul>"
      + errs.map(e => "<li>" + esc(e) + "</li>").join("") + "</ul>";
  }

  /* ---------- checkout ---------- */
  function postCheckout(values, tier, category, followup) {
    const btn = $("postBtn");
    const label = btn.textContent;
    const done = function () { btn.disabled = false; btn.textContent = label; };

    if (typeof fetch !== "function") { localDraft(values, tier, category, followup); return; }

    btn.disabled = true;
    btn.textContent = "Opening secure checkout…";
    notice("");

    fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: values.name, email: values.email, question: values.question,
        tier: tier, category: category, followup: followup
      })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { res: res, data: data };
      });
    }).then(function (out) {
      if (out.res.ok && out.data && out.data.url) {
        btn.textContent = "Redirecting to payment…";
        if (window.location && typeof window.location.assign === "function") window.location.assign(out.data.url);
        else if (window.location) window.location.href = out.data.url;
        return;
      }

      if (out.res.status === 503) {
        payments.on = false; payments.known = true;
        paintPayNote(); paintPrice(); done();
        notice("Card payments are not set up on this server yet, so nothing was charged. The reading below is a draft, marked unpaid.", "warn");
        localDraft(values, tier, category, followup);
        return;
      }

      done();
      const why = (out.data && out.data.message)
        || (out.data && out.data.errors && out.data.errors.join(" "))
        || "please try again.";
      notice("Checkout could not be opened: " + esc(why), "bad");
    }).catch(function () {
      payments.on = false; payments.known = true;
      paintPayNote(); paintPrice(); done();
      notice("Could not reach the payment server, so nothing was charged. The reading below is a draft, marked unpaid.", "warn");
      localDraft(values, tier, category, followup);
    });
  }

  /* ---------- the unpaid path: no payment provider configured ---------- */
  function localDraft(values, tier, category, followup) {
    if ($("postBtn")) { $("postBtn").disabled = false; paintPrice(); }

    const list = loadOrders();
    const id = nextOrderId(list);
    const cards = CM.draw(tier, id);
    const result = CM.compose({ orderId: id, tier: tier, category: category, question: values.question, cards: cards });

    const order = {
      id: id,
      at: new Date().toISOString(),
      client: { name: values.name, email: values.email },
      tier: tier,
      tierLabel: TIER_LABEL[tier] || tier,
      price: Math.max(0, PRICE[tier] - (followup ? FOLLOWUP_OFF : 0)),
      category: category,
      question: values.question,
      cards: cards.map(c => ({ name: c.name, position: c.position, positionIndex: c.positionIndex, reversed: c.reversed })),
      reading: result.text,
      draft: result.text,
      rewritten: false,
      flags: result.flags || {},
      wordCount: result.wordCount,
      limit: result.limit,
      confidence: result.confidence || "",
      stop: !!result.stop,
      followup: followup,
      rating: 0,
      paid: false,
      payment: "none"
    };

    recordOrder(order);
    afterPost();
    showOrder(order, true);
    polish(order);
  }

  function afterPost() {
    $("question").value = "";
    if ($("followup")) $("followup").checked = false;
    paintPrice();
  }

  /* ---------- coming back from Stripe ---------- */
  function fulfilReturn(sessionId) {
    notice("Confirming the payment with Stripe…");
    showView("ask");
    setPolish("idle");

    if (typeof fetch !== "function") {
      notice("This browser cannot confirm the payment. Reload the page to try again.", "bad");
      return;
    }

    fetch("/api/fulfill?session_id=" + encodeURIComponent(sessionId)).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { res: res, data: data };
      });
    }).then(function (out) {
      if (out.res.ok && out.data && out.data.order) {
        const order = out.data.order;
        const known = loadOrders().filter(o => o.id === order.id)[0];
        order.rating = (known && known.rating) || 0;
        recordOrder(order);
        notice("");
        stripQuery();
        afterPost();
        showOrder(order, true);
        if (!order.stop) polish(order);
        return;
      }

      if (out.res.status === 402) {
        notice("Stripe has not recorded a completed payment for that checkout, so no reading was written. If you just paid, give it a moment and reload this page.", "warn");
        return;
      }
      if (out.res.status === 409) {
        notice("The amount Stripe recorded does not match this order, so the reading was held back. Nothing is lost — get in touch and it will be sorted.", "bad");
        return;
      }
      notice("That payment could not be confirmed: "
        + esc((out.data && out.data.message) || "the server gave no reason")
        + ". No reading was delivered, and no second charge was made.", "bad");
    }).catch(function () {
      notice("Could not reach the server to confirm the payment. Reload this page to try again — reloading will not charge you twice.", "bad");
    });
  }

  /* ---------- submit ---------- */
  $("orderForm").addEventListener("submit", function (e) {
    e.preventDefault();
    const values = {
      name: $("clientName").value.trim(),
      email: $("clientEmail").value.trim(),
      question: $("question").value.trim()
    };
    const tier = $("tier").value;
    const category = $("category").value;

    const errs = validate(values);
    showErrors(errs);
    if (errs.length) { $("errors").scrollIntoView({ block: "nearest" }); return; }

    const followup = !!($("followup") && $("followup").checked);
    if (payments.on) postCheckout(values, tier, category, followup);
    else localDraft(values, tier, category, followup);
  });

  /* ---------- controls ---------- */
  function setTier(t) {
    if (!TIER_LABEL[t]) t = "situation";
    const sel = $("tier");
    sel.value = t;
    if (sel.options && sel.options.length) {
      for (let i = 0; i < sel.options.length; i++) {
        if (sel.options[i].value === t) sel.selectedIndex = i;
      }
    }
    document.querySelectorAll("[data-tier-card]").forEach(b => {
      b.classList.toggle("on", b.getAttribute("data-tier-card") === t);
    });
    paintPrice();
  }

  function paintChips(cat) {
    document.querySelectorAll("[data-cat]").forEach(b => {
      b.classList.toggle("on", b.getAttribute("data-cat") === cat);
    });
  }

  function paintPrice() {
    const tier = $("tier").value || "situation";
    const p = priceNow();
    const full = PRICE[tier] || PRICE.situation;
    $("priceLine").innerHTML = "Reading: <b>" + money(p) + "</b>"
      + (p < full ? " — follow-up price, usually " + money(full) : "");
    if ($("postBtn")) {
      $("postBtn").textContent = payments.on
        ? "Pay " + money(p) + " & get the reading"
        : "Post question · " + money(p);
    }
  }

  document.querySelectorAll(".tab").forEach(t => {
    t.addEventListener("click", function () {
      const v = t.getAttribute("data-view");
      if (v === "readings") { renderOrders(); showView("readings"); }
      else if (v === "astro") { if (window.CM_ASTRO_UI) window.CM_ASTRO_UI.render(); showView("astro"); }
      else showView("ask");
    });
  });

  if ($("catChips")) {
    $("catChips").addEventListener("click", function (e) {
      const cat = e.target && e.target.getAttribute && e.target.getAttribute("data-cat");
      if (!cat) return;
      $("category").value = cat;
      paintChips(cat);
    });
  }

  if ($("tierCards")) {
    $("tierCards").addEventListener("click", function (e) {
      const t = e.target && e.target.closest && e.target.closest("[data-tier-card]");
      const val = t ? t.getAttribute("data-tier-card") : null;
      if (val) setTier(val);
    });
  }

  if ($("stars")) {
    $("stars").addEventListener("click", function (e) {
      const v = e.target && e.target.getAttribute && e.target.getAttribute("data-rate");
      if (!v || !current) return;
      current.rating = Number(v);
      persist(current);
      renderStars(current);
      renderOrders();
    });
  }

  $("backToNew").addEventListener("click", () => showView("ask"));
  $("backToOrders").addEventListener("click", () => { renderOrders(); showView("readings"); });

  if ($("followUpBtn")) {
    $("followUpBtn").addEventListener("click", function () {
      if (!current) return;
      $("clientName").value = current.client.name;
      $("clientEmail").value = current.client.email;
      $("category").value = current.category;
      paintChips(current.category);
      $("question").value = "";
      if ($("followup")) $("followup").checked = true;
      setTier("quick");
      showView("ask");
      if ($("question") && typeof $("question").focus === "function") $("question").focus();
    });
  }

  $("copyReading").addEventListener("click", function () {
    if (!current) return;
    const btn = this;
    const text = current.reading;
    const done = function () {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = "Copy reading"; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text); done();
    }
  });

  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  $("ordersWrap").addEventListener("click", function (e) {
    const openId = e.target.getAttribute && e.target.getAttribute("data-open");
    const delId = e.target.getAttribute && e.target.getAttribute("data-del");
    if (openId) {
      const found = loadOrders().filter(o => o.id === openId)[0];
      if (found) showOrder(found, false);
    } else if (delId) {
      if (!window.confirm("Delete reading " + delId + "? The text goes with it.")) return;
      saveOrders(loadOrders().filter(o => o.id !== delId));
      refreshCount();
      renderOrders();
    }
  });

  $("orderSearch").addEventListener("input", function () {
    searchTerm = this.value;
    renderOrders();
  });

  $("exportLog").addEventListener("click", exportLog);

  $("rewriteBtn").addEventListener("click", function () {
    if (current) polish(current);
  });

  $("tier").addEventListener("change", function () {
    setTier(this.value);
  });

  if ($("followup")) $("followup").addEventListener("change", paintPrice);

  /* ---------- init ---------- */
  setTier($("tier").value || "situation");
  paintChips($("category") ? $("category").value : "love");
  refreshCount();
  if (window.CM_ASTRO_UI && typeof window.CM_ASTRO_UI.init === "function") window.CM_ASTRO_UI.init();

  if (typeof fetch === "function") {
    fetch("/api/config").then(function (res) { return res.json(); }).then(function (data) {
      payments.known = true;
      payments.on = !!(data && data.payments && data.payments.on);
      payments.publishable = !!(data && data.payments && data.payments.publishable === "set");
      paintPayNote();
      paintPrice();
    }).catch(function () {
      payments.known = false;
      paintPayNote();
    });
  }

  const paidSession = qs("session_id");
  if (paidSession) fulfilReturn(paidSession);
  else if (qs("canceled")) {
    notice("Checkout was cancelled before payment. Nothing was charged and no reading was written.", "warn");
  }
})();
