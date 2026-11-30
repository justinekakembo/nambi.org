// Cancel an RSVP. The secret token is in the URL #fragment, which browsers never send to servers
// or in referrers. Cancelling needs a button press (not just opening the link), so email
// scanners that pre-open links can't cancel anyone's seat.
(function () {
  var FN = "https://ifhkzdcofnetmuncaqtl.supabase.co/functions/v1/rsvp";
  var fl = document.createElement("link");
  fl.rel = "stylesheet";
  fl.href = "https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@1,6..96,700&family=Figtree:wght@400;600&display=swap";
  document.head.appendChild(fl);

  var $ = function (id) { return document.getElementById(id); };
  var token = new URLSearchParams(location.hash.slice(1)).get("t") || "";

  function done(head, body) {
    $("c-ask").hidden = true;
    $("c-head").textContent = head;
    $("c-body").textContent = body;
    $("c-done").hidden = false;
    $("c-head").focus();
  }

  if (!/^[0-9a-f-]{36}$/i.test(token)) {
    return done("This link isn't complete.", "Open the cancel link from your RSVP email again, or write to hello@nambi.org and we'll cancel it for you.");
  }
  $("c-ask").hidden = false;

  $("c-yes").addEventListener("click", function () {
    $("c-yes").disabled = true;
    $("msg").className = "msg";
    $("msg").textContent = "Cancelling…";
    fetch(FN, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel", token: token }) })
      .then(function (r) { return r.json(); })
      .then(function (b) {
        history.replaceState(null, "", location.pathname);   // drop the token from the address bar
        if (b.result === "cancelled") return done("Your RSVP is cancelled.", "Thank you for letting us know. We hope to see you at the next one.");
        if (b.result === "already_cancelled") return done("Already cancelled.", "This RSVP was cancelled earlier. Nothing else to do.");
        if (b.result === "not_found") return done("We couldn't find that RSVP.", "It may have been removed after the event. Write to hello@nambi.org if you need help.");
        throw new Error("unexpected");
      })
      .catch(function () {
        $("c-yes").disabled = false;
        $("msg").className = "msg err";
        $("msg").textContent = "We couldn't reach Nambi. Check your connection and try again.";
      });
  });
})();
