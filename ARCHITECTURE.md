# Social Calendar — Project Architecture

This document describes the **current** architecture of Social Calendar (product branding: **join-social**): a relationship-focused mobile app for tracking contacts, interactions, events, and reminders. It reflects the codebase as of the latest working tree, not an aspirational roadmap.

---

## 1. High-level overview

Social Calendar is a **three-surface system**:

| Surface | Role | Stack |
|--------|------|--------|
| **Mobile app** | Primary product UI (iOS / Android; Expo web optional) | Expo 54 · React Native 0.81 · Expo Router 6 |
| **API backend** | Auth, domain data, notifications, media | Django 4.2 · Django REST Framework · SimpleJWT |
| **Marketing / legal site** | Landing, privacy, terms, support, web password reset | Static HTML/CSS on Cloudflare Workers |

```
┌─────────────────────┐     HTTPS / JSON      ┌──────────────────────────┐
│  Expo mobile app    │ ◄──────────────────► │  Django REST API         │
│  (expo-router)      │   Bearer JWT          │  /api/*                  │
│  SecureStore tokens │                       │  Gunicorn + WhiteNoise   │
└─────────┬───────────┘                       └────────────┬─────────────┘
          │ deep links / Universal Links                    │
          ▼                                                 │
┌─────────────────────┐                                     │
│  join-social.com    │ ── password-reset POST ─────────────┘
│  (Cloudflare)       │
└─────────────────────┘

External services (production):
  • Render — API + Postgres
  • Cloudflare R2 — private user media (S3 API, signed URLs)
  • Resend (via django-anymail) — transactional email
```

**Product intent:** act as a personal secretary for social connections—contacts (manual + app-user connections), interaction logging, calendar events, tags, birthdays, and “no contact” / upcoming-event reminders.

---

## 2. Repository layout

```
Social-Calender/
├── app/                      # Expo Router screens (file-based routes)
├── assets/                   # Fonts, icons, splash, logos
├── components/               # Reusable UI (cards, pickers, home widgets)
├── constants/                # Theme, event types, tag colors
├── helpers/                  # API client, auth storage, React Query hooks
├── djangoproject/            # Django project + single app `accounts`
├── website/                  # Static marketing/legal site (Cloudflare)
├── progress-txt/             # Internal product notes (not runtime)
├── app.json                  # Expo app config (scheme, permissions, plugins)
├── eas.json                  # EAS Build / Submit profiles
├── package.json              # Frontend dependencies & scripts
├── requirements.txt          # Backend Python dependencies
├── Makefile                  # Local install / run / migrate / test
├── build.sh                  # Render build: pip, collectstatic, migrate
├── render.yaml               # Render Blueprint (API + Postgres)
├── README.md                 # Setup & env vars
└── ARCHITECTURE.md           # This file
```

There is **one Django app** (`accounts`) that owns all domain models and API endpoints. The Expo app is a monorepo sibling, not a separate git repo.

---

## 3. Frontend architecture (Expo / React Native)

### 3.1 Runtime and tooling

| Concern | Choice |
|--------|--------|
| Framework | Expo SDK **~54**, React **19.1**, React Native **0.81** |
| Navigation | **expo-router** (file-based), typed routes experiment on |
| Data fetching / cache | **TanStack React Query** v5 (root `QueryClient` in `app/_layout.jsx`) |
| Auth token storage | **expo-secure-store** on iOS/Android; in-memory fallback on web |
| UI primitives | Custom components + `@expo/vector-icons`, calendars, maps, image picker |
| Native builds | **EAS** (`eas.json`: development / preview / production) |
| Deep link scheme | `socialcalendar://` (must match backend `PASSWORD_RESET_APP_SCHEME`) |

Entry point: `"main": "expo-router/entry"` in `package.json`.

### 3.2 Screen map (`app/`)

Expo Router maps the filesystem to routes. Root layout wraps the tree in React Query and registers session-expiry handling.

