(function () {
  "use strict";
  // The public Join Nambi page behind a personal invite link: nambi.org/join/?i=<code>
  // Joining the waitlist creates no account and gives no access.
  var FN = "https://ifhkzdcofnetmuncaqtl.supabase.co/functions/v1/join";
  var KEY = "sb_publishable_FBb70laky2ThV1RoipdBGg_UmPyqLaB";
  var $ = function (id) { return document.getElementById(id); };
  var SECTIONS = ["s-loading", "s-form", "s-done", "s-problem"];
  function show(id) { SECTIONS.forEach(function (s) { $(s).hidden = s !== id; }); }
  var code = (new URLSearchParams(location.search).get("i") || "").toLowerCase();
  if (!/^[a-f0-9]{12}$/.test(code) && code !== "photoday") code = "";   // "photoday" is the shared link for photo day guests
  var event = null;

  async function call(body) {
    try {
      var r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: KEY }, body: JSON.stringify(body) });
      return await r.json();
    } catch (e) { return { result: "network" }; }
  }
  function problem(title, text, retry) {
    $("problem-title").textContent = title; $("problem-text").textContent = text; $("problem-retry").hidden = !retry; show("s-problem");
  }

  async function start() {
    show("s-loading");
    var r = await call({ action: "info", code: code });
    if (r.result === "network" || r.result === "error" || r.result === "slow_down") return problem("We couldn't reach Nambi.", "Check your connection, then tap Try again.", true);
    $("headline").textContent = r.valid && r.name ? r.name + " invited you to Nambi" : "You've been invited to Nambi";
    event = r.event || null; $("form_token").value = r.form_token || "";
    $("event-top").hidden = !event;
    show("s-form");
  }

  $("f-join").addEventListener("submit", async function (e) {
    e.preventDefault();
    var first = $("first").value.trim(), email = $("email").value.trim(), country = $("country").value.trim();
    var msg = $("m-join"); msg.className = "msg err";
    if (!first) return (msg.textContent = "Please type your first name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return (msg.textContent = "Please check your email address.");
    if (country.length < 2) return (msg.textContent = "Please type your country.");
    if (!$("adult").checked) return (msg.textContent = "Please tick \"I'm 18 or over\".");
    $("b-join").disabled = true; msg.className = "msg"; msg.textContent = "Joining…";
    var r = await call({ action: "signup", code: code, first_name: first, email: email, country: country, is_18_plus: true, company_site: $("company_site").value, form_token: $("form_token").value });
    $("b-join").disabled = false;
    if (r.result === "ok") { $("event-box").hidden = !event; show("s-done"); return; }
    if (r.result === "try_again") {   // the hidden-field check wants a fresh stamp (page open too long, or sent too fast)
      var f = await call({ action: "info", code: code });
      $("form_token").value = (f && f.form_token) || "";
      msg.className = "msg err"; msg.textContent = "Please press Join the waitlist again."; return;
    }
    msg.className = "msg err";
    msg.textContent = r.result === "network" || r.result === "error" ? "We couldn't reach Nambi. Check your connection and tap Join the waitlist again."
      : r.result === "busy" || r.result === "slow_down" ? "A lot of people are joining right now. Please try again in a little while."
      : r.result === "not_18" ? "You need to be 18 or over to join."
      : "Please check your details and try again.";
  });
  $("b-retry").addEventListener("click", start);
  start();
})();
