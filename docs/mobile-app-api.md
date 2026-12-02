# Patient mobile app API — how the HMS serves it

The app (`patient-portel-rn`) is served by this HMS server directly, with the request and response shapes in the app's own API spec
(`mobile-api-spec.md`). This page is what a developer needs to point the app at it and run it in production.

## Where it lives

| | |
|---|---|
| Base URL for the app | `https://hmsapi.samvaadai.com/m` — the app adds `/api` itself, so a call such as `GET /appointments` reaches `https://hmsapi.samvaadai.com/m/api/appointments` |
| Code | routes in `server/src/routes-mobile/` (one file per path, 55 of them), logic in `server/src/mobile/` |
| Tests | `cd server && npm run test:mobile` (12 tests, memory database) |

The app's paths (`/appointments`, `/doctors`, `/prescriptions`, `/notifications` …) are the same names the staff API already uses, so they are served under their
own prefix, `/m/api`, and never clash with the staff `/api` routes (which use the staff's cookie session).

## Response shape and sign-in

- Success: `{ "ok": true, ...fields }`. Failure: `{ "ok": false, "error": "a plain sentence" }`, a non-2xx status. The staff `{ data }` shape is **not** used here.
- `401` only when the login token is missing, wrong or expired (the app then logs the patient out). A record that is not the patient's is `404`.
- The patient is known **only** from `Authorization: Bearer <token>`; the token is signed for this purpose, lasts 7 days, and a staff session or a changed token is refused.
- Phone + code: `POST /auth/request-otp`, `POST /auth/verify-otp`, then `register` or `choose-profile` with the verified-phone proof (header
  `x-registration-proof`, or the `m_reg` cookie the same response sets). A code is 6 digits, lasts 5 minutes, allows 5 wrong tries; 5 codes per 15 minutes per phone.

## Settings (server environment)

| Variable | What it does |
|---|---|
| `MOBILE_OTP_MODE` | `webhook` or `dev`. **Production needs `webhook`**: without it `request-otp` answers 503 ("Login by phone isn't set up yet") rather than pretend to send. Outside production the default is `dev`, which returns the code as `devOtp`. Never use `dev` in production. |
| `MOBILE_OTP_WEBHOOK_URL` | Where the HMS POSTs `{ "phone", "otp", "expiresInMinutes" }` to send the code. Point it at a small function that calls your SMS or WhatsApp provider (MSG91, Twilio, a WhatsApp template). The HMS has no SMS provider of its own. |
| `MOBILE_OTP_WEBHOOK_SECRET` | Optional. When set, the request carries `x-hms-signature: sha256=<hex hmac of the body>` so the function can check it came from the HMS. |
| `MOBILE_APP_KEY` | Optional. When set, every call must send `x-app-key: <key>` (identifies the app; it never replaces the patient token). The app does not send it yet. |
| `GEMINI_API_KEY` | Already used elsewhere; the help chat (`/help/chat`) needs it, else it answers 502 with a sentence. |
| `PUBLIC_APP_URL` | Used to build profile photo links; set it to the API's public origin if it sits behind a proxy that hides the host. |

## What is stored, and what is not done yet

- The app's own data is kept in one table, `mobile_records` (sign-in codes as hashes, connected doctors and hospitals, reminder plans, dose marks, app
  settings, device tokens, the WhatsApp number, appointment reminders, the profile photo). Everything else is the hospital's own data, read through the
  same checks the patient portal uses, so a patient only ever reaches their own records.
- **Push notifications are not sent yet.** The app's device token (`POST /fcm/token`) is stored and the notification list is built from the updates feed, but no
  sender is connected to the events (a new prescription, a ready report, an appointment reminder). The app sees them when it asks. Appointment reminders are
  stored (`/appointments/{id}/remind`) but nothing delivers them yet.
- **PDFs** (`/bills/{id}/receipt`, `/hms-prescriptions/{id}/pdf`) are plain text pages with the built-in fonts: the rupee sign is written "Rs." and Hindi or
  Gujarati cannot be drawn, so the PDF of a prescription always uses the English directions.
- **Handwritten prescriptions** (written with a pen by the doctor): `handwritten: true` in the prescription list and detail, with no medicine items. Show the PDF from `/hms-prescriptions/{id}/pdf` as the patient's copy; it carries the pen writing itself.
- **Portal**: the same flag is on `/api/portal/prescriptions` and `/{id}`; the PDF is `GET /api/portal/prescriptions/{id}/pdf?patientId=` (handwritten only).
- The WhatsApp number is stored only; it is not verified.
- Video consultation booking and online bill payment are not in the app (the spec says so); `onlinePaymentAvailable` is always `false`.
- Reminder plan: morning dose at breakfast time, afternoon at lunch, night at dinner, evening at 17:00; it runs from the day it is set for as many days as the
  longest medicine lasts.
- Looking a phone up scans patients with a `like` on its last 10 digits and checks them in code; fine for one hospital, to be indexed before many thousands of patients.
