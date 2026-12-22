/* Nambi error reporter. Reports uncaught errors, unhandled promise failures and failed network calls to the
 * client-error function. It never reads inputs, the page content or photos, sends at most 5 reports per page load,
 * and never sends the same one twice. The server removes emails, numbers, tokens and URLs' query strings before storing.
 *   NambiErrors.start("my_nambi" | "wall" | "admin" | "claim", optionalFunctionReturningAccessToken)
 * Network failures are caught through window.nambiFetch, which the sign-in page and the claim page hand to the Supabase client. */
(function (root) {
  "use strict";
  var ENDPOINT = "https://ifhkzdcofnetmuncaqtl.supabase.co/functions/v1/client-error";
  var HOST = "ifhkzdcofnetmuncaqtl.supabase.co";
  var page = null, getToken = null, sent = 0, seen = {};
  var realFetch = root.fetch ? root.fetch.bind(root) : null;

  function route(u) {
    try {
      var p = new URL(u, root.location.href).pathname.split("/").filter(Boolean);
      if (p[0] === "rest") return p[2] === "rpc" ? "/rest/v1/rpc/" + (p[3] || "") : "/rest/v1/" + (p[2] || "");
      if (p[0] === "functions") return "/functions/v1/" + (p[2] || "");
      if (p[0] === "storage") return "/storage/v1/" + [p[2], p[3], p[4]].filter(Boolean).join("/");
      if (p[0] === "auth") return "/auth/v1/" + (p[2] || "");
    } catch (e) {}
    return "(other)";
  }
  function report(kind, message, stack) {
    try {
      if (!page || !realFetch || sent >= 5) return;
      message = String(message || "").trim(); if (!message) return;
      var key = kind + "|" + message.slice(0, 120); if (seen[key]) return;
      seen[key] = 1; sent++;
      Promise.resolve(getToken ? getToken() : null).catch(function () { return null; }).then(function (tok) {
        var h = { "Content-Type": "application/json" }; if (tok) h.Authorization = "Bearer " + tok;
        return realFetch(ENDPOINT, { method: "POST", headers: h, keepalive: true,
          body: JSON.stringify({ page: page, kind: kind, message: message.slice(0, 400), stack: stack ? String(stack).slice(0, 1500) : null }) });
      }).catch(function () {});
    } catch (e) {}
  }

  // The fetch the Supabase client uses: same as the browser's, plus a report when the server fails or the network drops.
  root.nambiFetch = function (input, init) {
    var u = typeof input === "string" ? input : (input && input.url) || "";
    var ours = u.indexOf(HOST) >= 0 && u.indexOf("/functions/v1/client-error") < 0;
    return realFetch(input, init).then(function (r) {
      if (ours && r && (r.status >= 500 || r.status === 429)) report("network", "HTTP " + r.status + " on " + route(u));
      return r;
    }, function (err) {
      if (ours && !(err && err.name === "AbortError")) report("network", "Network error on " + route(u));
      throw err;
    });
  };

  function start(p, tokenFn) {
    page = p; getToken = tokenFn || null;
    root.addEventListener("error", function (e) {
      if (!e || !e.message || /^Script error\.?$/.test(e.message) || /ResizeObserver/.test(e.message)) return;
      report("error", e.message, e.error && e.error.stack);
    });
    root.addEventListener("unhandledrejection", function (e) {
      var r = e && e.reason; if (r && r.name === "AbortError") return;
      report("promise", (r && (r.message || String(r))) || "Unhandled promise rejection", r && r.stack);
    });
  }
  root.NambiErrors = { start: start, report: report };
})(window);

/* Started automatically on the claim page. */
NambiErrors.start("claim");
