# Digital Yearbook — local Supabase setup

The app now uses the existing Supabase project `rchive.` for email/password
authentication, Postgres data, and private file storage. The FastAPI backend is
the only application data path. RLS is enabled on the app tables and direct
table grants for `anon` and `authenticated` are revoked. The Storage buckets
are private, with no object policies; Storage’s platform-managed SQL grants
remain, but RLS denies browser-role access. There is no real archive data to
migrate; demo content remains in the guest preview.

## 1. Configure the Supabase project

In the Supabase dashboard for `rchive.`:

1. Open **Authentication → URL Configuration**. Set the Site URL to
   `http://localhost:3000` and add these Redirect URLs:
   `http://localhost:3000/auth/verify` and `http://localhost:3000/auth/reset`.
2. In **Authentication → Providers → Email**, keep Email enabled and turn on
   email confirmations. The built-in email sender is suitable for initial
   testing; production email delivery should be configured before opening
   sign-up to alumni.
3. In **Project Settings → API**, copy the `service_role` key. The Project URL
   and publishable key for this selected project are already filled into
   `backend/.env.example`. The service-role key is secret and belongs only in
   the backend environment.
4. In **Connect → Session pooler**, copy the Postgres connection string. Use
   the session pooler (port `5432`) because the backend holds a persistent
   asyncpg connection pool. Replace its password with the database password
   from the project; URL-encode special characters in that password.

The project schema and private `yearbook-private` Storage bucket have already
been prepared. Its bucket limit is 25 MB per object. Do not add public Storage
policies or grant direct table access to browser roles.

## 2. Configure and start the backend

From the repository root:

```sh
cp backend/.env.example backend/.env
```

Edit `backend/.env` and set `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_DB_URL`. Keep this file private; it
is git-ignored. Never put the service-role key in any `REACT_APP_*` variable or
paste it into chat.

Then install and start the API:

```sh
python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install -r backend/requirements-supabase.txt
cd backend
uvicorn server:app --reload --port 8000
```

The API refuses to start until its Supabase settings are complete.

## 3. Turn off guest preview and start the website

The checked-in `frontend/.env.example` shows the live mode values. For a local
run, set `REACT_APP_DEMO_MODE=false` and
`REACT_APP_BACKEND_URL=http://localhost:8000` in
`frontend/.env.development.local` (the local file is ignored by git). Then, in
a second terminal:

```sh
cd frontend
npm start
```

Open [http://localhost:3000](http://localhost:3000), register with an email
address you can access, click the Supabase confirmation link, and then sign
in. Password reset uses the same email flow. Google sign-in is intentionally
not included yet.

To return to the sample guest preview, set `REACT_APP_DEMO_MODE=true` and
restart the frontend dev server.

## 4. Checks

```sh
(cd backend && python -m pytest -q)
(cd frontend && npm test -- --watchAll=false)
(cd frontend && npm run build)
```

The test suite covers archive upload validation/access/deletion/export and the
Supabase auth proxy/query adapter. A live sign-up smoke test requires the
backend `.env` values and a reachable Supabase project.

## Deployment preparation

The repository-root `netlify.toml` builds `frontend` and publishes its `build`
directory. It also routes client-side URLs back to `index.html` so
paths such as `/auth/verify` work on refresh. In Netlify, set these build-time
variables after the API service has a URL:

- `REACT_APP_DEMO_MODE=false`
- `REACT_APP_BACKEND_URL=https://<your-api-service>.onrender.com`

The repository-root `render.yaml` describes the FastAPI service using the free
plan for initial deployment checks. Render will prompt for the Supabase values
marked `sync: false`; keep those values in Render's secret settings and out of
Netlify. The free service can sleep after inactivity, so choose an always-on
plan before opening the archive to alumni.

After Netlify assigns the site and the API URL is known, update Supabase Auth's
Site URL to `https://rchive.us` and add `https://rchive.us/auth/verify`,
`https://rchive.us/auth/reset`, and the corresponding `www.rchive.us` URLs as
allowed redirects. Set Render's `APP_BASE_URL` and `CORS_ORIGINS` to the final
domain values. Add `rchive.us` to the Netlify site before changing DNS, and
preserve existing mail-related DNS records. Production email delivery and
sign-in recovery still need to be verified before inviting users.
