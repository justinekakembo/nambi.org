// Nambi sign-in by one-time code. Shared by the claim page and the sign-in page.
//
// Every channel works the same way: send a code to an address, then check the code
// on the same screen. Email is the only channel today. WhatsApp and SMS (through
// Supabase's Twilio integration) are listed so they can be switched on behind the
// phone_sign_in switch without changing the screens: the claim page asks the server
// which channels are on and shows a choice only when there is more than one.
(function () {
  "use strict";
  var CHANNELS = {
    email:    { label: "Email",              field: "email", inputType: "email", autocomplete: "email",
                prompt: "Your email address", placeholder: "you@example.com" },
    whatsapp: { label: "WhatsApp",           field: "phone", inputType: "tel", autocomplete: "tel", channel: "whatsapp",
                prompt: "Your WhatsApp number, with country code", placeholder: "+256 7…" },
    sms:      { label: "Text message (SMS)", field: "phone", inputType: "tel", autocomplete: "tel", channel: "sms",
                prompt: "Your phone number, with country code", placeholder: "+256 7…" }
  };
  var EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

  // Returns the cleaned address, or null if it isn't valid for the channel.
  function clean(ch, value) {
    var v = String(value || "").trim();
    if (CHANNELS[ch].field === "email") { v = v.toLowerCase(); return EMAIL_RE.test(v) && v.length <= 254 ? v : null; }
    var d = v.replace(/[^\d+]/g, "");
    if (/^0[0-9]{9}$/.test(d)) d = "+256" + d.slice(1);   // local Ugandan 07xx… -> +256 7xx…
    if (d.charAt(0) !== "+") d = "+" + d;
    return /^\+[1-9][0-9]{7,14}$/.test(d) ? d : null;
  }

  // redirectTo: where the link in the email (if she taps it instead of typing the code) should land.
  function send(sb, ch, address, redirectTo) {
    var c = CHANNELS[ch];
    if (c.field === "email") {
      return sb.auth.signInWithOtp({ email: address, options: { shouldCreateUser: true, emailRedirectTo: redirectTo } });
    }
    return sb.auth.signInWithOtp({ phone: address, options: { shouldCreateUser: true, channel: c.channel } });
  }

  function verify(sb, ch, address, code) {
    var c = CHANNELS[ch], token = String(code || "").replace(/\D/g, "");
    return c.field === "email"
      ? sb.auth.verifyOtp({ email: address, token: token, type: "email" })
      : sb.auth.verifyOtp({ phone: address, token: token, type: "sms" });   // Supabase uses "sms" for WhatsApp codes too
  }

  // Friendly text for an error from send() or verify().
  function errorText(err, stage) {
    var m = (err && (err.message || err.code)) || "";
    if (err && (err.status === 429 || /rate|too many|security purposes/i.test(m))) return "Too many tries. Please wait a few minutes, then try again.";
    if (stage === "verify") return "That code didn't work. Check it and try again, or send a new code.";
    return "We couldn't send a code. Check the address and try again.";
  }

  window.NambiSignIn = { CHANNELS: CHANNELS, clean: clean, send: send, verify: verify, errorText: errorText };
})();