```
app/
├── _layout.jsx                 # QueryClient, RootSiblingParent, useRequireAuth
├── index.jsx                   # Splash → /home or /welcome after session check
├── welcome.jsx                 # Unauthenticated landing
├── (auth)/
│   ├── signin.jsx
│   └── forgot-password.jsx
├── onboarding/
│   ├── signup.jsx
│   ├── verify-email.jsx
│   ├── step1.jsx … step3.jsx   # Profile completion steps
│   └── _layout.jsx
├── (tabs)/
│   ├── _layout.jsx             # Bottom tabs: Map · Contacts · Home · Events · Profile
│   ├── index.jsx               # Hidden tab redirect helper (href: null)
│   ├── map.jsx                 # Contacts map, hidden where maps can't render
│   ├── contacts.jsx
│   ├── home.jsx
│   ├── events.jsx
│   └── profile.jsx
├── contacts/
│   ├── new.jsx
│   ├── requests.jsx            # Incoming connection requests
│   └── [id]/
│       ├── index.jsx           # Contact detail: Info · Interactions · Gallery
│       ├── edit.jsx
│       ├── delete.jsx
│       └── log-interaction.jsx
├── events/
│   ├── new.jsx
│   ├── invites.jsx             # Pending event invites
│   └── [id]/
│       ├── index.jsx
│       ├── edit.jsx
│       └── delete.jsx
├── profile/
│   ├── edit.jsx
│   ├── change-login-email.jsx
│   ├── settings/               # Account, password, about, delete
│   └── tags/                   # Tag CRUD
└── reset-password/[uid]/[token].jsx   # In-app password reset deep link
```

**Tab bar:** Map, Contacts, Home, Events, Profile (`app/(tabs)/_layout.jsx`). The `(tabs)/index` screen is not shown in the tab bar (`href: null`).

### 3.3 Auth & route protection

1. **Splash** (`app/index.jsx`) calls `ensureValidSession()` and routes to `/home` or `/welcome`.
2. **`useRequireAuth`** (root layout) treats segments `welcome`, `(auth)`, `onboarding`, `reset-password`, `verify-email` as public; everything else requires a valid JWT session.
3. **`apiFetch`** attaches `Authorization: Bearer <access>`, refreshes on **401** via `/api/token/refresh/`, and on hard failure clears tokens and invokes `setOnSessionExpired` → clear React Query cache → `/welcome`.

Token lifetimes (backend): access **30 minutes**, refresh **90 days**, refresh rotation enabled. Rotated refresh tokens are **blacklisted** (SimpleJWT `token_blacklist`); sign-out, password change, and password reset also revoke the user's refresh tokens, so other devices are signed out once their access token expires.

### 3.4 API base URL resolution (`helpers/api.js`)

| Environment | Behavior |
|-------------|----------|
| `EXPO_PUBLIC_API_URL` set | Always used (required in production builds) |
| `__DEV__`, unset | Prefer Metro host LAN IP + port **8000** so physical devices reach Django |
| Simulator / localhost | `http://127.0.0.1:8000` |
| Production without env | Throws at module load |

All REST paths are centralized in `ENDPOINTS`.

### 3.5 Helpers vs components

**`helpers/`** — networking and domain hooks (not UI):

| Module | Responsibility |
|--------|----------------|
| `api.js` | Base URL, endpoints, `apiFetch`, session refresh |
| `auth.js` | SecureStore token CRUD, JWT expiry decode |
| `useRequireAuth.js` | Client-side route guard |
| `useContacts.js` / `useConnection.js` / `useContactRequests.js` | Connections CRUD & requests |
| `useDashboard.js` | Home dashboard payload |
| `useProfile.js` | Profile get/update |
| `useTags.js` | Tags CRUD |
| `avatar.js`, `common.js`, `tagStripStyles.js` | Presentation helpers |
| `useLoading.js`, `useSubmitGuard.js` | UX guards |

**`components/`** — presentational building blocks (`ScreenWrapper`, `CustomButton`/`CustomInput`, `ContactCard`, `EventCard`, home `CalendarPreview` / `NotificationList`, tag chips/modals, date pickers).

**`constants/`** — `theme.js` (colors, radii, typography tokens), `eventTypes.js`, `tagColors.js`.

### 3.6 Notable client libraries

- `@tanstack/react-query` — server state
- `react-native-calendars` — calendar UI
- `react-native-maps` — maps for chosen cities, placed with coordinates in `constants/cityCoordinates.json`
- `expo-image-picker` — profile pictures
- `react-native-reanimated` / gesture-handler / screens — navigation & motion
- `react-native-root-toast` — toasts (via `RootSiblingParent`)

---

## 4. Backend architecture (Django)

### 4.1 Project structure

