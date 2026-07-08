/* ✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦
   VC-UDAAN — Vice-Chancellor Unified Digital Access for Academic Nurturing
   Designed & built by VELA · 2026
   "So that no deserving student misses a scholarship."
   psst — you found the easter egg. 👋
   ✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦ */
/* CURAJ admin dashboard — calls the locked admin_dashboard() RPC (password verified server-side).
   role 'full' = stats + roster + CSV;  role 'stats' = aggregate stats only (no PII). */
(function () {
  "use strict";
  const SUPA_URL = "https://qvoaygvtnyjsfevhyeip.supabase.co";
  const SUPA_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF2b2F5Z3Z0bnlqc2Zldmh5ZWlwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEwMDA5NTgsImV4cCI6MjA5NjU3Njk1OH0.fBGdkhz2k2rnEAHdmnE9Qrd6yk7eQBH0cyBzpyLU2oo";
  const sb = window.supabase.createClient(SUPA_URL, SUPA_KEY);
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let creds = null;   // kept in memory only (not stored) — refresh re-uses, page reload = re-login
  let lastData = null;
  let lastApps = null;
  let lastSugg = null;

  $("go").addEventListener("click", login);
  $("p").addEventListener("keydown", (e) => { if (e.key === "Enter") login(); });
  $("refresh").addEventListener("click", () => creds && load(creds.u, creds.p, true));
  $("logout").addEventListener("click", () => { creds = null; lastData = null; lastApps = null; lastSugg = null; $("dash").style.display = "none"; $("login").style.display = "block"; $("rolepill").style.display = "none"; $("appsPanel").style.display = "none"; $("suggPanel").style.display = "none"; $("suggDivider").style.display = "none"; $("u").value = $("p").value = ""; });
  $("csv").addEventListener("click", exportCSV);
  $("appscsv").addEventListener("click", exportAppsCSV);
  $("suggcsv").addEventListener("click", exportSuggestions);
  $("delsel").addEventListener("click", () => confirmDelete(selectedEnrollments()));

  // roster sort / group state (client-side; no re-fetch)
  let rosterRows = [];
  let rsSortKey = "enrollment", rsAsc = true, rsGroupKey = "none";
  $("rsSort").addEventListener("change", (e) => { rsSortKey = e.target.value; renderRoster(); });
  $("rsGroup").addEventListener("change", (e) => { rsGroupKey = e.target.value; renderRoster(); });
  $("rsDir").addEventListener("click", () => { rsAsc = !rsAsc; $("rsDir").textContent = rsAsc ? "▲ Asc" : "▼ Desc"; renderRoster(); });

  function selectedEnrollments() {
    return Array.from(document.querySelectorAll("#roster .rsChk:checked")).map((c) => c.dataset.enr);
  }
  function updateDelBtn() {
    const n = selectedEnrollments().length, b = $("delsel");
    b.style.display = n ? "inline-block" : "none";
    b.textContent = `🗑 Delete selected (${n})`;
  }
  // soft-delete (single or batch). Re-prompts for the admin password.
  function confirmDelete(enrollments) {
    if (!enrollments || !enrollments.length) return;
    const back = $("hist-back"), box = $("hist");
    const many = enrollments.length > 1;
    box.innerHTML = `<button class="histx" id="histx">×</button>
      <h3>Delete ${enrollments.length} student${many ? "s" : ""}?</h3>
      <input id="delpw" type="password" placeholder="Admin password" autocomplete="current-password" style="width:100%;margin-top:10px" />
      <div class="err" id="delerr" style="margin-top:6px"></div>
      <button class="btn" id="delgo" style="background:#ef5350;margin-top:12px">Delete</button>`;
    back.style.display = "flex";
    $("histx").onclick = () => { back.style.display = "none"; };
    $("delpw").focus();
    $("delgo").onclick = async () => {
      const pw = $("delpw").value;
      if (!pw) { $("delerr").textContent = "Enter your password."; return; }
      $("delgo").disabled = true; $("delgo").textContent = "Deleting…";
      const { data, error } = await sb.rpc("admin_delete_students", { p_user: creds.u, p_pass: pw, p_enrollments: enrollments });
      if (error || !data || !data.ok) {
        $("delgo").disabled = false; $("delgo").textContent = "Delete";
        $("delerr").textContent = (data && data.error === "bad_password") ? "Incorrect password." : (data && data.error === "forbidden") ? "Not allowed for this admin role." : "Couldn't delete. Try again.";
        return;
      }
      back.style.display = "none";
      load(creds.u, creds.p, true);   // refresh roster + stats (archived now hidden)
    };
  }

  async function login() { load($("u").value.trim(), $("p").value, false); }

  async function load(u, p, silent) {
    if (!u || !p) return err("Enter username and password.");
    $("go").disabled = true; $("go").textContent = "Checking…";
    const { data, error } = await sb.rpc("admin_dashboard", { p_user: u, p_pass: p });
    $("go").disabled = false; $("go").textContent = "Sign in";
    if (error) return err("Could not reach the server. Try again.");
    if (!data || !data.ok) return err(data && data.error === "locked" ? "Too many attempts — this account is locked for ~15 minutes." : "Invalid username or password.");
    creds = { u, p }; lastData = data;
    $("err").textContent = "";
    render(data);
  }

  function err(m) { $("err").textContent = m; }

  function render(data) {
    $("login").style.display = "none";
    $("dash").style.display = "block";
    const full = data.role === "full";
    $("rolepill").style.display = "inline-block";
    $("rolepill").textContent = full ? "Full access" : "Stats only";
    $("rolenote").textContent = full
      ? "You have full access: aggregate stats + the complete student roster."
      : "Stats-only view: aggregate numbers without individual student details.";
    const s = data.stats;
    // cards
    $("cards").innerHTML = [
      ["Total students", s.total], ["Total logins", s.total_logins ?? 0], ["Today", s.today], ["This week", s.this_week], ["This month", s.this_month],
    ].map(([l, n]) => `<div class="card"><div class="n">${n}</div><div class="l">${l}</div></div>`).join("");
    // bar charts (pure CSS — no dependency)
    bars("trend", (s.last_14 || []).map((x) => [x.d.slice(5), x.c]));
    bars("prog", Object.entries(s.by_program || {}).sort((a, b) => b[1] - a[1]));
    bars("year", Object.entries(s.by_year || {}).sort());
    bars("ctype", Object.entries(s.by_category || {}).sort((a, b) => b[1] - a[1]));
    bars("gender", Object.entries(s.by_gender || {}).sort((a, b) => b[1] - a[1]));
    // roster (full only)
    $("rosterPanel").style.display = full ? "block" : "none";
    $("csv").style.display = full ? "inline-block" : "none";
    if (full) {
      rosterRows = data.students || [];
      renderRoster();
    }
    if (full) { loadApplications(); loadSuggestions(); } else { $("appsPanel").style.display = "none"; $("suggPanel").style.display = "none"; $("suggDivider").style.display = "none"; }
  }

  // builds the roster table from rosterRows, applying the current sort + grouping (client-side)
  function renderRoster() {
    const tbl = $("roster");
    if (!tbl) return;
    const dash = (v) => (v == null || v === "") ? "—" : esc(v);
    const COLS = 23;

    const incomeBand = (v) => {
      if (v == null || v === "") return "Income not provided";
      v = Number(v);
      if (v < 100000) return "Below ₹1,00,000";
      if (v < 250000) return "₹1,00,000 – ₹2,50,000";
      if (v < 500000) return "₹2,50,000 – ₹5,00,000";
      if (v < 800000) return "₹5,00,000 – ₹8,00,000";
      return "₹8,00,000 and above";
    };
    const INCOME_ORDER = ["Below ₹1,00,000", "₹1,00,000 – ₹2,50,000", "₹2,50,000 – ₹5,00,000", "₹5,00,000 – ₹8,00,000", "₹8,00,000 and above", "Income not provided"];

    // sort
    const sortVal = (r) => {
      if (rsSortKey === "income") return r.income == null || r.income === "" ? -Infinity : Number(r.income);
      if (rsSortKey === "logins") return r.logins || 0;
      if (rsSortKey === "joined") return r.joined ? new Date(r.joined).getTime() : 0;
      if (rsSortKey === "semester") { const n = parseInt(r.semester, 10); return isNaN(n) ? -Infinity : n; }
      return String(r[rsSortKey] == null ? "" : r[rsSortKey]).toLowerCase();
    };
    const rows = rosterRows.slice().sort((a, b) => {
      const x = sortVal(a), y = sortVal(b), c = x < y ? -1 : x > y ? 1 : 0;
      return rsAsc ? c : -c;
    });

    let idx = 0;
    const rowHtml = (r) => { idx++; return `<tr><td><input type="checkbox" class="rsChk" data-enr="${esc(r.enrollment)}"></td><td>${idx}</td><td>${esc(r.enrollment)}</td><td>${dash(r.name)}</td><td>${dash(r.father)}</td><td>${dash(r.father_occupation)}</td><td>${dash(r.mother)}</td>`
      + `<td>${r.income != null && r.income !== "" ? "₹" + esc(Number(r.income).toLocaleString("en-IN")) : "—"}</td>`
      + `<td>${dash(r.department)}</td><td>${dash(r.program)}</td><td>${dash(r.semester)}</td><td>${dash(r.category)}</td><td>${r.pwd ? "Yes" : "No"}</td><td>${dash(r.gender)}</td><td>${dash(r.dob)}</td><td>${dash(r.state)}</td><td>${dash(r.address)}</td><td>${esc(r.contact)}</td><td>${dash(r.mobile)}</td><td>${esc(fmt(r.joined))}</td>`
      + `<td style="text-align:center;font-weight:700">${r.logins || 0}</td><td>${esc(fmt(r.last_login) || "—")}</td>`
      + `<td style="white-space:nowrap">${(r.logins > 0) ? `<button class="btn sm ghost histbtn" data-enr="${esc(r.enrollment)}">View</button> ` : ""}<button class="btn sm rowdel" data-enr="${esc(r.enrollment)}" title="Delete" style="background:#ef5350;padding:6px 9px">🗑</button></td></tr>`; };

    const header = "<tr><th><input type='checkbox' id='rsAll' title='Select all'></th><th>#</th><th>Enrolment</th><th>Name</th><th>Father</th><th>Father's occ.</th><th>Mother</th><th>Yearly income</th><th>Department</th><th>Program</th><th>Sem</th><th>Category</th><th>PwD</th><th>Gender</th><th>DOB</th><th>State</th><th>Address</th><th>Email</th><th>Mobile</th><th>Joined</th><th>Logins</th><th>Last login</th><th>Actions</th></tr>";

    let body;
    if (rsGroupKey === "none") {
      body = rows.map(rowHtml).join("");
    } else {
      const groupVal = (r) => {
        if (rsGroupKey === "income") return incomeBand(r.income);
        if (rsGroupKey === "pwd") return r.pwd ? "PwD: Yes" : "PwD: No";
        const v = r[rsGroupKey];
        return (v == null || v === "") ? "— (not given)" : String(v);
      };
      const groups = {};
      rows.forEach((r) => { const k = groupVal(r); (groups[k] = groups[k] || []).push(r); });
      let keys = Object.keys(groups);
      if (rsGroupKey === "income") keys.sort((a, b) => INCOME_ORDER.indexOf(a) - INCOME_ORDER.indexOf(b));
      else keys.sort((a, b) => a.localeCompare(b));
      body = keys.map((k) => {
        const grp = groups[k];
        return `<tr class="grp"><td colspan="${COLS}">${esc(k)} &nbsp;·&nbsp; ${grp.length} student${grp.length === 1 ? "" : "s"}</td></tr>` + grp.map(rowHtml).join("");
      }).join("");
    }

    tbl.innerHTML = header + body;
    tbl.querySelectorAll(".histbtn").forEach((b) => b.addEventListener("click", () => showHistory(b.dataset.enr)));
    tbl.querySelectorAll(".rowdel").forEach((b) => b.addEventListener("click", () => confirmDelete([b.dataset.enr])));
    tbl.querySelectorAll(".rsChk").forEach((c) => c.addEventListener("change", updateDelBtn));
    $("rsAll").addEventListener("change", (e) => { tbl.querySelectorAll(".rsChk").forEach((c) => c.checked = e.target.checked); updateDelBtn(); });
    updateDelBtn();
  }

  async function loadSuggestions() {
    const { data, error } = await sb.rpc("admin_suggestions", { p_user: creds.u, p_pass: creds.p });
    if (error || !data || !data.ok) { $("suggPanel").style.display = "none"; $("suggDivider").style.display = "none"; return; }
    lastSugg = data;
    $("suggDivider").style.display = "block";
    $("suggPanel").style.display = "block";
    $("suggcsv").style.display = (data.items && data.items.length) ? "inline-block" : "none";
    $("suggSummary").textContent = `${data.total} suggestion${data.total === 1 ? "" : "s"} submitted by students`;
    const dash = (v) => (v == null || v === "") ? "—" : esc(v);
    $("suggTable").innerHTML = "<tr><th>#</th><th>Enrolment</th><th>Scholarship suggested</th><th>Provider</th><th>Link / details</th><th>Email</th><th>When</th></tr>" +
      (data.items || []).map((r, i) => `<tr><td>${i + 1}</td><td>${dash(r.enrollment ? String(r.enrollment).toUpperCase() : "")}</td><td>${dash(r.scheme)}</td><td>${dash(r.provider)}</td><td>${dash(r.note)}</td><td>${dash(r.contact)}</td><td>${esc(fmt(r.at))}</td></tr>`).join("");
  }

  function exportSuggestions() {
    if (!lastSugg || !lastSugg.items) return;
    const head = ["Enrolment", "Scholarship suggested", "Provider", "Link / details", "Email", "Submitted at"];
    const rows = lastSugg.items.map((r) => [
      String(r.enrollment || "").toUpperCase(), r.scheme, r.provider, r.note, r.contact, fmt(r.at),
    ]);
    downloadSheet([head, ...rows], "Suggestions", "curaj-scholarship-suggestions");
  }

  async function loadApplications() {
    const { data, error } = await sb.rpc("admin_applications", { p_user: creds.u, p_pass: creds.p });
    if (error || !data || !data.ok) { $("appsPanel").style.display = "none"; return; }
    lastApps = data;
    $("appsPanel").style.display = "block";
    $("appscsv").style.display = (data.items && data.items.length) ? "inline-block" : "none";
    $("appsSummary").textContent = `${data.total} application${data.total === 1 ? "" : "s"} reported · ₹${Number(data.amount_total || 0).toLocaleString("en-IN")} total applied`;
    bars("appStatus", Object.entries(data.by_status || {}).sort((a, b) => b[1] - a[1]));
    bars("appProvider", Object.entries(data.by_provider || {}).sort((a, b) => b[1] - a[1]));
    const dash = (v) => (v == null || v === "") ? "—" : esc(v);
    $("appsTable").innerHTML = "<tr><th>#</th><th>Enrolment</th><th>Student</th><th>Scheme</th><th>Provider</th><th>Ref no.</th><th>Submitted</th><th>Last date</th><th>Status</th><th>Amount</th></tr>" +
      (data.items || []).map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.enrollment)}</td><td>${dash(r.name)}</td><td>${dash(r.scheme)}</td><td>${dash(r.provider)}</td><td>${dash(r.reference)}</td><td>${dash(r.submission_date)}</td><td>${dash(r.last_date)}</td><td>${dash(r.status)}</td><td>${r.amount != null ? "₹" + esc(Number(r.amount).toLocaleString("en-IN")) : "—"}</td></tr>`).join("");
  }

  // Write an array-of-arrays (first row = headers) to a real .xlsx via SheetJS.
  // Falls back to CSV download if the SheetJS CDN didn't load (e.g. offline).
  function downloadSheet(aoa, sheetName, baseName) {
    if (window.XLSX) {
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws["!cols"] = aoa[0].map((_, c) => ({ wch: Math.min(40, Math.max(10, ...aoa.map((row) => String(row[c] == null ? "" : row[c]).length + 2))) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
      XLSX.writeFile(wb, baseName + ".xlsx");
      return;
    }
    const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const csv = aoa.map((row) => row.map(q).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = baseName + ".csv"; a.click();
  }

  function exportAppsCSV() {
    if (!lastApps || !lastApps.items) return;
    const head = ["Enrolment", "Student name", "Scheme", "Provider", "Reference no.", "Submission date", "Last date", "Status", "Amount (₹)"];
    const rows = lastApps.items.map((r) => [
      String(r.enrollment || "").toUpperCase(), r.name, r.scheme, r.provider, r.reference,
      r.submission_date, r.last_date, r.status, r.amount != null ? Number(r.amount) : "",
    ]);
    downloadSheet([head, ...rows], "Applications", "curaj-applications");
  }

  const fmt = (t) => t ? String(t).slice(0, 16).replace("T", " ") : "";

  async function showHistory(enr) {
    if (!creds) return;
    const back = $("hist-back"), box = $("hist");
    box.innerHTML = "<p>Loading…</p>"; back.style.display = "flex";
    const { data, error } = await sb.rpc("student_logins", { p_user: creds.u, p_pass: creds.p, p_enrollment: enr });
    if (error || !data || !data.ok) { box.innerHTML = '<button class="histx" id="histx">×</button><p>Could not load login history.</p>'; }
    else {
      const logs = data.logins || [];
      box.innerHTML = `<button class="histx" id="histx">×</button><h3>Login history — ${esc(enr)}</h3>`
        + `<p style="color:#6b7390;margin:4px 0 10px">${logs.length} login${logs.length === 1 ? "" : "s"} recorded</p>`
        + `<ol class="histlist">${logs.map((t) => `<li>${esc(String(t).slice(0, 19).replace("T", " "))}</li>`).join("") || "<li>No logins yet.</li>"}</ol>`;
    }
    $("histx").onclick = () => { back.style.display = "none"; };
  }

  function bars(id, pairs) {
    if (!pairs.length) { $(id).innerHTML = '<div style="color:#6b7390;font-size:13px">No data yet.</div>'; return; }
    const max = Math.max(...pairs.map((p) => p[1]), 1);
    $(id).innerHTML = pairs.map(([lab, v]) =>
      `<div class="bar"><span class="lab">${esc(lab)}</span><span class="track"><span class="fill" style="width:${(v / max * 100).toFixed(1)}%"></span></span><span class="v">${v}</span></div>`).join("");
  }

  function exportCSV() {
    if (!lastData || !lastData.students) return;
    const head = ["Enrolment", "Name", "Father", "Father's occupation", "Mother", "Yearly income (₹)", "Department", "Program", "Semester", "Category", "PwD", "Gender", "DOB", "State", "Address", "Email", "Mobile", "Joined", "Logins", "Last login"];
    const rows = lastData.students.map((r) => [
      String(r.enrollment || "").toUpperCase(), r.name, r.father, r.father_occupation, r.mother,
      r.income != null ? Number(r.income) : "", r.department, r.program, r.semester, r.category,
      r.pwd ? "Yes" : "No", r.gender, r.dob, r.state, r.address, r.contact, r.mobile, fmt(r.joined), r.logins || 0, fmt(r.last_login),
    ]);
    downloadSheet([head, ...rows], "Student logins", "curaj-student-logins");
  }

  // auto-login when handed off from the main site's login (admin detected there)
  try {
    const auto = JSON.parse(sessionStorage.getItem("curaj-admin-auto") || "null");
    if (auto && auto.u) { sessionStorage.removeItem("curaj-admin-auto"); $("u").value = auto.u; load(auto.u, auto.p, false); }
  } catch (e) {}
})();
