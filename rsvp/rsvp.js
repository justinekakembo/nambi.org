// Nambi RSVP page. No trackers, no third-party scripts. Event details come live from the database
// through the `rsvp` Edge Function, so edits in Supabase show here without re-publishing the page.
(function () {
  var FN = "https://ifhkzdcofnetmuncaqtl.supabase.co/functions/v1/rsvp";
  var EVENT = "kampala-2026-12";
  var TIMEOUT = 25000; // generous for slow 3G

  // Web fonts load after the page is usable; system fonts show until then.
  var fl = document.createElement("link");
  fl.rel = "stylesheet";
  fl.href = "https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@1,6..96,700&family=Figtree:wght@400;600&display=swap";
  document.head.appendChild(fl);

  var $ = function (id) { return document.getElementById(id); };
  function only(id) {
    ["s-loading", "s-error", "s-closed", "s-form", "s-done"].forEach(function (s) { $(s).hidden = s !== id; });
  }
  function request(url, opts) {
    var ctl = "AbortController" in window ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, TIMEOUT) : null;
    if (ctl) opts.signal = ctl.signal;
    return fetch(url, opts).then(function (r) {
      if (t) clearTimeout(t);
      return r.json().then(function (j) { return { status: r.status, body: j }; });
    });
  }

  var eventTitle = "In Our Image";
  var photoFull = false, makeupFull = false;
  // Makeup is for the photo session, so it only appears once the photo box is ticked.
  $("f-photo").addEventListener("change", function () {
    var on = $("f-photo").checked;
    $("makeup-row").hidden = !on || makeupFull;
    $("makeup-full").hidden = !on || !makeupFull;
    if (!on || makeupFull) $("f-makeup").checked = false;
  });
  request(FN + "?event=" + EVENT, { method: "GET" }).then(function (res) {
    if (res.status !== 200) throw new Error("load");
    var ev = res.body;
    eventTitle = ev.title;
    $("title").textContent = ev.title;
    document.title = "RSVP · " + ev.title + " · Nambi";
    $("d-date").textContent = ev.date;
    $("d-time").textContent = ev.time;
    $("d-venue").textContent = ev.venue;
    $("details").removeAttribute("aria-busy");
    if (!ev.open) return only("s-closed");
    if (ev.full) { $("full-note").hidden = false; $("submit").textContent = "Join the event waitlist"; }
    if (ev.photo_full) { photoFull = true; $("photo-open").hidden = true; $("photo-full").hidden = false; }
    if (ev.makeup_full) makeupFull = true;
    only("s-form");
  }).catch(function () {
    ["d-date", "d-time", "d-venue"].forEach(function (id) { $(id).textContent = "—"; });
    only("s-error");
  });

  var FIELD_MSG = {
    first_name: ["f-name", "Please enter your first name."],
    email: ["f-email", "Please enter a valid email address."],
    whatsapp: ["f-wa", "WhatsApp number: digits only, with an optional + at the start."],
    org: ["f-org", "Campus or organisation is too long."]
  };
  function say(t, err) { $("msg").textContent = t || ""; $("msg").className = "msg" + (err ? " err" : ""); }
  function bad(field) {
    var f = FIELD_MSG[field];
    $(f[0]).setAttribute("aria-invalid", "true");
    $(f[0]).focus();
    say(f[1], true);
  }
  function done(head, body) {
    $("done-head").textContent = head;
    $("done-body").textContent = body;
    only("s-done");
    $("done-head").setAttribute("tabindex", "-1");
    $("done-head").focus();
  }

  $("form").addEventListener("submit", function (e) {
    e.preventDefault();
    ["f-name", "f-email", "f-wa", "f-org"].forEach(function (id) { $(id).removeAttribute("aria-invalid"); });
    var name = $("f-name").value.trim(), email = $("f-email").value.trim();
    var wa = $("f-wa").value.trim(), org = $("f-org").value.trim();
    if (!name) return bad("first_name");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad("email");
    if (wa && !/^\+?[0-9 ]{7,20}$/.test(wa)) return bad("whatsapp");
    if (!$("f-18").checked) { $("f-18").focus(); return say("Please confirm you are 18 or older.", true); }

    $("submit").disabled = true;
    say("Sending…");
    request(FN, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "submit", event: EVENT, first_name: name, email: email, whatsapp: wa, org: org,
        is_18_plus: true, join_waitlist: $("f-wl").checked, company_site: $("f-site").value,
        wants_photo: !photoFull && $("f-photo").checked,
        wants_makeup: !photoFull && !makeupFull && $("f-photo").checked && $("f-makeup").checked
      })
    }).then(function (res) {
      var b = res.body || {};
      $("submit").disabled = false;
      if (b.result === "ok") {
        var mailNote = b.email_sent ? "We've emailed your details to " + email + "."
          : "Our confirmation email didn't go through. If you don't hear from us, write to hello@nambi.org.";
        if (b.makeup_was_full) mailNote = "Makeup sessions filled up just before you signed up, so you're down for the photo session without makeup. " + mailNote;
        if (b.photo_was_full) mailNote ="The photo session filled up just before you signed up, so you're down for the event only. " + mailNote;
        if (b.status === "event_waitlist")
          return done("You're on the waitlist, " + name + ".", "Every seat is taken right now. We'll email you if one opens. " + mailNote);
        return done("You're in, " + name + ".", "Your seat at " + eventTitle + " is confirmed. " + mailNote);
      }
      if (b.result === "duplicate")
        return done("You're already signed up.", "That email already has " + (b.status === "event_waitlist" ? "a place on the waitlist" : "a seat") + ". Check your inbox (and spam) for our email.");
      if (b.result === "invalid" && FIELD_MSG[b.field]) return bad(b.field);
      if (b.result === "not_18") return say("Please confirm you are 18 or older.", true);
      if (b.result === "closed") return only("s-closed");
      if (b.result === "rate_limited") return say("Too many sign-ups from this connection. Please try again in an hour.", true);
      say("Something went wrong. Please try again.", true);
    }).catch(function () {
      $("submit").disabled = false;
      say("We couldn't reach Nambi. Check your connection and try again; your answers are still here.", true);
    });
  });
})();