```
djangoproject/
├── manage.py
├── djangoproject/              # Project package
│   ├── settings.py             # Env-driven config (DB, CORS, email, R2, JWT)
│   ├── urls.py                 # admin (DJANGO_ADMIN_PATH) + api/ + media in DEBUG
│   ├── wsgi.py / asgi.py
└── accounts/                   # Sole domain app
    ├── models.py
    ├── serializers.py
    ├── views.py
    ├── urls.py
    ├── signals.py
    ├── birthday_events.py      # Virtual birthday events for dashboard
    ├── image_utils.py          # Image resize
    ├── admin.py
    ├── test_main.py
    ├── migrations/
    └── management/commands/
        ├── generate_no_contact_notifications.py
        ├── reset_db.py
        └── seed_sample_data.py
```

Root URL mount: **`/api/`** → `accounts.urls`. Django admin at **`DJANGO_ADMIN_PATH`** (default `/admin/`; production uses a hard-to-guess prefix such as `/manage-<random>/`).

### 4.2 Domain model

Identity is centered on **`Person`**. App users wrap Django’s `auth.User` via **`Account`**. Address-book edges are **`Connection`** rows (owner → target), not a single shared “Contact” table.

```
auth.User ──1:1── Account ──1:1── Person (app user)
                                      │
                 owner ───────────────┼── Tag (per-owner namespace)
                 owner ───────────────┼── Connection ──► Person (target)
                 actor/target ────────┼── Interaction
                                      │
                 user (FK) ────────── Event ◄──► Person (M2M people)
                                      │          Tag (M2M tags)
                 user ─────────────── Notification
```

| Model | Purpose |
|-------|---------|
| **Person** | Canonical individual: names, emails, phone, org, location, birthday, notes, `extra_contacts` JSON, profile picture. Manual contacts set `owner` to the creating Person; app users have `owner=null` and an `Account`. |
| **Account** | Links `User` ↔ `Person`; stores email verification codes and login-email-change codes + expiry. |
| **Connection** | Directed relationship: `pending` / `accepted` / `declined`. Owner-scoped nickname, organization label, notes, tags, `last_contact_date`, `no_contact_threshold`. Unique `(owner, target)`. |
| **Interaction** | Logged touchpoint (call, meeting, message, …). On save, updates `last_contact_date` on both connection directions when present. |
| **ContactPhoto** | Photo in the gallery between an uploader and a contact, read in both directions. 20 per gallery, 500 per uploader. Deleted on disconnect or block. |
| **Event** | User-owned calendar item with start/end dates, type enum, notes, M2M people & tags. Disconnecting or blocking removes each person from the other's events. |
| **Tag** | Owner-scoped name + hex color; attachable to connections and events. |
| **Notification** | `UPCOMING_EVENT`, `NO_CONTACT`, `EVENT_INVITE`, or `BIRTHDAY`, optionally linked to event/person. `pushed` marks handled reminder pushes. |
| **PushDevice** | Expo push token for one phone, removed when the session ends. |

**Virtual birthdays:** `birthday_events.py` synthesizes birthday “events” for the dashboard from connected people with birthdays—they are not always persisted `Event` rows.

### 4.3 API surface

Registered in `accounts/urls.py`:

| Method / path | Handler | Notes |
|---------------|---------|--------|
| `GET /api/healthz/` | `healthz` | Unauthenticated, unthrottled `{"status": "ok"}`; Render health check |
| `POST /api/signup/` | `signup` | Creates user + person + account; sends verification email |
| `POST /api/verify-email/` | `verify_email` | |
| `POST /api/verify-email/resend/` | `resend_verification_email` | |
| `POST /api/signin/` | `signin` | Returns JWT access + refresh |
| `POST /api/signout/` | `signout` | Revokes refresh tokens |
| `GET /api/user/` | `get_user` | |
| `POST /api/token/refresh/` | SimpleJWT `TokenRefreshView` | |
| `POST /api/password-reset/` | `password_reset` | Emails web + app deep links |
| `POST /api/password-reset/<uid>/<token>/` | `password_reset_confirm` | Links expire after 1 hour (`PASSWORD_RESET_TIMEOUT`) |
| `POST /api/login-email/change/request/` | Request login email change | |
| `POST /api/login-email/change/verify/` | Verify login email change | |
| `GET /api/dashboard/` | Aggregated home: events (+ virtual birthdays), notifications | Refresh of notifications throttled ~1h/user in memory |
| `GET|PATCH /api/profile/` | Profile | Multipart for avatar |
| `POST /api/account/change-password/` | | |
| `DELETE /api/account/delete/` | Full account teardown | |
| ViewSet `/api/connections/` | CRUD + accept/decline-style flows | |
| `GET\|POST /api/connections/<id>/photos/`, `DELETE .../photos/<photo_id>/` | Contact gallery | Mutual connections and own manual contacts; 60 uploads/hour |
| ViewSet `/api/users/search/` | Find app users to connect | 3+ chars; names or exact email; max 20; never returns emails |
| `POST /api/users/match/` | Match address-book emails | Contact email, which starts as the sign-in email; 10/hour; list is not stored; never returns emails |
| ViewSet `/api/interactions/` | Log / list interactions | |
| ViewSet `/api/events/` | Event CRUD | |
| ViewSet `/api/tags/` | Tag list/create/update/delete | |

