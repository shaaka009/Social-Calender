# Social Calendar - Calendar Management App

A calendar management application built with React Native (Expo) and Django.

## Environment Variables

Set runtime secrets and deployment-specific values via environment variables (do not hardcode them in source).

### Backend (`djangoproject`)

- `DJANGO_SECRET_KEY` - required in production
- `DJANGO_DEBUG` - defaults to `True` locally
- `DJANGO_ALLOWED_HOSTS` - comma-separated hostnames
- `DATABASE_URL` - Postgres URL for production (optional locally)
- `DJANGO_ADMIN_PATH` - URL prefix for the Django admin (default `admin/`); set a hard-to-guess value in production, e.g. `manage-<random>/`
- `CORS_ALLOWED_ORIGINS` - comma-separated frontend origins
- `CSRF_TRUSTED_ORIGINS` - comma-separated origins trusted for CSRF (e.g. `https://api.join-social.com`, needed for admin login over HTTPS)
- `FRONTEND_BASE_URL` - app base URL for deep links/password reset
- `PASSWORD_RESET_APP_SCHEME` - deep link scheme in reset emails (default `socialcalendar`)
- `RESEND_API_KEY` - Resend HTTPS API key for transactional email (preferred; Render blocks outbound SMTP)
- `EXPO_ACCESS_TOKEN` - Expo access token for push notifications, needed on the API and the reminders cron (push is off when unset)
- `DEFAULT_FROM_EMAIL` - sender address (default `noreply@join-social.com`)
- `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USE_TLS`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD` - optional SMTP fallback (ignored when `RESEND_API_KEY` is set)
- `AWS_STORAGE_BUCKET_NAME`, `AWS_S3_ENDPOINT_URL`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_REGION_NAME` (`auto`), `AWS_QUERYSTRING_EXPIRE` (signed URL lifetime, default 6h) - Cloudflare R2 media storage; local filesystem is used when `AWS_STORAGE_BUCKET_NAME` is unset
- `TRUST_CF_CONNECTING_IP` - `True` to rate-limit by Cloudflare's `CF-Connecting-IP` header (recommended behind Cloudflare; default `False`)
- `NUM_PROXIES` - trusted `X-Forwarded-For` hops for client IP when the Cloudflare header is not used (default `1`; `0` = `REMOTE_ADDR` only)
- `SECURE_SSL_REDIRECT`, `SECURE_HSTS_SECONDS` - optional production HTTPS overrides (defaults `False` / 1 year)

Periodic jobs to schedule in production: `python manage.py flushexpiredtokens` (prunes the JWT blacklist tables) and `python manage.py generate_no_contact_notifications`.

### Frontend (Expo)

- `EXPO_PUBLIC_API_URL` - backend API base URL. Required for release builds (e.g. `https://api.join-social.com`).
- `EXPO_PUBLIC_USE_LOCAL_API` - set to `1` in `.env` to point a dev build at local Django on port `8000` (simulator: `127.0.0.1`; a phone on the same Wi-Fi: the Metro LAN IP). Set to `0` to use `EXPO_PUBLIC_API_URL`. Restart Expo after changing it. Ignored in release builds.

## Prerequisites

- Python 3.x
- Node.js and npm
- Make (usually pre-installed on macOS/Linux)

## Quick Start

The project includes a Makefile for easy setup and development. Here are the main commands:

```bash
# First time setup - install all dependencies
make install

# Start the backend server (Django)
make run-backend

# In a new terminal, start the frontend (Expo)
make run-frontend
```

## Available Make Commands

- `make help` - Show all available commands
- `make install` - Install all dependencies (frontend & backend)
- `make setup-backend` - Set up Python virtual environment and install backend dependencies
- `make setup-frontend` - Install frontend dependencies
- `make run-backend` - Start Django development server
- `make run-frontend` - Start Expo development server
- `make clean` - Remove virtual environment and node_modules
- `make migrate` - Run Django database migrations

## Manual Setup (if not using Make)

### Backend Setup

1. Create a Python virtual environment:

   ```bash
   python3 -m venv backendVenv
   ```

2. Activate the virtual environment:

   ```bash
   source backendVenv/bin/activate  # On Unix/macOS
   backendVenv\Scripts\activate     # On Windows
   ```

3. Install Python dependencies:

   ```bash
   pip install -r requirements.txt
   ```

4. Run migrations:

   ```bash
   cd djangoproject
   python manage.py migrate
   ```

5. Start the Django server:
   ```bash
   python manage.py runserver
   ```

### Frontend Setup

1. Install Node.js dependencies:

   ```bash
   npm install
   ```

2. Start the Expo development server:
   ```bash
   npm start
   ```

## Development

The application consists of two main parts:

1. **Frontend**: React Native application using Expo

   - Located in the `app/` directory
   - Uses Expo Router for navigation
   - Modern UI with responsive design

2. **Backend**: Django REST API
   - Located in the `djangoproject/` directory
   - Handles user authentication
   - Manages calendar data

## Public Repository Safety Checklist

- Do not commit `.env` files, API keys, tokens, or private credentials.
- Use environment variables for all secrets in local/dev/prod environments.
- Rotate any key immediately if it was ever committed in git history.
- Keep production-only infrastructure details and credentials out of this repository.
