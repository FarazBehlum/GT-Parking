# Handoff: online reservations with Square payment

Written 2026-12-22 at 10:20 ET from Codex's session (2026-12-21 19:06 to 2026-12-22 10:02 ET) and Claude's review that morning. Updated at 10:45 ET with the [confirmation email](#confirmation-emails-postmark) work and Codex's notes on the iPhone test worker. Codex stopped at its usage limit in the middle of an iPhone payment test. Its two later attempts to write this file (10:16 and 10:38 ET) were interrupted before they changed anything.

The payment code is at b4c6479, and staging still runs it. The confirmation email work is in the commit that updates this file. It hasn't been deployed or applied to any database, and the owner has put it **on hold**.

Read first: [AGENTS.md](AGENTS.md), [Online reservations](README.md#online-reservations), the [Square guide](docs/online-booking.md), [D-078](docs/decisions.md#d-078--online-reservations) to [D-082](docs/decisions.md#d-082--booking-confirmation-emails) and [R-096](docs/requirements.md) to R-100.

## Stop point

The owner completed one Apple Pay payment with their own card on the private `/book/test` invitation (iPhone, Safari), then asked whether it worked. **Nobody has verified it.** Codex's last instruction was not to pay again until someone checks.

- This uses the Square **Sandbox** Web Payments SDK, so Square doesn't charge the card. The worker holds only fictional data in memory.
- **Don't restart or redeploy the test worker before checking.** Its ledger lives only in memory ([square-wallet-sandbox.mjs](tools/square-wallet-sandbox.mjs)), so a restart erases the record. It has no read-only lookup: every request goes through availability, hold or pay. Don't replay the payment request from the phone or from a script.
- Check it this way:
  - Look in Square Sandbox payments for the test location. Each worker payment has its `reference_id` set to the hold token and the note "GT Parking fictional reservation test". The Apple Pay attempt is the one at about 10:02 ET. Earlier payments from about 9:43 to 9:57 ET were Codex's runs with Square's test card.
  - If the phone still shows the page, a `TEST-` confirmation there means the worker confirmed the stay.
- The test reserves no real space and never touches the staging Supabase project.

## What was built

| Commit | Change |
| --- | --- |
| f7b6cd7 | `/book` checkout, `/book/preview` simulation, `POST /book/api`, [migration](supabase/migrations/20261222001007_online_reservation_checkout.sql) with `gt_internal.online_bookings`, the hold trigger and `online_booking(op, p)` |
| 4494197, 525fa6c | Notification URL answers setup checks (GET, HEAD, empty or `{}` unsigned POST) before the signing key exists, including chunked empty bodies |
| a87c906 | `sandbox-verify` mode for signed webhook checks, Apple Pay on hosted links, no buyer email prefill in Sandbox |
| b4c6479 | Temporary iPhone test: `/book/test`, [wallet-test.tsx](app/book/wallet-test.tsx), [test worker](tools/square-wallet-sandbox.mjs), `/book/test` CSP allowance in [proxy.ts](proxy.ts), [wallet-trial test](tests/wallet-trial.mjs) |

The flow: the customer picks a plan → `availability` → `checkout` creates a 15-minute hold for the full price, recalculated by the database. Then a Square quick-pay link is created (card + Apple Pay, no tip, no 5% fee, browser token as idempotency key) and attached to the hold. Only a signed `payment.created`/`payment.updated` webhook, followed by a fresh `GET /v2/payments/{id}`, can post the stay and the Square advance together. A payment must be COMPLETED, at the right location, with an order, in USD and at the held amount. Anything else goes to staff review. A scheduler calls `?cleanup` every minute.

Rates are in [options.ts](app/book/options.ts): $30 a day, $210 a week, $750 for the first month (cents). The owner chose these in Codex's session and set no end date.

## Square and staging state

Owner-side, in the Square Developer Console:
- Application **GT Parking Reservations**, used in Sandbox only.
- A Sandbox webhook subscription to `https://app.gttruckparking.com/book/api?webhook` for `payment.created` and `payment.updated`. Square sent a test event for both and the server verified them.
- **Apple Pay → Web**: `app.gttruckparking.com` shows **Verified** in Sandbox. The verification file is served at `/.well-known/apple-developer-merchantid-domain-association`. Keep it unchanged across releases.
- **Apple Pay → iOS** is for native apps and was deliberately left unset.

Staging server (details only in `.local-hosting/README.md`):
- The web process runs `GT_BOOKING_MODE=sandbox-verify` with the origin and the Sandbox webhook key. Checkout stays closed: `/book` redirects to the website request form and checkout POSTs return 503.
- The Sandbox access token and the test invitation live in owner-only files outside the web environment and outside Git.
- The iPhone test worker runs as its own process under the server's process manager and listens on a local socket. Its invitation expires **2026-12-29**, and the worker exits then.
- **Not yet recorded:** `.local-hosting/README.md` doesn't describe the Square files, the environment variables or the worker process. Add them there (never to Git) before more server work.

Not done yet: no isolated Supabase test project, no `sandbox` or `production` mode, no cleanup scheduler, no live Square credentials, no Postmark account.

## Confirmation emails (Postmark)

**On hold since 2026-12-22.** The owner paused Postmark and the email system. Don't set up Postmark, add DNS records or apply the email migration until the owner resumes it. The approved sender is `reservations@gttruckparking.com`. The rest of this section records where the work stopped.

The owner asked for an automatic confirmation email after each booking and chose Postmark ([D-082](docs/decisions.md#d-082--booking-confirmation-emails), [R-100](docs/requirements.md)). Code and tests are done. Setup and live testing aren't.

How it works:
- The [migration](supabase/migrations/20261222200000_booking_confirmation_emails.sql) adds `gt_internal.booking_emails`. A trigger on `online_bookings` queues one row in the same transaction where `paid` confirms the stay, before the guest's details are cleared. The large `online_booking` function is unchanged, so fixing findings 1 and 2 won't conflict with this work.
- Payments that go to review get no email. Replayed notifications don't queue a second one: there's one row per rental.
- The every-minute `?cleanup` run calls `booking_email('due')`. It claims up to 10 messages with `skip locked`, sends each through the Postmark API and records the result with `sent` or `failed`. The response includes an `emailed` count.
- A sent email goes into team activity as `emailDocument` (Confirmation, CNF number, recipient, delivered).
- Retries back off 5, 10, 15 and so on minutes. A message stops after 6 attempts or a day. Postmark's invalid-address (300) and inactive-recipient (406) errors stop it at once. Every stopped message leaves a shift note asking staff to call the driver with the confirmation number.
- The email text is in [email.ts](app/book/api/email.ts). It has the CNF number, plan, dates, plate, amount paid, office phone, a monthly renewal note, and replies to the office Gmail. There's a plain-text and an HTML version, with no open or link tracking.
- Tests are in `npm run test:book`: one email per confirmed stay, none for review, no duplicates, a retry after a 500, a stop at a 406, the one-day cutoff, shift notes, activity records and permissions. The full `npm test` passes.

Server settings: `GT_POSTMARK_TOKEN` and `GT_MAIL_FROM` (for example `GT Truck Parking <reservations@gttruckparking.com>`). Without them, `sandbox` mode leaves messages queued and `production` mode stays closed. In Sandbox, use Postmark's test token `POSTMARK_API_TEST`, which accepts messages without delivering them. Fictional addresses would otherwise bounce and hurt the sender's reputation. Keep the real token in owner-only server files, never in Git.

Still to do:
1. Owner: create the Postmark account and a server, then add the `gttruckparking.com` sender domain. Add Postmark's DKIM and Return-Path records at the DNS provider, plus a DMARC record. New Postmark accounts can only send to their own domain until Postmark approves them, so request approval early.
2. Apply the migration in the isolated Sandbox project and run cleanup with the test token. Confirm the queued row, the `sent` state and the activity entry.
3. Before launch, make one real booking to an inbox the owner controls. Check that it arrives, isn't in spam, and that replies reach the office Gmail.
4. Add the cancellation terms to the email once they're decided.
5. If the iPhone test worker is restarted with this code, it will queue emails in its in-memory database but never send them. That's harmless.

## Review findings (Claude, unfixed)

Checked against b4c6479. `npm run test:book` passes. Findings 1 and 2 were reproduced on a throwaway in-memory database.

1. **A payment made on time can end up in review.** `paid` judges lateness by `now()` when the webhook is processed, not by Square's payment time. If the first notification fails (7s database or 8s Square timeout) and Square resends it after the hold expires, a payment made on time loses its stay. Fix: compare the hold expiry with the payment time from the Square lookup, and recheck that the space is free.
2. **A second payment on an order that's already paid vanishes.** `paid` raises an error, so the whole transaction rolls back and no staff note is written. The webhook returns 503 until Square stops retrying. Fix: write the review note and return normally.
3. **Misleading checkout errors.** A duplicate phone or plate gets "Check your dates and price…" for up to 15 minutes. Changing details with the same token gets "If you paid, call the office."
4. **Back from Square without paying** shows the waiting screen, then "Please call the office" after about 3.5 minutes.
5. **Rate limit depends on `X-Real-IP`.** If the proxy doesn't send it, all visitors share one bucket (5 checkouts a minute). Not checked on staging.
6. **Guest details are cleared after a day**, so a very late review has only the Square payment ID.

The owner hasn't decided who fixes these. A fix that changes behavior needs a new decision entry linked to D-078, plus tests and a changelog entry.

## Next steps

1. Verify the Apple Pay test payment (above). Report the result to the owner before anything else.
2. Fix review findings 1 and 2, with tests in `tests/online-booking.mjs`.
3. On hold: Postmark and the sender domain's DNS records (see [Confirmation emails](#confirmation-emails-postmark)). Skip them until the owner resumes emails.
4. Run the [isolated Sandbox](docs/online-booking.md#isolated-sandbox):
   - Set up a separate Supabase test project with all migrations and a disabled `Online reservations` employee.
   - Use its own HTTPS deployment in `sandbox` mode, and set up the cleanup scheduler.
   - Work through every check in [payment and recovery checks](docs/online-booking.md#payment-and-recovery-checks). Skip the [confirmation email](docs/online-booking.md#confirmation-emails) checks while emails are on hold.
   - The hosted Sandbox link can't process Apple Pay, so test Apple Pay through `/book/test` only.
5. Before 2026-12-29, or when testing ends:
   - Stop the worker and delete its owner-only test files.
   - Keep the Apple Pay verification file.
6. Launch only after the [release review](docs/production.md#release-review):
   - Use live Square credentials and a live webhook subscription with its own key.
   - Production checkout refuses to open without `GT_POSTMARK_TOKEN` and `GT_MAIL_FROM`. While emails are on hold, either resume them first or remove that check with a new decision linked to D-082.
   - Register the live Apple Pay domain.
   - Set `production` mode. The booking database must equal the app's Supabase URL.
   - Then switch the website button.

## Open questions

- Cancellation and refund terms shown before payment. Today the checkbox says only "I agree to pay $X in full. My space is confirmed only after payment is verified."
- Who handles payment reviews and refunds. A refund made only in the PMS doesn't refund Square.
- Confirmation emails are on hold ([D-082](docs/decisions.md#d-082--booking-confirmation-emails)). Postmark and the sender `reservations@gttruckparking.com` are chosen. Still open: when to resume, the cancellation wording in the email, and whether staff one-click sends ([D-061](docs/decisions.md#d-061--one-click-email-in-the-demo), R-077) should move to Postmark next.
- Monthly autopay. Online monthly bookings currently cover the first month, with manual renewal.
- Changing the website's $700 monthly estimate and request button to **Book and pay**, keeping a phone or form fallback.

## Rules that stay in force

- Take full payment up front through Square only. No manual 5% fee or split payment online. The employee payment screen stays a manual ledger and never charges cards.
- Never confirm a stay without the signed webhook plus the Square payment lookup. Late or mismatched payments go to staff review.
- Keep the public request form until the isolated Sandbox test and the release review pass.
- Never deliver real email from Sandbox. Use `POSTMARK_API_TEST` there.
- Keep secrets, Square keys and IDs, the Postmark token, invitation links, staging host details and real customer data out of Git, logs and chat.
- Codex and Claude share this working folder. Don't edit at the same time. Pull and check `git status` before starting, and commit one piece at a time.
