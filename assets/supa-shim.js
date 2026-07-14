/* ============================================================
   VC-UDAAN — Supabase shim for the local PHP backend.
   Drop-in replacement for @supabase/supabase-js: provides
   window.supabase.createClient(...).rpc(fn, params) that returns
   { data, error } — identical shape to what the app already uses.

   In index.html / admin.html, replace the CDN line:
     <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
   with:
     <script src="assets/supa-shim.js"></script>

   API location: defaults to the "api/" folder next to your pages.
   To point at a different host, set window.VCUDAAN_API before this
   script loads, e.g. <script>window.VCUDAAN_API="http://192.168.1.50/vcudaan/api";</script>
   ============================================================ */
(function () {
  "use strict";
  var API = (window.VCUDAAN_API || "api").replace(/\/+$/, "");

  async function rpc(fn, params) {
    try {
      const res = await fetch(API + "/rpc.php?fn=" + encodeURIComponent(fn), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params || {}),
      });
      if (!res.ok) return { data: null, error: { message: "HTTP " + res.status } };
      const data = await res.json();
      return { data: data, error: null };
    } catch (e) {
      return { data: null, error: { message: String(e && e.message || e) } };
    }
  }

  // minimal client object — only .rpc() is used by the app
  window.supabase = {
    createClient: function () { return { rpc: rpc }; },
  };
})();
