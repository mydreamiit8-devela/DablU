/* ✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦
   VC-UDAAN — Vice-Chancellor Unified Digital Access for Academic Nurturing
   Designed & built by VELA · 2026
   "So that no deserving student misses a scholarship."
   psst — you found the easter egg. 👋
   ✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦✦ */
/* CURAJ — register / login, backed by Supabase (server-side bcrypt; roster never readable by the public key).
   Register: full profile + Email (verified by OTP) + Enrolment + password.  Login: Email or Enrolment + password. */
(function () {
  "use strict";

  const SUPA_URL = "https://qvoaygvtnyjsfevhyeip.supabase.co";
  const SUPA_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF2b2F5Z3Z0bnlqc2Zldmh5ZWlwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEwMDA5NTgsImV4cCI6MjA5NjU3Njk1OH0.fBGdkhz2k2rnEAHdmnE9Qrd6yk7eQBH0cyBzpyLU2oo";
  const sb = (window.supabase && window.supabase.createClient) ? window.supabase.createClient(SUPA_URL, SUPA_KEY) : null;

  // session = UI state only (no secrets); the real auth happens server-side
  const Session = {
    _key: "curaj-session",
    set(o) { localStorage.setItem(this._key, JSON.stringify(o)); },
    clear() { localStorage.removeItem(this._key); },
    current() { try { return JSON.parse(localStorage.getItem(this._key) || "null"); } catch (e) { return null; } },
  };

  const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  // Loose client-side sanity check only (alphanumeric). The REAL gate is server-side:
  // register_request checks the enrolment against the university's valid_enrollments allowlist
  // (covers UG / PG / PhD formats), so unknown numbers can't register.
  const isEnrollment = (v) => /^[a-z0-9]{4,20}$/i.test(v);

  // Registration option lists. Official CURAJ departments (39), sorted by name.
  const DEPARTMENTS = ["Department of Archaeology", "Department of Architecture", "Department of Atmospheric Science", "Department of Biochemistry", "Department of Biomedical Engineering", "Department of Biotechnology", "Department of Chemistry", "Department of Commerce", "Department of Computer Science", "Department of Computer Science and Engineering", "Department of Culture and Media Studies", "Department of Data Science and Analytics", "Department of Economics", "Department of Education", "Department of Electronics and Communication Engineering", "Department of Endangered Languages", "Department of English", "Department of Environmental Science", "Department of Foreign Languages", "Department of Health Sciences", "Department of Hindi", "Department of Hotel and Tourism Management", "Department of Linguistics", "Department of Management", "Department of Mathematics", "Department of Microbiology", "Department of Pharmacy", "Department of Physics", "Department of Public Policy, Law & Governance", "Department of Sanskrit", "Department of Social Work", "Department of Society – Technology Interface", "Department of Sports Biomechanics", "Department of Sports Bioscience", "Department of Sports Psychology", "Department of Statistics", "Department of Theatre and Performing Arts", "Department of Vocational Studies and Skill Development", "Department of Yoga"];
  const GENDERS = ["Male", "Female", "Transgender", "Prefer not to say"];
  const CATEGORIES = ["General", "SC", "ST", "OBC", "MBC", "EWS", "DNT"];
  const INDIAN_STATES = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman & Nicobar Islands", "Chandigarh", "Dadra & Nagar Haveli and Daman & Diu", "Delhi", "Jammu & Kashmir", "Ladakh", "Lakshadweep", "Puducherry"];
  const optionsHtml = (arr, sel) => arr.map((x) => `<option value="${esc(x)}"${x === sel ? " selected" : ""}>${esc(x)}</option>`).join("");
  // like optionsHtml but pre-selects the student's actual value (case-insensitive); if the
  // stored value isn't in the list, it's kept as an extra selected option so it still shows.
  const selOptions = (arr, sel) => {
    const n = (s) => String(s == null ? "" : s).trim().toLowerCase();
    const has = sel && arr.some((x) => n(x) === n(sel));
    let out = arr.map((x) => `<option value="${esc(x)}"${n(x) === n(sel) ? " selected" : ""}>${esc(x)}</option>`).join("");
    if (sel && !has) out = `<option value="${esc(sel)}" selected>${esc(sel)}</option>` + out;
    return out;
  };
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (id) => document.getElementById(id);
  const norm = (v) => v.trim().toLowerCase();

  const back = $("auth-back"), modal = $("auth-modal");
  function open(html) { modal.innerHTML = html; back.classList.add("open"); document.body.classList.add("modal-open"); }
  function close() { back.classList.remove("open"); document.body.classList.remove("modal-open"); modal.innerHTML = ""; }
  back.addEventListener("click", (e) => { if (e.target === back) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  const err = (id, m) => { const e = $(id); if (e) e.textContent = m; };
  const shell = (title, body) => `<button class="x" id="auth-x" aria-label="Close">×</button><h2>${title}</h2>${body}`;
  function busy(btn, on) { btn.disabled = on; btn.textContent = on ? "Please wait…" : btn.dataset.label; }

  // "Resend code" control with an ESCALATING cooldown — each successive resend
  // makes the next wait longer (1m → 2m → 3m → 5m, then holds at 5m).
  // `send()` re-calls the relevant *_request RPC and resolves to { data, error }.
  const RESEND_COOLDOWNS = [60, 120, 180, 300];
  function attachResend(hostId, send) {
    const host = $(hostId);
    if (!host) return;
    host.innerHTML = `<button type="button" class="resend-btn" disabled>Resend code</button> <span class="resend-status" aria-live="polite"></span>`;
    const btn = host.querySelector(".resend-btn"), status = host.querySelector(".resend-status");
    let attempt = 0, timer = null;
    const fmt = (s) => s >= 60 ? `${Math.floor(s / 60)}m ${s % 60 ? (s % 60) + "s" : ""}`.trim() : `${s}s`;
    function cooldown(secs) {
      let left = secs; btn.disabled = true;
      status.textContent = `You can resend in ${fmt(left)}`;
      clearInterval(timer);
      timer = setInterval(() => {
        left--;
        if (left <= 0) { clearInterval(timer); timer = null; btn.disabled = false; status.textContent = "Didn't get the code?"; }
        else status.textContent = `You can resend in ${fmt(left)}`;
      }, 1000);
    }
    btn.onclick = async () => {
      const off = offline(); if (off) { status.textContent = off; return; }
      btn.disabled = true; status.textContent = "Sending a new code…";
      let res; try { res = await send(); } catch (e) { res = { error: e }; }
      if (!res || res.error || !res.data || !res.data.ok) {
        const code = res && res.data && res.data.error;
        status.textContent = code === "too_many" ? "Too many requests — please wait a bit." : "Couldn't resend. Please try again shortly.";
        btn.disabled = false; return;
      }
      status.textContent = "✓ A new code has been sent." + (res.data.dev_code ? ` (demo: ${res.data.dev_code})` : "");
      const wait = RESEND_COOLDOWNS[Math.min(attempt, RESEND_COOLDOWNS.length - 1)];
      attempt++;
      setTimeout(() => cooldown(wait), 1200);
    };
    // first resend is allowed only after the initial (shortest) cooldown
    cooldown(RESEND_COOLDOWNS[0]);
  }

  function offline() {
    return !sb ? "Sign-in needs an internet connection (couldn't reach the server). Please try again online." : null;
  }

  // ---------------- header ----------------
  function renderAuthArea() {
    const area = $("auth-area"); if (!area) return;
    const u = Session.current();
    if (u) {
      const who = u.enrollment ? esc(String(u.enrollment).toUpperCase()) : esc(u.contact);
      area.innerHTML = `<div class="auth-user"><div class="auth-toprow"><span class="hi">👋 ${who}</span><button class="auth-btn ghost" id="suggest-btn">💡 Suggestions</button><button class="auth-btn ghost" id="settings-btn">⚙ Settings</button></div><button class="apps-cta" id="apps-btn"><span class="ab-t">📝 My applications</span><span class="ab-s">(Please fill scholarship details, if you have submitted earlier)</span></button></div>`;
      { const nb = $("apps-note-bar"); if (nb) nb.innerHTML = ""; }
      $("apps-btn").addEventListener("click", showApplications);
      $("settings-btn").addEventListener("click", showSettings);
      $("suggest-btn").addEventListener("click", showSuggestion);
    } else {
      area.innerHTML = `<button class="auth-btn" id="auth-open">Sign in / Register</button>`;
      $("auth-open").addEventListener("click", showLogin);
      { const nb = $("apps-note-bar"); if (nb) nb.innerHTML = ""; }
    }
  }

  // ---------------- settings (edit profile + log out) ----------------
  function showSettings() {
    if (!Session.current()) return showLogin();
    open(shell("⚙ Settings", `
      <p class="auth-sub">Manage your account.</p>
      <div class="set-menu">
        <button class="apply" id="set-view" data-label="View profile">👤 View profile</button>
        <button class="details" id="set-logout" data-label="Log out">↩ Log out</button>
      </div>`));
    $("auth-x").onclick = close;
    $("set-view").onclick = () => showViewProfile();
    $("set-logout").onclick = () => { Session.clear(); close(); renderAuthArea(); applyGate(); };
  }

  // ---------------- view profile (read-only) → edit ----------------
  function showViewProfile() {
    const u = Session.current(); if (!u) return showLogin();
    open(shell("👤 View profile", `
      <p class="auth-sub">For your security, please confirm your password to view your details.</p>
      <form id="vp-auth" class="auth-form" autocomplete="off">
        <label>Current password<input id="vp-pw" type="password" required placeholder="Your password" /></label>
        <div class="auth-err" id="vp-err"></div>
        <button class="apply auth-submit" type="submit" data-label="View profile">View profile</button>
      </form>`));
    $("auth-x").onclick = close;
    $("vp-auth").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("vp-err", off);
      const pw = $("vp-pw").value, btn = e.submitter || $("vp-auth").querySelector("button"); busy(btn, true);
      const { data, error } = await sb.rpc("get_profile", { p_contact: u.contact, p_password: pw });
      busy(btn, false);
      if (error) return err("vp-err", "Something went wrong. Please try again.");
      if (!data.ok) return err("vp-err", data.error === "locked" ? "Too many attempts — locked for ~15 minutes." : "Incorrect password.");
      viewProfileCard(u, pw, data.profile || {});
    };
  }

  function viewProfileCard(u, pw, p) {
    const row = (k, v) => `<div class="vp-row"><span class="vp-k">${k}</span><span class="vp-v">${esc(v != null && v !== "" ? v : "—")}</span></div>`;
    open(shell("👤 My profile", `
      <div class="vp-list">
        ${row("Enrolment number", String(p.enrollment || u.enrollment || "").toUpperCase())}
        ${row("Full name", p.name)}
        ${row("Email address", p.contact || u.contact)}
        ${row("Mobile number", p.mobile)}
        ${row("Father's name", p.father)}
        ${row("Mother's name", p.mother)}
        ${row("Father's occupation", p.father_occupation)}
        ${row("Family's yearly income (₹)", p.income != null ? Number(p.income).toLocaleString("en-IN") : "")}
        ${row("Department", p.department)}
        ${row("Program level", p.program)}
        ${row("Current semester", p.semester)}
        ${row("Home address", p.address)}
        ${row("State", p.state)}
        ${row("Date of birth", p.dob)}
        ${row("Gender", p.gender)}
        ${row("Category", p.category)}
        ${row("Person with disability (PwD)", p.pwd ? "Yes" : "No")}
      </div>
      <button class="apply auth-submit" id="vp-edit" data-label="Edit profile" style="margin-top:14px">✏️ Edit profile</button>`));
    $("auth-x").onclick = close;
    $("vp-edit").onclick = () => profileForm(u, pw, p);
  }

  // ---------------- change email (OTP-verified, from Edit profile) ----------------
  function showChangeEmail(u, pw) {
    open(shell("✉️ Change email", `
      <p class="auth-sub">Enter a new email address. We'll send a 6-digit OTP to verify it before it's saved as your login email.</p>
      <form id="ce-form" class="auth-form" autocomplete="off">
        <label>New email address<input id="ce-new" type="email" required placeholder="you@example.com" /></label>
        <div class="auth-err" id="ce-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Send OTP">Send OTP to new email</button>
      </form>`));
    $("auth-x").onclick = close;
    $("ce-form").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("ce-err", off);
      const ne = $("ce-new").value.trim();
      if (!isEmail(ne)) return err("ce-err", "Please enter a valid email address.");
      const btn = e.submitter || $("ce-form").querySelector("button"); busy(btn, true);
      const { data, error } = await sb.rpc("email_change_request", { p_contact: u.contact, p_password: pw, p_new_email: ne });
      busy(btn, false);
      if (error) return err("ce-err", "Something went wrong. Please try again.");
      if (!data.ok) {
        const m = { wrong_password: "Your password is incorrect.", same_email: "That's already your email address.", email_taken: "That email is already used by another account.", bad_email: "Please enter a valid email address.", no_account: "Account not found." }[data.error] || "Couldn't send the OTP. Please try again.";
        return err("ce-err", m);
      }
      changeEmailOtpStep(u, ne, data.masked, data.dev_code, pw);
    };
  }

  function changeEmailOtpStep(u, newEmail, masked, devCode, pw) {
    open(shell("✉️ Verify new email", `
      <p class="auth-sub">We've sent a 6-digit code to <strong>${esc(masked)}</strong>. It expires in 10 minutes.</p>
      ${devCode ? `<p class="auth-demo-otp">Demo mode — your code is <code>${esc(devCode)}</code></p>` : ``}
      <form id="cv-form" class="auth-form">
        <label>6-digit code<input id="cv-code" type="text" inputmode="numeric" maxlength="6" required /></label>
        <div class="auth-err" id="cv-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Verify & update email">Verify &amp; update email</button>
      </form>
      <div class="resend-line" id="cv-resend2"></div>
      <div class="auth-links"><a href="#" id="cv-resend">← Use a different email</a></div>`));
    $("auth-x").onclick = close;
    $("cv-resend").onclick = (e) => { e.preventDefault(); showChangeEmail(u, pw); };
    attachResend("cv-resend2", () => sb.rpc("email_change_request", { p_contact: u.contact, p_password: pw, p_new_email: newEmail }));
    $("cv-form").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("cv-err", off);
      const code = $("cv-code").value.trim();
      const btn = e.submitter || $("cv-form").querySelector("button"); busy(btn, true);
      const { data, error } = await sb.rpc("email_change_verify", { p_contact: u.contact, p_new_email: newEmail, p_code: code });
      busy(btn, false);
      if (error) return err("cv-err", "Something went wrong. Please try again.");
      if (!data.ok) {
        const m = { bad_code: "Incorrect code.", expired: "This code expired — please start again.", too_many: "Too many attempts — please start again.", no_pending: "Please start the email change again.", email_taken: "That email was just taken by another account." }[data.error] || "Verification failed.";
        return err("cv-err", m);
      }
      Session.set({ contact: data.contact, enrollment: u.enrollment });
      open(shell("✅ Email updated", `<p class="auth-sub">Your login email is now <strong>${esc(data.contact)}</strong>. Use it to log in from next time.</p>
        <div class="auth-links"><a href="#" id="cv-done">Done</a></div>`));
      $("auth-x").onclick = close;
      $("cv-done").onclick = (ev) => { ev.preventDefault(); close(); renderAuthArea(); };
    };
  }

  // ---------------- suggest a scholarship we may have missed ----------------
  function showSuggestion() {
    const u = Session.current(); if (!u) return showLogin();
    open(shell("💡 Suggest a scholarship", `
      <form id="sg-form" class="auth-form" autocomplete="off">
        <label>Scholarship name<input id="sg-name" type="text" required placeholder="e.g. XYZ Foundation Merit Scholarship" /></label>
        <label>Provider / organisation<input id="sg-prov" type="text" placeholder="Who offers it?" /></label>
        <label>Link or any details<textarea id="sg-note" rows="2" placeholder="Official website link or anything that helps us find it"></textarea></label>
        <div class="auth-err" id="sg-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Submit suggestion">Submit suggestion</button>
      </form>`));
    $("auth-x").onclick = close;
    $("sg-form").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("sg-err", off);
      const name = $("sg-name").value.trim(), prov = $("sg-prov").value.trim(), note = $("sg-note").value.trim();
      if (name.length < 3) return err("sg-err", "Please enter the scholarship name (at least 3 characters).");
      const btn = e.submitter || $("sg-form").querySelector("button"); busy(btn, true);
      const { data, error } = await sb.rpc("add_suggestion", { p_contact: u.contact, p_scheme: name, p_provider: prov, p_note: note });
      busy(btn, false);
      if (error || !data || !data.ok) return err("sg-err", "Couldn't submit right now. Please try again.");
      open(shell("Thank you! 🙏", `<p class="auth-sub">Your suggestion — <strong>${esc(name)}</strong> — has been received. We'll review it for the directory.</p>
        <div class="auth-links"><a href="#" id="sg-again">Suggest another</a></div>`));
      $("auth-x").onclick = close;
      $("sg-again").onclick = (ev) => { ev.preventDefault(); showSuggestion(); };
    };
  }

  // ---------------- help / contact ----------------
  const SUPPORT_EMAIL = "curajsupport@gmail.com";
  // small contact popup; `back` is an optional fn to return to the previous screen
  function showHelp(back) {
    open(shell("Need help?", `
      <p class="auth-sub">Having trouble registering or signing in? Reach out to us and we'll help you out.</p>
      <div class="help-contact">
        <span class="help-label">📧 Email us at</span>
        <a class="help-email" href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>
      </div>
      <a class="apply auth-submit" href="mailto:${SUPPORT_EMAIL}" style="margin-top:14px;text-align:center;text-decoration:none;display:block">✉️ Send us an email</a>
      ${back ? '<div class="auth-links"><a href="#" id="help-back">← Back</a></div>' : ""}`));
    $("auth-x").onclick = close;
    if (back) $("help-back").onclick = (e) => { e.preventDefault(); back(); };
  }

  // ---------------- login ----------------
  function showLogin() {
    open(shell("Welcome back", `
      <form id="login-form" class="auth-form" autocomplete="on">
        <label>Email or enrolment number<input id="li-id" type="text" required placeholder="Email or enrolment number" /></label>
        <label>Password<input id="li-pw" type="password" required placeholder="Your password" /></label>
        <div class="auth-err" id="li-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Log in">Log in</button>
      </form>
      <div class="auth-links">
        <a href="#" id="to-forgot">Forgot password?</a>
        <span>New here? <a href="#" id="to-register">Create an account</a></span>
        <a href="admin.html" id="to-admin" style="font-size:12px;opacity:.7">Administrator login →</a>
      </div>`));
    $("auth-x").onclick = close;
    $("to-register").onclick = (e) => { e.preventDefault(); showRegister(); };
    $("to-forgot").onclick = (e) => { e.preventDefault(); showForgot(); };
    $("login-form").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("li-err", off);
      const idRaw = $("li-id").value.trim(), id = norm(idRaw), pw = $("li-pw").value, btn = e.submitter || $("login-form").querySelector("button");
      busy(btn, true);
      const { data, error } = await sb.rpc("login_student", { p_contact: id, p_password: pw });
      if (error) { busy(btn, false); return err("li-err", "Something went wrong. Please try again."); }
      if (data.ok) {
        busy(btn, false);
        Session.set({ contact: id, enrollment: data.enrollment }); close(); renderAuthArea(); applyGate(); return;
      }
      // Not a student. If no such account, it might be an admin → try admin login and auto-redirect to the portal.
      if (data.error === "no_account") {
        const { data: adm, error: aerr } = await sb.rpc("admin_dashboard", { p_user: idRaw, p_pass: pw });
        busy(btn, false);
        if (!aerr && adm && adm.ok) {
          try { sessionStorage.setItem("curaj-admin-auto", JSON.stringify({ u: idRaw, p: pw })); } catch (e) {}
          location.href = "admin.html";   // hand off to the admin dashboard, already authenticated
          return;
        }
        if (adm && adm.error === "locked") return err("li-err", "Too many attempts — this admin account is locked for ~15 minutes.");
        return err("li-err", "No account found — please register.");
      }
      busy(btn, false);
      if (data.error === "locked") return err("li-err", "Too many failed attempts — please try again in about 15 minutes.");
      return err("li-err", "Incorrect password.");
    };
  }

  // ---------------- register (full profile + email OTP) ----------------
  function showRegister() {
    open(shell("Create your account", `
      <p class="auth-sub">(Your Enrollment Number will be verified)</p>
      <form id="reg-form" class="auth-form" autocomplete="on">
        <label>Program level<select id="rg-track" required><option value="" disabled selected>Select your programme</option><option value="ug">UG</option><option value="pg">PG</option><option value="phd">PhD</option><option value="other">Other</option></select></label>
        <label>Enrolment number<span class="enr-row"><input id="rg-enr" type="text" required placeholder="Your CURAJ enrolment number" autocomplete="off" /><button type="button" id="rg-verify" class="btn ghost enr-verify">Verify</button></span></label>
        <div class="enr-result" id="rg-enr-result"></div>
        <label class="tk-other" style="display:none">Full name<input id="rg-name" type="text" placeholder="Your full name" /></label>
        <label class="tk-other" style="display:none">Father's name<input id="rg-father" type="text" placeholder="Father's full name" /></label>
        <label>Father's occupation<input id="rg-foccu" type="text" required placeholder="e.g. Farmer, Teacher, Business" /></label>
        <label class="tk-mother" style="display:none">Mother's name<input id="rg-mother" type="text" placeholder="Mother's full name" /></label>
        <label>Family's yearly income (₹)<input id="rg-income" type="number" min="0" step="1000" required placeholder="Annual family income in rupees" /></label>
        <label class="tk-other" style="display:none">Department<select id="rg-dept"><option value="" disabled selected>Select your department</option>${optionsHtml(DEPARTMENTS)}</select></label>
        <label class="tk-other" style="display:none">Program level<input id="rg-prog" type="text" placeholder="e.g. UG, PG, PhD" /></label>
        <label>Current semester<input id="rg-sem" type="text" required placeholder="e.g. 3" /></label>
        <label>Home address<textarea id="rg-addr" rows="2" required placeholder="Your home address"></textarea></label>
        <label class="tk-other" style="display:none">State<select id="rg-state"><option value="" disabled selected>Select your state</option>${optionsHtml(INDIAN_STATES)}</select></label>
        <label class="tk-other" style="display:none">Date of birth<input id="rg-dob" type="date" /></label>
        <label class="tk-other" style="display:none">Gender<select id="rg-gender"><option value="" disabled selected>Select gender</option>${optionsHtml(GENDERS)}</select></label>
        <label class="tk-other" style="display:none">Category<select id="rg-cat"><option value="" disabled selected>Select category</option>${optionsHtml(CATEGORIES)}</select></label>
        <label class="tk-pwd" style="display:none">Are you a person with disability (PwD)?<select id="rg-pwd"><option value="" disabled selected>Select an option</option><option value="yes">Yes</option><option value="no">No</option></select></label>
        <label>Mobile number<input id="rg-mobile" type="tel" inputmode="numeric" required placeholder="10-digit mobile number (for our records)" autocomplete="tel" /></label>
        <label>New password<input id="rg-pw" type="password" required placeholder="At least 6 characters" /></label>
        <label>Confirm password<input id="rg-pw2" type="password" required placeholder="Re-enter password" /></label>
        <label class="auth-consent"><input id="rg-consent" type="checkbox" /> <span>I agree to share these details with CURAJ for scholarship-portal access.</span></label>
        <p class="auth-note">The verification OTP will be sent to your <strong>CURAJ email address</strong> (format: <strong>&lt;your enrolment number&gt;@curaj.ac.in</strong>). Email address can later be changed through the edit profile menu.</p>
        <div class="auth-err" id="rg-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Send verification code">Send verification code</button>
      </form>
      <button type="button" class="btn ghost auth-help-btn" id="reg-help">❓ Need help?</button>
      <div class="auth-links"><span>Already registered? <a href="#" id="to-login">Log in</a></span></div>`));
    $("auth-x").onclick = close;
    $("to-login").onclick = (e) => { e.preventDefault(); showLogin(); };
    $("reg-help").onclick = (e) => { e.preventDefault(); showHelp(showRegister); };
    // UG/PG → records provide everything (incl. PwD); PhD → records provide everything except mother's name;
    // Other → not in records, so the student fills the full form (incl. PwD).
    const applyTrack = () => {
      const t = $("rg-track").value;
      const set = (cls, show) => document.querySelectorAll("#reg-form ." + cls).forEach((el) => { el.style.display = show ? "" : "none"; });
      set("tk-other", t === "other");
      set("tk-mother", t === "phd" || t === "other");
      // PwD status comes from the university records for UG/PG/PhD — only ask it for "Other"
      set("tk-pwd", t === "other");
    };
    $("rg-track").addEventListener("change", applyTrack);
    // verify the enrolment number up front (records-driven tracks must be in the university records)
    $("rg-verify").onclick = async () => {
      const enr = norm($("rg-enr").value), track = $("rg-track").value, box = $("rg-enr-result");
      const show = (cls, msg) => { box.className = "enr-result " + cls; box.textContent = msg; };
      if (!enr) return show("bad", "Enter your enrolment number first.");
      if (!isEnrollment(enr)) return show("bad", "That doesn't look like a valid enrolment number.");
      if (track === "other") return show("ok", "✓ OK — as “Other”, you'll enter your details manually (no records check).");
      if (!sb) return show("bad", "Need an internet connection to verify.");
      show("", "Checking…");
      const { data, error } = await sb.rpc("verify_enrollment", { p_enrollment: enr });
      if (error || !data || !data.ok) return show("bad", "Couldn't verify right now — please try again.");
      if (data.found) show("ok", "✓ Valid — found in the university records.");
      else show("bad", "✗ Not in the university records. Double-check it, or pick “Other” if you aren't a regular UG/PG/PhD student.");
    };
    $("reg-form").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("rg-err", off);
      const track = $("rg-track").value, enr = $("rg-enr").value.trim(),
        mother = $("rg-mother").value.trim(), foccu = $("rg-foccu").value.trim(),
        income = $("rg-income").value.trim(), sem = $("rg-sem").value.trim(), addr = $("rg-addr").value.trim(),
        pwd = $("rg-pwd").value, email = "", mobile = $("rg-mobile").value.trim(), pw = $("rg-pw").value, pw2 = $("rg-pw2").value,
        name = $("rg-name").value.trim(), father = $("rg-father").value.trim(), dept = $("rg-dept").value,
        prog = $("rg-prog").value.trim(), state = $("rg-state").value, dob = $("rg-dob").value,
        gender = $("rg-gender").value, cat = $("rg-cat").value;
      const other = track === "other";
      if (!track) return err("rg-err", "Please select your programme (UG, PG, PhD or Other).");
      if (!isEnrollment(enr)) return err("rg-err", "Please enter a valid CURAJ enrolment number.");
      if (other) {
        if (name.length < 3) return err("rg-err", "Please enter your full name (at least 3 characters).");
        if (father.length < 3) return err("rg-err", "Please enter your father's name (at least 3 characters).");
        if (!dept) return err("rg-err", "Please select your department.");
        if (!prog) return err("rg-err", "Please enter your program level.");
        if (!state) return err("rg-err", "Please select your state.");
        if (!dob) return err("rg-err", "Please enter your date of birth.");
        if (!gender) return err("rg-err", "Please select your gender.");
        if (!cat) return err("rg-err", "Please select your category.");
      }
      if ((track === "phd" || other) && mother.length < 3) return err("rg-err", "Please enter your mother's name (at least 3 characters).");
      if (foccu.length < 2) return err("rg-err", "Please enter your father's occupation.");
      if (income === "" || isNaN(income) || Number(income) < 0) return err("rg-err", "Please enter a valid yearly family income.");
      if (!sem) return err("rg-err", "Please enter your current semester.");
      if (addr.length < 5) return err("rg-err", "Please enter your home address.");
      if (other && !pwd) return err("rg-err", "Please answer the disability (PwD) question.");   // PwD only asked for "Other"; UG/PG/PhD come from records
      { const md = mobile.replace(/\D/g, ""); if (md.length < 10 || md.length > 13) return err("rg-err", "Please enter a valid mobile number."); }
      if (pw.length < 6) return err("rg-err", "Password must be at least 6 characters.");
      if (pw !== pw2) return err("rg-err", "Passwords do not match.");
      if (!$("rg-consent").checked) return err("rg-err", "Please tick the consent box to continue.");
      const btn = e.submitter || $("reg-form").querySelector("button"); busy(btn, true);
      const payload = { p_track: track, p_email: norm(email), p_enrollment: norm(enr), p_password: pw,
        p_name: (other ? name : ""), p_father: (other ? father : ""),
        p_mother: ((track === "phd" || other) ? mother : ""), p_department: (other ? dept : ""),
        p_program: (other ? prog : ""), p_category: (other ? cat : ""), p_gender: (other ? gender : ""),
        p_dob: (other ? (dob || null) : null), p_state: (other ? state : ""),
        p_father_occupation: foccu, p_income: Math.round(Number(income)), p_semester: sem, p_address: addr, p_pwd: pwd === "yes", p_mobile: mobile };
      const { data, error } = await sb.rpc("register_request", payload);
      busy(btn, false);
      if (error) return err("rg-err", "Something went wrong. Please try again.");
      if (!data.ok) {
        const m = {
          enrollment_not_recognized: "This enrolment number isn't in the university's records. Please double-check it, or contact the CURAJ office if you think it's an error.",
          enrollment_exists: "This enrolment number is already registered. Try logging in.",
          contact_exists: "This email is already registered. Try logging in.",
        }[data.error] || "Could not start registration. Please try again.";
        return err("rg-err", m);
      }
      payload.p_email = data.email || payload.p_email;   // server-derived <enrolment>@curaj.ac.in
      regOtpStep(payload, data.masked, data.dev_code);
    };
  }

  // step 2 of registration: verify the emailed OTP, then create the account
  function regOtpStep(payload, masked, devCode) {
    open(shell("Verify your email", `
      <p class="auth-sub">We've sent a 6-digit code to <strong>${esc(masked)}</strong> to confirm your account. It expires in 10 minutes.</p>
      ${devCode ? `<p class="auth-demo-otp">Demo mode — your code is <code>${esc(devCode)}</code><br><small>(In production this is emailed, not shown here.)</small></p>` : ``}
      <form id="rv-form" class="auth-form">
        <label>6-digit code<input id="rv-code" type="text" inputmode="numeric" maxlength="6" required /></label>
        <div class="auth-err" id="rv-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Verify &amp; create account">Verify &amp; create account</button>
      </form>
      <div class="resend-line" id="rv-resend"></div>
      <div class="auth-links"><a href="#" id="rv-back">← Back to the form</a></div>`));
    $("auth-x").onclick = close;
    $("rv-back").onclick = (e) => { e.preventDefault(); showRegister(); };
    attachResend("rv-resend", () => sb.rpc("register_request", payload));
    $("rv-form").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("rv-err", off);
      const code = $("rv-code").value.trim();
      const btn = e.submitter || $("rv-form").querySelector("button"); busy(btn, true);
      const { data, error } = await sb.rpc("register_verify", { p_email: payload.p_email, p_code: code });
      busy(btn, false);
      if (error) return err("rv-err", "Something went wrong. Please try again.");
      if (!data.ok) {
        const m = { expired: "This code has expired — go back and request a new one.", too_many: "Too many attempts — go back and request a new code.",
          bad_code: "Incorrect code.", no_pending: "Please start your registration again.",
          enrollment_exists: "This enrolment number was just registered. Try logging in.", contact_exists: "This email was just registered. Try logging in." }[data.error] || "Verification failed.";
        return err("rv-err", m);
      }
      Session.set({ contact: payload.p_email, enrollment: payload.p_enrollment });
      close(); renderAuthArea(); applyGate();
    };
  }

  // ---------------- forgot password — OTP reset ----------------
  function showForgot() {
    open(shell("Reset your password", `
      <p class="auth-sub">Enter your registered email or enrolment number and we'll send a 6-digit code to reset your password.</p>
      <form id="fr-form" class="auth-form">
        <label>Email or enrolment number<input id="fr-id" type="text" required placeholder="Your registered email or enrolment number" /></label>
        <div class="auth-err" id="fr-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Send code">Send code</button>
      </form>
      <div class="auth-links"><a href="#" id="fr-back">Back to login</a></div>`));
    $("auth-x").onclick = close;
    $("fr-back").onclick = (e) => { e.preventDefault(); showLogin(); };
    $("fr-form").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("fr-err", off);
      const id = norm($("fr-id").value);
      const btn = e.submitter || $("fr-form").querySelector("button"); busy(btn, true);
      const { data, error } = await sb.rpc("request_reset", { p_contact: id });
      busy(btn, false);
      if (error) return err("fr-err", "Something went wrong. Please try again.");
      if (!data.ok) return err("fr-err", "No account found for that email or enrolment number.");
      otpStep(id, data.masked, data.dev_code);
    };
  }

  function otpStep(id, masked, devCode) {
    open(shell("Enter the code", `
      <p class="auth-sub">We've sent a 6-digit code to <strong>${esc(masked)}</strong>. It expires in 10 minutes.</p>
      ${devCode ? `<p class="auth-demo-otp">Demo mode — your code is <code>${esc(devCode)}</code><br><small>(In production this is emailed, not shown here.)</small></p>` : ``}
      <form id="vr-form" class="auth-form">
        <label>6-digit code<input id="vr-code" type="text" inputmode="numeric" maxlength="6" required /></label>
        <label>New password<input id="vr-new" type="password" required placeholder="At least 6 characters" /></label>
        <label>Confirm new password<input id="vr-new2" type="password" required placeholder="Re-enter new password" /></label>
        <div class="auth-err" id="vr-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Reset password">Reset password</button>
      </form>
      <div class="resend-line" id="vr-resend"></div>
      <div class="auth-links"><a href="#" id="vr-back">Back to login</a></div>`));
    $("auth-x").onclick = close;
    $("vr-back").onclick = (e) => { e.preventDefault(); showLogin(); };
    attachResend("vr-resend", () => sb.rpc("request_reset", { p_contact: id }));
    $("vr-form").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("vr-err", off);
      const code = $("vr-code").value.trim(), np = $("vr-new").value, np2 = $("vr-new2").value;
      if (np.length < 6) return err("vr-err", "New password must be at least 6 characters.");
      if (np !== np2) return err("vr-err", "Passwords do not match.");
      const btn = e.submitter || $("vr-form").querySelector("button"); busy(btn, true);
      const { data, error } = await sb.rpc("verify_reset", { p_contact: id, p_code: code, p_new: np });
      busy(btn, false);
      if (error) return err("vr-err", "Something went wrong. Please try again.");
      if (!data.ok) {
        const m = { expired: "This code has expired — request a new one.", too_many: "Too many attempts — request a new code.", bad_code: "Incorrect code.", no_account: "Account not found." }[data.error] || "Reset failed.";
        return err("vr-err", m);
      }
      open(shell("Password reset ✓", `<p class="auth-sub">✅ Your password has been reset. You can now log in with your new password.</p><div class="auth-links"><a href="#" id="vr-done">Go to login</a></div>`));
      $("auth-x").onclick = close; $("vr-done").onclick = (ev) => { ev.preventDefault(); showLogin(); };
    };
  }

  // ---------------- my applications (logged-in students) ----------------
  const AP_PROVIDERS = ["Central", "State", "Private"];
  const AP_STATUSES = ["Applied", "Under review", "Selected", "Rejected", "Disbursed"];
  async function showApplications() {
    const u = Session.current(); if (!u) return showLogin();
    const off = offline();
    if (off) { open(shell("My applications", `<p class="auth-sub">${esc(off)}</p>`)); $("auth-x").onclick = close; return; }
    open(shell("My applications", `<p class="auth-sub">Loading…</p>`)); $("auth-x").onclick = close;
    const { data, error } = await sb.rpc("list_applications", { p_contact: u.contact });
    if (error || !data || !data.ok) { open(shell("My applications", `<p class="auth-sub">Couldn't load your applications. Please try again.</p>`)); $("auth-x").onclick = close; return; }
    applicationsView(u, data.applications || []);
  }

  async function refreshApplications(u) {
    const { data } = await sb.rpc("list_applications", { p_contact: u.contact });
    applicationsView(u, (data && data.applications) || []);
  }

  function applicationsView(u, apps) {
    const opt = (a) => a.map((x) => `<option>${esc(x)}</option>`).join("");
    const list = apps.length ? apps.map((a) => `<div class="ap-item">
        <div class="ap-top"><strong>${esc(a.scheme || "—")}</strong><button class="ap-del" data-id="${esc(a.id)}" title="Remove">✕</button></div>
        <div class="ap-meta">${esc(a.provider || "")}${a.reference ? " · Ref " + esc(a.reference) : ""}${a.status ? " · " + esc(a.status) : ""}</div>
        <div class="ap-meta">${a.submission_date ? "Submitted " + esc(a.submission_date) : ""}${a.last_date ? " · Last date " + esc(a.last_date) : ""}${a.amount != null ? " · ₹" + Number(a.amount).toLocaleString("en-IN") : ""}</div>
      </div>`).join("") : `<p class="auth-sub" style="margin:0 0 4px">No applications added yet.</p>`;
    open(shell("My applications", `
      <p class="auth-sub">📝 Please fill scholarship details, if you have submitted earlier.</p>
      <div class="ap-list">${list}</div>
      <hr class="ap-hr" />
      <h3 class="ap-h3">Add an application</h3>
      <form id="ap-form" class="auth-form">
        <label>Scholarship scheme name<input id="ap-scheme" type="text" required placeholder="e.g. Post-Matric Scholarship for SC" /></label>
        <label>Provider<select id="ap-provider" required><option value="" disabled selected>Central / State / Private</option>${opt(AP_PROVIDERS)}</select></label>
        <label>Application / reference no.<input id="ap-ref" type="text" placeholder="As shown on the official portal" /></label>
        <label>Submission date<input id="ap-sub" type="date" /></label>
        <label>Last date<input id="ap-last" type="date" /></label>
        <label>Status<select id="ap-status" required><option value="" disabled selected>Select status</option>${opt(AP_STATUSES)}</select></label>
        <label>Amount applied (₹)<input id="ap-amt" type="number" min="0" step="1" placeholder="Optional" /></label>
        <div class="auth-err" id="ap2-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Add application">Add application</button>
      </form>
      <div class="auth-links"><a href="#" id="ap-close">Close</a></div>`));
    $("auth-x").onclick = close;
    $("ap-close").onclick = (e) => { e.preventDefault(); close(); };
    document.querySelectorAll("#auth-modal .ap-del").forEach((b) => b.onclick = async () => {
      if (!window.confirm("Remove this application?")) return;
      const { data, error } = await sb.rpc("delete_application", { p_contact: u.contact, p_id: Number(b.dataset.id) });
      if (!error && data && data.ok) refreshApplications(u);
    });
    $("ap-form").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("ap2-err", off);
      const scheme = $("ap-scheme").value.trim(), provider = $("ap-provider").value, ref = $("ap-ref").value.trim(),
        sub = $("ap-sub").value, last = $("ap-last").value, status = $("ap-status").value, amt = $("ap-amt").value.trim();
      if (scheme.length < 3) return err("ap2-err", "Please enter the scholarship scheme name.");
      if (!provider) return err("ap2-err", "Please select the provider (Central / State / Private).");
      if (!status) return err("ap2-err", "Please select the status.");
      if (amt !== "" && (isNaN(amt) || Number(amt) < 0)) return err("ap2-err", "Please enter a valid amount.");
      const btn = e.submitter || $("ap-form").querySelector("button"); busy(btn, true);
      const { data, error } = await sb.rpc("add_application", { p_contact: u.contact,
        p_scheme: scheme, p_provider: provider, p_reference: ref, p_submission_date: sub || null,
        p_last_date: last || null, p_status: status, p_amount: (amt === "" ? null : Math.round(Number(amt))) });
      busy(btn, false);
      if (error) return err("ap2-err", "Something went wrong. Please try again.");
      if (!data.ok) return err("ap2-err", "Could not save the application. Please try again.");
      refreshApplications(u);
    };
  }

  // ---------------- edit profile (logged-in students) ----------------
  // Step 1: confirm password (so we can authenticate the read + save server-side).
  function showEditProfile() {
    const u = Session.current(); if (!u) return showLogin();
    open(shell("Edit profile", `
      <p class="auth-sub">For your security, please confirm your password to edit your details.</p>
      <form id="ep-auth" class="auth-form" autocomplete="off">
        <label>Current password<input id="ep-pw" type="password" required placeholder="Your password" /></label>
        <div class="auth-err" id="ep-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Continue">Continue</button>
      </form>`));
    $("auth-x").onclick = close;
    $("ep-auth").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("ep-err", off);
      const pw = $("ep-pw").value, btn = e.submitter || $("ep-auth").querySelector("button"); busy(btn, true);
      const { data, error } = await sb.rpc("get_profile", { p_contact: u.contact, p_password: pw });
      busy(btn, false);
      if (error) return err("ep-err", "Something went wrong. Please try again.");
      if (!data.ok) return err("ep-err", data.error === "locked" ? "Too many attempts — locked for ~15 minutes." : "Incorrect password.");
      profileForm(u, pw, data.profile || {});
    };
  }

  // Step 2: editable form, prefilled. Email is shown read-only (cannot be changed).
  function profileForm(u, pw, p) {
    open(shell("Edit profile", `
      <form id="ep-form" class="auth-form">
        <label>Email address<input type="email" value="${esc(p.contact || u.contact || "")}" disabled /></label>
        <div class="auth-links" style="margin:-6px 0 10px;text-align:left"><a href="#" id="ep-chemail">✉️ Change email (verify via OTP) →</a></div>
        <label>Mobile number<input id="ep-mobile" type="tel" inputmode="numeric" required value="${esc(p.mobile || "")}" placeholder="10-digit mobile number" autocomplete="tel" /></label>
        <label>Full name<input id="ep-name" type="text" required value="${esc(p.name || "")}" /></label>
        <label>Father's name<input id="ep-father" type="text" required value="${esc(p.father || "")}" /></label>
        <label>Father's occupation<input id="ep-foccu" type="text" required value="${esc(p.father_occupation || "")}" placeholder="e.g. Farmer, Teacher, Business" /></label>
        <label>Mother's name<input id="ep-mother" type="text" required value="${esc(p.mother || "")}" /></label>
        <label>Family's yearly income (₹)<input id="ep-income" type="number" min="0" step="1000" required value="${esc(p.income != null ? p.income : "")}" /></label>
        <label>Department<select id="ep-dept" required><option value="" disabled${p.department ? "" : " selected"}>Select your department</option>${selOptions(DEPARTMENTS, p.department)}</select></label>
        <label>Enrolment number<input id="ep-enr" type="text" required value="${esc(p.enrollment || u.enrollment || "")}" autocomplete="off" /></label>
        <label>Program level<input id="ep-prog" type="text" required value="${esc(p.program || "")}" placeholder="e.g. UG, PG, PhD" /></label>
        <label>Current semester<input id="ep-sem" type="text" required value="${esc(p.semester || "")}" placeholder="e.g. 3" /></label>
        <label>Home address<textarea id="ep-addr" rows="2" required>${esc(p.address || "")}</textarea></label>
        <label>State<select id="ep-state" required><option value="" disabled${p.state ? "" : " selected"}>Select your state</option>${selOptions(INDIAN_STATES, p.state)}</select></label>
        <label>Date of birth<input id="ep-dob" type="date" required value="${esc(p.dob || "")}" /></label>
        <label>Gender<select id="ep-gender" required><option value="" disabled${p.gender ? "" : " selected"}>Select gender</option>${selOptions(GENDERS, p.gender)}</select></label>
        <label>Category<select id="ep-cat" required><option value="" disabled${p.category ? "" : " selected"}>Select category</option>${selOptions(CATEGORIES, p.category)}</select></label>
        <label>Are you a person with disability (PwD)?<select id="ep-pwd" required><option value="yes"${p.pwd ? " selected" : ""}>Yes</option><option value="no"${p.pwd ? "" : " selected"}>No</option></select></label>
        <div class="auth-err" id="ep2-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Save changes">Save changes</button>
      </form>
      <div class="auth-links"><a href="#" id="ep-chpw">Change password →</a></div>`));
    $("auth-x").onclick = close;
    try { const d = $("ep-dob"); d.max = new Date().toISOString().slice(0, 10); d.min = "1950-01-01"; } catch (e) {}
    $("ep-chpw").onclick = (e) => { e.preventDefault(); showChangePassword(); };
    $("ep-chemail").onclick = (e) => { e.preventDefault(); showChangeEmail(u, pw); };
    $("ep-form").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("ep2-err", off);
      const enr = $("ep-enr").value.trim(), name = $("ep-name").value.trim(), father = $("ep-father").value.trim(),
        foccu = $("ep-foccu").value.trim(), mother = $("ep-mother").value.trim(), income = $("ep-income").value.trim(),
        dept = $("ep-dept").value, prog = $("ep-prog").value.trim(), sem = $("ep-sem").value.trim(), addr = $("ep-addr").value.trim(),
        state = $("ep-state").value, dob = $("ep-dob").value, gender = $("ep-gender").value, cat = $("ep-cat").value, pwd = $("ep-pwd").value,
        mobile = $("ep-mobile").value.trim();
      if (!isEnrollment(enr)) return err("ep2-err", "Please enter a valid CURAJ enrolment number.");
      { const md = mobile.replace(/\D/g, ""); if (md.length < 10 || md.length > 13) return err("ep2-err", "Please enter a valid mobile number."); }
      if (name.length < 3) return err("ep2-err", "Please enter your full name (at least 3 characters).");
      if (father.length < 3) return err("ep2-err", "Please enter your father's name (at least 3 characters).");
      if (foccu.length < 2) return err("ep2-err", "Please enter your father's occupation.");
      if (mother.length < 3) return err("ep2-err", "Please enter your mother's name (at least 3 characters).");
      if (income === "" || isNaN(income) || Number(income) < 0) return err("ep2-err", "Please enter a valid yearly family income.");
      if (!dept) return err("ep2-err", "Please select your department.");
      if (!prog) return err("ep2-err", "Please enter your program level.");
      if (!sem) return err("ep2-err", "Please enter your current semester.");
      if (addr.length < 5) return err("ep2-err", "Please enter your home address.");
      if (!state) return err("ep2-err", "Please select your state.");
      if (!dob) return err("ep2-err", "Please enter your date of birth.");
      if (!gender) return err("ep2-err", "Please select your gender.");
      if (!cat) return err("ep2-err", "Please select your category.");
      const btn = e.submitter || $("ep-form").querySelector("button"); busy(btn, true);
      const { data, error } = await sb.rpc("update_profile", { p_contact: u.contact, p_password: pw,
        p_enrollment: norm(enr), p_name: name, p_father: father, p_mother: mother,
        p_department: dept, p_address: addr, p_dob: dob, p_gender: gender, p_category: cat, p_pwd: pwd === "yes",
        p_father_occupation: foccu, p_income: Math.round(Number(income)), p_state: state, p_program: prog, p_semester: sem, p_mobile: mobile });
      busy(btn, false);
      if (error) return err("ep2-err", "Something went wrong. Please try again.");
      if (!data.ok) {
        const m = { wrong_password: "Your password is incorrect.", no_account: "Account not found.",
          enrollment_exists: "That enrolment number is already used by another account." }[data.error] || "Could not save changes.";
        return err("ep2-err", m);
      }
      Session.set({ contact: p.contact || u.contact, enrollment: data.enrollment || norm(enr) });
      renderAuthArea();
      open(shell("Profile updated ✓", `<p class="auth-sub">✅ Your details have been saved.</p><div class="auth-links"><a href="#" id="ep-done">Close</a></div>`));
      $("auth-x").onclick = close; $("ep-done").onclick = (ev) => { ev.preventDefault(); close(); };
    };
  }

  // ---------------- change password (logged-in students) ----------------
  function showChangePassword() {
    const u = Session.current(); if (!u) return showLogin();
    open(shell("Change password", `
      <form id="cp-form" class="auth-form" autocomplete="off">
        <label>Current password<input id="cp-old" type="password" required placeholder="Your current password" /></label>
        <label>New password<input id="cp-new" type="password" required placeholder="At least 6 characters" /></label>
        <label>Confirm new password<input id="cp-new2" type="password" required placeholder="Re-enter new password" /></label>
        <div class="auth-err" id="cp-err"></div>
        <button class="apply auth-submit" type="submit" data-label="Update password">Update password</button>
      </form>`));
    $("auth-x").onclick = close;
    $("cp-form").onsubmit = async (e) => {
      e.preventDefault();
      const off = offline(); if (off) return err("cp-err", off);
      const oldp = $("cp-old").value, np = $("cp-new").value, np2 = $("cp-new2").value;
      if (np.length < 6) return err("cp-err", "New password must be at least 6 characters.");
      if (np !== np2) return err("cp-err", "New passwords do not match.");
      if (np === oldp) return err("cp-err", "New password must differ from the current one.");
      const btn = e.submitter || $("cp-form").querySelector("button"); busy(btn, true);
      const { data, error } = await sb.rpc("change_password", { p_contact: u.contact, p_old: oldp, p_new: np });
      busy(btn, false);
      if (error) return err("cp-err", "Something went wrong. Please try again.");
      if (!data.ok) return err("cp-err", data.error === "wrong_password" ? "Your current password is incorrect." : "Account not found.");
      open(shell("Password updated", `<p class="auth-sub">✅ Your password has been changed. Use the new one next time you log in.</p><div class="auth-links"><a href="#" id="cp-done">Close</a></div>`));
      $("auth-x").onclick = close; $("cp-done").onclick = (ev) => { ev.preventDefault(); close(); };
    };
  }

  // deep-link / verifiability: ?auth=login|register
  function autoFromUrl() {
    try { const a = new URLSearchParams(location.search).get("auth"); if (a === "register") showRegister(); else if (a === "login") showLogin(); } catch (e) {}
  }

  // ---------------- access gate: hide the directory until logged in ----------------
  function applyGate() {
    const locked = !Session.current();
    document.body.classList.toggle("locked", locked);
    const cta = document.querySelector(".about-cta");
    if (cta) {
      if (locked) { cta.textContent = "Register to browse ↓"; cta.onclick = (e) => { e.preventDefault(); showRegister(); }; }
      else { cta.textContent = "Browse scholarships ↓"; cta.onclick = null; }
    }
    // collapse the About to a summary once logged in (full when logged out)
    const about = document.getElementById("about");
    if (about) {
      about.classList.toggle("compact", !locked);
      about.classList.remove("expanded");
      const rm = document.getElementById("about-readmore"); if (rm) rm.textContent = "Read more ▾";
    }
  }
  function wireGate() {
    const r = $("gate-register"), l = $("gate-login");
    if (r) r.onclick = showRegister;
    if (l) l.onclick = showLogin;
  }

  const _rm = document.getElementById("about-readmore");
  if (_rm) _rm.addEventListener("click", () => {
    const ab = document.getElementById("about"); const exp = ab.classList.toggle("expanded");
    _rm.textContent = exp ? "Show less ▴" : "Read more ▾";
  });

  wireGate();
  renderAuthArea();
  applyGate();
  if (!Session.current()) autoFromUrl();
})();