Default DRF auth: **JWT only** (`REST_FRAMEWORK.DEFAULT_AUTHENTICATION_CLASSES`). Default permission is **`IsAuthenticated`**; public endpoints (signup, signin, verification, password reset, health) opt out explicitly with `AllowAny`.

### 4.4 Cross-cutting backend behavior

- **Signals** (`signals.py`): sync null Person identity fields from `User`; clear no-contact notifications when a new interaction brings the pair under threshold.
- **Rate limiting:** DRF throttling on every endpoint — global `anon` / `user` rates plus scoped `auth_signin`, `auth_email`, `auth_code` (per client IP or user) and per-target-email limits on auth flows, and `search`. Counters live in Django's **local-memory cache**, so they are per gunicorn process and reset on deploy. Client IP comes from `CF-Connecting-IP` when `TRUST_CF_CONNECTING_IP=True`, else `X-Forwarded-For` with `NUM_PROXIES` (see `settings.py`).
- **Verification codes** (email verification, login-email change) lock after **5 wrong attempts**; request a new code to continue.
- **Images:** uploads capped at **10 MB**, resized via Pillow (`image_utils.py`, 512 px avatars and 1600 px gallery photos); old files deleted on replace/clear/person delete (local FS or R2).
- **Management commands:** seed sample data, reset DB, batch no-contact notification generation (complement to dashboard on-demand refresh). In production, schedule `generate_no_contact_notifications` and SimpleJWT's `flushexpiredtokens` (prunes blacklist tables) as periodic jobs.
- **Tests:** `accounts/test_main.py` exercised via `make test-backend` / `manage.py test`.

### 4.5 Configuration model (`settings.py`)

All production secrets and hosts come from **environment variables** (see README). Highlights:

| Area | Local default | Production |
|------|---------------|------------|
| Database | SQLite (`db.sqlite3`) | Postgres via `DATABASE_URL` (SSL off-localhost) |
| Media | Filesystem `MEDIA_ROOT` | Cloudflare R2 via `django-storages` S3 backend + signed URLs |
| Static | WhiteNoise compressed manifest | Same, collected in `build.sh` |
| Email | Console backend | Resend HTTPS API (`RESEND_API_KEY` + anymail), else SMTP |
| CORS | Permissive when `DEBUG` | `CORS_ALLOWED_ORIGINS` or `FRONTEND_BASE_URL` |
| Security | Dev-friendly | HSTS, secure cookies, proxy SSL headers for Render; admin at `DJANGO_ADMIN_PATH` |
| Throttling | Same rates, LocMem cache | Same; client IP via `TRUST_CF_CONNECTING_IP` / `NUM_PROXIES` |

---

## 5. External technologies and services

### 5.1 Hosting & deployment

