# Samvaad HMS — Root admin panel

A separate Next.js app for the platform operator: it controls which **hospitals** may use the HMS, which **modules** each hospital has,
shows **AI token use and cost** hospital by hospital, and runs **subscription billing** (paid / pending / overdue, expiry, renewals).

It has no database access. It forwards `/api/*` to the HMS API server's `/api/root/*` routes (`server/src/routes/root`), which
enforce everything: the panel only displays and asks.

## Run

```powershell
cd root-admin
npm install
copy .env.example .env.local   # set API_URL if the API is not on :4000
npm run dev                    # http://localhost:3010
```

## First root admin

Root admins live in their own collection (`root_admins`), never in the hospitals' `users`. Nothing is seeded and no credential is in
the code. Create one from the environment (nothing typed into the command line or shell history):

```powershell
cd server
$env:ROOT_ADMIN_EMAIL = "you@example.com"
$env:ROOT_ADMIN_PASSWORD = "a long passphrase with Upper, lower and 1 digit"   # 12+ characters
npm run root:create
```

Re-running with `ROOT_ADMIN_RESET=true` sets a new password. Then sign in, open **Security** and switch on two-step sign-in
(authenticator app).

## Server settings (server/.env, names only)

| Variable | Purpose |
|---|---|
| `ROOT_SESSION_SECRET` | Required in production. Mixed into the root session signature so it can never verify as a staff session. |
| `ROOT_SESSION_MAX_AGE` | Session length in seconds (default 7200). |
| `ROOT_SESSION_COOKIE_NAME` | Cookie name (default `samvaad_root_session`); set the same in this app's env. |

## What the server enforces

- **Hospital disabled** (status Paused + reason): staff sign-in is refused and open sessions get `403 HOSPITAL_DISABLED` on the next
  request (all `/api/*` routes, the live streams, and the patient app's `/m/api/*`).
- **Modules** (`src/types/modules.ts`): a module switched off returns `403 MODULE_DISABLED` for its routes and disappears from the
  staff menu. Hospitals with no settings have every module on.
- **Billing**: a hospital past its expiry date + grace days is blocked automatically when its subscription's *Block automatically*
  switch is on (`403 SUBSCRIPTION_EXPIRED`); otherwise it is only flagged. Recording a renewal reopens it at once.
- **Audit**: every change is written to the audit log (`root:*` entries, also in the hospital's own trail) naming the root admin.

Deploying: build with `npm run build`; keep the panel on its own hostname, ideally behind an IP allow-list or VPN.
