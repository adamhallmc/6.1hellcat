# 6.1hellcat.com

The public pages of the 6.1HELLCAT store: layout, styling and order flow in plain HTML, CSS and JavaScript, with no build step.

**This repository is public.** It holds no customer data, tune files, prices or secret keys. Those live in a separate private backend, which checks every request itself and doesn't trust these pages.

## Pages

| Page | Purpose |
|---|---|
| `index.html`, `shop.html`, `product.html` | Storefront, read from the backend's catalog |
| `cart.html` | Cart. Payment happens on Stripe's page |
| `login.html` | Sign-in with an emailed code, plus an authenticator app if it's turned on |
| `portal.html` | Customer orders, tunes, garage, requests and account |
| `admin.html` | Staff layout. It shows nothing unless the backend confirms staff access |
| `terms.html`, `privacy.html` | Drafts to replace before launch |

## Connect it to a backend

```
node tools/configure.mjs https://YOUR-REF.supabase.co sb_publishable_... [turnstile-site-key]
```

This writes `assets/js/config.js` and locks each page's security policy to that one address. It refuses anything that isn't a publishable key.

## Preview

```
python3 -m http.server 3000
```

## Rules for changes

- Build page content with `h()` from `assets/js/ui.js`. Never use `innerHTML`.
- Don't load scripts from other sites. `assets/vendor` holds the one library used, an unmodified copy of `@supabase/supabase-js` 2.121.0.
- Never commit a secret key, a customer's details or a calibration file.
