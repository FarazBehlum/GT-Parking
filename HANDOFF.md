# Handoff: online reservations with Square payment

## Combined payment branch

Requires migration 20261229180000. Run node tests/combined-payment.mjs, then tests/combined-payment-ui.mjs and tests/combined-invoice.mjs with the disposable fictional QA server. Review the live release separately.

## Combined invoices

Run node tests/combined-invoice.mjs against the disposable fictional QA server. The invoice uses existing billing records. Sending uses the device share sheet or an email draft with one PDF attachment.

## Customer consolidation

Run node tests/customer-merge.mjs and node tests/customer-merge-ui.mjs against a disposable fictional QA server for the browser test. Staff release dfcce75 is live with the customer merge migration from 20261229160000. The owner approved deployment. A verified backup, local migration rehearsal, permission checks and public bundle checks passed. The prior staff release is 6c318c8. Do not merge real accounts to test.

## Employee reporting branch

Test with node tests/contributions.mjs, node tests/admin-metrics.mjs and node tests/employee-report.mjs against the fictional QA server. No migration. Deployed staff release 6c318c8 on December 29 after owner approval and a successful backup restore. Public bundle and service checks passed.

## Start here (December 23, 2026)

Codex and Claude take turns in this folder. Pull `main`, check `git status` and work on one step at a time. Update this section before stopping.

