/* ✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦
   VC-UDAAN — Vice-Chancellor Unified Digital Access for Academic Nurturing
   Designed & built by VELA · 2026
   "So that no deserving student misses a scholarship."
   psst — you found the easter egg. 👋
   ✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦ */
/* CURAJ — Scholarship Directory (zero-dependency client app)
   Data: window.DABLU_DATA (data/scholarships.js) with fetch() fallback for served mode. */
(function () {
  "use strict";

  // ---- caste categories shown in the "Your category" selector ----
  // Selecting one shows: that category's scholarships + every "open to all" scholarship.
  const CASTE = ["General", "SC", "ST", "OBC", "MBC", "EWS", "DNT"];
  const QP_TILES = [["any", "Everyone", "🎓"], ["SC", "SC", "🧑"], ["ST", "ST", "🌿"], ["OBC", "OBC", "👥"],
    ["EWS", "EWS", "📊"], ["General", "General", "🌐"]];
  // categories that are NOT caste buckets -> shown as optional "group" chips
  const NON_CASTE = new Set([...CASTE, "Sahariya"]);

  const LEVEL_ORDER = ["UG", "PG", "PhD/Research", "Professional", "Coaching"];

  // colour-coded category badges
  const CAT_CLASS = {
    "Open to All": "b-open", "SC": "b-sc", "ST": "b-st", "OBC": "b-obc", "MBC": "b-obc",
    "EBC": "b-ebc", "EWS": "b-ews", "DNT": "b-dnt", "Sahariya": "b-dnt", "Minority": "b-min",
    "PwD": "b-pwd", "Disability": "b-pwd", "Female": "b-fem", "Defence": "b-def", "Sports": "b-sport",
    "Arts/Culture": "b-art", "Research": "b-res", "Merit": "b-merit", "General": "b-gen",
  };
  const catClass = (c) => "badge " + (CAT_CLASS[c] || "b-misc");

  // ---------- search engine: tokenized + synonyms + fuzzy ----------
  // Each row = a group of equivalent terms (short forms, long forms, Hindi names, aliases).
  // If a scholarship's text contains ANY term in a group, ALL the group's terms become searchable for it.
  const SYN = [
    ["sc", "scheduled caste"],
    ["st", "scheduled tribe"],
    ["obc", "other backward class", "other backward classes", "backward class", "backward classes"],
    ["ebc", "economically backward class", "economically backward"],
    ["ews", "economically weaker section", "economically weaker"],
    ["dnt", "denotified", "nomadic", "semi nomadic"],
    ["pwd", "disability", "disabilities", "divyang", "divyangjan", "handicapped", "differently abled", "specially abled", "persons with disabilities", "disabled"],
    ["minority", "minorities", "muslim", "christian", "sikh", "buddhist", "jain", "parsi"],
    ["female", "women", "girls", "girl", "woman"],
    ["ug", "undergraduate", "under graduate", "bachelor", "bachelors"],
    ["pg", "postgraduate", "post graduate", "master", "masters"],
    ["phd", "doctoral", "doctorate"],
    ["fellowship", "jrf", "srf"],
    ["cm", "chief minister", "mukhyamantri"],
    ["nsp", "national scholarship portal"],
    ["scholarship", "scholarships", "chhatravritti", "chhatravriti", "yojana", "yojna", "scheme"],
    ["overseas", "abroad", "foreign"],
    ["pre matric", "prematric"],
    ["post matric", "postmatric"],
    ["merit", "meritorious", "talent"],
  ];
  const STOP = new Set(["for", "the", "of", "and", "in", "to", "a", "an", "on", "with", "students", "student"]);

  // normalize text -> " word word word " (lowercase, punctuation -> spaces, padded for whole-phrase matching)
  function norm(s) { return " " + String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim() + " "; }

  function buildIndex(s) {
    let base = norm([s.name, s.provider, s.eligibility, s.notes, (s.categories || []).join(" "),
      (s.states || []).join(" "), (s.studyLevels || []).join(" ")].join(" "));
    let extra = "";
    for (const g of SYN) if (g.some((t) => base.includes(" " + t + " "))) extra += " " + g.join(" ");
    const blob = norm(base + " " + extra);
    const tokens = blob.trim().split(" ").filter(Boolean);
    return { tokens, tset: new Set(tokens) };
  }

  // bounded Levenshtein (returns >max early when distance exceeds max)
  function lev(a, b, max) {
    const m = a.length, n = b.length;
    if (Math.abs(m - n) > max) return max + 1;
    let prev = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[n];
  }

  // does one query token match a scholarship's index?
  function tokenHit(qt, idx) {
    if (qt.length <= 3) return idx.tset.has(qt);            // short tokens (sc/st/obc/pg…) must match a whole word — no "sc" inside "scholarship"
    for (const W of idx.tokens) if (W.includes(qt)) return true;  // partial / substring for longer tokens
    const max = qt.length <= 4 ? 0 : (qt.length <= 7 ? 1 : 2);    // fuzzy budget grows with length
    if (max > 0) for (const W of idx.tokens) { if (Math.abs(W.length - qt.length) <= max && lev(qt, W, max) <= max) return true; }
    return false;
  }

  // provider/source types — Central & State map to data; the rest are coming soon
  const SOURCE_TYPES = [
    ["all", "All sources"], ["central", "Central Government"], ["state", "State Governments"],
    ["public", "Public institutions"], ["private", "Private organizations"], ["funding", "Funding agencies"],
  ];
  const NO_DATA_SOURCES = {}; // Phase 3 live: public / private / funding now populated

  const state = {
    q: "", source: "all", region: "all", caste: "any", level: "all", includeOpenToAll: false,
    groups: new Set(), sort: "name", groupBy: "none", view: "cards",
  };

  let DATA = [];
  let VOCAB = new Map();   // token -> document frequency, for "did you mean" suggestions

  function buildVocab() {
    VOCAB = new Map();
    for (const s of DATA) {
      const seen = new Set();
      for (const w of s._idx.tokens) {
        if (w.length >= 4 && !seen.has(w)) { seen.add(w); VOCAB.set(w, (VOCAB.get(w) || 0) + 1); }
      }
    }
  }

  // suggest a corrected query when a word looks like a typo (no exact/partial match, but a close known word exists)
  function suggestQuery() {
    const tokens = norm(state.q).trim().split(" ").filter((t) => t && !STOP.has(t));
    if (!tokens.length) return null;
    const keys = [...VOCAB.keys()];
    let changed = false;
    const out = tokens.map((t) => {
      if (t.length < 4) return t;
      if (VOCAB.has(t) || keys.some((v) => v.includes(t))) return t;   // known or partial -> leave as-is
      const cap = t.length <= 6 ? 2 : 3;
      let best = null, bestD = cap + 1, bestDf = 0;
      for (const v of keys) {
        if (Math.abs(v.length - t.length) > cap) continue;
        const d = lev(t, v, cap);
        if (d < bestD || (d === bestD && (VOCAB.get(v) || 0) > bestDf)) { best = v; bestD = d; bestDf = VOCAB.get(v) || 0; }
      }
      if (best && bestD <= cap) { changed = true; return best; }
      return t;
    });
    return changed ? out.join(" ") : null;
  }

  // ---------- boot ----------
  function boot(items) {
    DATA = items.map((s, i) => { const o = { ...s, _i: i }; o._idx = buildIndex(o); return o; });
    buildVocab();
    buildStatPills();
    startRotator();
    buildQuickPick();
    buildSelectors();
    buildSourceChips();
    buildLevelChips();
    buildGroupChips();
    wireControls();
    const yr = document.getElementById("yr"); if (yr) yr.textContent = new Date().getFullYear();
    try {
      const pv = new URLSearchParams(location.search).get("view");
      state.view = (["cards", "compact", "list"].includes(pv) ? pv : null) || localStorage.getItem("dablu-view") || "cards";
    } catch (e) { state.view = "cards"; }
    document.querySelectorAll("#viewtoggle .vbtn").forEach((x) => x.classList.toggle("active", x.dataset.view === state.view));
    render();
    maybeOpenFromHash();
    window.addEventListener("hashchange", maybeOpenFromHash);
  }

  function maybeOpenFromHash() {
    const id = decodeURIComponent((location.hash || "").slice(1));
    if (!id) return;
    const s = DATA.find((x) => x.id === id);
    if (s) openModal(s);
  }

  function buildStatPills() {
    const box = document.getElementById("stat-pills");
    if (!box) return;
    const A = DATA;
    const central = A.filter((s) => s.govLevel === "central").length;
    const stateN = A.filter((s) => s.govLevel === "state").length;
    const priv = A.filter((s) => ["private", "public", "funding"].includes(s.govLevel)).length;
    const states = new Set(A.flatMap((s) => s.states).filter((s) => s && s !== "All India")).size;
    [
      `🎓 ${A.length} scholarships`,
      `🇮🇳 ${central} central`,
      `📍 ${stateN} state · ${states} states/UTs`,
      `🏢 ${priv} private & other`,
      `✓ ${A.filter((s) => s.openToAll).length} open to all`,
    ].forEach((t) => {
      const p = el("span", "stat");
      p.innerHTML = t.replace(/\d+/g, (n) => `<span class="num" data-to="${n}">0</span>`); // wrap numbers for count-up
      box.appendChild(p);
    });
    animateCounts();
  }

  function animateCounts() {
    const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.querySelectorAll("#stat-pills .num").forEach((node) => {
      const to = +node.dataset.to || 0;
      if (reduce) { node.textContent = to; return; }
      let start = null; const dur = 950;
      const step = (ts) => { if (start === null) start = ts; const p = Math.min(1, (ts - start) / dur); node.textContent = Math.round(p * to); if (p < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }

  function startRotator() {
    const el2 = document.getElementById("rotator"); if (!el2) return;
    const phrases = ["Find scholarships you qualify for", "Never miss an application deadline",
      "Filter by category, state & course", "150+ schemes, one simple search", "Direct links to official portals"];
    let i = 0; el2.textContent = phrases[0];
    if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setInterval(() => {
      i = (i + 1) % phrases.length; const wrap = el2.parentElement;
      wrap.classList.add("swap");
      setTimeout(() => { el2.textContent = phrases[i]; wrap.classList.remove("swap"); }, 380);
    }, 2800);
  }

  // ---------- data load (embedded first, then fetch) ----------
  if (window.DABLU_DATA && window.DABLU_DATA.scholarships) {
    boot(window.DABLU_DATA.scholarships);
  } else {
    fetch("data/scholarships.json")
      .then((r) => r.json())
      .then((d) => boot(d.scholarships))
      .catch(() => {
        document.getElementById("results").innerHTML =
          '<div class="empty">Could not load data. Open <code>index.html</code> directly (it uses the embedded data file) or serve the folder with a local web server.</div>';
      });
  }

  // ---------- build dynamic selectors ----------
  function opt(v, label) { const o = document.createElement("option"); o.value = v; o.textContent = label; return o; }

  function buildSelectors() {
    const casteSel = document.getElementById("f-caste");
    casteSel.appendChild(opt("any", "Any category"));
    CASTE.forEach((c) => casteSel.appendChild(opt(c, c === "General" ? "General / Open to all" : c)));

    const states = [...new Set(DATA.flatMap((s) => s.states).filter((s) => s && s !== "All India"))].sort();
    const regionSel = document.getElementById("f-region");
    regionSel.appendChild(opt("all", "Central + all states"));
    regionSel.appendChild(opt("allindia", "Central (All-India) only"));
    states.forEach((s) => regionSel.appendChild(opt(s, s)));

    const levels = LEVEL_ORDER.filter((l) => DATA.some((s) => s.studyLevels.includes(l)));
    const levelSel = document.getElementById("f-level");
    levelSel.appendChild(opt("all", "Programme"));
    levels.forEach((l) => levelSel.appendChild(opt(l, l)));
  }

  function buildQuickPick() {
    const box = document.getElementById("quickpick");
    if (!box) return;
    QP_TILES.forEach(([v, label, icon]) => {
      const b = el("button", "qp" + (v === "any" ? " active" : ""), null);
      b.type = "button"; b.dataset.v = v;
      b.innerHTML = `<span class="qpi">${icon}</span>${label}`;
      b.addEventListener("click", () => {
        setCaste(v);
        document.querySelector(".controls").scrollIntoView({ behavior: "smooth", block: "start" });
      });
      box.appendChild(b);
    });
  }

  // single source of truth for the caste filter (keeps tiles + dropdown in sync)
  function setCaste(v) {
    state.caste = v;
    const sel = document.getElementById("f-caste"); if (sel) sel.value = v;
    document.querySelectorAll("#quickpick .qp").forEach((b) => b.classList.toggle("active", b.dataset.v === v));
    // the "include open-to-all" checkbox appears below the dropdown only once a category is picked
    const wrap = document.getElementById("f-openall-wrap");
    if (wrap) wrap.style.display = (v !== "any") ? "flex" : "none";
    render();
  }

  function buildSourceChips() {
    const box = document.getElementById("source-chips");
    if (!box) return;
    box.appendChild(el("span", "chips-label", "📂 Source:"));
    SOURCE_TYPES.forEach(([v, label]) => {
      const b = el("button", "chip" + (state.source === v ? " active" : ""), label);
      b.type = "button"; b.dataset.src = v;
      b.addEventListener("click", () => setSource(v));
      box.appendChild(b);
    });
  }
  function setSource(v) {
    state.source = v;
    document.querySelectorAll("#source-chips .chip").forEach((b) => b.classList.toggle("active", b.dataset.src === v));
    render();
  }

  function buildLevelChips() {
    const box = document.getElementById("level-chips");
    if (!box) return;
    const levels = LEVEL_ORDER.filter((l) => DATA.some((s) => s.studyLevels.includes(l)));
    box.appendChild(el("span", "chips-label", "🎓 Study level:"));
    const mk = (v, label) => {
      const b = el("button", "chip" + (state.level === v ? " active" : ""), label);
      b.type = "button"; b.dataset.lv = v;
      b.addEventListener("click", () => setLevel(v));
      return b;
    };
    box.appendChild(mk("all", "All levels"));
    levels.forEach((l) => box.appendChild(mk(l, l)));
  }

  // single source of truth for study-level filter (chips + dropdown stay in sync)
  function setLevel(v) {
    state.level = v;
    const sel = document.getElementById("f-level"); if (sel) sel.value = v;
    document.querySelectorAll("#level-chips .chip").forEach((b) => b.classList.toggle("active", b.dataset.lv === v));
    render();
  }

  function buildGroupChips() {
    const HIDE_GROUP_CHIPS = new Set(["Unclean Occupation"]);
    const present = [...new Set(DATA.flatMap((s) => s.categories))].filter((c) => !NON_CASTE.has(c) && !HIDE_GROUP_CHIPS.has(c)).sort();
    const box = document.getElementById("group-chips");
    if (box) box.appendChild(el("span", "chips-label", "🏷 Quota:"));
    present.forEach((g) => {
      const el = document.createElement("button");
      el.className = "chip"; el.type = "button"; el.textContent = g; el.dataset.group = g;
      el.addEventListener("click", () => {
        el.classList.toggle("active");
        if (state.groups.has(g)) state.groups.delete(g); else state.groups.add(g);
        render();
      });
      box.appendChild(el);
    });
  }

  // ---------- wire controls ----------
  function wireControls() {
    const byId = (id) => document.getElementById(id);
    byId("search").addEventListener("input", (e) => { state.q = e.target.value.trim().toLowerCase(); render(); });
    byId("f-region").addEventListener("change", (e) => { state.region = e.target.value; render(); });
    byId("f-caste").addEventListener("change", (e) => setCaste(e.target.value));
    { const o = byId("f-openall"); if (o) o.addEventListener("change", (e) => { state.includeOpenToAll = e.target.checked; render(); }); }
    byId("f-level").addEventListener("change", (e) => setLevel(e.target.value));
    byId("f-sort").addEventListener("change", (e) => { state.sort = e.target.value; render(); });
    byId("f-group").addEventListener("change", (e) => { state.groupBy = e.target.value; render(); });
    byId("reset").addEventListener("click", resetAll);
    // mobile: collapse/expand the filter panel
    const ft = byId("filters-toggle");
    if (ft) ft.addEventListener("click", () => {
      const c = document.getElementById("controls");
      const open = c.classList.toggle("open");
      ft.setAttribute("aria-expanded", open ? "true" : "false");
      ft.innerHTML = open ? "✕ Close filters" : "⚙ Filters";
    });
    // view switcher (cards / compact / list), remembered across visits
    document.querySelectorAll("#viewtoggle .vbtn").forEach((b) => {
      b.addEventListener("click", () => {
        state.view = b.dataset.view;
        try { localStorage.setItem("dablu-view", state.view); } catch (e) {}
        document.querySelectorAll("#viewtoggle .vbtn").forEach((x) => x.classList.toggle("active", x === b));
        render();
      });
    });
    // sticky-header shadow + back-to-top visibility on scroll
    const controls = document.querySelector(".controls");
    const toTop = document.getElementById("to-top");
    const toBottom = document.getElementById("to-bottom");
    const onScroll = () => {
      const y = window.scrollY;
      const doc = document.documentElement;
      const remaining = doc.scrollHeight - (y + window.innerHeight);
      if (controls) controls.classList.toggle("scrolled", y > 140);
      if (toTop) toTop.classList.toggle("show", y > 500);
      // show "jump to bottom" only when the page is long and we're not already near the bottom
      if (toBottom) toBottom.classList.toggle("show", doc.scrollHeight > window.innerHeight + 600 && remaining > 500);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    if (toTop) toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    if (toBottom) toBottom.addEventListener("click", () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }));
    onScroll();
    // modal close
    const back = document.getElementById("modal-back");
    back.addEventListener("click", (e) => { if (e.target === back) closeModal(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
  }

  function resetAll() {
    Object.assign(state, { q: "", source: "all", region: "all", caste: "any", level: "all", sort: "name", groupBy: "none", includeOpenToAll: false });
    state.groups.clear();
    document.getElementById("search").value = "";
    ["f-region", "f-caste", "f-level", "f-sort", "f-group"].forEach((id) => { const s = document.getElementById(id); if (s) s.selectedIndex = 0; });
    { const o = document.getElementById("f-openall"); if (o) o.checked = false; }
    { const w = document.getElementById("f-openall-wrap"); if (w) w.style.display = "none"; }
    document.querySelectorAll("#group-chips .chip.active").forEach((c) => c.classList.remove("active"));
    document.querySelectorAll("#quickpick .qp").forEach((b) => b.classList.toggle("active", b.dataset.v === "any"));
    document.querySelectorAll("#level-chips .chip").forEach((b) => b.classList.toggle("active", b.dataset.lv === "all"));
    document.querySelectorAll("#source-chips .chip").forEach((b) => b.classList.toggle("active", b.dataset.src === "all"));
    render();
  }

  // ---------- filtering ----------
  function matches(s) {
    if (state.source !== "all" && s.govLevel !== state.source) return false;
    if (state.region === "allindia") { if (!s.states.includes("All India")) return false; }
    // a specific state shows ONLY that state's own scholarships (central/All-India ones are excluded)
    else if (state.region !== "all" && !s.states.includes(state.region)) return false;
    if (state.level !== "all" && !s.studyLevels.includes(state.level)) return false;
    // INCLUSIVE caste logic: a category student also sees every open-to-all scholarship
    if (state.caste !== "any") {
      if (state.includeOpenToAll) { if (!(s.openToAll || s.categories.includes(state.caste))) return false; }
      else if (!s.categories.includes(state.caste)) return false;   // category-specific only
    }
    // optional group chips: scheme must carry at least one selected group
    if (state.groups.size && !s.categories.some((c) => state.groups.has(c))) return false;
    if (state._qtokens && state._qtokens.length) {
      for (const qt of state._qtokens) if (!tokenHit(qt, s._idx)) return false; // every query word must match (any order)
    }
    return true;
  }

  function sortItems(arr) {
    const by = state.sort;
    const cmp = {
      name: (a, b) => a.name.localeCompare(b.name),
      provider: (a, b) => a.provider.localeCompare(b.provider) || a.name.localeCompare(b.name),
      gov: (a, b) => a.govLevel.localeCompare(b.govLevel) || a.name.localeCompare(b.name),
    }[by];
    return arr.slice().sort(cmp);
  }

  function groupKey(s) {
    switch (state.groupBy) {
      case "category": return s.openToAll ? "Open to All" : (s.categories[0] || "Other");
      case "state": return s.states.includes("All India") ? "All India (Central)" : s.states[0];
      case "provider": return s.provider;
      case "gov": return s.govLevel === "central" ? "Central Government" : "State Government";
      default: return null;
    }
  }

  // ---------- render ----------
  function render() {
    state._qtokens = norm(state.q).trim().split(" ").filter((t) => t && !STOP.has(t)); // tokenize query once per render
    const res = sortItems(DATA.filter(matches));
    // live result count
    document.getElementById("count").innerHTML =
      `<b>${res.length}</b> scholarship${res.length === 1 ? "" : "s"}` +
      (state.q ? ` matching “${escapeHtml(state.q.trim())}”` : "") +
      (state.caste !== "any" ? ` for ${state.caste === "General" ? "General/open" : state.caste} students` : "");
    document.getElementById("active").textContent = activeSummary();
    renderSuggestion(res.length);

    const root = document.getElementById("results");
    root.innerHTML = "";
    if (!res.length) {
      if (NO_DATA_SOURCES[state.source]) {
        const lbl = (SOURCE_TYPES.find((t) => t[0] === state.source) || [])[1] || "this source";
        root.innerHTML = `<div class="empty">📭 Scholarships from <strong>${lbl}</strong> will be uploaded/updated shortly — please check back soon.</div>`;
      } else {
        root.innerHTML = '<div class="empty">No scholarships match these filters. Try clearing some, or hit Reset.</div>';
      }
      return;
    }

    if (state.groupBy === "none") {
      root.appendChild(grid(res));
    } else {
      const groups = {};
      res.forEach((s) => { const k = groupKey(s); (groups[k] = groups[k] || []).push(s); });
      Object.keys(groups).sort().forEach((k) => {
        // collapsible group: header (arrow + label + count) toggles its own body; all start collapsed
        const head = document.createElement("button");
        head.type = "button";
        head.className = "group-title collapsible";
        head.setAttribute("aria-expanded", "false");
        head.innerHTML = `<span class="grp-arrow" aria-hidden="true">▸</span><span class="grp-label">${escapeHtml(k)}</span><span class="grp-count">${groups[k].length}</span>`;
        const body = document.createElement("div");
        body.className = "group-body";
        body.hidden = true;
        body.appendChild(grid(groups[k]));
        head.addEventListener("click", () => {
          const opening = body.hidden;
          body.hidden = !opening;
          head.classList.toggle("open", opening);
          head.setAttribute("aria-expanded", opening ? "true" : "false");
        });
        root.appendChild(head);
        root.appendChild(body);
      });
    }
  }

  function renderSuggestion(resultCount) {
    const box = document.getElementById("suggest");
    if (!box) return;
    const sug = state.q ? suggestQuery() : null;
    if (sug && sug !== state._qtokens.join(" ")) {
      box.innerHTML = (resultCount ? "" : "No exact matches. ") + `Did you mean <a href="#" id="sug-link">${escapeHtml(sug)}</a>?`;
      box.style.display = "block";
      box.querySelector("#sug-link").addEventListener("click", (e) => {
        e.preventDefault();
        document.getElementById("search").value = sug;
        state.q = sug; render();
      });
    } else { box.style.display = "none"; box.innerHTML = ""; }
  }

  function activeSummary() {
    const parts = [];
    if (state.source !== "all") parts.push((SOURCE_TYPES.find((t) => t[0] === state.source) || [])[1] || state.source);
    if (state.region !== "all") parts.push(state.region);
    if (state.caste !== "any") parts.push(state.caste);
    if (state.level !== "all") parts.push(state.level);
    state.groups.forEach((g) => parts.push(g));
    if (state.q) parts.push(`“${state.q}”`);
    return parts.length ? "Filters: " + parts.join(" · ") : "Showing all";
  }

  function grid(items) {
    const g = document.createElement("div"); g.className = "grid view-" + (state.view || "cards");
    items.forEach((s, i) => {
      const c = card(s);
      c.style.setProperty("--d", Math.min(i, 14) * 35); // staggered fade-in, capped
      g.appendChild(c);
    });
    return g;
  }

  function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

  function card(s) {
    const c = el("div", "card " + (s.govLevel === "central" ? "lc-central" : "lc-state"));
    c.appendChild(el("h3", null, s.name));
    c.appendChild(el("div", "provider", s.provider));

    const badges = el("div", "badges");
    badges.appendChild(el("span", "badge " + (s.govLevel === "central" ? "b-central" : "b-state"),
      s.govLevel === "central" ? "🇮🇳 Central" : "📍 " + (s.states[0] || "State")));
    if (s.openToAll) badges.appendChild(el("span", "badge b-open", "✓ Open to All"));
    s.categories.slice(0, 4).forEach((cat) => badges.appendChild(el("span", catClass(cat), cat)));
    c.appendChild(badges);


    // key details as bullet points, visible right on the card
    const ul = el("ul", "card-list");
    const li = (icon, html, cls) => {
      const e = el("li");
      e.innerHTML = `<span class="ci">${icon}</span><span class="${cls || ""}">${html}</span>`;
      return e;
    };
    if (s.eligibility) ul.appendChild(li("✅", "<strong>Eligibility:</strong> " + escapeHtml(truncate(s.eligibility, 115))));
    if (s.amount) ul.appendChild(li("💰", "<strong>Benefit:</strong> " + escapeHtml(truncate(s.amount, 90))));
    if (s.incomeLimitINR) ul.appendChild(li("💵", "<strong>Income ≤</strong> ₹" + Number(s.incomeLimitINR).toLocaleString("en-IN") + "/yr"));
    if (s.lastDate) {
      ul.appendChild(li("📅", "<strong>Last date:</strong> " + escapeHtml(s.lastDate), "dl ok"));
      ul.appendChild(li("ℹ️", "<span class='dl-note'>Check official portal for confirmation.</span>"));
    } else if (s.estPeriod) {
      ul.appendChild(li("📅", "<strong>Last date (est.):</strong> " + escapeHtml(s.estPeriod), "dl"));
      ul.appendChild(li("ℹ️", "<span class='dl-note'>Estimated window — check official portal for confirmation.</span>"));
    } else {
      ul.appendChild(li("📅", "<strong>Last date:</strong> Check official portal", "dl"));
    }
    c.appendChild(ul);

    const foot = el("div", "cardfoot");
    const btns = el("div", "cardbtns");
    const det = el("button", "details", "Details"); det.addEventListener("click", () => openModal(s)); btns.appendChild(det);
    if (s.applicationLink) {
      const a = el("a", "apply", "Apply ↗"); a.href = s.applicationLink; a.target = "_blank"; a.rel = "noopener";
      btns.appendChild(a);
    } else {
      const a = el("span", "apply", "Closed"); a.setAttribute("aria-disabled", "true"); btns.appendChild(a);
    }
    foot.appendChild(btns);
    c.appendChild(foot);
    return c;
  }

  function truncate(t, n) { t = t || ""; return t.length > n ? t.slice(0, n - 1) + "…" : t; }

  // ---------- modal ----------
  function openModal(s) {
    const m = document.getElementById("modal");
    const categories = (s.openToAll ? "Open to all categories" : "") +
      (s.categories.length ? (s.openToAll ? " — also tagged: " : "") + s.categories.join(", ") : "");
    // ordered as requested: category, benefits, eligibility, last date, then everything else.
    // [emoji, label, value, skipIfEmpty]
    const rows = [
      ["🏷", "Category", categories, false],
      ["💰", "Benefits", s.amount, false],
      ["✅", "Eligibility", s.eligibility, false],
      ["📅", "Last date to apply", s.lastDate ? s.lastDate : "Changes yearly — check the official portal", false],
      ["💵", "Income limit", s.incomeLimitINR ? "₹" + Number(s.incomeLimitINR).toLocaleString("en-IN") + " per year" : "Not specified / no income bar", false],
      ["🎓", "Study level", s.studyLevels.join(", "), true],
      ["👤", "Gender", s.gender && s.gender !== "All" ? s.gender + " only" : "All genders", false],
      ["📍", "Applicable in", s.states.join(", "), true],
      ["🏛", "Offered by", s.provider + " (" + (s.govLevel === "central" ? "Central Govt" : "State Govt") + ")", false],
      ["🗓", "Application window", s.applicationWindow, true],
      ["📆", "Academic year", s.academicYear, true],
      ["📝", "Other details", s.notes, true],
    ];
    const bullets = rows
      .filter(([, , v, skip]) => !(skip && (!v || v === "—")))
      .map(([icon, label, v]) => `<li><span class="di">${icon}</span><span><strong>${label}:</strong> ${escapeHtml(v || "—")}</span></li>`)
      .join("");
    const srcs = (s.sourceUrls || []).map((u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`).join("<br>");
    m.innerHTML =
      `<button class="x" aria-label="Close">×</button>` +
      `<h2>${escapeHtml(s.name)}</h2>` +
      `<div class="modal-badges badges"></div>` +
      `<ul class="detail-list">${bullets}</ul>` +
      (srcs ? `<div class="sources"><strong>${s.verified ? "✔ Official sources (verified):" : "⚠ Listed via secondary source — please confirm details on the official portal:"}</strong><br>${srcs}</div>` : "") +
      `<div class="modal-actions">` +
      (s.applicationLink ? `<a class="apply" href="${s.applicationLink}" target="_blank" rel="noopener">Go to official application portal ↗</a>` : `<span class="apply" aria-disabled="true">Applications closed</span>`) +
      `<button class="details" id="m-close">Close</button></div>`;
    // colour badges row
    const bb = m.querySelector(".modal-badges");
    bb.appendChild(el("span", "badge " + (s.govLevel === "central" ? "b-central" : "b-state"), s.govLevel === "central" ? "🇮🇳 Central" : "📍 " + (s.states[0] || "State")));
    if (s.openToAll) bb.appendChild(el("span", "badge b-open", "✓ Open to All"));
    s.categories.forEach((cat) => bb.appendChild(el("span", catClass(cat), cat)));
    m.querySelector(".x").addEventListener("click", closeModal);
    m.querySelector("#m-close").addEventListener("click", closeModal);
    document.getElementById("modal-back").classList.add("open");
    document.body.classList.add("modal-open"); // lock background scroll
    if (location.hash.slice(1) !== s.id) history.replaceState(null, "", "#" + s.id);
  }
  function closeModal() {
    document.getElementById("modal-back").classList.remove("open");
    document.body.classList.remove("modal-open");
    if (location.hash) history.replaceState(null, "", location.pathname);
  }

  function escapeHtml(t) { return String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
})();
console.log("%c🎓 VC-UDAAN — built by Vela","color:#6d5efc;font-weight:700;font-size:13px");
