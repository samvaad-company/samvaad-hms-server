# Patient app sign-in: Google / Apple + emailed code — API

The patient no longer signs in with a phone number and an SMS code. They tap **Continue with Google** or **Continue with Apple**, the app gets a Firebase
**ID token**, the server verifies it and **emails a 6-digit code** to the address inside that token, the patient types the code, and the app is signed in with the
same login token it used before. Everything after sign-in (appointments, bills, records…) is unchanged.

| | |
|---|---|
| Base URL for the app | `https://hmsapi.samvaadai.com/m` (the app adds `/api`) |
| Code | `server/src/mobile/identity-login.ts` (rules), `identity-verifier.ts` (Firebase token check), `email-sender.ts`, `identity-handlers.ts`; routes in `server/src/routes-mobile/auth/` |
| Tests | `cd server && npm run test:google-login` (18 tests, every endpoint and rule below) and `npm run test:mobile` |
| Spec it follows | `google-login-api-spec.md` (differences are listed in section 9) |

## 1. The flow

```
App                              Firebase          Server (/m/api)                          Email
 │ Continue with Google/Apple ───►│                      │                                     │
 │◄──── Firebase ID token ────────┤                      │                                     │
 │ POST /auth/google {idToken} ─────────────────────────►│ verify token, make a challenge ─────►│ 6-digit code to the token's email
 │◄── {challengeId, emailMasked, expiresInSeconds, resendAfterSeconds} ───┤                     │
 │ patient types the code                                │                                     │
 │ POST /auth/google/verify {challengeId, otp} ─────────►│ check code                          │
 │◄── A) signed in {patient, token}                      │                                     │
 │    B) several profiles {patients[]} + proof  → POST /auth/choose-profile {patientId}  → token │
 │    C) none yet {patientFound:false, email, name} + proof → POST /auth/register {...}  → token │
```
Apple is the same flow on `/auth/apple`, `/auth/apple/resend`, `/auth/apple/verify`. (`/auth/google/resend` and `/auth/google/verify` also accept Apple challenges: a challenge knows its own provider.)

## 2. Rules for every endpoint

- Success `{ "ok": true, ...fields }`; failure `{ "ok": false, "error": "a plain sentence", "code": "MACHINE_CODE" }`. `error` is shown to the patient as written; `code` is for the app to react to.
- The open `/auth/*` calls **never answer 401** (401 means "your login token is bad" on logged-in calls and logs the patient out). They use 400, 403, 404, 409, 429, 502, 503.
- The email address is **never accepted from the app**; it always comes from the verified Firebase token.
- Responses carry `Cache-Control: private, no-store`.

## 3. Endpoints

### 3.1 `POST /auth/google` and `POST /auth/apple` — verify the sign-in, email the code (open)

Request: `{ "idToken": "<Firebase ID token>", "deviceId": "optional stable id" }` — header `Content-Type: application/json`, no `Authorization`.

Success `200`:
```json
{ "ok": true, "challengeId": "c_8f3a…", "emailMasked": "s***@gmail.com", "expiresInSeconds": 300, "resendAfterSeconds": 30 }
```
`devOtp` is added **only** when `MOBILE_EMAIL_MODE=dev` outside production.

| Status | `code` | `error` |
|---|---|---|
| 400 | `INVALID_REQUEST` | Something went wrong with sign-in. Please try again. (missing / absurd token) |
| 400 | `TOKEN_INVALID` | Google sign-in could not be verified. Please try again. (bad signature, wrong project, expired, revoked, wrong provider, provider switched off, sign-in older than 5 minutes, no `auth_time`) |
| 403 | `EMAIL_NOT_VERIFIED` | Your email isn't verified. (also: no email in the token) |
| 429 | `RATE_LIMITED` | Too many attempts. Please wait a few minutes and try again. |
| 502 | `EMAIL_SEND_FAILED` | We couldn't send the code just now. Please try again in a moment. |
| 503 | `EMAIL_NOT_CONFIGURED` | Sign-in by email isn't set up yet. Please try again later. |

The reply is the same whether or not a patient exists for that email, so this call cannot be used to find out who is registered.
When `EMAIL_OTP_REQUIRED=false` this call answers directly with the result of 3.3 (no `challengeId`).

### 3.2 `POST /auth/google/resend` (or `/auth/apple/resend`) — a new code for the same sign-in (open)

Request `{ "challengeId": "c_…" }`. Success `200` `{ "ok": true, "emailMasked": "s***@gmail.com", "expiresInSeconds": 300, "resendAfterSeconds": 30 }`.
At least 30 s between sends, at most 3 resends per sign-in, the old code stops working, the wrong-try counter starts again.

| Status | `code` | `error` |
|---|---|---|
| 400 | `CHALLENGE_UNKNOWN` | That sign-in has expired. Please sign in again. |
| 429 | `RESEND_TOO_SOON` | Please wait a few seconds before asking for another code. (+ `retryAfterSeconds`) |
| 429 | `RESEND_LIMIT` | Too many codes requested. Please sign in again. |
| 429 | `RATE_LIMITED` | the per-email limit (5 codes / 15 min) |