| Service | What it hosts | How it’s wired |
|---------|---------------|----------------|
| **[Render](https://render.com)** | Django API web service + managed Postgres | `render.yaml` Blueprint; `build.sh`; Gunicorn `djangoproject.wsgi`; health check `/api/healthz/`. Web service on the paid **starter** plan (free tier sleeps after 15 min → ~30s cold starts). Postgres is still **free** in the Blueprint — it expires after 30 days with no backups and must be upgraded before launch. |
| **[Cloudflare Workers + Static Assets](https://developers.cloudflare.com/workers/)** | `website/` → join-social.com | `website/wrangler.toml`; deploy `npx wrangler deploy` from `/website` |
| **[Expo Application Services (EAS)](https://expo.dev/eas)** | Native iOS/Android builds & store submit | `eas.json` profiles |

Local development typically runs Django on `0.0.0.0:8000` (`make run-backend`) and Expo Metro (`make run-frontend`).

### 5.2 Data & media

| Service | Role |
|---------|------|
| **PostgreSQL** (Render) | Production primary store |
| **SQLite** | Local/dev fallback when `DATABASE_URL` unset |
| **Cloudflare R2** | Private object storage for profile pictures (S3-compatible). Env: `AWS_STORAGE_BUCKET_NAME`, `AWS_S3_ENDPOINT_URL`, access keys. Served as **time-limited signed URLs** (default expiry 6h). |

### 5.3 Email

| Service | Role |
|---------|------|
| **[Resend](https://resend.com)** via **django-anymail** | Preferred transactional email (verification, password reset, login-email change). Chosen because Render free tier blocks outbound SMTP. |
| SMTP fallback | If `EMAIL_HOST` is set and no Resend key |
| Console backend | Local when neither is configured |

`DEFAULT_FROM_EMAIL` defaults to `noreply@join-social.com`.

### 5.4 Client / OS integrations

| Capability | Library / mechanism |
|------------|---------------------|
| Secure credentials | expo-secure-store |
| Deep links | Scheme `socialcalendar`; Android intent filters; Apple App Site Association under `website/.well-known/` (TEAMID may still be placeholder) |
| Android App Links | `website/.well-known/assetlinks.json` |
| Photos | expo-image-picker + native photo permission strings |
| Location | react-native-maps (chosen city only; the app never reads device location) |

### 5.5 Libraries (selected)

**Python (`requirements.txt`):** Django 4.2, djangorestframework, djangorestframework-simplejwt, django-cors-headers, psycopg2, Pillow, gunicorn, whitenoise, django-storages, boto3, django-anymail\[resend\], pytest / pytest-django.

**JavaScript (`package.json`):** Expo Router, React Navigation, TanStack Query, Reanimated, Calendars, Maps, Secure Store, Image / Image Picker, Blur, Haptics, Linking, WebBrowser, etc.

---

## 6. Cross-cutting flows

### 6.1 Sign-up → verify → use app

1. Client `POST /api/signup/` with credentials / profile fields.
2. Backend creates `User` (inactive until verified, depending on view logic), `Person`, `Account`, emails a short verification code (Resend/console).
3. Client `verify-email` → then JWT sign-in (or tokens returned per current view contract).
4. Onboarding steps (`step1`–`step3`) complete profile fields via profile API.

### 6.2 Password reset (web + app)

1. App or web requests `POST /api/password-reset/`.
2. Email includes:
   - **Web:** `FRONTEND_BASE_URL/reset.html?uid=…&token=…` (static page on Cloudflare)
   - **App:** `socialcalendar://…` deep link into `app/reset-password/[uid]/[token].jsx`
3. Confirm endpoint sets the new password and revokes existing refresh tokens. Links expire after **1 hour**.

CORS must allow the website origin so `reset.html` can POST to the API (the site's CSP `connect-src` also allows `https://api.join-social.com`).

### 6.3 Connections & privacy

- Searching `/api/users/search/` finds **app users**: query must be 3+ characters, matches names or an exact email address, returns at most 20 results, and never includes emails.
- Creating a connection typically starts **pending**; acceptance establishes the reverse edge as needed by view logic.
- **Manual contacts** are `Person` rows owned by the user (`owner` set)—they are not shared accounts.
- An app user's **profile details** (email, phone, birthday, location, extra contacts) are visible only to **mutually accepted** connections. The email shown is the user's chosen contact email, never their login email.
- **Event invitations:** guests see the title, type, dates, `guest_note`, and the host. Guests who accepted also get `guests`, the other accepted guests (id, name, photo), minus blocked and suspended accounts. The owner's notes, tags, and `people` stay private.
- Connection-scoped fields (nickname, org label, notes, tags, thresholds) are **private to the owner**, even when the target is an app user.
- **Interactions** are visible only to the person who logged them.

### 6.4 Home dashboard & notifications

`GET /api/dashboard/`:

1. Loads persisted events in a ±365-day window.
2. Appends **virtual birthday events**.
3. Throttled per-user refresh of **NO_CONTACT** and **UPCOMING_EVENT** (events within 7 days) notifications.
4. Returns user + events + latest notifications for the Home tab (`CalendarPreview`, `NotificationList`).

Logging an interaction updates `last_contact_date` and can clear a no-contact notification via signals.

---

## 7. Website (`website/`)

Static marketing and compliance surface for **join-social.com**:

| Path | Purpose |
|------|---------|
| `index.html` | Landing |
| `privacy/`, `terms/`, `support/` | Legal / support pages |
| `reset.html` | Browser password-reset form posting to API (served at `/reset`) |
| `reset-password/` | Same form at `/reset-password/` |
| `reset.js`, `reset.css` | Reset page logic and styles (shared by both reset pages) |
| `year.js` | Footer copyright year |
| `styles.css` | Shared site styles |
| `.well-known/apple-app-site-association` | iOS Universal Links |
| `.well-known/assetlinks.json` | Android App Links |
| `_headers` | Cloudflare header rules (security headers, `.well-known` content types) |
| `wrangler.toml` | Worker name `join-social`, assets directory `.` |

No Expo/Django build step; deploy from the `website/` directory only.

**Security headers (`_headers`):** every response gets HSTS (1 year, `includeSubDomains`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy` disabling camera/microphone/geolocation/etc., and a Content-Security-Policy that allows only same-origin scripts (no `'unsafe-inline'`), and `connect-src` to `https://api.join-social.com`. Pages must therefore keep **no inline `<script>`, `<style>`, or `style=""`** — put code in `.js` / `.css` files. Reset routes (`/reset`, `/reset.html`, `/reset-password*`) override with `Referrer-Policy: no-referrer` and `Cache-Control: no-store` because the URL carries the reset token.

---

## 8. Development & operations

### 8.1 Make targets

| Command | Action |
|---------|--------|
| `make install` | Python venv + pip + npm |
| `make run-backend` | Django on `0.0.0.0:8000` |
| `make run-frontend` | Expo start |
| `make migrate` | Apply migrations |
| `make reset-db` | Custom `reset_db` management command |
| `make test-backend` | Django tests |
| `make test-frontend` | `expo lint` (no unit test suite yet) |
| `make clean` | Remove `backendVenv` and `node_modules` |

Virtualenv path: **`backendVenv/`** at repo root (gitignored).

### 8.2 Environment variables (summary)

**Backend:** `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`, `DJANGO_ALLOWED_HOSTS`, `DJANGO_ADMIN_PATH`, `DATABASE_URL`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `FRONTEND_BASE_URL`, `PASSWORD_RESET_APP_SCHEME`, `RESEND_API_KEY` (+ optional SMTP vars), `EXPO_ACCESS_TOKEN`, R2 `AWS_*` vars, `TRUST_CF_CONNECTING_IP`, `NUM_PROXIES`.

**Frontend:** `EXPO_PUBLIC_API_URL` (mandatory for release builds).

Do not commit `.env` files or credentials; secrets on Render are `sync: false` in the Blueprint.

### 8.3 Production request path

1. Mobile app → HTTPS → Render web service (Gunicorn).
2. Gunicorn → Django → Postgres; media via signed R2 URLs in API responses.
3. WhiteNoise serves collected admin/static assets.
4. Emails leave via Resend’s HTTP API.
5. Marketing and reset HTML served from Cloudflare independently of the API process.

---

## 9. Design constraints & intentional boundaries

- **Single Django app (`accounts`)** holds the entire domain—simple today; may need splitting if the API grows.
- **No realtime layer** (no WebSockets). iOS push goes through Expo (`accounts/push.py`): invites and connection requests in a background thread, reminders from the hourly cron between 9 a.m. and 9 p.m. local time.
- **No Google/iCal sync** in the current codebase (mentioned in early product notes only).
- **Dashboard notification refresh** uses an **in-process** throttle dict—resets on deploy and is not shared across multiple dynos.
- **API rate limits** use the per-process local-memory cache, so effective limits scale with the number of gunicorn workers/instances; move to a shared cache (e.g. Redis) if stricter limits are needed.
- **Frontend tests** are lint-only; backend has `test_main.py`.
- **Brand / domains:** app name “Social Calendar”, package `com.socialcalendar.app`, public site join-social.com, API often `api.join-social.com` in docs/config examples.

---

## 10. Quick reference — “where do I change X?”

| Concern | Start here |
|---------|------------|
| New mobile screen | `app/…` (+ optional component under `components/`) |
| API client / auth header behavior | `helpers/api.js`, `helpers/auth.js` |
| Theme / colors | `constants/theme.js` |
| New REST endpoint | `accounts/views.py` + `accounts/urls.py` (+ serializer) |
| Schema change | `accounts/models.py` → migration |
| Birthday calendar logic | `accounts/birthday_events.py` |
| Prod API infra | `render.yaml`, `build.sh`, `settings.py` |
| Marketing / reset web | `website/` |
| Env documentation | `README.md` |

---

*This document describes architecture only. Day-to-day setup commands and env var lists live in `README.md`; website deploy notes live in `website/README.md`.*
