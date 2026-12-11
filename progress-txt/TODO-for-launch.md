# TODO for MVP Launch (App Store / TestFlight)

This file is a **single source of truth** for what's left before shipping an MVP, based on an audit of the repo (frontend Expo + backend Django) and the gaps we identified.

---

## Domains & architecture (decided)

Owned domains: **join-social.com** and **join-social.net** (registered at **Porkbun**).

- **Primary:** `join-social.com`. Redirect `join-social.net` → `join-social.com` (301).
- **Landing / legal:** `https://join-social.com` — host `/privacy` and `/support` (or `support@join-social.com`).
- **Backend API:** `https://api.join-social.com` (Render Web Service custom domain).
- **Deep links + password reset:** `https://join-social.com` — hosts `.well-known/apple-app-site-association` and `.well-known/assetlinks.json`; this is the value for `FRONTEND_BASE_URL`.

### Locked provider choices (2026-07-29)

| Concern | Choice | Why |
|---------|--------|-----|
| DNS | **Cloudflare** (nameservers pointed from Porkbun) | Already on Cloudflare for R2; free DNS + easy static hosting + email DNS records in one place |
| Landing / legal / `.well-known` | **Cloudflare Workers + Static Assets** (`website/`) | Free HTTPS, same account, trivial static deploy |
| Transactional email | **Resend** (`noreply@join-social.com`) via HTTPS API | Render blocks outbound SMTP; free tier, clear domain verify flow |
| Support inbox (optional) | **Cloudflare Email Routing** → personal Gmail | Free catch-all / `support@` without running a mailbox |
| Apple Developer / TestFlight | **Last** | Do after domains, email, and landing are live |

Concrete env values to use:

| Var | Value |
|-----|-------|
| `DJANGO_ALLOWED_HOSTS` | `api.join-social.com,<service>.onrender.com` |
| `CORS_ALLOWED_ORIGINS` | `https://join-social.com` |
| `CSRF_TRUSTED_ORIGINS` | `https://api.join-social.com` |
| `FRONTEND_BASE_URL` | `https://join-social.com` |
| `DJANGO_ADMIN_PATH` | `manage-<random>/` (pick a hard-to-guess value; keep it out of git) |
| `TRUST_CF_CONNECTING_IP` | `True` (preset in `render.yaml`) |
| `EXPO_PUBLIC_API_URL` | `https://api.join-social.com` |
| `PASSWORD_RESET_APP_SCHEME` | `socialcalendar` (already the default; leave as-is) |

**App Store Connect (iOS), recorded 2026-12-11:** name `Join Social Calendar`, primary language English (U.S.), bundle ID `com.joinsocial.calendar`, SKU `socialcalendar`, user access Full Access. `Social Calendar` and `com.socialcalendar.app` were already taken. The name under the phone icon stays `Social Calendar`. Android package stays `com.socialcalendar.app`. Numeric Apple ID is `6845911558`. Team ID is `P6R3GJTPJM`. Apple account email is `akaash2003@gmail.com`.

---

## ✅ Completed

- [x] **Switch auth from sessions to JWT** — `djangorestframework-simplejwt` added, signin/signup return tokens, all API views use `JWTAuthentication`, token refresh endpoint at `/api/token/refresh/`
- [x] **Frontend JWT integration** — `helpers/auth.js` (expo-secure-store), `helpers/api.js` with `Authorization: Bearer` header, auto-refresh on 401, env-based `EXPO_PUBLIC_API_URL`
- [x] **Backend production settings** — `SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS`, CORS, email, and database all driven by env vars; `DATABASE_URL` auto-switches to Postgres
- [x] **Fix dashboard notification generation** — scoped to current user only, throttled to 1 refresh/hour/user (no more full-table scan on every request)
- [x] **Password reset deep link** — reset URL built from `FRONTEND_BASE_URL` env var; reset link only exposed in response when `DEBUG=True`
- [x] **Expo / App Store config** — `app.json` now has `bundleIdentifier`, `android.package`, real `scheme`, iOS permission strings, `eas.json` with build profiles
- [x] **In-app account deletion** — `DELETE /api/account/delete/` endpoint + confirmation UI on profile screen (Apple requirement)
- [x] **Sign Out** — added to profile screen with token clearing
- [x] **Remove TODO placeholders** — events tab notification button now navigates to home (notification center)
- [x] **Removed `CsrfExemptSessionAuthentication`** — cleaned up unused session auth code

