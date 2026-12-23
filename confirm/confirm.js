(function () {
  "use strict";
  // Her answer to the email "Would you like to receive your photos?". The link holds a single-use token after the #.
  // Opening this page records nothing; only the Confirm button does.
  var FN = "https://ifhkzdcofnetmuncaqtl.supabase.co/functions/v1/confirm";
  var KEY = "sb_publishable_FBb70laky2ThV1RoipdBGg_UmPyqLaB";
  var $ = function (id) { return document.getElementById(id); };
  var SECTIONS = ["s-loading", "s-choice", "s-done-yes", "s-done-no", "s-problem"];
  function show(id) { SECTIONS.forEach(function (s) { $(s).hidden = s !== id; }); }

  var hp = new URLSearchParams(location.hash.slice(1));
  var token = hp.get("t") || "", a = hp.get("a") === "no" ? "no" : "yes";

  var PROBLEMS = {
    not_found: ["We couldn't find this link.", "Please open the full link from our email. If it still doesn't work, reply to our email."],
    expired:   ["This link has expired.", "Reply to our email and we'll send you a new one."],
    revoked:   ["This link has been replaced.", "We sent you a newer email. Please use the buttons in the newest one."],
    answered:  ["You've already answered this email.", "Thank you. If you need to change something, reply to our email."],
    not_held:  ["Your photos aren't waiting here any more.", "If you think this is a mistake, reply to our email."],
    network:   ["We couldn't reach Nambi.", "Check your connection, then tap Try again."],
    error:     ["Something went wrong.", "Please tap Try again. If it keeps happening, reply to our email."],
    slow_down: ["Please wait a moment.", "Too many requests. Tap Try again in a minute."]
  };
  function problem(key, answer) {
    var p = PROBLEMS[key] || PROBLEMS.error;
    $("problem-title").textContent = p[0];
    $("problem-text").textContent = key === "answered" && answer === "yes" ? "Thank you. We'll send you a private link to see and download your photos."
      : key === "answered" && answer === "no" ? "Your photos have been deleted. Thank you for coming to the photo day." : p[1];
    $("problem-retry").hidden = key !== "network" && key !== "error" && key !== "slow_down";
    show("s-problem");
  }

  async function call(body) {
    try {
      var r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: KEY }, body: JSON.stringify(body) });
      return await r.json();
    } catch (e) { return { result: "network" }; }
  }

  async function load() {
    show("s-loading");
    if (!token) return problem("not_found");
    var r = await call({ action: "preview", token: token, a: a });
    if (r.result !== "ok") return problem(r.result, r.answer);
    $("greeting").textContent = r.first_name ? "Hi " + r.first_name : "Hi";
    $("choice-text").textContent = r.text;
    $("b-confirm").textContent = r.button || "Confirm";
    $("already").hidden = !(a === "yes" && r.already_confirmed);
    $("b-switch").textContent = a === "yes" ? "I'd like to choose \"No, please delete them\" instead" : "I'd like to choose \"Yes, send me my photos\" instead";
    $("b-confirm").disabled = false; $("m-confirm").textContent = "";
    show("s-choice");
  }

  $("b-switch").addEventListener("click", function () {
    a = a === "yes" ? "no" : "yes";
    try { history.replaceState(null, "", location.pathname + "#t=" + encodeURIComponent(token) + "&a=" + a); } catch (e) {}
    load();
  });
  $("b-confirm").addEventListener("click", async function () {
    $("b-confirm").disabled = true; $("b-switch").disabled = true;
    $("m-confirm").className = "msg"; $("m-confirm").textContent = "Saving…";
    var r = await call({ action: "answer", token: token, a: a, confirm: true });
    $("b-switch").disabled = false;
    if (r.result === "ok") {
      try { history.replaceState(null, "", location.pathname); } catch (e) {}   // the link is single-use; take it out of the address bar
      token = "";
      return show(a === "yes" ? "s-done-yes" : "s-done-no");
    }
    $("b-confirm").disabled = false;
    if (r.result === "network" || r.result === "error" || r.result === "slow_down") {
      $("m-confirm").className = "msg err";
      $("m-confirm").textContent = "That didn't save. Check your connection and tap Confirm again.";
      return;
    }
    problem(r.result, r.answer);
  });
  $("b-retry").addEventListener("click", load);

  load();
})();
