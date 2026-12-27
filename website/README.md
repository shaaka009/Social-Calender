# join-social.com website

Static site deployed via Cloudflare Workers + Static Assets (from repo `website/`).

## Production branch

Use **`main`**. Build settings:

- **Path / root directory:** `/website`
- **Build command:** empty
- **Deploy command:** `npx wrangler deploy`
- **Env:** `SKIP_DEPENDENCY_INSTALL=true` (optional; avoids installing Expo/Django)

Do **not** add a `_redirects` rule that maps `/reset-password/*` → `index.html` — Cloudflare rejects that as an infinite loop.

## Password reset

Emails link to:

`https://join-social.com/reset.html?uid=...&token=...`

That page POSTs to `https://api.join-social.com/api/password-reset/<uid>/<token>/`.
Ensure Render has `FRONTEND_BASE_URL=https://join-social.com` (CORS falls back to this if `CORS_ALLOWED_ORIGINS` is unset).

Reset logic lives in `reset.js` (styles in `reset.css`), shared by `reset.html` and `reset-password/index.html`.

## Security headers

`_headers` sets HSTS, nosniff, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, and a strict CSP on every page. The CSP has no `'unsafe-inline'`, so **do not add inline `<script>`, `<style>`, `style=""`, or `on*=""` handlers** — use `.js` / `.css` files. Allowed third parties: Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) and `connect-src` to `https://api.join-social.com`; update the CSP if you add others.

Rules apply in file order and matching rules combine (duplicate values are comma-joined), so per-path overrides go after `/*` and detach first with `! Header-Name`. Reset routes override to `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.

## Apple App Site Association

`/.well-known/apple-app-site-association` uses `P6R3GJTPJM.com.joinsocial.calendar`
(Apple Team ID + iOS bundle identifier `com.joinsocial.calendar`). Update the
`appID` if either value changes.

## Local preview

```bash
npx --yes serve website
```