### ✅ Completed in the pre-launch cleanup session

- [x] **Code cleanup (Phase 0)** — deleted dead `components/home/QuickActions.jsx`; built out `app/profile/settings/about.jsx` (name/version + Privacy/Terms/Support links to `join-social.com`); removed redundant contacts filter stub modal (tag chips already filter inline); renamed npm package `kitcal` → `social-calendar`, README + Makefile now say "Social Calendar"; removed broken `reset-project` npm script; `make test-frontend` now runs `expo lint`.
- [x] **Backend made production-serve-ready** — pinned `Django>=4.2,<5.0`; added `gunicorn` + `whitenoise`; WhiteNoise middleware + `CompressedManifestStaticFilesStorage`; `SECURE_PROXY_SSL_HEADER`, HSTS, SSL redirect, secure cookies, and `CSRF_TRUSTED_ORIGINS` (all env-gated / prod-only); Postgres now uses `CONN_MAX_AGE` + `sslmode=require` for remote DBs.
- [x] **Render config committed** — `render.yaml` blueprint (web service + Postgres, gunicorn start command, health check, all env vars scaffolded) and executable `build.sh` (installs deps, `collectstatic`, `migrate`).
- [x] **Verified** — `manage.py check --deploy` clean with a real key; `collectstatic` OK (469 files post-processed); 56/56 backend tests pass; frontend lint has 0 errors.

### ✅ Completed — Security hardening (2026-11-27)

- [x] **Health check** — `GET /api/healthz/` (unauthenticated, unthrottled, `{"status": "ok"}`); `render.yaml` now uses it instead of `/admin/login/`
- [x] **Admin moved** — mounted at env `DJANGO_ADMIN_PATH` (default `admin/`)
- [x] **Rate limiting** — DRF throttling (anon/user + scoped `auth_signin`, `auth_email`, `auth_code`, `search`, plus per-target-email limits on auth flows); local-memory cache, per process. Client IP via `TRUST_CF_CONNECTING_IP` / `NUM_PROXIES`
- [x] **Secure by default** — global DRF permission is `IsAuthenticated`; public endpoints opt in with `AllowAny`
- [x] **Token revocation** — SimpleJWT blacklist + rotation; sign-out, password change, and password reset revoke refresh tokens
- [x] **Password reset links expire after 1 hour**; verification / login-email-change codes lock after 5 wrong attempts
- [x] **Privacy** — profile details (contact email, phone, birthday, location, extra contacts) only visible to mutually accepted connections, never the login email; owner-scoped connection fields private to owner; user search needs 3+ chars, matches names or exact email, max 20, no emails returned; interactions visible only to who logged them; profile picture uploads capped at 10 MB
- [x] **Website security headers** — `website/_headers` adds HSTS, nosniff, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, and a strict CSP (no `'unsafe-inline'`); inline scripts/styles moved to `reset.js`, `reset.css`, `year.js`; reset pages get `Referrer-Policy: no-referrer` + `Cache-Control: no-store`
- [x] **render.yaml cleanup** — web service on `starter`, `DJANGO_ADMIN_PATH` + client-IP vars added, Postgres free-tier expiry warning, fixed malformed R2 comment line
- [x] **Date-dependent birthday tests fixed** — expected ids now use the occurrence's own year (were failing when ±6 months crossed a year boundary)

---

## The plan (sequenced)

### Phase 0 — Pre-flight code cleanup — ✅ DONE (see above)

### Phase 1 — Backend deployment on Render — ✅ DONE

`https://api.join-social.com` is live and serving from Render; transactional email works via Resend.

