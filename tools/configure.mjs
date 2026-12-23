// Points the site at a backend and locks each page's security policy to that address.
// Usage: node tools/configure.mjs <supabase-url> <publishable-key> [turnstile-site-key]
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const [address = "", key = "", turnstile = ""] = process.argv.slice(2);
const origin = address && new URL(address).origin;

if (key && !key.startsWith("sb_publishable_")) {
  console.error("That isn't a publishable key (sb_publishable_...). Never put a secret key in this repository.");
  process.exit(1);
}
if (Boolean(origin) !== Boolean(key)) {
  console.error("Usage: node tools/configure.mjs <supabase-url> <publishable-key> [turnstile-site-key]");
  process.exit(1);
}

const configFile = new URL("assets/js/config.js", root);
const values = { supabaseUrl: origin, supabaseKey: key, turnstileSiteKey: turnstile };
writeFileSync(
  configFile,
  readFileSync(configFile, "utf8").replace(/export const config = \{[\s\S]*\};/, () =>
    `export const config = {\n${Object.entries(values).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},\n`).join("")}};`),
);

const captcha = "https://challenges.cloudflare.com";
for (const page of readdirSync(root).filter((name) => name.endsWith(".html"))) {
  const withCaptcha = page === "login.html" && turnstile;
  const policy = [
    "default-src 'none'",
    `script-src 'self'${withCaptcha ? ` ${captcha}` : ""}`,
    "style-src 'self'",
    "font-src 'self'",
    `img-src 'self' data:${origin ? ` ${origin}` : ""}`,
    `connect-src 'self'${origin ? ` ${origin}` : ""}`,
    ...(withCaptcha ? [`frame-src ${captcha}`] : ["require-trusted-types-for 'script'"]),
    "form-action 'self'",
    "base-uri 'none'",
  ].join("; ");
  const file = new URL(page, root);
  const html = readFileSync(file, "utf8");
  const tag = /(<meta http-equiv="Content-Security-Policy" content=")[^"]*(">)/;
  if (!tag.test(html)) throw new Error(`${page} has no security policy tag`);
  writeFileSync(file, html.replace(tag, (_, start, end) => start + policy + end));
}
console.log(origin ? `Site now uses ${origin}` : "Site is disconnected from any backend");
