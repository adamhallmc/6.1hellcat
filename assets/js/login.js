import { access, connected, db, keepSignedIn, keptSignedIn } from "./api.js";
import { config } from "./config.js";
import { $, attempt, field, form, h } from "./ui.js";

const target = $("#login");
const asked = new URLSearchParams(location.search).get("next");
const next = ["cart", "portal", "admin"].includes(asked) ? asked : "portal"; // fixed list, so links can't redirect elsewhere
const digits = (input) => input.value.replace(/\D/g, "");
const codeInput = (length) => h("input", { class: "code-input", inputmode: "numeric", autocomplete: "one-time-code", maxlength: length + 2, required: true });

async function proceed() {
  const me = await access();
  if (me?.user_id) location.replace(`${next}.html`);
  else if (me?.needs_code) askAuthenticator();
  else askEmail();
}

if (!connected) target.replaceChildren(h("p", { class: "empty" }, "The store isn't open yet. Check back soon."));
else proceed().catch(askEmail);

function askEmail() {
  const email = h("input", { type: "email", autocomplete: "email", required: true, maxlength: 254 });
  const captcha = challenge();
  target.replaceChildren(form({}, "Email me a code", async () => {
    await send(email.value.trim(), captcha);
    askCode(email.value.trim());
  }, h("p", {}, "We'll email you a code. New here? This sets up your account too."), field("Email", email), captcha.el));
  email.focus();
}

async function send(email, captcha) {
  const { error } = await db.auth.signInWithOtp({ email, options: { captchaToken: captcha.token() } });
  captcha.reset();
  if (error) throw new Error(error.status === 429 ? "Wait a minute before asking for another code." : "We couldn't send a code. Check the address and try again.");
}

function askCode(email) {
  const code = codeInput(8);
  const output = h("p", { class: "message bad" });
  const captcha = challenge();
  const keep = h("input", { type: "checkbox", checked: keptSignedIn() });
  target.replaceChildren(
    form({}, "Sign in", async () => {
      keepSignedIn(keep.checked);
      const { error } = await db.auth.verifyOtp({ email, token: digits(code), type: "email" });
      if (error) throw new Error("That code didn't work. Check it, or ask for a new one.");
      await proceed();
    }, h("p", {}, "If ", h("strong", {}, email), " can receive mail, a code is on its way. It expires in 10 minutes."), field("Code from the email", code),
      h("label", { class: "check field" }, keep, "Keep me signed in on this device for 30 days. Leave this off on a shared computer.")),
    h("div", { class: "section" }, captcha.el, output, h("div", { class: "actions" },
      h("button", { class: "quiet compact", type: "button", onclick: (e) => attempt(e.target, output, () => send(email, captcha)) }, "Send a new code"),
      h("button", { class: "quiet compact", type: "button", onclick: askEmail }, "Use another email"))));
  code.focus();
}

function askAuthenticator() {
  const code = codeInput(6);
  target.replaceChildren(form({}, "Continue", async () => {
    const { data, error } = await db.auth.mfa.listFactors();
    const factor = data?.totp[0];
    if (error || !factor) throw new Error("We couldn't find your authenticator app. Sign in again.");
    const result = await db.auth.mfa.challengeAndVerify({ factorId: factor.id, code: digits(code) });
    if (result.error) throw new Error("That code didn't match. Wait for the next one and try again.");
    await proceed();
  }, h("p", {}, "Open your authenticator app and enter the 6-digit code for 6.1HELLCAT."), field("Authenticator code", code)));
  code.focus();
}

/** Cloudflare Turnstile, used only when a site key is set. */
function challenge() {
  const el = h("div", { class: "field" });
  if (!config.turnstileSiteKey) return { el, token: () => undefined, reset: () => {} };
  let widget;
  loadTurnstile()
    .then(() => { if (el.isConnected) widget = window.turnstile.render(el, { sitekey: config.turnstileSiteKey, theme: "light" }); })
    .catch(() => el.replaceChildren(h("p", { class: "message bad" }, "The security check didn't load. Turn off any ad blocker for this page and reload.")));
  return {
    el,
    token: () => {
      const token = widget && window.turnstile.getResponse(widget);
      if (!token) throw new Error("Finish the security check above the button, then try again.");
      return token;
    },
    reset: () => window.turnstile.reset(widget),
  };
}
let turnstileReady;
function loadTurnstile() {
  return turnstileReady ??= new Promise((resolve, reject) => {
    document.head.append(h("script", { src: "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit", onload: resolve, onerror: reject }));
  });
}
