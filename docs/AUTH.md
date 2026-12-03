# Auth — plan

## The problem, measured

There is no authentication. `api/middleware/rbac.ts` reads `x-user-role` and `x-user-id`
from request headers and trusts them. Verified against the running server:

```
curl "localhost:3001/api/provider/patients" \
  -H "x-user-role: provider" -H "x-user-id: literally-anything"
→ 200, full patient roster
```

No credential, invented user id, complete PHI. Every `rbac(['provider'])` route is open the
same way, because the check is on a value the caller supplies.

Two secondary findings, both measured:

- **No throttling on credential endpoints.** 8 guesses against `/api/patient/verify-code`
  in 3 seconds, nothing in the way. A 4-digit PIN (`/api/auth/login`) is 10 000 values.
- **Account enumeration.** Login answered `404 No account found with this email` for
  unknown addresses and `401 Incorrect PIN` for known ones. Enrolment here means someone
  has heart failure, so that difference was the disclosure — before any PIN was guessed.

## Why "add Google login" is the same task as "fix the security hole"

Google sign-in is not a feature bolted on top of the current model; it *replaces* the
current model. Today identity is a self-assigned string. With any real provider it becomes
a signed token the server verifies. The RBAC bypass closes as a consequence, not as
separate work — which is why these should not be scheduled apart.

## Choice: Supabase Auth

Already in the stack, and it covers all three requested methods from one system, all
issuing the same JWT. What each actually costs — checked against Supabase's docs, not
assumed:

| Method | Third party needed | Why |
|---|---|---|
| **Google** | **none** | Google does the identity and sends no messages. A Google Cloud OAuth client is free. |
| Email OTP | an SMTP provider | The built-in service is **2 messages/hour**, delivers only to **pre-authorized addresses**, carries no SLA, and is documented as non-production. Resend/Postmark/SES have real free tiers. |
| Phone OTP | Twilio / MessageBird / Vonage / TextLocal | **Supabase does not send SMS.** It is a passthrough. Carriers charge to terminate a message, so no provider gives this away. |

**Decided: Google only.** It is the one method that needs nothing, and it is sufficient —
it creates real accounts, which is all the backfill and `REQUIRE_AUTH=true` are waiting on.
Email and phone are descoped, not deferred-in-code: `SignIn.tsx` offers one button, because
a control that cannot deliver a code is worse than no control.

Adding a method later is a change to that one file. The session, the token and the backend
check are identical whichever door a user comes through — that is the whole reason for
picking a provider that issues one JWT for all of them.

The deeper reason for Supabase over a hand-rolled JWT layer: **Row-Level Security.** With
`auth.uid()` available in Postgres, "a patient can read only their own rows" becomes a
database policy rather than a promise each route makes. Given the current bug class —
routes trusting their caller — moving the boundary into the database is the point.

## Order

Security first, but note the dependency: RLS cannot be enforced until rows are keyed to
auth accounts, and accounts only exist once sign-in works. So the order is not
"security, then login" — it is "the parts of security that need nothing, then login and
enforcement together."

1. **Shipped now, no dependencies** — attempt throttling on credential routes
   (`api/middleware/rate-limit.ts`), and one identical failure message for login so it
   stops confirming which emails are enrolled.
2. **Supabase dashboard** — enable **Google only**. It is the one provider with no external
   dependency, and one working method is enough to create the accounts steps 4 and 5 need.
   Email waits on an SMTP provider, phone on SMS billing; neither blocks anything.
3. **Frontend** — replace the name/PIN screen with a single Google button. Same screen for
   patients and clinicians; role comes from the account, not from a choice on screen.
4. **Backend** — `rbac` verifies the bearer token (`supabase.auth.getUser(jwt)`) and reads
   role and id from it. `x-user-role` stops being an input. **This is the fix.**
5. **Database** — add `auth_user_id` to `patients` and the provider table, backfill, then
   enable RLS with policies keyed on `auth.uid()`.

Steps 4 and 5 are what make the system secure. Steps 2 and 3 are what make it pleasant.
They are separable, and 4 must not be left until after a demo.

## Status — Google sign-in is wired (2026-08-08)

Verified, not assumed:

- `GET /auth/v1/settings` on the project reports `"google": true`.
- `GET /auth/v1/authorize?provider=google&redirect_to=…` returns **302** to Google with the
  right `client_id`, `redirect_uri` = the Supabase callback, and `redirect_to` **preserved**
  rather than replaced — which is how you can tell the Redirect URLs allowlist accepted it.
- Scope is `email profile`. Basic scopes only, so the Testing-mode trusted-user list and the
  7-day consent expiry do not apply (see below).
- Clicking the button in the app reaches Google's account chooser. `redirect_uri_mismatch`
  and `access_denied` both fail *before* that screen, so arriving at it is the proof the
  client ID, secret and both URL registrations line up.

`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are now set in
`generation-1/frontend/.env.local` (gitignored). This is ahead of RLS on purpose — an account has to
exist before the backfill in step 5 can key anything to it. **It is safe only because
nothing is deployed.** Do not publish until `generation-1/backend/src/db/migrations/001_auth_and_rls.sql` has run.

Outstanding: the client secret appeared in a screenshot and in a chat transcript during
setup. Rotate it in Google Cloud → Clients → Iris Web, and delete the downloaded
`client_secret_*.json` from `~/Downloads`.

## Google Cloud setup — exact values

The two URLs are not interchangeable and are the usual thing to get wrong. Google redirects
to **Supabase**, and Supabase then redirects to the app, so Google never sees an app URL as
a redirect target.

At <https://console.cloud.google.com/auth/clients>, create an OAuth client (Web
application) in the `Iris` project:

| Field | Value |
|---|---|
| Authorized JavaScript origins | `http://localhost:3000` |
| Authorized redirect URIs | `https://<your-project-ref>.supabase.co/auth/v1/callback` |

Then in the Supabase dashboard:

- **Authentication → Providers → Google** — enable, paste the client ID and secret
- **Authentication → URL Configuration** — Site URL `http://localhost:3000`, and add
  `http://localhost:3000/auth/callback` to Redirect URLs

`http://localhost:3000/auth/callback` belongs in that Supabase allowlist, **not** in
Google's redirect URIs. An earlier draft of this file said otherwise.

While the consent screen's publishing status is *Testing*, only accounts added under
**Audience → Test users** can sign in. Everyone else gets `access_denied`, which reads like
a code bug and is not one.

## Open questions

- **Providers are not a table yet.** Provider ids are free-floating strings in
  localStorage. Real auth forces the question of what a clinician *account* is, and which
  patients it is allowed to see — currently the answer is "all of them".
- **Existing rows.** 174 patients, most of them eval and smoke-test records, none tied to a
  person. Backfilling `auth_user_id` is only meaningful for the few real ones; the rest
  should be purged or flagged synthetic first.