- [x] Blueprint applied from `render.yaml` → web service + Postgres
- [x] `sync: false` env vars filled: `DJANGO_ALLOWED_HOSTS` (incl. the onrender.com host), `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `FRONTEND_BASE_URL`, `DEFAULT_FROM_EMAIL`
- [x] Email: `RESEND_API_KEY` (HTTPS API; SMTP vars not needed)
- [x] First deploy ran `build.sh` (migrate + collectstatic); API smoke-tested

### Phase 1b — Production ops (open)

- [ ] **Upgrade Render web service to `starter`** (paid). `render.yaml` now says `plan: starter`; confirm the dashboard matches after the next Blueprint sync. Free tier sleeps after 15 min → ~30s cold starts.
- [ ] **Upgrade Render Postgres to a paid instance and enable backups.** Free Postgres expires 30 days after creation (data deleted) and has no backups. First **verify the current DB hasn't already expired / been recreated** (check creation date in the dashboard and that existing accounts still sign in). Then update `plan:` under `databases:` in `render.yaml` to the plan name the dashboard shows.
- [ ] **Set `DJANGO_ADMIN_PATH`** in Render (e.g. `manage-<random>/`), redeploy, bookmark the new admin URL. `/admin/` stops working once set.
- [ ] **Run migrations on deploy** — new `accounts` migrations (`0024_account_code_attempts`, `0025_backfill_manual_contact_owner` data migration) + SimpleJWT `token_blacklist` tables. Take a DB backup first if possible. `build.sh` already runs `migrate`; just watch the deploy log for errors.
- [ ] **Confirm health check** — Render's health check path should be `/api/healthz/` after the Blueprint sync (Settings → Health Check Path).
- [ ] **Schedule periodic jobs** (Render → New + → Cron Job — billed per run-minute, same repo, build command `./build.sh` or `pip install -r requirements.txt`, same env vars / `DATABASE_URL`):
  - [ ] `cd djangoproject && python manage.py flushexpiredtokens` — daily
  - [ ] `cd djangoproject && python manage.py generate_no_contact_notifications` — daily
- [ ] **Deploy the website** so the new `_headers` + externalized `reset.js` / `reset.css` / `year.js` go live (`npx wrangler deploy` from `website/`, or push to `main` if Cloudflare builds are wired). Then verify: `curl -sI https://join-social.com/ | grep -i content-security` and walk a real password reset end-to-end.

#### Media storage — ✅ code done (Cloudflare R2, private + signed URLs)

Decided: private S3-compatible bucket via `django-storages` + `boto3`, served
through short-lived signed URLs, with resize-on-upload for profile pics (chosen
to also support the future "photos attached to connections" feature). Env-gated
in `settings.py` — local dev still uses the filesystem. Remaining setup:

- [ ] Create a **Cloudflare R2 bucket** (private) + an **R2 API token** (Object Read & Write, scoped to the bucket)
- [ ] Note the account's S3 endpoint: `https://<account_id>.r2.cloudflarestorage.com`
- [ ] Set these env vars on Render (already scaffolded in `render.yaml`):
  - [ ] `AWS_STORAGE_BUCKET_NAME`
  - [ ] `AWS_S3_ENDPOINT_URL` = the R2 endpoint above
  - [ ] `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` = the R2 token's Access Key ID / Secret
  - [ ] `AWS_S3_REGION_NAME=auto` (preset in `render.yaml`)
- [ ] Upload a profile picture end-to-end against R2 and confirm the signed URL renders in the app
- [ ] (Future) `ConnectionPhoto` model + gallery UI — foundation is ready (private bucket, signed URLs, resize helper reusable for thumbnails)

### Phase 2 — DNS / domain wiring

**Providers locked:** Porkbun (registrar) → Cloudflare DNS; landing on Cloudflare Workers static assets; email via Resend HTTPS API.