### 3.3 `POST /auth/google/verify` (or `/auth/apple/verify`) — check the emailed code (open)

Request `{ "challengeId": "c_…", "otp": "123456" }` (exactly 6 digits). Single use, 5 wrong tries then locked, 5 minutes.

Success `200` — one of three shapes:
```jsonc
// A) exactly one patient → signed in
{ "ok": true, "patientFound": true, "multipleProfiles": false, "patient": { … }, "token": "<login token>" }
// B) several patients → choose profile (proof issued)
{ "ok": true, "patientFound": true, "multipleProfiles": true, "patients": [ { … }, { … } ], "registrationProof": "<proof>" }
// C) nobody yet → register (proof issued)
{ "ok": true, "patientFound": false, "email": "sunita@gmail.com", "name": "Sunita Sharma", "registrationProof": "<proof>" }
```
For B and C the proof is also sent as the header `x-registration-proof` and the HttpOnly cookie `m_reg` (15 minutes).

| Status | `code` | `error` |
|---|---|---|
| 400 | `OTP_INVALID` | That code is incorrect or has expired. Please try again. (wrong, expired, used, unknown challenge — one message for all) |
| 400 | `INVALID_REQUEST` | Enter the 6-digit code sent to your email. |
| 429 | `OTP_LOCKED` | Too many wrong codes. Please sign in again. (the 6th try onward, even with the right code) |

How the patient is found: a stored link (Firebase uid → patient ids) first; otherwise the patients whose `email` equals the verified email (case-insensitive exact match), and the account is linked
because the typed code proved ownership. **Never by name or phone.** Later sign-ins use the link even if the patient's email changes.

### 3.4 `POST /auth/register` — create the patient (open, needs the proof)

Header `x-registration-proof: <proof>` (or the `m_reg` cookie). Body:
```json
{ "name": "Sunita Sharma", "age": 34, "gender": "Female", "phone": "9876543210", "bloodGroup": "O+", "address": "…", "city": "…", "state": "…", "pincode": "…", "hospitalId": "1" }
```
`phone` is optional and unverified (7–20 digits). An `email` in the body is **ignored**; the verified email from the proof is stored. Success `201` `{ "ok": true, "patient": { … }, "token": "…" }`.
Errors: `400 INVALID_REQUEST` (first problem as a sentence), `403 PROOF_REQUIRED` ("Please verify your email first."), `409 ALREADY_REGISTERED` ("This account already has a profile. Please sign in again.").

### 3.5 `POST /auth/choose-profile` — pick one of several profiles (open, needs the proof)

Body `{ "patientId": "12" }`. The patient must be one of the profiles found for **this** proof, otherwise `404`. Success `{ "ok": true, "patient": …, "token": "…" }`. No proof → `403 PROOF_REQUIRED`.

### 3.6 Unchanged

`POST /auth/logout`, `GET /hospitals`, every logged-in endpoint. `GET /patients/me` returns the verified `email`. The app also calls Firebase and Google/Apple `signOut()` on logout.
The phone endpoints `POST /auth/request-otp` and `POST /auth/verify-otp` answer **404** unless `MOBILE_LOGIN_METHODS` lists `phone`.

## 4. Proof and login token

| | Login token | Registration proof |
|---|---|---|
| Issued by | 3.3 A, 3.4, 3.5 | 3.3 B and C |
| Used on | every logged-in call, `Authorization: Bearer …` | only `register` and `choose-profile` |
| Lifetime | 7 days | 15 minutes |
| Contents | patient id, hospital, `googleUid` | `{ uid, email, candidate patient ids }` |
| Signing purpose | `mobile-login` | `mobile-reg-id` (the old phone proof is `mobile-reg`) — they can never stand in for one another or for a staff session |

## 5. Security rules (and the test that proves each)

| Rule | Where |
|---|---|
| ID token verified by Firebase Admin with revocation check; provider must match the endpoint and be allowed; `email_verified`; sign-in within the last 5 minutes | `identity-verifier.ts` — tests "bad tokens are refused", "apple" |
| Email only from the token | test "start … TOKEN's email" |
| Code random, stored only as a salted HMAC, never logged or returned (except dev mode) | tests "start", "no secrets in responses" |
| 5 minutes, single use, 5 wrong tries then locked; parallel guesses cannot beat the limit (per-challenge lock) | test "5 wrong tries … parallel" |
| Starting again for the same account kills the earlier unused sign-in | test "start twice" |
| Resend: 30 s, 3 per sign-in, new code replaces the old | test "resend" |
| 5 codes per email / 15 min; 20 starts per client / hour (client = the address the reverse proxy added, so a forged `X-Forwarded-For` does not help) | test "limits" |
| Same reply whether or not a patient exists | test "the same reply" |
| Proof bound to the account; cannot choose another account's profile; login token ≠ proof ≠ staff session | test "several profiles" |
| `register` ignores a client email; second register → 409 | test "nobody on file" |
| Audit entry for every sign-in (`via: "mobile-google"`, masked email, patient id), no codes or full emails | test "audit entry" |
| Production refuses `MOBILE_EMAIL_MODE=dev` (503) | test "email setup" |
| Test accounts: only listed emails whose patients are all `is_test`; no email; same 5-tries lock; audit `mobile-test-login`; max 5 entries in production | test "test accounts" |
| Phone sign-in off by default | test "phone sign-in is off by default" |

