// Nambi sign-up page: nambi.org/signup/#t=<token>   (Prompt G: self-upload, invite-only)
// 1. type the address the invitation was sent to  2. type the 6-digit code  -> the server grants the contributor role (Uganda only) -> My Nambi.
// Public page: it holds no private content. Every rule is enforced by the `self-upload` Edge Function and the database.
// The token travels in the #fragment, so it is never sent to the web server.
(function () {
  "use strict";
  var SUPABASE_URL = "https://ifhkzdcofnetmuncaqtl.supabase.co";
  var SUPABASE_KEY = "sb_publishable_FBb70laky2ThV1RoipdBGg_UmPyqLaB";
  var FN = SUPABASE_URL + "/functions/v1/self-upload";
  var TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
  var STORE_KEY = "nambi-signup";
  var KEEP_MS = 2 * 3600e3;
  var RESEND_WAIT = 60;
  var sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { flowType: "implicit", detectSessionInUrl: true, persistSession: true },
    global: { fetch: function () { return (window.nambiFetch || window.fetch).apply(window, arguments); } }
  });
  var SI = window.NambiSignIn;
  if (window.NambiErrors) window.NambiErrors.start("claim")   // reported under "claim": the error log only accepts the existing page names;
  var $ = function (id) { return document.getElementById(id); };
  var SECTIONS = ["s-loading", "s-problem", "s-email", "s-code", "s-country", "s-done"];
  function show(id) { SECTIONS.forEach(function (s) { $(s).hidden = s !== id; }); }
  function say(id, t, err) { $(id).textContent = t || ""; $(id).className = "msg" + (err ? " err" : ""); }
  var token = null, address = null, cooldown = null;

  function readToken() {
    var t = new URLSearchParams(location.hash.slice(1)).get("t");
    if (t && TOKEN_RE.test(t)) {
      try { localStorage.setItem(STORE_KEY, JSON.stringify({ t: t, exp: Date.now() + KEEP_MS })); } catch (e) {}
      history.replaceState(null, "", location.pathname);   // take it out of the address bar and history
      return t;
    }
    try { var s = JSON.parse(localStorage.getItem(STORE_KEY)); if (s && s.exp > Date.now() && TOKEN_RE.test(s.t)) return s.t; } catch (e) {}
    return null;
  }
  function forgetToken() { try { localStorage.removeItem(STORE_KEY); } catch (e) {} }

  async function call(body, withAuth) {
    var headers = { "Content-Type": "application/json", apikey: SUPABASE_KEY };
    if (withAuth) {
      var s = (await sb.auth.getSession()).data.session;
      if (!s) return { result: "signed_out" };
      headers.Authorization = "Bearer " + s.access_token;
    }
    try { var r = await fetch(FN, { method: "POST", headers: headers, body: JSON.stringify(body) }); return await r.json(); }
    catch (e) { return { result: "network" }; }
  }

  var PROBLEMS = {
    invalid: ["We couldn't find this link.", "Please open the full link from the email we sent you. If it still doesn't work, reply to that email."],
    revoked: ["This link has been replaced.", "Please use the newest invitation we sent you."],
    expired: ["This link has expired.", "Reply to the email we sent you and we'll send a new one."],
    used:    ["This invitation has already been used.", "If that was you, sign in from the Nambi home page."],
    locked:  ["Too many wrong tries.", "For your safety this link is locked. Reply to the email we sent you and we'll send a new one."],
    wrong_email: ["That isn't the address we sent the invitation to.", "Please check it and try again."],
    try_later: ["Please wait a moment.", "Too many tries. Wait a few minutes, then try again."],
    network: ["We couldn't reach Nambi.", "Check your connection, then tap Try again."],
    error:   ["Something went wrong.", "Please tap Try again. If it keeps happening, reply to the email we sent you."]
  };
  function problem(key, retry) {
    var p = PROBLEMS[key] || PROBLEMS.error;
    $("problem-title").textContent = p[0]; $("problem-text").textContent = p[1]; $("problem-retry").hidden = !retry;
    show("s-problem");
  }
  $("b-problem-retry").addEventListener("click", function () { show("s-loading"); start(); });

  async function start() {
    token = readToken();
    if (!token) return problem("invalid", false);
    var s = (await sb.auth.getSession()).data.session;
    if (s) return finish();                     // she tapped the link in the sign-in email: already signed in
    show("s-email"); $("addr").focus();
  }

  $("f-email").addEventListener("submit", async function (e) {
    e.preventDefault();
    var a = SI.clean("email", $("addr").value);
    if (!a) return say("m-send", "Please check your email address.", true);
    address = a; $("b-send").disabled = true; say("m-send", "Checking…");
    var c = await call({ action: "check", token: token, email: a }, false);
    if (c.result !== "ok") {
      $("b-send").disabled = false;
      if (c.result === "wrong_email") return say("m-send", "That isn't the address we sent the invitation to. Please check it and try again.", true);
      return problem(c.result, c.result === "network" || c.result === "error");
    }
    say("m-send", "Sending…");
    var r = await SI.send(sb, "email", address, location.origin + "/signup/");
    $("b-send").disabled = false;
    if (r.error) return say("m-send", SI.errorText(r.error, "send"), true);
    say("m-send", "");
    $("code-to").textContent = address; $("code").value = ""; say("m-code", "");
    show("s-code"); startCooldown(); $("code").focus();
  });

  function startCooldown() {
    var left = RESEND_WAIT, b = $("b-resend"); b.disabled = true; clearInterval(cooldown);
    cooldown = setInterval(function () { left--; if (left <= 0) { clearInterval(cooldown); b.disabled = false; b.textContent = "Send a new code"; } else b.textContent = "Send a new code (" + left + ")"; }, 1000);
  }
  $("f-code").addEventListener("submit", async function (e) {
    e.preventDefault();
    var code = $("code").value.replace(/\D/g, "");
    if (code.length < 6) return say("m-code", "Type the 6-digit code from the email.", true);
    $("b-code").disabled = true; say("m-code", "Checking…");
    var r = await SI.verify(sb, "email", address, code);
    $("b-code").disabled = false;
    if (r.error || !r.data || !r.data.session) return say("m-code", SI.errorText(r.error, "verify"), true);
    say("m-code", ""); finish();
  });
  $("b-resend").addEventListener("click", async function () {
    say("m-code", "Sending a new code…");
    var r = await SI.send(sb, "email", address, location.origin + "/signup/");
    if (r.error) return say("m-code", SI.errorText(r.error, "send"), true);
    say("m-code", "New code sent."); startCooldown();
  });
  $("b-change").addEventListener("click", function () { clearInterval(cooldown); show("s-email"); $("addr").focus(); });

  // signed in: the server checks the link belongs to THIS address and grants the role (Uganda only)
  async function finish() {
    show("s-loading");
    var r = await call({ action: "redeem", token: token }, true);
    if (r.result === "ok") { forgetToken(); show("s-done"); setTimeout(function () { location.href = "/?go=my"; }, 1800); return; }
    if (r.result === "country_not_yet") { forgetToken(); await sb.auth.signOut(); show("s-country"); return; }
    if (r.result === "wrong_email") { await sb.auth.signOut(); show("s-email"); say("m-send", "You signed in with a different address. Please use the address we sent the invitation to.", true); return; }
    if (r.result === "signed_out") { show("s-email"); return; }
    problem(r.result, r.result === "network" || r.result === "error");
  }

  start();
})();
