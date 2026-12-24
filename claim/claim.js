// Nambi claim page: nambi.org/claim/#t=<token>
// 1. check the link  2. sign in with a code on this same screen  3. last 4 digits of her phone number  -> My Nambi
// Public page: it holds no private content. Every rule is enforced by the `claim` Edge Function
// and the database. The token travels in the #fragment, so it is never sent to the web server.
(function () {
  "use strict";
  var SUPABASE_URL = "https://ifhkzdcofnetmuncaqtl.supabase.co";
  var SUPABASE_KEY = "sb_publishable_FBb70laky2ThV1RoipdBGg_UmPyqLaB";
  var FN = SUPABASE_URL + "/functions/v1/claim";
  var TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
  var STORE_KEY = "nambi-claim";
  var KEEP_MS = 2 * 3600e3;   // keep the token for 2 hours in this browser (for the "tap the link in the email" path)
  var RESEND_WAIT = 60;

  var sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { flowType: "implicit", detectSessionInUrl: true, persistSession: true },
    // the error reporter (report-errors.js) swaps in a fetch that reports server failures; plain fetch if it didn't load
    global: { fetch: function () { return (window.nambiFetch || window.fetch).apply(window, arguments); } }
  });
  var SI = window.NambiSignIn;
  var $ = function (id) { return document.getElementById(id); };
  var SECTIONS = ["s-loading", "s-problem", "s-signin", "s-code", "s-ticket", "s-help", "s-pending", "s-ecode", "s-storage", "s-storage-delete", "s-deleted", "s-done"];
  function show(id) { SECTIONS.forEach(function (s) { $(s).hidden = s !== id; }); $("greeting").hidden = ["s-signin", "s-code", "s-ticket", "s-help"].indexOf(id) === -1 || !$("greeting").textContent; }
  function say(id, t, err) { $(id).textContent = t || ""; $(id).className = "msg" + (err ? " err" : ""); }

  // ---------- the token ----------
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

  // ---------- server ----------
  async function call(body, withAuth) {
    var headers = { "Content-Type": "application/json", apikey: SUPABASE_KEY };
    if (withAuth) {
      var s = (await sb.auth.getSession()).data.session;
      if (!s) return { result: "signed_out" };
      headers.Authorization = "Bearer " + s.access_token;
    }
    try {
      var r = await fetch(FN, { method: "POST", headers: headers, body: JSON.stringify(body) });
      return await r.json();
    } catch (e) { return { result: "network" }; }
  }

  var PROBLEMS = {
    not_found: ["We couldn't find this link.", "Please open the full link from the message we sent you. If it still doesn't work, reply to that message."],
    expired:   ["This link has expired.", "Reply to the message we sent you and we'll send a new one. Your photos are still safe."],
    revoked:   ["This link has been replaced.", "Please use the newest link we sent you."],
    used:      ["These photos have already been claimed.", "If that was you, sign in to see them."],
    not_held:  ["This ticket isn't available any more.", "If you think this is a mistake, reply to the message we sent you."],
    network:   ["We couldn't reach Nambi.", "Check your connection, then tap Try again."],
    error:     ["Something went wrong.", "Please tap Try again. If it keeps happening, reply to the message we sent you."],
    no_token:  ["Open the link from your message.", "This page needs the private link we sent you by WhatsApp or email."]
  };
  function problem(key) {
    var p = PROBLEMS[key] || PROBLEMS.error;
    $("problem-title").textContent = p[0]; $("problem-text").textContent = p[1];
    $("problem-action").hidden = key !== "used";
    $("problem-retry").hidden = key !== "network" && key !== "error";
    if (key === "used" || key === "revoked" || key === "expired" || key === "not_held") forgetToken();
    show("s-problem");
  }

  // ---------- start ----------
  var token = readToken();
  var info = null;          // result of "check"
  var channel = "email", address = "";

  $("b-problem-retry").addEventListener("click", function () { show("s-loading"); start(); });

  async function start() {
    if (!token) return problem("no_token");
    info = await call({ action: "check", token: token }, false);
    $("test-banner").hidden = !info.test_mode;
    if (info.result !== "ok" && info.result !== "locked") return problem(info.result);
    if (info.needs_storage) ["s-signin", "s-code", "s-ticket"].forEach(function (id) {
      var h = $(id).querySelector("h2"); if (h) h.textContent = h.textContent.replace("of 2", "of 3");
    });
    var n = info.photo_count || 0;
    $("greeting").textContent = (info.first_name ? "Hi " + info.first_name + ", your " : "Your ") +
      (n === 1 ? "photo" : n + " photos") + " from the photo day " + (n === 1 ? "is" : "are") + " ready.";
    setupChannels(info.channels || ["email"]);
    var s = (await sb.auth.getSession()).data.session;
    if (s) return signedIn(s);
    show("s-signin");
  }

  // ---------- step 1: code sign-in ----------
  function setupChannels(list, chosen) {
    var box = $("channels"); box.innerHTML = "";
    list = list.filter(function (c) { return SI.CHANNELS[c]; });
    if (!list.length) list = ["email"];
    channel = list.indexOf(chosen) !== -1 ? chosen : list[0];
    box.hidden = list.length < 2;
    list.forEach(function (c) {
      var b = document.createElement("button");
      b.type = "button"; b.setAttribute("role", "radio"); b.textContent = SI.CHANNELS[c].label;
      b.setAttribute("aria-checked", c === channel ? "true" : "false");
      b.addEventListener("click", function () { setupChannels(list, c); $("addr").value = ""; say("m-send", ""); });
      box.appendChild(b);
    });
    var c = SI.CHANNELS[channel];
    $("addr-label").textContent = c.prompt; $("addr").type = c.inputType; $("addr").autocomplete = c.autocomplete;
    $("addr").inputMode = c.field === "email" ? "email" : "tel"; $("addr").placeholder = c.placeholder;
  }

  var cooldown = null;
  function startCooldown() {
    var left = RESEND_WAIT; $("b-resend").disabled = true;
    clearInterval(cooldown);
    $("b-resend").textContent = "Send a new code (" + left + " s)";
    cooldown = setInterval(function () {
      left--;
      if (left <= 0) { clearInterval(cooldown); $("b-resend").disabled = false; $("b-resend").textContent = "Send a new code"; }
      else $("b-resend").textContent = "Send a new code (" + left + " s)";
    }, 1000);
  }

  async function sendCode() {
    var r = await SI.send(sb, channel, address, location.origin + "/claim/");
    if (r.error) return SI.errorText(r.error, "send");
    return null;
  }

  $("f-send").addEventListener("submit", async function (e) {
    e.preventDefault();
    var a = SI.clean(channel, $("addr").value);
    if (!a) return say("m-send", channel === "email" ? "Please check your email address." : "Please check your number, with country code.", true);
    address = a; $("b-send").disabled = true; say("m-send", "Sending…");
    var err = await sendCode();
    $("b-send").disabled = false;
    if (err) return say("m-send", err, true);
    say("m-send", "");
    $("code-to").textContent = address; $("code").value = ""; say("m-code", "");
    show("s-code"); startCooldown(); $("code").focus();
  });

  $("f-code").addEventListener("submit", async function (e) {
    e.preventDefault();
    var code = $("code").value.replace(/\D/g, "");
    if (code.length < 6) return say("m-code", "Type the 6-digit code from the message.", true);
    $("b-code").disabled = true; say("m-code", "Checking…");
    var r = await SI.verify(sb, channel, address, code);
    $("b-code").disabled = false;
    if (r.error || !r.data || !r.data.session) return say("m-code", SI.errorText(r.error, "verify"), true);
    say("m-code", "");
    signedIn(r.data.session);
  });
  $("b-resend").addEventListener("click", async function () {
    say("m-code", "Sending a new code…");
    var err = await sendCode();
    if (err) return say("m-code", err, true);
    say("m-code", "New code sent."); startCooldown();
  });
  $("b-change").addEventListener("click", function () { clearInterval(cooldown); show("s-signin"); $("addr").focus(); });

  // ---------- step 2: ticket ----------
  function signedIn(session) {
    var u = session.user || {};
    $("who").textContent = u.email || u.phone || "you";
    if (info && info.help === "pending") return show("s-pending");
    $("help-rejected").hidden = !(info && info.help === "rejected");
    if (info && info.result === "locked") { lockedMessage(info.locked_until); offerCode("ticket"); }
    show("s-ticket"); $("ticket").focus();
  }
  function lockedMessage(until) {
    var t = until ? new Date(until).toLocaleString([], { weekday: "long", hour: "numeric", minute: "2-digit" }) : "tomorrow";
    say("m-ticket", "Too many wrong tries, so this link is paused until " + t + ". You can also tap \"I'm not sure of the number\".", true);
    $("b-ticket").disabled = true;
  }

  $("f-ticket").addEventListener("submit", async function (e) {
    e.preventDefault();
    var t = $("ticket").value.replace(/\D/g, "");
    if (t.length !== 4) return say("m-ticket", "Type the last four digits of your phone number.", true);
    $("b-ticket").disabled = true; say("m-ticket", "Checking…");
    var r = await call({ action: "redeem", token: token, ticket: t }, true);
    $("b-ticket").disabled = false;
    if (r.result === "ok") return afterClaim();
    if (r.result === "no_phone") return say("m-ticket", "We don't have a phone number on file for these photos. Tap \"I'm not sure of the number\" and the team will check another way.", true);
    if (r.result === "wrong") { say("m-ticket", "Those digits don't match. " + r.attempts_left + " tr" + (r.attempts_left === 1 ? "y" : "ies") + " left.", true); if (r.attempts_left === 1) offerCode("ticket"); return; }
    if (r.result === "locked") { lockedMessage(r.locked_until); offerCode("ticket"); return; }
    if (r.result === "test_mode") return say("m-ticket", "Claiming isn't open yet. We'll message you when it is.", true);
    if (r.result === "signed_out") return show("s-signin");
    problem(r.result);
  });

  $("b-nohelp").addEventListener("click", function () { say("m-help", ""); show("s-help"); offerCode("help"); });
  $("b-help-back").addEventListener("click", function () { show("s-ticket"); });
  $("b-help").addEventListener("click", async function () {
    $("b-help").disabled = true; say("m-help", "Sending…");
    var r = await call({ action: "request_help", token: token }, true);
    $("b-help").disabled = false;
    if (r.result === "ok") return show("s-pending");
    if (r.result === "test_mode") return say("m-help", "Claiming isn't open yet. We'll message you when it is.", true);
    if (r.result === "signed_out") return show("s-signin");
    problem(r.result);
  });
  $("b-recheck").addEventListener("click", async function () {
    say("m-pending", "Checking…");
    var r = await call({ action: "check", token: token }, false);
    if (r.result === "used") return done();   // approved: the ticket is now hers
    if (r.help === "rejected") { info = r; say("m-pending", ""); $("help-rejected").hidden = false; return show("s-ticket"); }
    say("m-pending", r.result === "ok" || r.result === "locked" ? "Not approved yet. We'll contact you soon." : "", false);
    if (r.result !== "ok" && r.result !== "locked") problem(r.result);
  });

  // ---------- a code by email, sent to the address from her Form 1 (another way through the phone-digits check) ----------
  // Offered after her 4th wrong try, when the digits are locked, and on the "I'm not sure of the number" screen. The server
  // sends it to the Form 1 address only, shows us just a masked version, and limits it (15 minutes, 5 tries, 3 sends a day).
  // Code tries never count towards the 5-wrong-digits lock.
  var codeInfo = null, resendTimer = null;
  async function offerCode(where) {
    var r = await call({ action: "code_info", token: token }, true);
    if (r.result !== "ok") return;                       // nothing to offer; the ordinary help request is still there
    codeInfo = r;
    if (where === "ticket") {
      $("code-offer").hidden = true; $("code-nomail").hidden = true;
      if (!r.has_email) { $("code-nomail").hidden = false; return; }
      if (r.sends_left < 1) { $("code-nomail").textContent = "We've already sent 3 codes today. Please try again tomorrow, or tap \"I'm not sure of the number\" and we'll contact you on the phone number you gave us at the photo day."; $("code-nomail").hidden = false; return; }
      $("code-masked-1").textContent = r.masked; $("code-offer").hidden = false;
    } else {
      $("help-code").hidden = !(r.has_email && r.sends_left > 0);
      if (r.has_email) $("code-masked-2").textContent = r.masked;
    }
  }
  async function sendTicketCode(btn, msgId) {
    btn.disabled = true; say(msgId, "Sending…");
    var r = await call({ action: "code_send", token: token }, true);
    if (r.result === "ok") {
      say(msgId, "");
      $("ecode-masked").textContent = r.masked; $("ecode").value = ""; say("m-ecode", "");
      show("s-ecode"); $("ecode").focus();
      startResendWait(r.sends_left);
      return;
    }
    btn.disabled = false;
    var m = {
      too_many: "We've already sent 3 codes today. Please try again tomorrow, or ask the Nambi team to check.",
      no_email: "We don't have an email address for you. Tap \"I'm not sure of the number\" and we'll contact you on the phone number you gave us at the photo day.",
      send_failed: "We couldn't send the code just now. Please try again in a minute.",
      test_mode: "Claiming isn't open yet. We'll message you when it is.",
      network: "We couldn't reach Nambi. Check your connection and try again."
    }[r.result];
    if (r.result === "signed_out") return show("s-signin");
    if (!m && (r.result === "used" || r.result === "revoked" || r.result === "expired" || r.result === "not_held" || r.result === "not_found")) return problem(r.result);
    say(msgId, m || "Something went wrong. Please try again.", true);
  }
  function startResendWait(sendsLeft) {
    var b = $("b-ecode-resend"), n = 60; clearInterval(resendTimer);
    if (sendsLeft < 1) { b.disabled = true; b.textContent = "No more codes today"; return; }
    b.disabled = true; b.textContent = "Send a new code (" + n + ")";
    resendTimer = setInterval(function () {
      n--; if (n <= 0) { clearInterval(resendTimer); b.disabled = false; b.textContent = "Send a new code"; } else b.textContent = "Send a new code (" + n + ")";
    }, 1000);
  }
  $("b-code-send-1").addEventListener("click", function () { sendTicketCode(this, "m-ticket"); });
  $("b-code-send-2").addEventListener("click", function () { sendTicketCode(this, "m-help"); });
  $("b-ecode-resend").addEventListener("click", function () { sendTicketCode(this, "m-ecode"); });
  $("b-ecode-back").addEventListener("click", function () { clearInterval(resendTimer); show("s-ticket"); });
  $("f-ecode").addEventListener("submit", async function (e) {
    e.preventDefault();
    var c = $("ecode").value.replace(/\D/g, "");
    if (c.length !== 6) return say("m-ecode", "Type the 6-digit code from the email.", true);
    $("b-ecode").disabled = true; say("m-ecode", "Checking…");
    var r = await call({ action: "code_verify", token: token, code: c }, true);
    $("b-ecode").disabled = false;
    if (r.result === "ok") return afterClaim();
    if (r.result === "wrong") return say("m-ecode", "That code didn't match. " + r.tries_left + " tr" + (r.tries_left === 1 ? "y" : "ies") + " left.", true);
    if (r.result === "too_many_tries") return say("m-ecode", "Too many wrong codes. Tap Send a new code.", true);
    if (r.result === "code_expired" || r.result === "no_code") return say("m-ecode", "That code has expired. Tap Send a new code.", true);
    if (r.result === "invalid") return say("m-ecode", "Type the 6-digit code from the email.", true);
    if (r.result === "test_mode") return say("m-ecode", "Claiming isn't open yet. We'll message you when it is.", true);
    if (r.result === "signed_out") return show("s-signin");
    problem(r.result);
  });

  // After the phone check: women whose Form 1 "transfer outside Uganda" box wasn't ticked see one more step before their photos.
  // The server also refuses to hand out photo links until the tick is saved, so skipping this page doesn't help.
  async function afterClaim() {
    var st = await call({ action: "storage_status" }, true);
    if (st.result === "signed_out") return show("s-signin");
    if (st.result !== "ok") return problem(st.result === "network" ? "network" : "error");   // never skip the step on a failure
    if (!st.needed) return done();
    forgetToken();
    $("storage-statement").textContent = st.statement;
    $("storage-box-label").textContent = st.checkbox;
    $("storage-ok").checked = false; $("b-storage").disabled = true; say("m-storage", "");
    show("s-storage");
  }
  $("storage-ok").addEventListener("change", function () { $("b-storage").disabled = !this.checked; });
  $("b-storage").addEventListener("click", async function () {
    if (!$("storage-ok").checked) return;
    $("b-storage").disabled = true; say("m-storage", "Saving…");
    var r = await call({ action: "storage_consent", confirm: true, via: "claim_page" }, true);
    if (r.result === "ok" || r.result === "none_needed") return done();
    $("b-storage").disabled = false;
    if (r.result === "signed_out") return show("s-signin");
    say("m-storage", r.result === "network" ? "We couldn't reach Nambi. Check your connection and tap Continue again." : "That didn't save. Please tap Continue again.", true);
  });
  $("b-storage-delete").addEventListener("click", function () { say("m-sdel", ""); show("s-storage-delete"); });
  $("b-sdel-no").addEventListener("click", function () { show("s-storage"); });
  $("b-sdel-yes").addEventListener("click", async function () {
    $("b-sdel-yes").disabled = true; $("b-sdel-no").disabled = true; say("m-sdel", "Deleting…");
    var r = await call({ action: "decline", confirm: true, delete_account: false }, true);
    $("b-sdel-yes").disabled = false; $("b-sdel-no").disabled = false;
    if (r.result === "ok") { forgetToken(); return show("s-deleted"); }
    if (r.result === "signed_out") return show("s-signin");
    say("m-sdel", r.result === "network" ? "We couldn't reach Nambi. Check your connection and try again." : "We couldn't delete your photos just now. Please try again, or reply to the message we sent you.", true);
  });

  function done() {
    forgetToken();
    show("s-done");
    setTimeout(function () { location.href = "/?go=my"; }, 1500);
  }

  $("signout").addEventListener("click", async function (e) { e.preventDefault(); await sb.auth.signOut(); show("s-signin"); });

  // Wait for supabase-js to finish reading a session from the URL (if she tapped the email link), then start.
  var started = false;
  sb.auth.onAuthStateChange(function (event) {
    if (event === "INITIAL_SESSION" && !started) { started = true; setTimeout(start, 0); }
  });
})();