## 6. Server settings

| Variable | Meaning |
|---|---|
| `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY` | Service-account key of the **same Firebase project** the app signs in with (the HMS already uses these names). |
| `MOBILE_LOGIN_METHODS` | `google` (default), `phone`, or `google,phone`. |
| `MOBILE_ALLOWED_PROVIDERS` | default `google.com,apple.com`. |
| `UNOSEND_API_KEY` | Unosend key that sends the code (secret, server only). Without it, asking for a code answers 503. |
| `MOBILE_EMAIL_FROM` | Sender on a domain verified in Unosend; default `Samvaad Care <no-reply@samvaadai.com>`. |
| `MOBILE_EMAIL_MODE` | Leave empty. `dev` (never in production) sends nothing and returns `devOtp`. |
| `EMAIL_OTP_REQUIRED` | `false` = the verified account alone signs in. Default `true`. |
| `MOBILE_TEST_EMAILS` | `email:123456,…` for reviewer/QA accounts. The patient must have `is_test: true`; mark it in Mongo: `db.patients.updateOne({ email: "reviewer@gmail.com" }, { $set: { is_test: true } })`. |
| `NODE_ENV=production` | **Required in production** — without it the server runs in dev mode. |

Minimum for production: Firebase Admin key, `UNOSEND_API_KEY`, `NODE_ENV=production`, a real `SESSION_SECRET`. Restart pm2 with `--update-env`.

**Email delivery (Unosend).** Codes go to `https://api.unosend.co/emails` with open and click tracking off, high priority, and the code kept out of the subject. Redirects are refused, the call times out after 10 s, a failed send is not retried (the app's Resend does that) and answers `502 EMAIL_SEND_FAILED`, and neither the recipient, the code nor the key is logged. Unosend keeps its own delivery logs, which may include message content; check its retention settings, and rotate the key if it is ever exposed.

## 7. Firebase setup (must exist before it works)

1. Firebase Console → Authentication → Sign-in method: enable **Google** and **Apple**.
2. Android app (`com.samvaadcare`) with the SHA-1/SHA-256 of every signing key → `google-services.json`. iOS app with a real bundle id (not the template default) → `GoogleService-Info.plist`; add the reversed client id as a URL scheme.
3. Apple: an Apple Developer account with **Sign in with Apple** enabled for the iOS app and a Service ID/key linked in Firebase. Apple lets people hide their email: the token then holds a `…@privaterelay.appleid.com` address. Codes reach it only if your sending domain is registered in Apple's *Private Email Relay* settings. Such an address will not match an existing patient's email, so those patients register a new profile.
4. The server's Firebase Admin key must belong to the same project.

## 8. Try it (against a server that has the settings above)

You need a real Firebase ID token from the app (or the Firebase REST sign-in). Replace `ID_TOKEN`.
```powershell
curl.exe -s -X POST https://hmsapi.samvaadai.com/m/api/auth/google -H "content-type: application/json" -d '{\"idToken\":\"ID_TOKEN\"}'
```
Expected `{"ok":true,"challengeId":"c_…","emailMasked":"s***@gmail.com","expiresInSeconds":300,"resendAfterSeconds":30}` and an email with the code.
```powershell
curl.exe -s -X POST https://hmsapi.samvaadai.com/m/api/auth/google/verify -H "content-type: application/json" -d '{\"challengeId\":\"c_…\",\"otp\":\"123456\"}'
```
Expected one of the three shapes in 3.3. A made-up token gives `400 TOKEN_INVALID`; before Firebase/email are configured you get `503 EMAIL_NOT_CONFIGURED`.

## 9. Differences from the spec, and what is not done

- **Apple added** (`/auth/apple…`); everything else follows the spec.
- Server credentials use the HMS's existing names `FIREBASE_ADMIN_*` (not `FIREBASE_PROJECT_ID` etc.).
- Account links and sign-in challenges are rows in the existing `mobile_records` table (kinds `identity`, `challenge`, `gl-uid`, `gl-rate`) rather than a new `mobile_identities` table. An abandoned challenge stays as a row until the same account signs in again (a periodic clean-up is not built).
- The 5-tries lock applies per challenge; a resend resets it (at most 3 resends, so at most 20 guesses in 1,000,000 per sign-in).
- Registration validation errors on this path are `400`; on the old phone path they stay `422`.
- A logged-out token is not blacklisted (7-day token, as before).
- The staff screen to set `is_test` does not exist; use the Mongo command above.
- Verified here: every endpoint and rule against stand-ins for Firebase and the mailer (18 tests), plus the real Firebase Admin path rejecting a forged token with `TOKEN_INVALID`. **Not** verified here: a real Google/Apple sign-in and a real email delivery — they need your Firebase project, an Apple account and a real Unosend delivery.