- [x] Add `join-social.com` as a Cloudflare zone; point Porkbun nameservers → Cloudflare (**Active**)
- [ ] **`www.join-social.com` → apex** (currently does not resolve):
  1. Cloudflare dashboard → `join-social.com` zone → **DNS → Records → Add record**: Type `A`, Name `www`, IPv4 `192.0.2.1` (dummy; never reached), **Proxied (orange cloud) ON**.
  2. **Rules → Redirect Rules → Create rule** (or use the "Redirect from WWW to root" template): *If* hostname equals `www.join-social.com` → *Then* Dynamic redirect, expression `concat("https://join-social.com", http.request.uri.path)`, status **301**, **Preserve query string** ON.
  3. Verify: `curl -sI https://www.join-social.com/reset?uid=a&token=b` → `301` with `Location: https://join-social.com/reset?uid=a&token=b`.
- [ ] **`join-social.net` → `join-social.com`** (currently does not resolve):
  1. Cloudflare → **Add a domain** → `join-social.net` (Free plan) → copy the two assigned nameservers.
  2. Porkbun → Domain Management → `join-social.net` → **Authoritative Nameservers** → replace with the Cloudflare ones. Wait until the zone shows **Active** (minutes to hours).
  3. In the `join-social.net` zone → DNS → add proxied `A` records for `@` and `www`, both `192.0.2.1`, **Proxied ON**.
  4. **Rules → Redirect Rules → Create rule**: *If* hostname is in {`join-social.net`, `www.join-social.net`} → Dynamic redirect `concat("https://join-social.com", http.request.uri.path)`, **301**, preserve query string.
  5. SSL/TLS → Edge Certificates → enable **Always Use HTTPS**. Verify `curl -sI https://join-social.net/privacy` → 301 to `https://join-social.com/privacy`.
- [x] Point `api.join-social.com` (CNAME) at the Render service; custom domain live
- [x] Deploy `website/` to Cloudflare (Workers + static assets); apex serves Social Calendar
- [x] Password reset web page at `https://join-social.com/reset.html`
- [ ] Confirm Render + Cloudflare **production branch = `main`** (repo consolidated)
- [x] Set `EXPO_PUBLIC_API_URL=https://api.join-social.com` in the frontend `.env`
- [x] Resend domain verified + emails via HTTPS API (SMTP blocked on Render)

### Phase 3 — Deep links (password-reset emails open the app)

- [ ] Host `https://join-social.com/.well-known/apple-app-site-association` (JSON, `appID` = `P6R3GJTPJM.com.joinsocial.calendar`, served as `application/json`, no extension)
- [ ] Host `https://join-social.com/.well-known/assetlinks.json` (Android, package `com.socialcalendar.app` + SHA-256 cert fingerprint from EAS)
- [ ] Add to `app.json` iOS: `"associatedDomains": ["applinks:join-social.com"]`
- [ ] Add to `app.json` Android `intentFilters`: an `autoVerify` https filter for `join-social.com` (in addition to the existing `socialcalendar` scheme)
- [ ] Verify reset flow end-to-end: request reset → email link (`https://join-social.com/reset.html?uid=...&token=...`) opens the web form → sign in in the app

### Phase 4 — Privacy / legal / store prerequisites

- [x] Write + host **privacy policy** at `https://join-social.com/privacy`
- [x] Create **support** page at `https://join-social.com/support` (Email Routing for `support@` optional)
- [x] Host **terms** at `https://join-social.com/terms`
- [x] Create the App Store Connect app `Join Social Calendar` (`com.joinsocial.calendar`, SKU `socialcalendar`, English U.S., Full Access)
- [x] Record Team ID `P6R3GJTPJM` and numeric Apple ID `6845911558` in `eas.json`
- [x] Fill `eas.json` `appleId` with `akaash2003@gmail.com`

### Phase 5 — Build, test, submit

- [ ] `eas build -p ios --profile production` → first TestFlight build
- [ ] Real-device smoke test (auth, onboarding, contacts, events, password reset deep link, account deletion)
- [ ] App Store metadata: screenshots, description, keywords, privacy questionnaire, review notes
- [ ] Submit to TestFlight, then App Store review
- [ ] (Optional) Android/Play Store follow-up with the same backend