**Rules**
- `app.gttruckparking.com` and its employee database are **live with real records** ([D-097](docs/decisions.md#d-097--hosted-staff-app-is-live)). Older notes call them staging. Never delete anything there and never test there.
- Before each live migration or deploy: run [the live backup](README.md#live-database-backup), see its restore test pass, then get the owner's approval for that change.
- The **booking Sandbox project** is a separate database for test payments.
- **Online booking is open to customers and takes real payments.** Never make a test booking or payment there. Confirmation emails stay off. The owner enters keys. Keep them out of chat, Git and logs.

**Daily backup.** Since December 24 a Windows task [backs up the live database every night](README.md#automatic-daily-backup). It runs the tools from this folder, so keep `tools/live-backup.mjs`, `tools/daily-backup.mjs` and `tests/local-cluster.mjs` working on whatever is checked out here. The alerts first used the payment receiver's Healthchecks.io check by mistake. Later on December 24 the owner made a separate check, and a deliberate failure and a good scheduled run both reached the owner by email under the backup check's name. The owner's screenshot that day showed the [right schedule and grace time](README.md#automatic-daily-backup) for the backup, and a 5-minute period and 10-minute grace for the payment receiver. It did not show the backup check's time zone. Not tested: the alert for a night with no check-in.

**New-booking alert.** The [owner email alert](docs/online-booking.md#new-booking-alerts) is built and tested on fictional data, not live. It waits for the owner's Postmark account and approval. Nothing has been applied to the live database or server.

**Lost connections.** [Keeping the staff screen open](docs/decisions.md#d-114--keep-the-screen-through-a-lost-connection) is built and tested on fictional data, not live. It changes the staff app only, with no database change. A release needs the owner's approval and must start from the live commit a49dad0, not `main`.

**December 24 backup.** The 9 PM backup passed its restore test, but OneDrive did not upload the encrypted copy and the failure alert was sent. OneDrive on the PC had stopped uploading at about 3:43 AM. With the owner's approval OneDrive was restarted that night. The waiting copy uploaded about four minutes later, and a second full backup passed, uploaded and checked in. Why OneDrive stalled is not known. Runs on December 25 uploaded normally, and the backup now [restarts a stalled OneDrive](docs/decisions.md#d-116--restart-a-stalled-onedrive) by itself.

**Payment receiver alerts.** Since the evening of December 24 the receiver's check has gone down and up because it [refused $0 register sales](docs/receiver-installation.md#repeated-failures-on-december-25). No online booking payment was missed. The fix has been live since 10:06 PM on December 25, as commit 3454500. All installed receiver files match that commit. Watch for the first $0 sale, which should be recorded as unrelated.

**December 25 backup.** The 9 PM backup failed because employees were using the app. It now [reads all records at one moment](docs/decisions.md#d-117--back-up-while-employees-work), and a full run with this change passed that night.

**Live booking page.** It runs commit 3323332 since December 24, with the [$100 day rate](docs/decisions.md#d-108--temporary-online-day-rate) and the [unfinished checkout fixes](docs/decisions.md#d-109--check-before-offering-payment). `main` is ahead of it: the new-booking alert is not approved for release, so release a named reviewed commit, not the latest one. [Blocking a space reserved later](docs/decisions.md#d-107--block-spaces-reserved-later) also waits for approval, in the staff app.

### Claude, resume here

The owner handed off the remaining work. **Square credentials are stored and verified read-only. Stage 1 of the [receiver installation plan](docs/receiver-installation.md#stage-1-results) is built and rehearsed. [Stage 2](docs/receiver-installation.md#stage-2-result) is complete in the staff database ([D-101](docs/decisions.md#d-101--online-bookings-use-the-staff-database)). Do not apply it again. [Stage 3](docs/receiver-installation.md#stage-3-result) is installed and closed to the public. Do not install it again. Email [alerts](docs/receiver-installation.md#alerts) use Healthchecks.io. The owner received both test emails. [Launch step 1](docs/online-launch.md#step-1-result) is built and [step 2](docs/online-launch.md#step-2-result) is installed, closed to customers. Do not install it again. [Step 3](docs/online-launch.md#step-3-result), the first real booking and refund, passed. Do not repeat it. [Step 4](docs/online-launch.md#step-4-result) is done: online booking is open and linked from the website.** Next: the [daily checks](docs/online-launch.md#step-4-result), then the [remaining work](docs/online-launch.md#what-can-wait-until-after-launch). Read the private operator notes in `.local-hosting/ISOLATED-STAGING.md` and `.local-hosting/README.md` on the owner's machine. Never publish those files.

1. The [storage review](docs/production.md#december-23-credential-storage-review) found that Hetzner leaves disk and backup encryption to the client. The Hetzner Console check found no disk copies or API tokens. The owner chose [encrypted files on the server](docs/decisions.md#d-100--square-secrets-on-the-server). The account access follow-ups were confirmed on December 23. All five encrypted files now exist. Do not ask the owner to enter them again.
2. The owner entered the Square token and signing key through the hidden prompt on December 23. The merchant and location IDs came from Square. If a value ever needs replacing, the owner uses the same prompt from the private notes. Never request credentials in chat. Preserve existing material and do not rotate the Production token again by default.
3. The [credential check](docs/production.md#december-23-square-credential-check) records what was verified with Square and what was simulated. The [installed receiver](docs/receiver-installation.md#stage-3-result) has since passed its own checks with the real credentials. Genuine Square notices [arrive and are recorded correctly](docs/online-launch.md#step-3-result). The [database access script](deploy/receiver/install.sql) is already applied.
4. **Stop before any deployment, live migration, activation or real transaction.** Credential approval does not authorize those steps. Checkout and the Production webhook are on with owner approval. Leave them on. Keep Sandbox private and email off. Keep the website's reservation form. No replay, test charge, refund or wallet worker restart.

### Verified state

- The latest [staff release](docs/production.md#december-24-refund-amounts-release) is a49dad0 with rollback 608b8b7. The custom daily rate and third-party site migrations were applied directly. Do not reapply them even if missing from migration history.
- The [six booking migrations](docs/production.md#december-23-employee-database-migration), [employee hold limits](docs/production.md#december-23-employee-hold-limits) and [disabled ledger identity](docs/production.md#december-23-ledger-account) are complete. Do not recreate or enable that identity. The live employee database is called GT Parking Staging.
- The [Sandbox missing-payment test](docs/production.md#december-23-missing-payment-alert) passed. Its webhook was restored. Preserve the expired test exception. The [customer hostname](docs/production.md#december-23-closed-customer-hostname) has DNS and TLS and redirects to the existing form.
- The [Production subscription](docs/production.md#december-23-disabled-production-webhook) already exists. Do not duplicate it. Square verified the Apple Pay domain. The owner paid the first real booking with Apple Pay. Google Pay is untested. The Production location GET matched the Dashboard ID and returned the associated merchant ID, active status and USD.
- Hosted grants were reviewed read-only. The restricted login passed seven payment races and 20 denial checks per connection on disposable PostgreSQL. Five fictional encrypted values passed through a temporary Linux service. The Square secrets are [stored encrypted](docs/production.md#december-23-square-credential-check). The proxy passes Square's notices to the receiver. End-to-end Production verification passed in [launch step 3](docs/online-launch.md#step-3-result).
- Preserve D-095 through D-097. The owner chose refunds under the agreed terms, any staff member with Square access handling payment problems, and emails later. Online prices are now set before tax ([D-118](docs/decisions.md#d-118--online-prices-before-sales-tax), [live December 26](docs/production.md#december-26-sales-tax-release)). For any website change, get approval and follow the [Netlify steps](docs/online-booking.md#reserve-space-online-button-on-netlify).
- By **December 29**, follow the iPhone test worker cleanup notes. Keep the Apple Pay verification file. Do not restart the worker.

## Earlier notes

These are dated records. Where they say live payments are off or checkout is hidden, online booking has [since opened](docs/online-launch.md#step-4-result).

**December 22, 2026.** [Isolated staging](docs/production.md#current-staging-host) runs ed1030c on the existing server. Use the new private release instructions. The former pm2 app and its cleanup cron entry are retired. Keep the separate wallet worker running. The staging [cancellation letter migration](docs/decisions.md#d-092--cancellation-letter) and app are deployed. Reconcile recorded versions and applied SQL before any migration. Keep paid customer bookings and email delivery off pending the [remaining launch work](docs/production.md#december-22-launch-review).

**Private checkout, December 22, 2026.** Both `/book` and its payment return URL send visitors to the [request form](https://gttruckparking.com/#reserve). Use [private Sandbox checkout](docs/online-booking.md#private-sandbox-checkout) with an active staging employee login. Guests cannot check availability, create a payment link, look up a reservation or cancel a hold through the API. See the [access tests](docs/production.md#private-sandbox-access). Keep signed notifications and cleanup running. Check [outstanding links](docs/online-booking.md#closing-checks) before changing booking modes. Live payments and emails remain off.

**Public website, December 22, 2026.** Both checkout buttons and weekly parking were removed from gttruckparking.com. The existing request form remains available. Use the [Netlify handoff](docs/online-booking.md#reserve-space-online-button-on-netlify) before any future deployment.

**Staff verification, 2026-12-22.** The [six Sandbox bookings and Daily close](docs/production.md#sandbox-staff-verification) passed on desktop and phone. The isolated project has no saved close. Saving and duplicate protection passed in disposable Postgres. The temporary staff identity was removed. Live payments and emails remain disabled.

**Latest Sandbox reconciliation, 2026-12-22.** See [payment exceptions](docs/production.md#sandbox-payment-exceptions) and [closing checks](docs/online-booking.md#closing-checks). The expired order was canceled, the unbooked $60 was refunded and the separate $30 test payment was excluded. Six advances matched $1,170, with no open payment review notes. Keep live payments and emails disabled. The dated notes below preserve earlier stages of testing.

Written 2026-12-22 at 10:20 ET from Codex's session (2026-12-21 19:06 to 2026-12-22 10:02 ET) and Claude's review that morning. Updated at 10:45 ET with the [confirmation email](#confirmation-emails-postmark) work, and again at 11:05 ET after the Apple Pay test was verified and review findings 1 to 5 were settled. Codex stopped at its usage limit in the middle of an iPhone payment test. Its two later attempts to write this file (10:16 and 10:38 ET) were interrupted before they changed anything.

Historical staging snapshot at 11:05 ET (superseded by the [staging record](docs/production.md#current-staging-host)). Staging then ran b4c6479. Two later changes are in `main` but not deployed or applied to any database: the [payment review fixes](#review-findings) ([D-083](docs/decisions.md#d-083--payment-review-fixes-and-hold-release)) and the confirmation email work, which the owner has put **on hold**.

Read first: [AGENTS.md](AGENTS.md), [Online reservations](README.md#online-reservations), the [Square guide](docs/online-booking.md), [D-078](docs/decisions.md#d-078--online-reservations) to [D-084](docs/decisions.md#d-084--checkout-without-email-settings) and [R-096](docs/requirements.md) to R-101.

## Stop point

**Sandbox payment confirmed, wallet inferred.** The independent read-only check found a completed $30 USD payment at 10:02:24 ET, its matching completed order, a hold reference and the fictional worker note. Its card fingerprint differed from all three earlier tests. Square returned CARD / KEYED with no wallet brand. The worker returned HTTP 200 at 10:02:25, consistent with a confirmed test stay. Two Square webhook requests returned 200 at 10:02:28. Access logs lack event IDs and bodies. The worker has no read-only reservation lookup, so the confirmation number and event correlation remain unverified.

Background on the test:

- This uses the Square **Sandbox** Web Payments SDK, so Square doesn't charge the card. The worker holds only fictional data in memory.
- The worker's ledger lives only in memory ([square-wallet-sandbox.mjs](tools/square-wallet-sandbox.mjs)) and has no read-only lookup. Square Sandbox payments are the lasting record: each has its `reference_id` set to the hold token and the note "GT Parking fictional reservation test".
- The test reserves no real space and never touches the staging Supabase project.

## What was built

| Commit | Change |
| --- | --- |
| f7b6cd7 | `/book` checkout, `/book/preview` simulation, `POST /book/api`, [migration](supabase/migrations/20261222001007_online_reservation_checkout.sql) with `gt_internal.online_bookings`, the hold trigger and `online_booking(op, p)` |
| 4494197, 525fa6c | Notification URL answers setup checks (GET, HEAD, empty or `{}` unsigned POST) before the signing key exists, including chunked empty bodies |
| a87c906 | `sandbox-verify` mode for signed webhook checks, Apple Pay on hosted links, no buyer email prefill in Sandbox |
| b4c6479 | Temporary iPhone test: `/book/test`, [wallet-test.tsx](app/book/wallet-test.tsx), [test worker](tools/square-wallet-sandbox.mjs), `/book/test` CSP allowance in [proxy.ts](proxy.ts), [wallet-trial test](tests/wallet-trial.mjs) |

The flow: the customer picks a plan → `availability` → `checkout` creates a 15-minute hold for the full price, recalculated by the database. Then a Square quick-pay link is created (card + Apple Pay, no tip, no 5% fee, browser token as idempotency key) and attached to the hold. Only a signed `payment.created`/`payment.updated` webhook, followed by a fresh `GET /v2/payments/{id}`, can post the stay and the Square advance together. A payment must be COMPLETED, at the right location, with an order, in USD and at the held amount. Anything else goes to staff review. A scheduler calls `?cleanup` every minute.

Rates are in [options.ts](app/book/options.ts): $30 a day and $750 for the first month (cents). Weekly was removed on 2026-12-22 ([D-085](docs/decisions.md#d-085--online-booking-without-weekly-stays)). The owner chose these in Codex's session and set no end date.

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
- `.local-hosting/README.md` now records the worker process and where its owner-only settings live. It still doesn't list the web process's environment variables.

At that earlier checkpoint, the isolated project, checkout mode and cleanup scheduler were pending. The [later staging record](docs/production.md#current-staging-host) covers their setup.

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

Server settings: `GT_POSTMARK_TOKEN` and `GT_MAIL_FROM` (for example `GT Truck Parking <reservations@gttruckparking.com>`). They're optional in every mode ([D-084](docs/decisions.md#d-084--checkout-without-email-settings)). Without them, no email is sent. Leave the email migration unapplied while emails are on hold, or it queues messages that are never sent. In Sandbox, use Postmark's test token `POSTMARK_API_TEST`, which accepts messages without delivering them. Fictional addresses would otherwise bounce and hurt the sender's reputation. Keep the real token in owner-only server files, never in Git.

Still to do:
1. Owner: create the Postmark account and a server, then add the `gttruckparking.com` sender domain. Add Postmark's DKIM and Return-Path records at the DNS provider, plus a DMARC record. New Postmark accounts can only send to their own domain until Postmark approves them, so request approval early.
2. Apply the migration in the isolated Sandbox project and run cleanup with the test token. Confirm the queued row, the `sent` state and the activity entry.
3. Before launch, make one real booking to an inbox the owner controls. Check that it arrives, isn't in spam, and that replies reach the office Gmail.
4. Add the [cancellation terms](docs/decisions.md#d-096--online-change-and-refund-terms) to the email, and remove the no-email wording from the confirmation page.
5. If the iPhone test worker is restarted with this code, it will queue emails in its in-memory database but never send them. That's harmless.

## Review findings

Found in Claude's review of b4c6479. Findings 1 to 4 are fixed in [D-083](docs/decisions.md#d-083--payment-review-fixes-and-hold-release) with the [payment fix migration](supabase/migrations/20261222210000_online_payment_review_fixes.sql), server and screen changes, and tests in `tests/online-booking.mjs`. Without the fix, the new tests fail. Finding 5 is settled. Finding 6 is still open.

1. **A payment made on time can end up in review.** `paid` judges lateness by `now()` when the webhook is processed, not by Square's payment time. If the first notification fails (7s database or 8s Square timeout) and Square resends it after the hold expires, a payment made on time loses its stay. **Fixed:** the webhook passes Square's `created_at`, and `paid` compares the hold expiry with it (never later than now). It confirms only if no stay or other live hold now overlaps the space.
2. **A second payment on an order that's already paid vanishes.** `paid` raises an error, so the whole transaction rolls back and no staff note is written. The webhook returns 503 until Square stops retrying. **Fixed:** the payment ID goes into `gt_internal.online_extra_payments`, one shift note is written, and the webhook returns 200. The stay and its receipt are unchanged.
3. **Misleading checkout errors.** A duplicate phone or plate gets "Check your dates and price…" for up to 15 minutes. Changing details with the same token gets "If you paid, call the office." **Fixed:** `hold` returns `duplicate`, `changed`, `expired` or `price_changed`, and each has its own message with a next step.
4. **Back from Square without paying** shows the waiting screen, then "Please call the office" after about 3.5 minutes. **Fixed:** without Square's `?return`, including a back-forward cache restore, the page shows **Finish your payment** with the hold time, **Continue to payment** (the stored Square link) and **Start over**. Start over and **Change dates** call the new `cancel` operation. It deletes the Square link and releases the hold only when Square confirms the order was cancelled. Checked in a browser at phone and desktop width with the keyboard.
5. **Rate limit depends on `X-Real-IP`.** If the proxy doesn't send it, all visitors share one bucket (5 checkouts a minute). **Settled:** the staging nginx site sends `X-Real-IP $remote_addr` (checked on the server). Recheck on the production host.
6. **Guest details are cleared after a day**, so a very late review has only the Square payment ID. **Open.** Square's payment record still has the buyer's details. Decide whether staff need more before changing the retention.

## Next steps

1. Done: verified the Apple Pay test payment and fixed review findings 1 to 4.
2. Before checkout opens anywhere, apply the [payment fix migration](supabase/migrations/20261222210000_online_payment_review_fixes.sql) after the earlier checkout migration. It doesn't depend on the email migration, which can be left out while emails are on hold if migrations are applied one by one. The iPhone test worker loads every migration when it starts.
3. On hold: Postmark and the sender domain's DNS records (see [Confirmation emails](#confirmation-emails-postmark)). Skip them until the owner resumes emails.
4. Run the [isolated Sandbox](docs/online-booking.md#isolated-sandbox). Setup was done on 2026-12-22 ([staging record](docs/production.md#current-staging-host)):
   - Done: a separate Supabase test project with every migration except the email one, a disabled `Online reservations` employee and signups off.
   - Done: staging (`app.gttruckparking.com`) runs 4697733 in `sandbox` mode against that project, with cleanup every minute. Staff screens on staging still use the staging project and don't show test bookings.
   - Passed on 2026-12-22 on staging: a paid daily booking (test card) became a reserved stay with its customer, truck and a $30 Square advance, with no review notes. An unpaid booking held its space and expired on its own after 15 minutes, and its Square link stopped working. **Start over** released the space at once and deleted the Square link, and pressing it twice did no harm. A second checkout from the same phone number was refused.
   - Also passed on 2026-12-22, driven from the server with Square Sandbox test payments (a payment link's order stays a draft until Square's page opens it, so the test opened the order first):
     - Weekly ($210) and monthly ($750) paid and confirmed by Square's real notices. Weekly was then removed ([D-085](docs/decisions.md#d-085--online-booking-without-weekly-stays)).
     - A declined card left the booking unpaid, and a retry on the same hold confirmed it. Square itself refuses a payment for the wrong amount and a second payment on a paid order.
     - A payment from outside any booking was ignored, a forged notice got 403, and three resent notices changed nothing.
     - A sold-out lot shows "No spaces are left for these dates". The desk can't book a space during its online hold ("Space held during online checkout").
     - A payment made inside the hold but reported after it ended was confirmed while the space was free. When the desk had sold the space after the hold ended, the same late payment went to review with one staff note, and the space wasn't double-booked.
     - The test database shows each paid stay as reserved, with customer, truck, a Square advance for the full price and history entries. Finished holds keep no guest details.
   - Verified [staff screens and Daily close](docs/production.md#sandbox-staff-verification) with a local hosted-mode staff app connected only to the booking test project. Shared staging continues to use its own employee database.
   - The [cleanup migration](supabase/migrations/20261222230100_rotate_expired_booking_links.sql) passed local tests with 26 expired links. Applied to the isolated booking Sandbox only. See the [verification record](docs/production.md#sandbox-cleanup-verification).
   - Work through every check in [payment and recovery checks](docs/online-booking.md#payment-and-recovery-checks). Skip the [confirmation email](docs/online-booking.md#confirmation-emails) checks while emails are on hold.
   - The hosted Sandbox link can't process Apple Pay, so test Apple Pay through `/book/test` only.
5. Before 2026-12-29, or when testing ends:
   - Stop the worker and delete its owner-only test files.
   - Keep the Apple Pay verification file.
6. Launch only after the [release review](docs/production.md#release-review):
   - Use live Square credentials and a live webhook subscription with its own key.
   - Production checkout no longer needs the Postmark settings ([D-084](docs/decisions.md#d-084--checkout-without-email-settings)). While emails are on hold, leave them unset and leave the email migration unapplied.
   - Register the live Apple Pay domain.
   - Set `production` mode. The booking database must equal the app's Supabase URL.
   - Then add the website button with the [Netlify steps](docs/online-booking.md#reserve-space-online-button-on-netlify). The website's source isn't in this repository.

## Open questions

- **Settled:** cancellation and refund terms, tax and the screenshot reminder ([D-096](docs/decisions.md#d-096--online-change-and-refund-terms)).
- **Settled:** any staff member handles payment reviews and refunds. A refund made only in the PMS doesn't refund Square. Confirm who has Square access.
- Confirmation emails are on hold ([D-082](docs/decisions.md#d-082--booking-confirmation-emails)). Postmark and the sender `reservations@gttruckparking.com` are chosen. Still open: when to resume, the cancellation wording in the email, and whether staff one-click sends ([D-061](docs/decisions.md#d-061--one-click-email-in-the-demo), R-077) should move to Postmark next.
- Monthly autopay. Online monthly bookings currently cover the first month, with manual renewal.
- Launch timing for online checkout. The site shows $30 daily and $750 for the first month. Leave the request form and phone fallback in place.

## Rules that stay in force

- Take full payment up front through Square only. No manual 5% fee or split payment online. The employee payment screen stays a manual ledger and never charges cards.
- Never confirm a stay without the signed webhook plus the Square payment lookup. Late or mismatched payments go to staff review.
- Keep the public request form until the isolated Sandbox test and the release review pass.
- Never deliver real email from Sandbox. Use `POSTMARK_API_TEST` there.
- Keep secrets, Square keys and IDs, the Postmark token, invitation links, staging host details and real customer data out of Git, logs and chat.
- Codex and Claude share this working folder. Don't edit at the same time. Pull and check `git status` before starting, and commit one piece at a time.
